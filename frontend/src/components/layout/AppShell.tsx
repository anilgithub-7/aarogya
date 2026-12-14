import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Bell,
  Building2,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  DoorOpen,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Monitor,
  ScrollText,
  Settings,
  Stethoscope,
  Ticket,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { Avatar, Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useAuth } from '@/stores/auth'
import { useUI } from '@/stores/ui'
import type { Role } from '@/types/api'
import { NotificationBell } from './NotificationBell'
import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  roles: Role[]
  end?: boolean
}

interface NavSection {
  heading: string
  items: NavItem[]
}

const ALL: Role[] = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'NURSE', 'PATIENT']
const STAFF: Role[] = ['ADMIN', 'RECEPTIONIST', 'NURSE']

const sections: NavSection[] = [
  {
    heading: 'Me',
    items: [
      { to: '/patient', label: 'Dashboard', icon: <LayoutDashboard className="size-[1.05rem]" />, roles: ['PATIENT'], end: true },
      { to: '/patient/queue', label: 'My queue', icon: <Ticket className="size-[1.05rem]" />, roles: ['PATIENT'] },
      { to: '/book', label: 'Book appointment', icon: <CalendarPlus className="size-[1.05rem]" />, roles: ['PATIENT'] },
      { to: '/patient/appointments', label: 'My appointments', icon: <CalendarDays className="size-[1.05rem]" />, roles: ['PATIENT'] },
    ],
  },
  {
    heading: 'Clinic',
    items: [
      { to: '/doctor', label: 'Consultation console', icon: <Stethoscope className="size-[1.05rem]" />, roles: ['DOCTOR'], end: true },
      { to: '/doctor/appointments', label: 'My appointments', icon: <CalendarDays className="size-[1.05rem]" />, roles: ['DOCTOR'] },
      { to: '/doctor/schedule', label: 'My schedule', icon: <ClipboardList className="size-[1.05rem]" />, roles: ['DOCTOR'] },
    ],
  },
  {
    heading: 'Front desk',
    items: [
      { to: '/desk', label: 'Check-in desk', icon: <DoorOpen className="size-[1.05rem]" />, roles: STAFF, end: true },
      { to: '/desk/walk-in', label: 'Walk-in', icon: <UserPlus className="size-[1.05rem]" />, roles: STAFF },
      { to: '/desk/queues', label: 'Queue manager', icon: <ListOrdered className="size-[1.05rem]" />, roles: STAFF },
      { to: '/desk/patients', label: 'Patients', icon: <Users className="size-[1.05rem]" />, roles: STAFF },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { to: '/admin', label: 'Overview', icon: <Activity className="size-[1.05rem]" />, roles: ['ADMIN'], end: true },
      { to: '/admin/departments', label: 'Departments', icon: <Building2 className="size-[1.05rem]" />, roles: ['ADMIN'] },
      { to: '/admin/doctors', label: 'Doctors', icon: <Stethoscope className="size-[1.05rem]" />, roles: ['ADMIN'] },
      { to: '/admin/staff', label: 'Staff', icon: <UserCog className="size-[1.05rem]" />, roles: ['ADMIN'] },
      { to: '/admin/users', label: 'Accounts', icon: <Users className="size-[1.05rem]" />, roles: ['ADMIN'] },
      { to: '/admin/audit', label: 'Audit log', icon: <ScrollText className="size-[1.05rem]" />, roles: ['ADMIN'] },
    ],
  },
  {
    heading: 'General',
    items: [
      { to: '/notifications', label: 'Notifications', icon: <Bell className="size-[1.05rem]" />, roles: ALL },
      { to: '/display', label: 'Display board', icon: <Monitor className="size-[1.05rem]" />, roles: ALL },
      { to: '/settings', label: 'Settings', icon: <Settings className="size-[1.05rem]" />, roles: ALL },
    ],
  },
]

export function AppShell() {
  const { user, signOut } = useAuth()
  const sidebarOpen = useUI((state) => state.sidebarOpen)
  const setSidebarOpen = useUI((state) => state.setSidebarOpen)
  const location = useLocation()
  const navigate = useNavigate()

  // Close the mobile drawer on navigation, or it covers the page just opened.
  useEffect(() => setSidebarOpen(false), [location.pathname, setSidebarOpen])

  const role = user?.role
  /*
   * Filter on role alone. `is_superuser` is a Django-admin flag, not a product
   * role, and letting it widen the menu put links in front of an administrator
   * that the router then refuses — "My queue" went to the 404 page, because
   * /patient is gated on PATIENT. The menu and the route table have to agree,
   * and the route table is the one the server's permissions match.
   */
  const visible = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => role && item.roles.includes(role)),
    }))
    .filter((section) => section.items.length > 0)

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-dvh bg-plane">
      {/* Mobile scrim */}
      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-[rgb(12_11_22/0.55)] backdrop-blur-sm lg:hidden"
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[17rem] flex-col border-r border-line',
          'bg-surface bg-[radial-gradient(120%_40%_at_0%_0%,var(--accent-soft),transparent_70%)]',
          'transition-transform duration-200 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between gap-2 border-b border-line px-4">
          <Logo to="/" tagline />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
            className="grid size-8 place-items-center rounded-md text-ink-3 hover:bg-surface-3 lg:hidden"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {visible.map((section) => (
            <div key={section.heading}>
              <p className="px-3 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.08em] text-ink-3 uppercase">
                {section.heading}
              </p>
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-[0.875rem] font-medium transition-colors',
                          isActive
                            ? 'bg-accent-soft text-accent-soft-ink'
                            : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                        )
                      }
                    >
                      {item.icon}
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-2.5">
            <Avatar name={user?.full_name} src={user?.avatar} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.8125rem] font-semibold text-ink">
                {user?.full_name}
              </p>
              <p className="truncate text-[0.6875rem] text-ink-3">{user?.role_display}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="grid size-8 shrink-0 place-items-center rounded-md text-ink-3 transition-colors hover:bg-critical-soft hover:text-critical-ink"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[17rem]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/70 px-4 backdrop-blur-xl sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open menu"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="size-5" />
          </Button>

          <div className="min-w-0 flex-1" />

          <div className="flex items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

/** Page heading used by every screen inside the shell. */
export function PageHeader({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[1.4rem] font-bold tracking-tight text-ink sm:text-2xl">{title}</h1>
          {subtitle ? (
            <p className="mt-1 text-sm leading-relaxed text-ink-3">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  )
}
