import { Clock, DoorClosed, RefreshCw, Stethoscope, User } from 'lucide-react'
import { Avatar } from '@/components/ui'
import { cn, formatMinutes, formatTime } from '@/lib/utils'
import type { QueueEntry } from '@/types/api'
import { PriorityBadge, QueueStatusBadge } from './StatusBadge'

/**
 * One patient in a queue, as staff see them.
 *
 * The token code is the largest thing on the card and set in tabular figures:
 * it is what gets read aloud, and digits that shift width as the number changes
 * make a board look broken.
 */
export function TokenCard({
  entry,
  actions,
  emphasis = 'normal',
  className,
}: {
  entry: QueueEntry
  actions?: React.ReactNode
  emphasis?: 'normal' | 'current' | 'calling'
  className?: string
}) {
  /*
   * Emphasis is carried by a bar down the left edge as well as by the border: a
   * ring alone is easy to miss in a long list, and a real element rather than a
   * `::before` keeps the bar visible in forced-colours mode.
   */
  const borders = {
    normal: 'border-line',
    current: 'border-accent/60 ring-1 ring-accent/25',
    calling: 'border-info/60 ring-1 ring-info/25',
  }
  const bars = {
    normal: '',
    current: 'bg-accent',
    calling: 'bg-info',
  }

  return (
    <div
      className={cn(
        'card rise relative flex flex-col gap-3 overflow-hidden p-4',
        'transition-shadow hover:shadow-[var(--shadow-float)]',
        borders[emphasis],
        className,
      )}
    >
      {emphasis !== 'normal' ? (
        <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-1', bars[emphasis])} />
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={entry.patient.full_name} src={entry.patient.avatar} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{entry.patient.full_name}</p>
            <p className="tabular truncate text-xs text-ink-3">
              {entry.patient_mrn ?? '—'} · slot {formatTime(entry.scheduled_start)}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="tabular text-xl leading-none font-bold tracking-tight text-ink">
            {entry.token_code}
          </p>
          <p className="mt-1 text-[0.6875rem] text-ink-3">
            issued {formatTime(entry.issued_at.slice(11, 16))}
          </p>
        </div>
      </div>

      {entry.appointment_reason ? (
        <p className="line-clamp-2 rounded-sm bg-surface-2 px-3 py-2 text-[0.8125rem] leading-snug text-ink-2">
          {entry.appointment_reason}
        </p>
      ) : null}

      {/* Allergies are surfaced on the card, not buried in a profile tab:
          the doctor must not have to go looking for them. */}
      {entry.patient_allergies ? (
        <p className="rounded-sm bg-critical-soft px-3 py-2 text-[0.8125rem] font-medium text-critical-ink">
          Allergies: {entry.patient_allergies}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <QueueStatusBadge status={entry.status} />
        <PriorityBadge priority={entry.priority} />
        {entry.position !== null && entry.status === 'WAITING' ? (
          <span className="tabular inline-flex items-center gap-1 text-xs text-ink-3">
            <Clock className="size-3" />
            #{entry.position} · {formatMinutes(entry.estimated_wait)}
          </span>
        ) : null}
        {entry.recall_count > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs text-serious-ink">
            <RefreshCw className="size-3" />
            called {entry.recall_count + 1}×
          </span>
        ) : null}
        {entry.room_name ? (
          <span className="inline-flex items-center gap-1 text-xs text-ink-3">
            <DoorClosed className="size-3" />
            {entry.room_name}
          </span>
        ) : null}
      </div>

      {actions ? <div className="flex flex-wrap gap-2 border-t border-line pt-3">{actions}</div> : null}
    </div>
  )
}

/**
 * A row on the public waiting-room board.
 *
 * Shows a token, a shortened name and a room — that is all the API sends for a
 * screen anyone in the room can read.
 */
export function BoardToken({
  token,
  name,
  room,
  doctor,
  tone = 'waiting',
  size = 'md',
}: {
  token: string
  name?: string
  room?: string | null
  doctor?: string
  tone?: 'serving' | 'calling' | 'waiting'
  size?: 'md' | 'lg'
}) {
  /*
   * The token being served is the loudest thing on the screen, on purpose: a
   * person glancing up from across a waiting room has to find it in one look.
   * It gets the brand gradient and a slow breath. The one being called gets a
   * tint and a faster pulse, because it is asking somebody to stand up. Everyone
   * else is quiet.
   */
  const tones = {
    serving: 'brand-gradient text-white border-transparent',
    calling: 'bg-info-soft text-info-ink border-info/50',
    waiting: 'bg-surface-2 text-ink-2 border-line',
  }
  return (
    <div
      className={cn(
        'relative isolate flex items-center justify-between gap-4 overflow-hidden rounded-lg border px-5',
        tones[tone],
        size === 'lg' ? 'py-6 lg:py-10' : 'py-3.5',
        tone === 'serving' && size === 'lg' && 'breathe',
        tone === 'calling' && 'animate-pulse motion-reduce:animate-none',
      )}
    >
      {tone === 'serving' ? <div aria-hidden="true" className="grain absolute inset-0" /> : null}
      <div className="relative min-w-0">
        <p
          className={cn(
            'tabular leading-none font-bold tracking-tight',
            size === 'lg' ? 'text-5xl lg:text-7xl' : 'text-2xl',
          )}
        >
          {token}
        </p>
        {name ? (
          <p
            className={cn(
              'mt-2 truncate font-medium',
              size === 'lg' ? 'text-lg lg:text-2xl' : 'text-sm',
            )}
          >
            {name}
          </p>
        ) : null}
      </div>
      <div className="relative flex shrink-0 flex-col items-end gap-1">
        {room ? (
          <p
            className={cn(
              'flex items-center gap-1.5 font-semibold',
              size === 'lg' ? 'text-2xl lg:text-3xl' : 'text-sm',
            )}
          >
            <DoorClosed className={size === 'lg' ? 'size-5 lg:size-6' : 'size-3.5'} />
            {room}
          </p>
        ) : null}
        {doctor ? (
          <p
            className={cn(
              'flex items-center gap-1.5 opacity-80',
              size === 'lg' ? 'text-base lg:text-lg' : 'text-xs',
            )}
          >
            <Stethoscope className={size === 'lg' ? 'size-4 lg:size-5' : 'size-3'} />
            {doctor}
          </p>
        ) : null}
      </div>
    </div>
  )
}

/** The patient's own token, as they see it on their phone. */
export function MyTokenCard({
  token,
  position,
  peopleAhead,
  wait,
  doctor,
  room,
  status,
}: {
  token: string
  position: number | null
  peopleAhead: number | null
  wait: number | null
  doctor: string
  room?: string | null
  status: QueueEntry['status']
}) {
  const isTurn = status === 'CALLED' || status === 'IN_CONSULTATION'
  return (
    <div
      className={cn(
        'card overflow-hidden',
        isTurn && 'border-accent/60 shadow-[var(--shadow-accent)] ring-2 ring-accent/25',
      )}
    >
      {/* When it is the patient's turn the card stops being a quiet status
          panel and becomes the brand gradient: this is the one moment the
          screen has to catch an eye that is not looking at it. */}
      <div
        className={cn(
          'relative isolate px-6 py-7 text-center',
          isTurn ? 'brand-gradient text-white' : 'bg-surface-2',
        )}
      >
        {isTurn ? <div aria-hidden="true" className="grain absolute inset-0" /> : null}
        <p
          className={cn(
            'relative text-[0.75rem] font-semibold tracking-[0.12em] uppercase',
            isTurn ? 'text-white/80' : 'text-ink-3',
          )}
        >
          Your token
        </p>
        <p
          className={cn(
            'tabular relative mt-1.5 text-5xl leading-none font-bold tracking-tight',
            isTurn ? 'text-white' : 'text-ink',
          )}
        >
          {token}
        </p>
        <div className="relative mt-3 flex justify-center">
          <QueueStatusBadge status={status} />
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-[var(--line)] border-t border-line">
        <div className="px-4 py-4 text-center">
          <p className="text-[0.75rem] font-medium text-ink-3">
            {status === 'IN_CONSULTATION' ? 'Being seen' : 'Your place'}
          </p>
          <p className="tabular mt-1 text-2xl leading-none font-bold text-ink">
            {status === 'IN_CONSULTATION' ? 'Now' : position !== null ? `#${position}` : '—'}
          </p>
          {peopleAhead !== null && status === 'WAITING' ? (
            <p className="mt-1 text-xs text-ink-3">
              {peopleAhead === 0
                ? 'You are next'
                : `${peopleAhead} ${peopleAhead === 1 ? 'person' : 'people'} ahead`}
            </p>
          ) : null}
        </div>
        <div className="px-4 py-4 text-center">
          <p className="text-[0.75rem] font-medium text-ink-3">Estimated wait</p>
          <p className="tabular mt-1 text-2xl leading-none font-bold text-ink">
            {status === 'WAITING' ? formatMinutes(wait) : '—'}
          </p>
          <p className="mt-1 text-xs text-ink-3">from recent pace</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line bg-surface-2 px-5 py-3 text-[0.8125rem] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <User className="size-3.5 text-ink-3" />
          {doctor}
        </span>
        {room ? (
          <span className="inline-flex items-center gap-1.5">
            <DoorClosed className="size-3.5 text-ink-3" />
            {room}
          </span>
        ) : null}
      </div>
    </div>
  )
}
