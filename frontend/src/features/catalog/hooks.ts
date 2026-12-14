import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import type { Department, Doctor, Paginated, Room } from '@/types/api'

export function useDepartments(params?: { is_active?: boolean; search?: string }) {
  return useQuery({
    queryKey: keys.departments(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<Department>>('/catalog/departments/', {
        params: { page_size: 100, ...params },
      })
      return data.results
    },
    // The department list is near-static; no point refetching it on every focus.
    staleTime: 5 * 60_000,
  })
}

export function useDepartment(id?: number) {
  return useQuery({
    queryKey: keys.department(id!),
    queryFn: async () => {
      const { data } = await api.get<Department>(`/catalog/departments/${id}/`)
      return data
    },
    enabled: Boolean(id),
  })
}

export function useRooms(params?: { department?: number }) {
  return useQuery({
    queryKey: keys.rooms(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<Room>>('/catalog/rooms/', {
        params: { page_size: 200, ...params },
      })
      return data.results
    },
    staleTime: 5 * 60_000,
  })
}

export function useDoctors(params?: {
  department?: number
  search?: string
  is_accepting_appointments?: boolean
  accepts_walk_ins?: boolean
  ordering?: string
}) {
  return useQuery({
    queryKey: keys.doctors(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<Doctor>>('/accounts/doctors/', {
        params: { page_size: 100, ...params },
      })
      return data.results
    },
    staleTime: 2 * 60_000,
  })
}

export function useDoctor(id?: number) {
  return useQuery({
    queryKey: keys.doctor(id!),
    queryFn: async () => {
      const { data } = await api.get<Doctor>(`/accounts/doctors/${id}/`)
      return data
    },
    enabled: Boolean(id),
  })
}
