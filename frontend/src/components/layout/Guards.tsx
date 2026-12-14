import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { LoadingBlock } from '@/components/ui'
import { homePathFor, useAuth } from '@/stores/auth'
import type { Role } from '@/types/api'

/**
 * Route guard.
 *
 * Mirrors the server's permission classes, which are the real enforcement — this
 * exists so a patient is not shown a doctor console that would 403 on every
 * request, not as a security boundary.
 */
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'idle' || status === 'loading') {
    return <LoadingBlock label="Checking your session…" />
  }

  if (!user) {
    // Remember where they were headed so sign-in can return them there.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }

  if (roles && roles.length > 0) {
    const allowed = user.is_superuser || roles.includes(user.role)
    if (!allowed) return <Navigate to={homePathFor(user)} replace />
  }

  return <Outlet />
}

/** Keeps a signed-in user off the login and register pages. */
export function RequireAnonymous() {
  const { user, status } = useAuth()
  if (status === 'loading') return <LoadingBlock />
  if (user) return <Navigate to={homePathFor(user)} replace />
  return <Outlet />
}
