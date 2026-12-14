import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  BellOff,
  CalendarCheck,
  CalendarX,
  CheckCheck,
  Mail,
  Megaphone,
  MessageSquare,
  Smartphone,
  Ticket,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Pagination,
  SkeletonRows,
  Tabs,
  type TabItem,
} from '@/components/ui'
import {
  useMarkAllRead,
  useMarkRead,
  useNotifications,
} from '@/features/notifications/hooks'
import { errorMessage } from '@/lib/api'
import { cn, formatDate, fromNow } from '@/lib/utils'
import type { AppNotification, NotificationKind } from '@/types/api'

type Filter = 'all' | 'unread'

const icons: Record<NotificationKind, React.ReactNode> = {
  WELCOME: <Bell className="size-4" />,
  APPOINTMENT_BOOKED: <CalendarCheck className="size-4" />,
  APPOINTMENT_CONFIRMED: <CalendarCheck className="size-4" />,
  APPOINTMENT_REMINDER: <Bell className="size-4" />,
  APPOINTMENT_CANCELLED: <CalendarX className="size-4" />,
  APPOINTMENT_RESCHEDULED: <CalendarCheck className="size-4" />,
  TOKEN_ISSUED: <Ticket className="size-4" />,
  NEAR_TURN: <Megaphone className="size-4" />,
  TOKEN_CALLED: <Megaphone className="size-4" />,
  SYSTEM: <Bell className="size-4" />,
}

const channelIcons = {
  IN_APP: <MessageSquare className="size-3" />,
  EMAIL: <Mail className="size-3" />,
  SMS: <Smartphone className="size-3" />,
}

export function NotificationsPage() {
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(1)

  const { data, isLoading, error, refetch } = useNotifications({
    unread: filter === 'unread' ? true : undefined,
    page,
  })
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()

  const tabs: TabItem<Filter>[] = [
    { value: 'all', label: 'Everything' },
    { value: 'unread', label: 'Unread' },
  ]

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Every message the hospital has sent you, on any channel."
        actions={
          <Button
            variant="outline"
            icon={<CheckCheck className="size-4" />}
            loading={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            Mark all read
          </Button>
        }
      />

      <div className="mb-5">
        <Tabs
          items={tabs}
          value={filter}
          onChange={(value) => {
            setFilter(value)
            setPage(1)
          }}
        />
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
      ) : (data?.results.length ?? 0) === 0 ? (
        <EmptyState
          icon={<BellOff className="size-6" />}
          title={filter === 'unread' ? 'Nothing unread' : 'No notifications yet'}
          description="Bookings, confirmations, reminders and queue calls all land here."
        />
      ) : (
        <div className="space-y-2">
          {data?.results.map((item) => (
            <Row key={item.id} item={item} onRead={() => markRead.mutate(item.id)} />
          ))}
          {data && data.pages > 1 ? (
            <Pagination
              page={data.page}
              pages={data.pages}
              count={data.count}
              pageSize={data.page_size}
              onChange={setPage}
            />
          ) : null}
        </div>
      )}

      <p className="mt-6 text-xs text-ink-3">
        Choose which of these reach you by email or SMS in{' '}
        <Link to="/settings" className="font-medium text-accent hover:underline">
          settings
        </Link>
        .
      </p>
    </>
  )
}

function Row({ item, onRead }: { item: AppNotification; onRead: () => void }) {
  const body = (
    <>
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-md',
          item.is_read ? 'bg-surface-3 text-ink-3' : 'bg-accent-soft text-accent-soft-ink',
        )}
      >
        {icons[item.kind] ?? <Bell className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn('text-sm', item.is_read ? 'text-ink-2' : 'font-semibold text-ink')}>
            {item.title}
          </span>
          {!item.is_read ? <span className="size-1.5 rounded-full bg-accent" /> : null}
          <Badge tone="neutral" icon={channelIcons[item.channel]}>
            {item.channel === 'IN_APP' ? 'In app' : item.channel === 'EMAIL' ? 'Email' : 'SMS'}
          </Badge>
          {item.status === 'FAILED' ? <Badge tone="critical">Delivery failed</Badge> : null}
        </span>
        <span className="mt-1 block text-[0.8125rem] leading-relaxed text-ink-3">{item.body}</span>
        <span className="mt-1.5 block text-[0.6875rem] text-ink-3" title={formatDate(item.created_at, 'd MMM yyyy, HH:mm')}>
          {fromNow(item.created_at)}
        </span>
      </span>
    </>
  )

  const shared = cn(
    'flex w-full items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors',
    item.is_read
      ? 'border-line bg-surface hover:bg-surface-2'
      : 'border-accent/35 bg-accent-soft/35 hover:bg-accent-soft/60',
  )

  // An actionable notification goes where it points; the rest just mark read.
  if (item.action_url) {
    return (
      <Link to={item.action_url} className={shared} onClick={() => !item.is_read && onRead()}>
        {body}
      </Link>
    )
  }

  return (
    <button type="button" className={shared} onClick={() => !item.is_read && onRead()}>
      {body}
    </button>
  )
}
