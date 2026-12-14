import { Link, NavLink, Outlet } from 'react-router-dom'
import { LogIn, Monitor } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { homePathFor, useAuth } from '@/stores/auth'
import { Logo, LogoMark } from './Logo'
import { ThemeToggle } from './ThemeToggle'

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/departments', label: 'Departments' },
  { to: '/doctors', label: 'Find a doctor' },
  { to: '/display', label: 'Live queues' },
]

export function PublicShell() {
  const user = useAuth((state) => state.user)

  return (
    <div className="flex min-h-dvh flex-col bg-plane">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo to="/" className="shrink-0" />

          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-accent-soft text-accent-soft-ink'
                      : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <Link to={homePathFor(user)}>
                <Button size="sm">Go to dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:block">
                  <Button variant="ghost" size="sm" icon={<LogIn className="size-4" />}>
                    Sign in
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">Register</Button>
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Mobile nav row: the links matter too much to hide behind a drawer here. */}
        <nav className="flex gap-1 overflow-x-auto border-t border-line px-4 py-2 md:hidden">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors',
                  isActive ? 'bg-accent-soft text-accent-soft-ink' : 'text-ink-2',
                )
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <p className="flex items-center gap-2 text-xs text-ink-3">
            <LogoMark className="size-5" />
            Aarogya — hospital appointments and live queue management.
          </p>
          <Link
            to="/display"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
          >
            <Monitor className="size-3.5" />
            Open a waiting-room display
          </Link>
        </div>
      </footer>
    </div>
  )
}
