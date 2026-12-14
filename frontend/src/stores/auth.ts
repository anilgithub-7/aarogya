/**
 * Auth state.
 *
 * The only server data kept outside React Query, because routing depends on it
 * synchronously: a guard cannot await a query to decide whether to render.
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api, setAuthLostHandler, tokenStore } from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import type { AuthResponse, Me, Role } from '@/types/api'

interface AuthState {
  user: Me | null
  status: 'idle' | 'loading' | 'authenticated' | 'anonymous'
  signIn: (email: string, password: string) => Promise<Me>
  register: (payload: RegisterPayload) => Promise<Me>
  signOut: () => Promise<void>
  refreshUser: () => Promise<Me | null>
  bootstrap: () => Promise<void>
  setUser: (user: Me) => void
  hasRole: (...roles: Role[]) => boolean
}

export interface RegisterPayload {
  email: string
  full_name: string
  phone?: string
  password: string
  password_confirm: string
  date_of_birth?: string | null
  gender?: string
  blood_group?: string
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      status: 'idle',

      setUser: (user) => set({ user, status: 'authenticated' }),

      signIn: async (email, password) => {
        set({ status: 'loading' })
        try {
          const { data } = await api.post<AuthResponse>('/auth/login/', { email, password })
          tokenStore.set(data.access, data.refresh)
          set({ user: data.user, status: 'authenticated' })
          return data.user
        } catch (error) {
          set({ status: 'anonymous' })
          throw error
        }
      },

      register: async (payload) => {
        set({ status: 'loading' })
        try {
          const { data } = await api.post<AuthResponse>('/auth/register/', payload)
          tokenStore.set(data.access, data.refresh)
          set({ user: data.user, status: 'authenticated' })
          return data.user
        } catch (error) {
          set({ status: 'anonymous' })
          throw error
        }
      },

      signOut: async () => {
        const refresh = tokenStore.refresh()
        try {
          // Blacklist the refresh token so it cannot be exchanged again. A
          // failure here still signs the user out locally — the alternative is
          // trapping them in the app because the network blinked.
          if (refresh) await api.post('/auth/logout/', { refresh })
        } catch {
          /* ignored by design */
        }
        tokenStore.clear()
        queryClient.clear()
        set({ user: null, status: 'anonymous' })
      },

      refreshUser: async () => {
        try {
          const { data } = await api.get<Me>('/auth/me/')
          set({ user: data, status: 'authenticated' })
          return data
        } catch {
          return null
        }
      },

      bootstrap: async () => {
        if (!tokenStore.access() && !tokenStore.refresh()) {
          set({ status: 'anonymous', user: null })
          return
        }
        set({ status: 'loading' })
        const user = await get().refreshUser()
        if (!user) {
          tokenStore.clear()
          set({ status: 'anonymous', user: null })
        }
      },

      hasRole: (...roles) => {
        const user = get().user
        if (!user) return false
        if (user.is_superuser) return true
        return roles.includes(user.role)
      },
    }),
    {
      name: 'aarogya.auth',
      // Only the user is cached, never tokens — those live in tokenStore so
      // there is one place to clear on sign-out.
      partialize: (state) => ({ user: state.user }),
      onRehydrateStorage: () => (state) => {
        if (state?.user) state.status = 'authenticated'
      },
    },
  ),
)

// A failed token refresh means the session is genuinely over.
setAuthLostHandler(() => {
  tokenStore.clear()
  queryClient.clear()
  useAuth.setState({ user: null, status: 'anonymous' })
})

/** Where each role belongs after signing in. */
export function homePathFor(user: Me | null): string {
  if (!user) return '/login'
  if (user.is_superuser || user.role === 'ADMIN') return '/admin'
  if (user.role === 'DOCTOR') return '/doctor'
  if (user.role === 'RECEPTIONIST' || user.role === 'NURSE') return '/desk'
  return '/patient'
}
