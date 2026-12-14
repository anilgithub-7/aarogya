import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import type { AppNotification, NotificationPreference, Paginated } from '@/types/api'

export function useNotifications(params?: { unread?: boolean; page?: number }) {
  return useQuery({
    queryKey: keys.notifications(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<AppNotification>>('/notifications/', {
        params: { page_size: 30, ...params },
      })
      return data
    },
  })
}

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: keys.unreadCount,
    queryFn: async () => {
      const { data } = await api.get<{ unread: number }>('/notifications/unread-count/')
      return data.unread
    },
    enabled,
    // The socket pushes new notifications; this is the fallback for a dropped one.
    refetchInterval: 60_000,
  })
}

export function useMarkRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.post<AppNotification>(`/notifications/${id}/mark-read/`)
      return data
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

export function useMarkAllRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ marked: number }>('/notifications/mark-all-read/')
      return data
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

export function useNotificationPreferences() {
  return useQuery({
    queryKey: keys.notificationPrefs,
    queryFn: async () => {
      const { data } = await api.get<NotificationPreference>('/notifications/preferences/')
      return data
    },
  })
}

export function useUpdateNotificationPreferences() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: Partial<NotificationPreference>) => {
      const { data } = await api.patch<NotificationPreference>(
        '/notifications/preferences/',
        payload,
      )
      return data
    },
    onSuccess: (data) => client.setQueryData(keys.notificationPrefs, data),
  })
}
