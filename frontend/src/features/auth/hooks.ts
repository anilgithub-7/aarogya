import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import { useAuth } from '@/stores/auth'
import type { Me, Paginated, Patient, StaffMember } from '@/types/api'

export function useMe(enabled = true) {
  const setUser = useAuth((state) => state.setUser)
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      const { data } = await api.get<Me>('/auth/me/')
      setUser(data)
      return data
    },
    enabled,
    staleTime: 60_000,
  })
}

export function useUpdateProfile() {
  const setUser = useAuth((state) => state.setUser)
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: { full_name?: string; phone?: string }) => {
      const { data } = await api.patch<Me>('/auth/me/', payload)
      return data
    },
    onSuccess: (data) => {
      setUser(data)
      client.setQueryData(keys.me, data)
    },
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async (payload: {
      current_password: string
      new_password: string
      new_password_confirm: string
    }) => {
      const { data } = await api.post<{ detail: string }>('/auth/change-password/', payload)
      return data
    },
  })
}

export function usePatients(params?: { search?: string; page?: number; ordering?: string }) {
  return useQuery({
    queryKey: keys.patients(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<Patient>>('/accounts/patients/', {
        params: { page_size: 20, ...params },
      })
      return data
    },
  })
}

export function useStaff(params?: { search?: string; page?: number }) {
  return useQuery({
    queryKey: keys.staff(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<StaffMember>>('/accounts/staff/', {
        params: { page_size: 50, ...params },
      })
      return data
    },
  })
}

export function useUsers(params?: { role?: string; is_active?: boolean; search?: string; page?: number }) {
  return useQuery({
    queryKey: keys.users(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<Me>>('/accounts/users/', {
        params: { page_size: 25, ...params },
      })
      return data
    },
  })
}

export function useSetUserActive() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: number; is_active: boolean }) => {
      const { data } = await api.post<Me>(`/accounts/users/${id}/set-active/`, { is_active })
      return data
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  })
}
