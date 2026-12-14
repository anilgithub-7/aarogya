import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

/**
 * The brand mark.
 *
 * One component, so the tab icon, the sign-in page, both shells and the waiting
 * room board cannot drift apart. The gradient comes from `.brand-gradient`,
 * which is the same definition the favicon uses.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'brand-gradient grid shrink-0 place-items-center rounded-[0.6em] text-white',
        'shadow-[var(--shadow-accent)]',
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="size-[62%]" fill="none" aria-hidden="true">
        <path
          d="M9 23.5 16 8.5 23 23.5"
          stroke="currentColor"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.2 18.4h7.6"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity=".92"
        />
      </svg>
    </span>
  )
}

export function Logo({
  to = '/',
  size = 'md',
  tagline = false,
  className,
}: {
  to?: string | null
  size?: 'sm' | 'md' | 'lg'
  tagline?: boolean
  className?: string
}) {
  const mark = size === 'lg' ? 'size-11 text-xl' : size === 'sm' ? 'size-7' : 'size-9'
  const word = size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-sm' : 'text-base'

  const inner = (
    <>
      <LogoMark className={mark} />
      <span className="min-w-0 leading-tight">
        <span className={cn('block font-bold tracking-tight text-ink', word)}>
          Aarogya
        </span>
        {tagline ? (
          <span className="block text-[0.6875rem] font-medium tracking-wide text-ink-3">
            Appointments &amp; live queues
          </span>
        ) : null}
      </span>
    </>
  )

  if (!to) {
    return <span className={cn('flex items-center gap-2.5', className)}>{inner}</span>
  }

  return (
    <Link
      to={to}
      className={cn(
        'flex items-center gap-2.5 rounded-md transition-opacity hover:opacity-85',
        className,
      )}
    >
      {inner}
    </Link>
  )
}
