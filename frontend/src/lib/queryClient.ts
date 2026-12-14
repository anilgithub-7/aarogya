import { QueryClient } from '@tanstack/react-query'
import axios from 'axios'

/**
 * All server state lives here, none of it in Zustand.
 *
 * Queue screens pass their own short `refetchInterval`; the 30s default below is
 * the safety net for when a websocket drops — the UI keeps converging on the
 * truth instead of freezing on a stale token.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: (failureCount, error) => {
        // Never retry something the server has definitively refused.
        if (axios.isAxiosError(error)) {
          const status = error.response?.status
          if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
            return false
          }
        }
        return failureCount < 2
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: { retry: 0 },
  },
})

/** Query keys in one place, so an invalidation can never miss a screen. */
export const keys = {
  me: ['me'] as const,
  dashboard: (date?: string) => ['dashboard', date ?? 'today'] as const,
  adminDashboard: (date?: string, days?: number) =>
    ['dashboard', 'admin', date ?? 'today', days ?? 14] as const,
  departments: (params?: unknown) => ['departments', params ?? {}] as const,
  department: (id: number) => ['departments', id] as const,
  rooms: (params?: unknown) => ['rooms', params ?? {}] as const,
  doctors: (params?: unknown) => ['doctors', params ?? {}] as const,
  doctor: (id: number) => ['doctors', id] as const,
  patients: (params?: unknown) => ['patients', params ?? {}] as const,
  staff: (params?: unknown) => ['staff', params ?? {}] as const,
  users: (params?: unknown) => ['users', params ?? {}] as const,
  appointments: (params?: unknown) => ['appointments', params ?? {}] as const,
  appointment: (id: number) => ['appointments', id] as const,
  appointmentStats: ['appointments', 'stats'] as const,
  nextAppointment: ['appointments', 'next'] as const,
  availability: (doctor?: number, date?: string) => ['availability', doctor, date] as const,
  availabilityCalendar: (doctor?: number, start?: string, days?: number) =>
    ['availability', 'calendar', doctor, start, days] as const,
  schedules: (params?: unknown) => ['schedules', params ?? {}] as const,
  timeOff: (params?: unknown) => ['time-off', params ?? {}] as const,
  workingWeek: (doctor?: number) => ['working-week', doctor] as const,
  queueEntries: (params?: unknown) => ['queue', 'entries', params ?? {}] as const,
  queueConsole: (doctor?: number, date?: string) => ['queue', 'console', doctor, date] as const,
  queueBoard: (department?: string, date?: string) => ['queue', 'board', department, date] as const,
  queueOverview: (date?: string) => ['queue', 'overview', date] as const,
  myToken: ['queue', 'my-token'] as const,
  notifications: (params?: unknown) => ['notifications', params ?? {}] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  notificationPrefs: ['notifications', 'preferences'] as const,
  auditLog: (limit?: number) => ['audit-log', limit ?? 50] as const,
}

/** Everything that changes when a queue moves. */
export function invalidateQueue() {
  queryClient.invalidateQueries({ queryKey: ['queue'] })
  queryClient.invalidateQueries({ queryKey: ['appointments'] })
  queryClient.invalidateQueries({ queryKey: ['dashboard'] })
}
