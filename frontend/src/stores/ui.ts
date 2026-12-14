import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark'

interface UIState {
  theme: Theme
  sidebarOpen: boolean
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme
}

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      // index.html resolves the theme before first paint; read it back so the
      // store and the DOM start in agreement.
      theme: (document.documentElement.dataset.theme as Theme) ?? 'light',
      sidebarOpen: false,

      setTheme: (theme) => {
        apply(theme)
        set({ theme })
      },
      toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
    }),
    {
      name: 'aarogya.ui',
      partialize: (state) => ({ theme: state.theme }),
      onRehydrateStorage: () => (state) => {
        if (state?.theme) apply(state.theme)
      },
    },
  ),
)

// Keep the persisted theme key in step with the pre-paint script in index.html.
useUI.subscribe((state) => {
  try {
    localStorage.setItem('aarogya.theme', state.theme)
  } catch {
    /* private mode */
  }
})
