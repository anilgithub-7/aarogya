import { cn } from '@/lib/utils'

export interface TabItem<T extends string = string> {
  value: T
  label: string
  count?: number
  icon?: React.ReactNode
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'flex gap-1 overflow-x-auto rounded-md bg-surface-inset p-1',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors',
              active
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-3 hover:bg-surface-2 hover:text-ink-2',
            )}
          >
            {item.icon}
            {item.label}
            {item.count !== undefined ? (
              <span
                className={cn(
                  'tabular rounded-full px-1.5 py-px text-[0.6875rem] font-semibold',
                  active ? 'bg-accent-soft text-accent-soft-ink' : 'bg-surface-3 text-ink-3',
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
