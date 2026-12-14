import { useMemo } from 'react'
import { AlertCircle, CalendarOff, Clock } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { cn, formatTime } from '@/lib/utils'
import type { DayAvailability, Slot, SlotReason } from '@/types/api'

/**
 * Slot picker.
 *
 * Unavailable slots are shown greyed with a reason rather than hidden. A patient
 * who can see "10:00 — already booked" understands the clinic is busy; one shown
 * a sparse list assumes the system is broken. The reasons come straight from the
 * availability service, which is also what validates the booking — so nothing
 * offered here can be refused on submit.
 */

const reasonLabels: Record<SlotReason, string> = {
  past: 'Time has passed',
  booked: 'Already booked',
  time_off: 'Doctor unavailable',
  window_full: 'Session full',
  not_accepting: 'Not taking bookings',
  too_far_ahead: 'Too far ahead',
  no_schedule: 'No clinic',
}

function groupByPartOfDay(slots: Slot[]) {
  const groups: { label: string; slots: Slot[] }[] = [
    { label: 'Morning', slots: [] },
    { label: 'Afternoon', slots: [] },
    { label: 'Evening', slots: [] },
  ]
  for (const slot of slots) {
    const hour = Number(slot.start.slice(0, 2))
    if (hour < 12) groups[0].slots.push(slot)
    else if (hour < 17) groups[1].slots.push(slot)
    else groups[2].slots.push(slot)
  }
  return groups.filter((group) => group.slots.length > 0)
}

export function SlotPicker({
  availability,
  value,
  onChange,
  loading,
  error,
}: {
  availability?: DayAvailability
  value?: string | null
  onChange: (start: string) => void
  loading?: boolean
  error?: string
}) {
  const groups = useMemo(
    () => groupByPartOfDay(availability?.slots ?? []),
    [availability],
  )

  if (loading) {
    return (
      <div className="space-y-4">
        {[0, 1].map((group) => (
          <div key={group}>
            <Skeleton className="h-3 w-20" />
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-11" />
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-md bg-critical-soft px-4 py-3 text-sm text-critical-ink">
        <AlertCircle className="size-4 shrink-0" />
        {error}
      </div>
    )
  }

  if (!availability || !availability.is_working_day || availability.slots.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-line-strong px-6 py-10 text-center">
        <CalendarOff className="size-5 text-ink-3" />
        <p className="text-sm font-medium text-ink-2">No clinic on this day</p>
        <p className="max-w-xs text-xs leading-snug text-ink-3">
          {availability?.note ?? 'Pick another date to see available times.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 text-ink-3">
          <Clock className="size-3.5" />
          {availability.available_slots} of {availability.total_slots} free
        </span>
        {availability.note ? (
          <span className="text-warning-ink">{availability.note}</span>
        ) : null}
      </div>

      {groups.map((group) => (
        <div key={group.label}>
          <p className="text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase">
            {group.label}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {group.slots.map((slot) => {
              const selected = value === slot.start
              return (
                <button
                  key={slot.start}
                  type="button"
                  disabled={!slot.is_available}
                  onClick={() => onChange(slot.start)}
                  aria-pressed={selected}
                  title={
                    slot.is_available
                      ? `${formatTime(slot.start)} – ${formatTime(slot.end)}${slot.room_name ? ` · ${slot.room_name}` : ''}`
                      : (slot.reason ? reasonLabels[slot.reason] : 'Unavailable')
                  }
                  className={cn(
                    'tabular flex h-11 flex-col items-center justify-center rounded-md border text-[0.8125rem] font-medium transition-all',
                    slot.is_available
                      ? selected
                        ? 'border-accent bg-accent text-accent-ink shadow-sm'
                        : 'border-line-strong bg-surface text-ink hover:border-accent hover:bg-accent-soft hover:text-accent-soft-ink'
                      : 'cursor-not-allowed border-line bg-surface-inset text-ink-3 line-through decoration-1',
                  )}
                >
                  {formatTime(slot.start)}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[0.6875rem] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-xs border border-line-strong bg-surface" /> available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-xs bg-accent" /> selected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-xs bg-surface-inset ring-1 ring-[var(--line)]" /> taken or past
        </span>
      </p>
    </div>
  )
}
