import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import type {
  Appointment,
  AppointmentStatus,
  BookPayload,
  Paginated,
  Priority,
  QueueEntry,
} from '@/types/api'

export interface AppointmentFilters {
  scope?: 'today' | 'upcoming' | 'past' | 'active'
  status?: AppointmentStatus | AppointmentStatus[]
  doctor?: number
  patient?: number
  department?: number
  date?: string
  date_from?: string
  date_to?: string
  search?: string
  ordering?: string
  page?: number
  page_size?: number
}

export function useAppointments(filters: AppointmentFilters = {}) {
  return useQuery({
    queryKey: keys.appointments(filters),
    queryFn: async () => {
      const { data } = await api.get<Paginated<Appointment>>('/appointments/', {
        params: filters,
      })
      return data
    },
  })
}

export function useAppointment(id?: number) {
  return useQuery({
    queryKey: keys.appointment(id!),
    queryFn: async () => {
      const { data } = await api.get<Appointment>(`/appointments/${id}/`)
      return data
    },
    enabled: Boolean(id),
  })
}

export function useNextAppointment() {
  return useQuery({
    queryKey: keys.nextAppointment,
    queryFn: async () => {
      const { data } = await api.get<{ detail: string | null; appointment: Appointment | null }>(
        '/appointments/next/',
      )
      return data.appointment
    },
  })
}

/** Everything a booking or lifecycle change can affect. */
function invalidateAppointments(client: ReturnType<typeof useQueryClient>) {
  client.invalidateQueries({ queryKey: ['appointments'] })
  client.invalidateQueries({ queryKey: ['availability'] })
  client.invalidateQueries({ queryKey: ['queue'] })
  client.invalidateQueries({ queryKey: ['dashboard'] })
}

export function useBookAppointment() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: BookPayload) => {
      const { data } = await api.post<Appointment>('/appointments/', payload)
      return data
    },
    onSuccess: () => invalidateAppointments(client),
  })
}

export function useCancelAppointment() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: number; reason?: string }) => {
      const { data } = await api.post<Appointment>(`/appointments/${id}/cancel/`, { reason })
      return data
    },
    onSuccess: () => invalidateAppointments(client),
  })
}

export function useConfirmAppointment() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<Appointment>(`/appointments/${id}/confirm/`)
      return data
    },
    onSuccess: () => invalidateAppointments(client),
  })
}

export function useRescheduleAppointment() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: number
      date: string
      start: string
      doctor?: number
      reason?: string
    }) => {
      const { data } = await api.post<Appointment>(`/appointments/${id}/reschedule/`, payload)
      return data
    },
    onSuccess: () => invalidateAppointments(client),
  })
}

/** Check-in is the moment an appointment becomes a queue position. */
export function useCheckIn() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, room }: { id: number; room?: number | null }) => {
      const { data } = await api.post<{ appointment: Appointment; queue_entry: QueueEntry }>(
        `/appointments/${id}/check-in/`,
        room ? { room } : {},
      )
      return data
    },
    onSuccess: () => invalidateAppointments(client),
  })
}

export function useMarkNoShow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: number; reason?: string }) => {
      const { data } = await api.post<Appointment>(`/appointments/${id}/no-show/`, { reason })
      return data
    },
    onSuccess: () => invalidateAppointments(client),
  })
}

export function useAppointmentStats() {
  return useQuery({
    queryKey: keys.appointmentStats,
    queryFn: async () => {
      const { data } = await api.get<{
        total: number
        by_status: Record<AppointmentStatus, number>
        today: number
        upcoming: number
      }>('/appointments/stats/')
      return data
    },
  })
}

export type { Priority }
