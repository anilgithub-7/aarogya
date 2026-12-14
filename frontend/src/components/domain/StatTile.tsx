import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui'

/**
 * A single headline number. Not a one-bar chart — see the data-viz form
 * heuristic: one current value belongs in a tile.
 */
export function StatTile({
  label,
  value,
  unit,
  hint,
  icon,
  tone = 'neutral',
  loading,
  className,
}: {
  label: string
  value: React.ReactNode
  unit?: string
  hint?: React.ReactNode
  icon?: React.ReactNode
  tone?: 'neutral' | 'accent' | 'good' | 'warning' | 'critical' | 'info'
  loading?: boolean
  className?: string
}) {
  /*
   * The accent tile wears the brand gradient rather than a flat tint: on a
   * dashboard of six tiles it is the one the eye should land on first, and the
   * tint alone was not winning against the status colours beside it.
   */
  const tones = {
    neutral: 'bg-surface-3 text-ink-2',
    accent: 'brand-gradient text-white shadow-[var(--shadow-accent)]',
    good: 'bg-good-soft text-good-ink',
    warning: 'bg-warning-soft text-warning-ink',
    critical: 'bg-critical-soft text-critical-ink',
    info: 'bg-info-soft text-info-ink',
  }

  return (
    <div className={cn('card flex items-start gap-4 px-5 py-4', className)}>
      {icon ? (
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-md', tones[tone])}>
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-[0.8125rem] font-medium text-ink-3">{label}</p>
        {loading ? (
          <Skeleton className="mt-2 h-7 w-20" />
        ) : (
          <p className="mt-0.5 flex items-baseline gap-1.5">
            <span className="text-[1.75rem] leading-none font-bold tracking-tight text-ink">
              {value}
            </span>
            {unit ? <span className="text-[0.8125rem] font-medium text-ink-3">{unit}</span> : null}
          </p>
        )}
        {hint ? <p className="mt-1.5 text-xs leading-snug text-ink-3">{hint}</p> : null}
      </div>
    </div>
  )
}

/** The one number a screen leads with. */
export function HeroNumber({
  value,
  label,
  caption,
  tone = 'accent',
  className,
}: {
  value: React.ReactNode
  label: string
  caption?: React.ReactNode
  tone?: 'accent' | 'good' | 'warning' | 'critical'
  className?: string
}) {
  const colors = {
    accent: 'brand-text',
    good: 'text-good-ink',
    warning: 'text-warning-ink',
    critical: 'text-critical-ink',
  }
  return (
    <div className={cn('text-center', className)}>
      <p className="text-[0.8125rem] font-semibold tracking-wide text-ink-3 uppercase">{label}</p>
      <p className={cn('mt-1 text-6xl leading-none font-bold tracking-tight', colors[tone])}>
        {value}
      </p>
      {caption ? <p className="mt-2 text-sm text-ink-2">{caption}</p> : null}
    </div>
  )
}

/** A ratio against a limit: one track, one hue — not a two-slice pie. */
export function Meter({
  value,
  max,
  label,
  caption,
  className,
}: {
  value: number
  max: number
  label?: string
  caption?: React.ReactNode
  className?: string
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div className={className}>
      {label ? (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <span className="text-[0.8125rem] font-medium text-ink-2">{label}</span>
          <span className="tabular text-xs font-semibold text-ink-3">
            {value} / {max}
          </span>
        </div>
      ) : null}
      <div
        className="h-2 overflow-hidden rounded-full bg-surface-3"
        role="meter"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label}
      >
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${pct}%`, background: 'var(--seq-4)' }}
        />
      </div>
      {caption ? <p className="mt-1.5 text-xs text-ink-3">{caption}</p> : null}
    </div>
  )
}
