import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { App } from './App'
import { queryClient } from './lib/queryClient'
import { useAuth } from './stores/auth'
import './styles/index.css'

/**
 * Restore the session before the first render finishes.
 *
 * Kicking this off here rather than inside a component means the route guards
 * see `status: 'loading'` on their very first run, so a reload on a protected
 * page shows "checking your session" instead of bouncing to the login screen
 * and back.
 */
void useAuth.getState().bootstrap()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <Toaster
          position="top-right"
          closeButton
          richColors
          // Styled from the design tokens so toasts match the current theme
          // rather than sonner's own palette.
          toastOptions={{
            style: {
              background: 'var(--surface)',
              color: 'var(--ink)',
              border: '1px solid var(--line-strong)',
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
