import { cn, initialsOf } from '@/lib/utils'

const sizes = {
  sm: 'size-8 text-[0.6875rem]',
  md: 'size-10 text-xs',
  lg: 'size-12 text-sm',
  xl: 'size-16 text-base',
}

export function Avatar({
  name,
  src,
  size = 'md',
  className,
  tone = 'accent',
}: {
  name?: string | null
  src?: string | null
  size?: keyof typeof sizes
  className?: string
  tone?: 'accent' | 'neutral'
}) {
  const label = initialsOf(name)
  return (
    <span
      className={cn(
        'relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-bold',
        'ring-1 ring-[var(--line)] select-none',
        tone === 'accent'
          ? 'bg-accent-soft text-accent-soft-ink'
          : 'bg-surface-3 text-ink-2',
        sizes[size],
        className,
      )}
      aria-hidden={!name}
      title={name ?? undefined}
    >
      {src ? (
        <img src={src} alt={name ?? ''} className="size-full object-cover" loading="lazy" />
      ) : (
        label
      )}
    </span>
  )
}
