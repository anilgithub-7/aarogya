/**
 * The HTTP client.
 *
 * Three jobs beyond "call the API":
 *  1. attach the access token,
 *  2. refresh it once on a 401 and replay the request, queueing anything that
 *     arrives mid-refresh so a dashboard firing six requests at once does not
 *     trigger six refreshes,
 *  3. normalise every failure into the one `ApiError` shape the UI renders.
 */

import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'
import type { ApiError } from '@/types/api'

const BASE = import.meta.env.VITE_API_BASE_URL ?? ''

export const ACCESS_KEY = 'aarogya.access'
export const REFRESH_KEY = 'aarogya.refresh'

export const tokenStore = {
  access: () => localStorage.getItem(ACCESS_KEY),
  refresh: () => localStorage.getItem(REFRESH_KEY),
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS_KEY, access)
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
  },
}

export const api: AxiosInstance = axios.create({
  baseURL: `${BASE}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
})

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStore.access()
  if (token && config.headers) config.headers.Authorization = `Bearer ${token}`
  return config
})

/** Called when refreshing fails — the app wires this to "sign out". */
let onAuthLost: (() => void) | null = null
export function setAuthLostHandler(handler: () => void) {
  onAuthLost = handler
}

let refreshing: Promise<string | null> | null = null

async function refreshAccessToken(): Promise<string | null> {
  const refresh = tokenStore.refresh()
  if (!refresh) return null
  try {
    // A bare axios call: going through `api` would recurse through this very
    // interceptor on failure.
    const { data } = await axios.post<{ access: string; refresh?: string }>(
      `${BASE}/api/v1/auth/refresh/`,
      { refresh },
      { headers: { 'Content-Type': 'application/json' } },
    )
    tokenStore.set(data.access, data.refresh)
    return data.access
  } catch {
    tokenStore.clear()
    return null
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined
    const status = error.response?.status
    const url = config?.url ?? ''

    const isAuthCall =
      url.includes('/auth/login') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/register')

    if (status === 401 && config && !config._retried && !isAuthCall && tokenStore.refresh()) {
      config._retried = true
      refreshing = refreshing ?? refreshAccessToken().finally(() => {
        refreshing = null
      })
      const token = await refreshing
      if (token) {
        config.headers = config.headers ?? {}
        config.headers.Authorization = `Bearer ${token}`
        return api.request(config)
      }
      onAuthLost?.()
    }

    return Promise.reject(error)
  },
)

/** Pull the API's error envelope out of whatever axios hands us. */
export function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Partial<ApiError> | undefined
    if (data && typeof data.detail === 'string') {
      return {
        detail: data.detail,
        code: data.code ?? 'error',
        field_errors: data.field_errors ?? {},
        request_id: data.request_id,
      }
    }
    if (!error.response) {
      return {
        detail: 'Could not reach the server. Check your connection and try again.',
        code: 'network_error',
        field_errors: {},
      }
    }
    return {
      detail: error.response.statusText || 'Something went wrong.',
      code: `http_${error.response.status}`,
      field_errors: {},
    }
  }
  return {
    detail: error instanceof Error ? error.message : 'Something went wrong.',
    code: 'unknown',
    field_errors: {},
  }
}

export function errorMessage(error: unknown): string {
  return toApiError(error).detail
}

/**
 * Push server-side field errors into a react-hook-form instance.
 *
 * Generic over the setter's own parameter types rather than naming
 * react-hook-form's: its `setError` takes a union of this form's field paths,
 * and a plain `(field: string, …)` signature is not assignable to that under
 * strict function types. Inferring `F` and `E` from the setter that is handed in
 * keeps every call site clean, and confines the two casts — server field names
 * are strings and only the server knows them — to this one place.
 */
export function applyFieldErrors<F extends string, E>(
  error: unknown,
  setError: (field: F, err: E) => void,
): string | null {
  const parsed = toApiError(error)
  const entries = Object.entries(parsed.field_errors)
  for (const [field, messages] of entries) {
    setError(field as F, { type: 'server', message: messages.join(' ') } as E)
  }
  // Field errors are shown inline; only a general message needs the banner.
  return entries.length ? null : parsed.detail
}
