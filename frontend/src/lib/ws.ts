/**
 * WebSocket client.
 *
 * Deliberately small: the socket's only job is to say "something changed".
 * Handlers then let React Query refetch, so the rendered state always comes from
 * the API and a missed frame cannot leave the UI permanently wrong. Reconnects
 * back off, and give up announcing failure rather than hammering a dead server.
 */

export type SocketEvent =
  | 'connected'
  | 'pong'
  | 'token.issued'
  | 'token.called'
  | 'queue.updated'
  | 'your.position'
  | 'your.turn'
  | 'notification.new'

export interface SocketMessage<T = unknown> {
  event: SocketEvent | string
  payload: T
}

type Listener = (message: SocketMessage) => void

export type SocketStatus = 'connecting' | 'open' | 'closed' | 'failed'

interface Options {
  /** Path only, e.g. `/ws/queue/CARD/`. Query parameters are added here. */
  path: string
  token?: string | null
  date?: string
  onMessage: Listener
  onStatus?: (status: SocketStatus) => void
}

const MAX_ATTEMPTS = 6

function wsURL(path: string, params: Record<string, string | undefined>): string {
  const configured = import.meta.env.VITE_WS_BASE_URL as string | undefined
  const origin = configured
    ? configured.replace(/\/$/, '')
    : `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`
  const url = new URL(`${origin}${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value)
  }
  return url.toString()
}

export class QueueSocket {
  private socket: WebSocket | null = null
  private attempts = 0
  private closedByUs = false
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private readonly options: Options

  // Written out rather than as a constructor parameter property: that shorthand
  // emits code, and this project type-checks with erasable syntax only.
  constructor(options: Options) {
    this.options = options
  }

  connect() {
    this.closedByUs = false
    this.options.onStatus?.('connecting')

    const url = wsURL(this.options.path, {
      token: this.options.token ?? undefined,
      date: this.options.date,
    })

    try {
      this.socket = new WebSocket(url)
    } catch {
      this.scheduleRetry()
      return
    }

    this.socket.onopen = () => {
      this.attempts = 0
      this.options.onStatus?.('open')
      // Proxies and load balancers drop idle sockets; a 25s ping keeps it alive.
      this.heartbeat = setInterval(() => this.send({ type: 'ping' }), 25_000)
    }

    this.socket.onmessage = (raw) => {
      try {
        this.options.onMessage(JSON.parse(raw.data) as SocketMessage)
      } catch {
        // A frame we cannot parse is not worth tearing the connection down for.
      }
    }

    this.socket.onclose = (event) => {
      this.clearHeartbeat()
      if (this.closedByUs) {
        this.options.onStatus?.('closed')
        return
      }
      // 4403 is our own "forbidden": retrying cannot help.
      if (event.code === 4403) {
        this.options.onStatus?.('failed')
        return
      }
      this.scheduleRetry()
    }

    this.socket.onerror = () => {
      // `onclose` always follows; the retry is handled there.
    }
  }

  private scheduleRetry() {
    if (this.attempts >= MAX_ATTEMPTS) {
      this.options.onStatus?.('failed')
      return
    }
    this.attempts += 1
    this.options.onStatus?.('connecting')
    const delay = Math.min(1000 * 2 ** (this.attempts - 1), 20_000)
    this.retryTimer = setTimeout(() => this.connect(), delay)
  }

  private clearHeartbeat() {
    if (this.heartbeat) {
      clearInterval(this.heartbeat)
      this.heartbeat = null
    }
  }

  send(data: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(data))
    }
  }

  close() {
    this.closedByUs = true
    this.clearHeartbeat()
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.socket?.close()
    this.socket = null
  }
}
