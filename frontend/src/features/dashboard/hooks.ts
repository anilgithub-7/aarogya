import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import type { AdminDashboard, AuditEntry, MyDashboard } from '@/types/api'

export function useMyDashboard(date?: string) {
  return useQuery({
    queryKey: keys.dashboard(date),
    queryFn: async () => {
      const { data } = await api.get<MyDashboard>('/dashboard/', { params: { date } })
      return data
    },
  })
}

export function useAdminDashboard(date?: string, days = 14) {
  return useQuery({
    queryKey: keys.adminDashboard(date, days),
    queryFn: async () => {
      const { data } = await api.get<AdminDashboard>('/dashboard/admin/', {
        params: { date, days },
      })
      return data
    },
    staleTime: 60_000,
  })
}

export function useAuditLog(limit = 50) {
  return useQuery({
    queryKey: keys.auditLog(limit),
    queryFn: async () => {
      const { data } = await api.get<AuditEntry[]>('/dashboard/audit-log/', {
        params: { limit },
      })
      return data
    },
  })
}
