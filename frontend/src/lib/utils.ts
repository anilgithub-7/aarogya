import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import {
  format,
  formatDistanceToNowStrict,
  isToday,
  isTomorrow,
  isYesterday,
  parseISO,
} from 'date-fns'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** "14:30" or "14:30:00" -> "2:30 pm". Times arrive from the API as wall clock. */
export function formatTime(value?: string | null): string {
  if (!value) return '—'
  const [h, m] = value.split(':')
  const hour = Number(h)
  const suffix = hour >= 12 ? 'pm' : 'am'
  const twelve = hour % 12 === 0 ? 12 : hour % 12
  return `${twelve}:${m} ${suffix}`
}

export function formatDate(value?: string | null, pattern = 'd MMM yyyy'): string {
  if (!value) return '—'
  try {
    return format(parseISO(value), pattern)
  } catch {
    return value
  }
}

/** "Today", "Tomorrow", or a date — how a person would say it. */
export function friendlyDate(value?: string | null): string {
  if (!value) return '—'
  try {
    const date = parseISO(value)
    if (isToday(date)) return 'Today'
    if (isTomorrow(date)) return 'Tomorrow'
    if (isYesterday(date)) return 'Yesterday'
    return format(date, 'EEE d MMM')
  } catch {
    return value
  }
}

export function fromNow(value?: string | null): string {
  if (!value) return '—'
  try {
    return formatDistanceToNowStrict(parseISO(value), { addSuffix: true })
  } catch {
    return value
  }
}

/**
 * Durations for a waiting room: "12 min", "1h 20m".
 * Never "0 minutes" — that reads as a broken clock, so it becomes "any moment".
 */
export function formatMinutes(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return '—'
  if (minutes <= 0) return 'any moment'
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

/**
 * Time already spent, as opposed to time still to come.
 *
 * `formatMinutes` is a forecast and says "any moment" at zero, which is a
 * promise about the future. Said of the past it is nonsense, so elapsed
 * durations get their own wording.
 */
export function formatDuration(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return '—'
  if (minutes < 1) return 'less than a minute'
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

export function formatMoney(value?: string | number | null): string {
  if (value === null || value === undefined || value === '') return '—'
  const amount = typeof value === 'string' ? Number(value) : value
  if (Number.isNaN(amount)) return '—'
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatNumber(value?: number | null): string {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat().format(value)
}

export function initialsOf(name?: string | null): string {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

export function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISO(iso)
  date.setDate(date.getDate() + days)
  return format(date, 'yyyy-MM-dd')
}

/** Read a CSS custom property — chart colours live in the stylesheet, not in TS. */
export function cssVar(name: string, fallback = '#888'): string {
  if (typeof window === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name)
  return value.trim() || fallback
}
