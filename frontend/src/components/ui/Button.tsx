import { forwardRef } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'success'
type Size = 'sm' | 'md' | 'lg' | 'icon'

const variants: Record<Variant, string> = {
  // The primary button carries a tinted shadow rather than a neutral one, so a
  // page's single most important action is distinguishable at a glance even in
  // a thumbnail.
  primary:
    'bg-accent text-accent-ink hover:bg-accent-hover shadow-[var(--shadow-accent)] active:translate-y-px',
  secondary:
    'bg-surface-3 text-ink hover:bg-line border border-line',
  outline:
    'border border-line-strong bg-surface text-ink hover:bg-surface-2 hover:border-accent',
  ghost: 'text-ink-2 hover:bg-surface-3 hover:text-ink',
  danger: 'bg-critical text-white hover:brightness-95 shadow-sm',
  success: 'bg-good text-white hover:brightness-95 shadow-sm',
}

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[0.8125rem] gap-1.5 rounded-sm',
  md: 'h-10 px-4 text-sm gap-2 rounded-md',
  lg: 'h-12 px-6 text-[0.9375rem] gap-2.5 rounded-md',
  icon: 'h-9 w-9 rounded-md',
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: React.ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading, icon, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      // `disabled` during a mutation is what stops a double-submit issuing two
      // tokens; it is not merely cosmetic.
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium whitespace-nowrap',
        'transition-[background-color,color,box-shadow,transform] duration-150',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})
