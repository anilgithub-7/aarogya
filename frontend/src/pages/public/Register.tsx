import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Lock, Mail, Phone, User } from 'lucide-react'
import { Alert, Button, Input, Select } from '@/components/ui'
import { Logo } from '@/components/layout'
import { applyFieldErrors } from '@/lib/api'
import { homePathFor, useAuth } from '@/stores/auth'

/**
 * Validation mirrors the server's rules (8+ characters, matching confirmation)
 * so the common mistakes are caught before a round trip — but the server
 * remains the authority, and its field errors are mapped back onto these inputs.
 */
const schema = z
  .object({
    full_name: z.string().min(2, 'Enter your full name').max(150),
    email: z.string().min(1, 'Enter your email').email('That does not look like an email'),
    phone: z.string().max(20).optional(),
    date_of_birth: z.string().optional(),
    gender: z.string().optional(),
    blood_group: z.string().max(5).optional(),
    password: z.string().min(8, 'Use at least 8 characters'),
    password_confirm: z.string().min(1, 'Repeat your password'),
  })
  .refine((values) => values.password === values.password_confirm, {
    path: ['password_confirm'],
    message: 'The two passwords do not match',
  })

type Values = z.infer<typeof schema>

export function RegisterPage() {
  const registerUser = useAuth((state) => state.register)
  const navigate = useNavigate()
  const [banner, setBanner] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) })

  async function onSubmit(values: Values) {
    setBanner(null)
    try {
      const user = await registerUser({
        ...values,
        date_of_birth: values.date_of_birth || null,
      })
      navigate(homePathFor(user), { replace: true })
    } catch (error) {
      setBanner(applyFieldErrors(error, setError))
    }
  }

  return (
    <div className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-plane px-5 py-12">
      <div aria-hidden="true" className="aurora" />
      <div className="relative w-full max-w-lg">
        <Logo to="/" className="mb-7" tagline />

        <div className="card p-6 shadow-[var(--shadow-float)] sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-ink">Create your account</h1>
          <p className="mt-1.5 text-sm text-ink-3">
            This creates a patient account. Staff accounts are issued by the hospital
            administrator.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            {banner ? <Alert tone="critical">{banner}</Alert> : null}

            <Input
              label="Full name"
              required
              autoFocus
              placeholder="Ravi Kumar"
              leading={<User className="size-4" />}
              error={errors.full_name?.message}
              {...register('full_name')}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                leading={<Mail className="size-4" />}
                error={errors.email?.message}
                {...register('email')}
              />
              <Input
                label="Mobile"
                type="tel"
                placeholder="+91 90000 00000"
                hint="Used for queue alerts by SMS"
                leading={<Phone className="size-4" />}
                error={errors.phone?.message}
                {...register('phone')}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                label="Date of birth"
                type="date"
                error={errors.date_of_birth?.message}
                {...register('date_of_birth')}
              />
              <Select label="Gender" error={errors.gender?.message} {...register('gender')}>
                <option value="">Not specified</option>
                <option value="M">Male</option>
                <option value="F">Female</option>
                <option value="O">Other</option>
                <option value="U">Prefer not to say</option>
              </Select>
              <Select
                label="Blood group"
                error={errors.blood_group?.message}
                {...register('blood_group')}
              >
                <option value="">Unknown</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Password"
                type="password"
                required
                autoComplete="new-password"
                hint="At least 8 characters"
                leading={<Lock className="size-4" />}
                error={errors.password?.message}
                {...register('password')}
              />
              <Input
                label="Repeat password"
                type="password"
                required
                autoComplete="new-password"
                leading={<Lock className="size-4" />}
                error={errors.password_confirm?.message}
                {...register('password_confirm')}
              />
            </div>

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              Create account
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-ink-3">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
