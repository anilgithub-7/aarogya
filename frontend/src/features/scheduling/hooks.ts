import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import type {
  DayAvailability,
  DaySummary,
  DoctorSchedule,
  Paginated,
  TimeOff,
  WorkingWeek,
} from '@/types/api'

export function useAvailability(doctor?: number, date?: string) {
  return useQuery({
    queryKey: keys.availability(doctor, date),
    queryFn: async () => {
      const { data } = await api.get<DayAvailability>('/scheduling/availability/', {
        params: { doctor, date },
      })
      return data
    },
    enabled: Boolean(doctor && date),
    // Slots go stale the moment someone else books one.
    staleTime: 15_000,
  })
}

export function useAvailabilityCalendar(doctor?: number, start?: string, days = 14) {
  return useQuery({
    queryKey: keys.availabilityCalendar(doctor, start, days),
    queryFn: async () => {
      const { data } = await api.get<DaySummary[]>('/scheduling/availability/calendar/', {
        params: { doctor, start, days },
      })
      return data
    },
    enabled: Boolean(doctor),
    staleTime: 30_000,
  })
}

export function useWorkingWeek(doctor?: number) {
  return useQuery({
    queryKey: keys.workingWeek(doctor),
    queryFn: async () => {
      const { data } = await api.get<WorkingWeek>('/scheduling/working-week/', {
        params: { doctor },
      })
      return data
    },
    enabled: Boolean(doctor),
    staleTime: 5 * 60_000,
  })
}

export function useSchedules(params?: { doctor?: number; is_active?: boolean }) {
  return useQuery({
    queryKey: keys.schedules(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<DoctorSchedule>>('/scheduling/schedules/', {
        params: { page_size: 100, ...params },
      })
      return data.results
    },
    enabled: params?.doctor !== undefined ? Boolean(params.doctor) : true,
  })
}

export interface ScheduleWindowInput {
  weekday: number
  start_time: string
  end_time: string
  slot_duration_minutes?: number | null
  max_patients?: number
  room?: number | null
}

/**
 * Replace a doctor's whole week in one request.
 *
 * Editing windows one at a time trips the server's overlap guard constantly —
 * move Tuesday later and it collides with the Tuesday row still in the table.
 * Sending the intended week as a set avoids that entirely.
 */
export function useReplaceSchedule() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: { doctor: number; windows: ScheduleWindowInput[] }) => {
      const { data } = await api.post<DoctorSchedule[]>(
        '/scheduling/schedules/bulk-replace/',
        payload,
      )
      return data
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['schedules'] })
      client.invalidateQueries({ queryKey: ['availability'] })
      client.invalidateQueries({ queryKey: ['working-week'] })
    },
  })
}

export function useTimeOff(params?: { doctor?: number }) {
  return useQuery({
    queryKey: keys.timeOff(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<TimeOff>>('/scheduling/time-off/', {
        params: { page_size: 100, ...params },
      })
      return data.results
    },
  })
}

export function useCreateTimeOff() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: Partial<TimeOff> & { doctor: number }) => {
      const { data } = await api.post<TimeOff>('/scheduling/time-off/', payload)
      return data
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['time-off'] })
      client.invalidateQueries({ queryKey: ['availability'] })
    },
  })
}

export function useDeleteTimeOff() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/scheduling/time-off/${id}/`)
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['time-off'] })
      client.invalidateQueries({ queryKey: ['availability'] })
    },
  })
}
