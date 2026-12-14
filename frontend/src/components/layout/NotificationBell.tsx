import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import {
  useMarkAllRead,
  useMarkRead,
  useNotifications,
  useUnreadCount,
} from '@/features/notifications/hooks'
import { EmptyState, SkeletonRows } from '@/components/ui'
import { cn, fromNow } from '@/lib/utils'

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const { data: unread = 0 } = useUnreadCount()
  const { data, isLoading } = useNotifications(open ? { page: 1 } : undefined)
  const markRead = useMarkRead()
  const markAllRead = useMarkAllRead()

  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const items = data?.results ?? []

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        className="relative grid size-9 place-items-center rounded-md text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink"
      >
        <Bell className="size-[1.1rem]" />
        {unread > 0 ? (
          <span className="tabular absolute -top-0.5 -right-0.5 grid min-w-[1.1rem] place-items-center rounded-full bg-critical px-1 text-[0.625rem] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="rise absolute right-0 z-50 mt-2 w-[22rem] overflow-hidden rounded-lg border border-line bg-surface shadow-[var(--shadow-float)]">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h3 className="text-sm font-semibold text-ink">Notifications</h3>
            {unread > 0 ? (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
              >
                <CheckCheck className="size-3.5" />
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-[26rem] overflow-y-auto">
            {isLoading ? (
              <SkeletonRows rows={3} className="p-4" />
            ) : items.length === 0 ? (
              <EmptyState
                icon={<Bell className="size-5" />}
                title="Nothing yet"
                description="Booking confirmations and queue alerts will appear here."
                className="py-10"
              />
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {items.map((item) => {
                  const body = (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={cn(
                            'text-[0.8125rem] leading-snug',
                            item.is_read ? 'font-medium text-ink-2' : 'font-semibold text-ink',
                          )}
                        >
                          {item.title}
                        </p>
                        {!item.is_read ? (
                          <span className="mt-1 size-2 shrink-0 rounded-full bg-accent" />
                        ) : null}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-snug text-ink-3">
                        {item.body}
                      </p>
                      <p className="mt-1.5 text-[0.6875rem] text-ink-3">
                        {fromNow(item.created_at)}
                      </p>
                    </>
                  )
                  return (
                    <li key={item.id}>
                      {item.action_url ? (
                        <Link
                          to={item.action_url}
                          onClick={() => {
                            if (!item.is_read) markRead.mutate(item.id)
                            setOpen(false)
                          }}
                          className="block px-4 py-3 transition-colors hover:bg-surface-2"
                        >
                          {body}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => !item.is_read && markRead.mutate(item.id)}
                          className="block w-full px-4 py-3 text-left transition-colors hover:bg-surface-2"
                        >
                          {body}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-line bg-surface-2 px-4 py-2.5 text-center text-xs font-medium text-accent hover:underline"
          >
            See all notifications
          </Link>
        </div>
      ) : null}
    </div>
  )
}
