import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Lock, Mail } from 'lucide-react'
import { Alert, Button, Input } from '@/components/ui'
import { Logo, LogoMark } from '@/components/layout'
import { applyFieldErrors } from '@/lib/api'
import { homePathFor, useAuth } from '@/stores/auth'

const schema = z.object({
  email: z.string().min(1, 'Enter your email address').email('That does not look like an email'),
  password: z.string().min(1, 'Enter your password'),
})

type Values = z.infer<typeof schema>

/** Seeded accounts, shown only so the demo is usable without reading the README. */
const demoAccounts = [
  { label: 'Administrator', email: 'admin@aarogya.local' },
  { label: 'Doctor', email: 'aarav.sharma@aarogya.local' },
  { label: 'Reception', email: 'reception@aarogya.local' },
  { label: 'Patient', email: 'arjun.patel@example.com' },
]

export function LoginPage() {
  const signIn = useAuth((state) => state.signIn)
  const navigate = useNavigate()
  const location = useLocation()
  const [banner, setBanner] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) })

  async function onSubmit(values: Values) {
    setBanner(null)
    try {
      const user = await signIn(values.email, values.password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from ?? homePathFor(user), { replace: true })
    } catch (error) {
      setBanner(applyFieldErrors(error, setError))
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* Left: the pitch. Hidden on small screens where the form is the point. */}
      <div className="brand-gradient relative isolate hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex">
        <div aria-hidden="true" className="grain absolute inset-0" />
        <div
          aria-hidden="true"
          className="absolute -top-40 -right-32 size-[34rem] rounded-full bg-white/10 blur-3xl"
        />

        <Link to="/" className="relative inline-flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-md bg-white/15 backdrop-blur">
            <LogoMark className="size-10 bg-none shadow-none" />
          </span>
          <span className="text-lg font-bold tracking-tight">Aarogya</span>
        </Link>

        <div className="relative max-w-md">
          <h1 className="text-3xl leading-tight font-bold tracking-tight">
            Nobody should have to guess how long they are waiting.
          </h1>
          <p className="mt-4 leading-relaxed opacity-90">
            Book a slot, check in at the desk, and watch your place in the queue
            move in real time — with wait estimates based on how long
            consultations are actually taking today, not an average on a poster.
          </p>
          <ul className="mt-8 space-y-3 text-sm opacity-90">
            {[
              'Live queue position on your phone',
              'Tokens issued the moment you check in',
              'Doctors see their list, not a spreadsheet',
            ].map((line) => (
              <li key={line} className="flex items-center gap-3">
                <span className="size-1.5 rounded-full bg-current" />
                {line}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs opacity-70">
          A waiting-room display runs without any sign-in.
        </p>
      </div>

      {/* Right: the form. */}
      <div className="relative isolate flex items-center justify-center overflow-hidden px-5 py-12">
        <div aria-hidden="true" className="aurora opacity-60 lg:hidden" />
        <div className="relative w-full max-w-sm">
          <Logo to="/" className="mb-8 lg:hidden" />

          <h2 className="text-2xl font-bold tracking-tight text-ink">Sign in</h2>
          <p className="mt-1.5 text-sm text-ink-3">
            New here?{' '}
            <Link to="/register" className="font-medium text-accent hover:underline">
              Create a patient account
            </Link>
          </p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-4" noValidate>
            {banner ? <Alert tone="critical">{banner}</Alert> : null}

            <Input
              label="Email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              leading={<Mail className="size-4" />}
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              leading={<Lock className="size-4" />}
              error={errors.password?.message}
              {...register('password')}
            />

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              Sign in
            </Button>
          </form>

          <div className="mt-8 rounded-lg border border-dashed border-line-strong bg-surface-2 p-4">
            <p className="text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase">
              Demo accounts
            </p>
            <p className="mt-1 text-xs text-ink-3">
              Password for all of them: <code className="font-mono">aarogya123</code>
            </p>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {demoAccounts.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => {
                    setValue('email', account.email)
                    setValue('password', 'aarogya123')
                  }}
                  className="rounded-sm bg-surface-3 px-2.5 py-1.5 text-left text-xs font-medium text-ink-2 transition-colors hover:bg-accent-soft hover:text-accent-soft-ink"
                >
                  {account.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
