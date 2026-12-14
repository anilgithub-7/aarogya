import { cn } from '@/lib/utils'

export function Table({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)}>{children}</table>
    </div>
  )
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-surface-2">
      <tr className="border-b border-line text-left">{children}</tr>
    </thead>
  )
}

export function TH({
  children,
  className,
  numeric,
}: {
  children?: React.ReactNode
  className?: string
  numeric?: boolean
}) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-2.5 text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase',
        numeric && 'text-right',
        className,
      )}
    >
      {children}
    </th>
  )
}

export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-[var(--line)]">{children}</tbody>
}

export function TR({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <tr
      onClick={onClick}
      className={cn(
        'transition-colors',
        onClick && 'cursor-pointer hover:bg-surface-2',
        className,
      )}
    >
      {children}
    </tr>
  )
}

export function TD({
  children,
  className,
  numeric,
}: {
  children?: React.ReactNode
  className?: string
  numeric?: boolean
}) {
  return (
    <td
      className={cn(
        'px-4 py-3 align-middle text-ink-2',
        // Numbers in a column must line up, so they get tabular figures.
        numeric && 'tabular text-right',
        className,
      )}
    >
      {children}
    </td>
  )
}
