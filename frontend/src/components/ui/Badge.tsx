import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'accent' | 'good' | 'warning' | 'serious' | 'critical' | 'info'

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-ink-2 border-line',
  accent: 'bg-accent-soft text-accent-soft-ink border-transparent',
  good: 'bg-good-soft text-good-ink border-transparent',
  warning: 'bg-warning-soft text-warning-ink border-transparent',
  serious: 'bg-serious-soft text-serious-ink border-transparent',
  critical: 'bg-critical-soft text-critical-ink border-transparent',
  info: 'bg-info-soft text-info-ink border-transparent',
}

export function Badge({
  tone = 'neutral',
  icon,
  className,
  children,
}: {
  tone?: Tone
  icon?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5',
        'text-[0.75rem] font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {/* Status never travels as colour alone: an icon and the label come with it. */}
      {icon}
      {children}
    </span>
  )
}
