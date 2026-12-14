import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import {
  Bell,
  KeyRound,
  Mail,
  Monitor,
  Moon,
  Save,
  Smartphone,
  Sun,
  UserRound,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Input,
  LoadingBlock,
} from '@/components/ui'
import { useChangePassword, useMe, useUpdateProfile } from '@/features/auth/hooks'
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from '@/features/notifications/hooks'
import { applyFieldErrors, errorMessage } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { useUI } from '@/stores/ui'
import { cn, formatDate } from '@/lib/utils'
import type { NotificationPreference } from '@/types/api'

const profileSchema = z.object({
  full_name: z.string().min(2, 'Please give your full name').max(150),
  phone: z
    .string()
    .max(20)
    .regex(/^[+\d\s-]*$/, 'Digits, spaces, + and - only')
    .optional()
    .or(z.literal('')),
})

const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password'),
    new_password: z.string().min(10, 'At least 10 characters'),
    new_password_confirm: z.string().min(1, 'Repeat the new password'),
  })
  .refine((values) => values.new_password === values.new_password_confirm, {
    path: ['new_password_confirm'],
    message: 'The two passwords do not match',
  })

export function SettingsPage() {
  const user = useAuth((state) => state.user)
  const { isLoading } = useMe(Boolean(user))

  if (isLoading && !user) return <LoadingBlock label="Loading your account…" />
  if (!user) return null

  return (
    <>
      <PageHeader title="Settings" subtitle="Your details, your password, and how we reach you." />

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <ProfileCard />
          <PasswordCard />
        </div>
        <div className="space-y-5">
          <NotificationCard />
          <AppearanceCard />
          <AccountCard />
        </div>
      </div>
    </>
  )
}

function ProfileCard() {
  const user = useAuth((state) => state.user)!
  const update = useUpdateProfile()

  const form = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    values: { full_name: user.full_name, phone: user.phone ?? '' },
  })

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await update.mutateAsync({ full_name: values.full_name, phone: values.phone || '' })
      toast.success('Your details are saved')
    } catch (error) {
      const message = applyFieldErrors(error, form.setError)
      if (message) toast.error('Could not save', { description: message })
    }
  })

  return (
    <Card>
      <CardHeader title="Your details" icon={<UserRound className="size-4" />} />
      <CardBody>
        <div className="mb-5 flex items-center gap-4">
          <Avatar name={user.full_name} src={user.avatar} size="xl" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{user.full_name}</p>
            <p className="truncate text-sm text-ink-3">{user.email}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone="accent">{user.role_display}</Badge>
              {user.patient_profile ? (
                <Badge tone="neutral">MRN {user.patient_profile.mrn}</Badge>
              ) : null}
            </div>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label="Full name"
            autoComplete="name"
            {...form.register('full_name')}
            error={form.formState.errors.full_name?.message}
          />
          <Input
            label="Phone"
            autoComplete="tel"
            hint="Used for SMS queue alerts, if you turn them on."
            {...form.register('phone')}
            error={form.formState.errors.phone?.message}
          />
          <p className="text-xs text-ink-3">
            Your email address is your sign-in and cannot be changed here — ask the
            front desk if it needs to move.
          </p>
          <Button type="submit" loading={update.isPending} icon={<Save className="size-4" />}>
            Save details
          </Button>
        </form>
      </CardBody>
    </Card>
  )
}

function PasswordCard() {
  const change = useChangePassword()
  const form = useForm<z.infer<typeof passwordSchema>>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { current_password: '', new_password: '', new_password_confirm: '' },
  })

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const result = await change.mutateAsync(values)
      toast.success(result.detail)
      form.reset()
    } catch (error) {
      const message = applyFieldErrors(error, form.setError)
      if (message) toast.error('Could not change your password', { description: message })
    }
  })

  return (
    <Card>
      <CardHeader
        title="Password"
        subtitle="Changing it signs out nothing else — your other sessions keep working."
        icon={<KeyRound className="size-4" />}
      />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label="Current password"
            type="password"
            autoComplete="current-password"
            {...form.register('current_password')}
            error={form.formState.errors.current_password?.message}
          />
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            hint="At least 10 characters. The server also refuses anything too common."
            {...form.register('new_password')}
            error={form.formState.errors.new_password?.message}
          />
          <Input
            label="Repeat new password"
            type="password"
            autoComplete="new-password"
            {...form.register('new_password_confirm')}
            error={form.formState.errors.new_password_confirm?.message}
          />
          <Button type="submit" variant="secondary" loading={change.isPending}>
            Change password
          </Button>
        </form>
      </CardBody>
    </Card>
  )
}

const channels: {
  key: keyof NotificationPreference
  label: string
  description: string
  icon: React.ReactNode
}[] = [
  {
    key: 'in_app',
    label: 'In-app messages',
    description: 'The bell in the top bar. Turning this off hides the history too.',
    icon: <Bell className="size-3.5" />,
  },
  {
    key: 'email_appointments',
    label: 'Email about bookings',
    description: 'Booked, confirmed, moved or cancelled.',
    icon: <Mail className="size-3.5" />,
  },
  {
    key: 'email_reminders',
    label: 'Email reminders',
    description: 'The day before an appointment.',
    icon: <Mail className="size-3.5" />,
  },
  {
    key: 'sms_appointments',
    label: 'SMS about bookings',
    description: 'The same booking changes, by text.',
    icon: <Smartphone className="size-3.5" />,
  },
  {
    key: 'sms_reminders',
    label: 'SMS reminders',
    description: 'A text the day before.',
    icon: <Smartphone className="size-3.5" />,
  },
  {
    key: 'sms_queue_alerts',
    label: 'SMS when your turn is near',
    description: 'Sent a couple of places before you are called — the one worth keeping on.',
    icon: <Smartphone className="size-3.5" />,
  },
]

function NotificationCard() {
  const { data, isLoading } = useNotificationPreferences()
  const update = useUpdateNotificationPreferences()

  /*
   * The switch moves at once; the server confirms a moment later.
   *
   * `pending` holds only what this session has flipped and not yet had
   * acknowledged, and the rendered value is `pending ?? what the server says`.
   * Copying the server's object into state with an effect would mean a refetch
   * elsewhere in the app could silently overwrite a switch mid-flight.
   */
  const [pending, setPending] = useState<Partial<NotificationPreference>>({})
  const draft = data ? { ...data, ...pending } : null

  async function toggle(key: keyof NotificationPreference, value: boolean) {
    setPending((current) => ({ ...current, [key]: value }))
    try {
      await update.mutateAsync({ [key]: value })
      // The server's answer is now authoritative; stop overriding this one.
      setPending((current) => {
        const { [key]: _done, ...rest } = current
        return rest
      })
    } catch (error) {
      setPending((current) => {
        const { [key]: _failed, ...rest } = current
        return rest
      })
      toast.error('Could not save that preference', { description: errorMessage(error) })
    }
  }

  return (
    <Card>
      <CardHeader
        title="How we reach you"
        subtitle="Saved as you change them."
        icon={<Bell className="size-4" />}
      />
      <CardBody className="space-y-3.5">
        {isLoading || !draft ? (
          <LoadingBlock label="Loading preferences…" />
        ) : (
          <>
            {channels.map((channel) => (
              <Checkbox
                key={channel.key}
                label={
                  <span className="flex items-center gap-2">
                    <span className="text-ink-3">{channel.icon}</span>
                    {channel.label}
                  </span>
                }
                description={channel.description}
                checked={Boolean(draft[channel.key])}
                onChange={(event) => toggle(channel.key, event.target.checked)}
              />
            ))}
            <Alert tone="info">
              Being called is always announced on the display board in the waiting
              area, whatever you choose here.
            </Alert>
          </>
        )}
      </CardBody>
    </Card>
  )
}

function AppearanceCard() {
  const { theme, setTheme } = useUI()
  const options = [
    { value: 'light' as const, label: 'Light', icon: <Sun className="size-4" /> },
    { value: 'dark' as const, label: 'Dark', icon: <Moon className="size-4" /> },
  ]

  return (
    <Card>
      <CardHeader title="Appearance" icon={<Monitor className="size-4" />} />
      <CardBody>
        <div className="flex gap-2">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setTheme(option.value)}
              aria-pressed={theme === option.value}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-md border px-4 py-3 text-sm font-medium transition-colors',
                theme === option.value
                  ? 'border-accent bg-accent-soft text-accent-soft-ink'
                  : 'border-line text-ink-2 hover:bg-surface-2',
              )}
            >
              {option.icon}
              {option.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-3">
          Dark mode is a separate set of colours, not a dimmed copy — charts and
          status colours are re-chosen for it so they stay legible.
        </p>
      </CardBody>
    </Card>
  )
}

function AccountCard() {
  const user = useAuth((state) => state.user)!
  const signOut = useAuth((state) => state.signOut)

  return (
    <Card>
      <CardHeader title="Account" />
      <CardBody className="space-y-3 text-sm">
        <Row label="Signed in as" value={user.email} />
        <Row label="Role" value={user.role_display} />
        <Row label="Member since" value={formatDate(user.date_joined)} />
        {user.last_seen_at ? (
          <Row label="Last seen" value={formatDate(user.last_seen_at, 'd MMM yyyy, HH:mm')} />
        ) : null}
        <div className="border-t border-line pt-3">
          <Button variant="outline" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-ink-3">{label}</span>
      <span className="text-right font-medium text-ink">{value}</span>
    </div>
  )
}
