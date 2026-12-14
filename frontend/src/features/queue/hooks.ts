import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, tokenStore } from '@/lib/api'
import { keys } from '@/lib/queryClient'
import { QueueSocket, type SocketMessage, type SocketStatus } from '@/lib/ws'
import type {
  DoctorConsole,
  MyQueueEntry,
  Paginated,
  Priority,
  QueueEntry,
  QueueSnapshot,
  WalkInResult,
} from '@/types/api'

/**
 * Subscribe to a queue feed.
 *
 * The socket never carries rendered state into the UI — it invalidates queries
 * and React Query refetches. That way a dropped frame or a brief disconnect can
 * never leave a board showing a token that has already been seen.
 */
export function useQueueFeed({
  path,
  date,
  invalidate,
  onEvent,
  enabled = true,
}: {
  path: string
  date?: string
  invalidate: readonly (readonly unknown[])[]
  onEvent?: (message: SocketMessage) => void
  enabled?: boolean
}) {
  const client = useQueryClient()
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const handlerRef = useRef(onEvent)

  // Kept current in an effect rather than during render: a ref written while
  // rendering is a ref read by a render that may be thrown away.
  useEffect(() => {
    handlerRef.current = onEvent
  }, [onEvent])

  // Stable string so the effect does not re-run on every render's new array.
  const invalidateKey = JSON.stringify(invalidate)

  useEffect(() => {
    if (!enabled) return
    const keysToInvalidate = JSON.parse(invalidateKey) as unknown[][]
    const socket = new QueueSocket({
      path,
      date,
      token: tokenStore.access(),
      onStatus: setStatus,
      onMessage: (message) => {
        handlerRef.current?.(message)
        if (message.event === 'connected' || message.event === 'pong') return
        for (const key of keysToInvalidate) {
          client.invalidateQueries({ queryKey: key })
        }
      },
    })
    socket.connect()
    return () => socket.close()
  }, [path, date, enabled, invalidateKey, client])

  // Derived, not stored: a disabled feed is closed by definition, and writing
  // that into state from an effect would cost an extra render to say so.
  return enabled ? status : 'closed'
}

/**
 * Poll only while the socket is down.
 *
 * A live socket plus a 10s poll means doing the same work twice; no socket and
 * no poll means a frozen screen. This picks whichever is needed.
 */
export function fallbackInterval(status: SocketStatus, whenDown = 15_000) {
  return status === 'open' ? false : whenDown
}

// ---------------------------------------------------------------- reads
export function useQueueBoard(department?: string, date?: string, refetchInterval?: number | false) {
  return useQuery({
    queryKey: keys.queueBoard(department, date),
    queryFn: async () => {
      const { data } = await api.get<QueueSnapshot>('/queues/board/', {
        params: { department, date },
      })
      return data
    },
    enabled: Boolean(department),
    refetchInterval,
    staleTime: 5_000,
  })
}

export function useQueueOverview(date?: string, refetchInterval?: number | false) {
  return useQuery({
    queryKey: keys.queueOverview(date),
    queryFn: async () => {
      const { data } = await api.get<{ date: string; departments: QueueSnapshot[] }>(
        '/queues/overview/',
        { params: { date } },
      )
      return data
    },
    refetchInterval,
    staleTime: 5_000,
  })
}

export function useDoctorConsole(
  doctor?: number,
  date?: string,
  refetchInterval?: number | false,
) {
  return useQuery({
    queryKey: keys.queueConsole(doctor, date),
    queryFn: async () => {
      const { data } = await api.get<DoctorConsole>('/queues/entries/console/', {
        params: { doctor, date },
      })
      return data
    },
    refetchInterval,
    staleTime: 5_000,
  })
}

export function useMyToken(refetchInterval?: number | false) {
  return useQuery({
    queryKey: keys.myToken,
    queryFn: async () => {
      const { data } = await api.get<{ detail: string | null; entry: MyQueueEntry | null }>(
        '/queues/entries/my-token/',
      )
      return data.entry
    },
    refetchInterval,
    staleTime: 5_000,
  })
}

export function useQueueEntries(params?: {
  department?: number
  doctor?: number
  status?: string
  queue_date?: string
  search?: string
  page?: number
}) {
  return useQuery({
    queryKey: keys.queueEntries(params),
    queryFn: async () => {
      const { data } = await api.get<Paginated<QueueEntry>>('/queues/entries/', {
        params: { page_size: 100, ...params },
      })
      return data
    },
  })
}

// ---------------------------------------------------------------- actions
function useQueueAction<TVars>(
  request: (vars: TVars) => Promise<QueueEntry | null>,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['queue'] })
      client.invalidateQueries({ queryKey: ['appointments'] })
      client.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useCallNext() {
  return useQueueAction(async (vars: { doctor?: number; room?: number | null }) => {
    const response = await api.post<QueueEntry>('/queues/entries/call-next/', vars)
    // 204 means the queue is empty — not an error, just nobody waiting.
    return response.status === 204 ? null : response.data
  })
}

export function useCallEntry() {
  return useQueueAction(async (id: number) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/call/`)
    return data
  })
}

export function useRecall() {
  return useQueueAction(async (id: number) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/recall/`)
    return data
  })
}

export function useStartConsultation() {
  return useQueueAction(async (id: number) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/start/`)
    return data
  })
}

export function useCompleteConsultation() {
  return useQueueAction(async ({ id, note }: { id: number; note?: string }) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/complete/`, { note })
    return data
  })
}

export function useSkipEntry() {
  return useQueueAction(async ({ id, note }: { id: number; note?: string }) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/skip/`, { note })
    return data
  })
}

export function useRequeueEntry() {
  return useQueueAction(async ({ id, toFront }: { id: number; toFront?: boolean }) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/requeue/`, {
      to_front: Boolean(toFront),
    })
    return data
  })
}

export function useMarkLeft() {
  return useQueueAction(async ({ id, note }: { id: number; note?: string }) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/mark-left/`, { note })
    return data
  })
}

export function useSetPriority() {
  return useQueueAction(async ({ id, priority }: { id: number; priority: Priority }) => {
    const { data } = await api.post<QueueEntry>(`/queues/entries/${id}/set-priority/`, {
      priority,
    })
    return data
  })
}

export interface WalkInPayload {
  doctor: number
  patient?: number | null
  full_name?: string
  email?: string
  phone?: string
  reason?: string
  priority?: Priority
}

export function useWalkIn() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: WalkInPayload) => {
      const { data } = await api.post<WalkInResult>('/queues/entries/walk-in/', payload)
      return data
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['queue'] })
      client.invalidateQueries({ queryKey: ['appointments'] })
      client.invalidateQueries({ queryKey: ['patients'] })
      client.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

/** Browser notification for "your turn", if the patient has allowed it. */
export function useTurnAlert() {
  return useCallback((title: string, body: string) => {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/favicon.svg' })
    }
  }, [])
}
