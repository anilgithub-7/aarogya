import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react'
import { Button } from './Button'
import { cn } from '@/lib/utils'

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-ink-3', className)} aria-hidden />
}

export function LoadingBlock({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div
      role="status"
      className={cn('flex flex-col items-center justify-center gap-3 py-14 text-ink-3', className)}
    >
      <Spinner />
      <p className="text-sm">{label}</p>
    </div>
  )
}

/** Shimmer placeholders. Shaped like the content so the layout does not jump. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('shimmer rounded-md', className)} aria-hidden />
}

export function SkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('space-y-3', className)} aria-hidden>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-14 text-center', className)}>
      <div className="grid size-12 place-items-center rounded-full bg-surface-3 text-ink-3">
        {icon ?? <Inbox className="size-5" />}
      </div>
      <h4 className="mt-4 text-[0.9375rem] font-semibold text-ink">{title}</h4>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-3">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

/**
 * Error state with a retry. Shows the server's own sentence — the API writes
 * messages meant for people ("That slot has just been taken"), and replacing
 * them with "An error occurred" throws away the useful part.
 */
export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message?: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <div className="grid size-12 place-items-center rounded-full bg-critical-soft text-critical-ink">
        <AlertCircle className="size-5" />
      </div>
      <h4 className="mt-4 text-[0.9375rem] font-semibold text-ink">Could not load this</h4>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-3">
        {message ?? 'Something went wrong on the way to the server.'}
      </p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-5" icon={<RefreshCw className="size-4" />} onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'warning' | 'critical' | 'good'
  title?: string
  children?: React.ReactNode
  className?: string
}) {
  const tones = {
    info: 'bg-info-soft text-info-ink',
    warning: 'bg-warning-soft text-warning-ink',
    critical: 'bg-critical-soft text-critical-ink',
    good: 'bg-good-soft text-good-ink',
  }
  return (
    <div
      role={tone === 'critical' ? 'alert' : undefined}
      className={cn('flex gap-3 rounded-md px-4 py-3 text-sm', tones[tone], className)}
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5', 'leading-relaxed')}>{children}</div> : null}
      </div>
    </div>
  )
}
