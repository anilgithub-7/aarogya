import { useId, useState } from 'react'
import { BarChart3, Table2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface LegendItem {
  label: string
  color: string
  /** Shown instead of a filled swatch when the mark is a line. */
  kind?: 'fill' | 'line'
}

/**
 * The chrome every chart on the dashboard wears.
 *
 * It carries the table view, which is not an optional extra: a contrast warning
 * on any series obliges a readable alternative, and a screen reader needs the
 * numbers rather than the picture. One component means no chart can ship without
 * one.
 */
export function ChartFrame({
  title,
  subtitle,
  legend,
  note,
  table,
  height = 260,
  className,
  children,
  action,
}: {
  title: string
  subtitle?: string
  legend?: LegendItem[]
  note?: React.ReactNode
  table?: React.ReactNode
  height?: number
  className?: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const panelId = useId()

  return (
    <section
      className={cn('card flex flex-col overflow-hidden', className)}
      aria-labelledby={`${panelId}-title`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div className="min-w-0">
          <h3 id={`${panelId}-title`} className="text-sm font-semibold text-ink">
            {title}
          </h3>
          {subtitle ? <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p> : null}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {table ? (
            <div className="flex rounded-sm border border-line p-0.5" role="group" aria-label="View">
              <ViewButton
                active={view === 'chart'}
                onClick={() => setView('chart')}
                label="Chart"
                icon={<BarChart3 className="size-3.5" />}
              />
              <ViewButton
                active={view === 'table'}
                onClick={() => setView('table')}
                label="Table"
                icon={<Table2 className="size-3.5" />}
              />
            </div>
          ) : null}
        </div>
      </header>

      {legend && legend.length > 1 ? (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 pt-3">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5 text-xs text-ink-2">
              <span
                aria-hidden="true"
                className={cn(
                  'shrink-0 rounded-[2px]',
                  item.kind === 'line' ? 'h-0.5 w-4' : 'size-2.5',
                )}
                style={{ background: item.color }}
              />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex-1 px-2 py-3">
        {view === 'chart' ? (
          <div style={{ height }}>{children}</div>
        ) : (
          <div className="max-h-[22rem] overflow-auto px-3">{table}</div>
        )}
      </div>

      {note ? (
        <footer className="border-t border-line bg-surface-2 px-5 py-2.5 text-[0.6875rem] leading-relaxed text-ink-3">
          {note}
        </footer>
      ) : null}
    </section>
  )
}

function ViewButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean
  onClick: () => void
  label: string
  icon: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[0.6875rem] font-medium transition-colors',
        active ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink-2',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

/** Shared tooltip body — surfaces and inks from the design system, never series colour for text. */
export function ChartTooltip({
  active,
  label,
  rows,
}: {
  active?: boolean
  label?: React.ReactNode
  rows: { name: string; value: React.ReactNode; color: string }[]
}) {
  if (!active || rows.length === 0) return null
  return (
    <div className="pointer-events-none rounded-md border border-line-strong bg-surface px-3 py-2 shadow-lg">
      {label ? (
        <p className="mb-1.5 text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
          {label}
        </p>
      ) : null}
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.name} className="flex items-center gap-2 text-xs">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-[2px]"
              style={{ background: row.color }}
            />
            <span className="text-ink-2">{row.name}</span>
            <span className="tabular ml-auto font-semibold text-ink">{row.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
