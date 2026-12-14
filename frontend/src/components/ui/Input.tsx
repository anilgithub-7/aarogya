import { forwardRef, useId } from 'react'
import { cn } from '@/lib/utils'

const fieldBase =
  'w-full rounded-md border bg-surface px-3 text-sm text-ink placeholder:text-ink-3 ' +
  'transition-shadow outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 ' +
  'disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-3'

function Shell({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  id: string
  label?: string
  hint?: string
  error?: string
  required?: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <label htmlFor={id} className="block text-[0.8125rem] font-medium text-ink-2">
          {label}
          {required ? <span className="ml-0.5 text-critical">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-critical-ink">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-ink-3">{hint}</p>
      ) : null}
    </div>
  )
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  hint?: string
  error?: string
  leading?: React.ReactNode
  wrapperClassName?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, leading, className, wrapperClassName, id, required, ...props },
  ref,
) {
  const generated = useId()
  const fieldId = id ?? generated
  return (
    <Shell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative">
        {leading ? (
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3">
            {leading}
          </span>
        ) : null}
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className={cn(
            fieldBase,
            'h-10',
            leading && 'pl-9',
            error ? 'border-critical' : 'border-line-strong',
            className,
          )}
          {...props}
        />
      </div>
    </Shell>
  )
})

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  hint?: string
  error?: string
  wrapperClassName?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, className, wrapperClassName, id, required, children, ...props },
  ref,
) {
  const generated = useId()
  const fieldId = id ?? generated
  return (
    <Shell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <select
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        className={cn(
          fieldBase,
          'h-10 appearance-none bg-no-repeat pr-9',
          error ? 'border-critical' : 'border-line-strong',
          className,
        )}
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%237b8b9c' stroke-width='2.5' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
          backgroundPosition: 'right 0.65rem center',
        }}
        {...props}
      >
        {children}
      </select>
    </Shell>
  )
})

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: string
  error?: string
  wrapperClassName?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, wrapperClassName, id, required, ...props },
  ref,
) {
  const generated = useId()
  const fieldId = id ?? generated
  return (
    <Shell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <textarea
        ref={ref}
        id={fieldId}
        rows={props.rows ?? 3}
        aria-invalid={error ? true : undefined}
        className={cn(
          fieldBase,
          'resize-y py-2.5 leading-relaxed',
          error ? 'border-critical' : 'border-line-strong',
          className,
        )}
        {...props}
      />
    </Shell>
  )
})

export function Checkbox({
  label,
  description,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: React.ReactNode
  description?: React.ReactNode
}) {
  const generated = useId()
  const fieldId = props.id ?? generated
  return (
    <label
      htmlFor={fieldId}
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-md p-1 transition-colors hover:bg-surface-2',
        className,
      )}
    >
      <input
        id={fieldId}
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
        {...props}
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs leading-snug text-ink-3">{description}</span>
        ) : null}
      </span>
    </label>
  )
}
