import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  Ticket,
  UserPlus,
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
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui'
import { useDepartments, useDoctors } from '@/features/catalog/hooks'
import { usePatients } from '@/features/auth/hooks'
import { useWalkIn } from '@/features/queue/hooks'
import { errorMessage } from '@/lib/api'
import { cn, formatMoney } from '@/lib/utils'
import type { Patient, Priority, WalkInResult } from '@/types/api'

const priorities: { value: Priority; label: string; hint: string }[] = [
  { value: 0, label: 'Normal', hint: 'Joins the queue in token order' },
  { value: 1, label: 'Urgent', hint: 'Jumps ahead of normal patients' },
  { value: 2, label: 'Emergency', hint: 'Called before everyone else' },
]

/**
 * Register someone who has turned up without a booking.
 *
 * One request does the lot: find or create the patient, book them into the next
 * free slot, and issue the token. Doing it as three calls from the browser would
 * leave a half-registered patient behind the moment one of them failed.
 */
export function WalkInPage() {
  const navigate = useNavigate()

  const [departmentId, setDepartmentId] = useState<number | null>(null)
  const [doctorId, setDoctorId] = useState<number | null>(null)
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [search, setSearch] = useState('')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [fresh, setFresh] = useState({ full_name: '', email: '', phone: '' })
  const [reason, setReason] = useState('')
  const [priority, setPriority] = useState<Priority>(0)
  const [result, setResult] = useState<WalkInResult | null>(null)

  const { data: departments } = useDepartments({ is_active: true })
  const { data: doctors } = useDoctors({
    department: departmentId ?? undefined,
    accepts_walk_ins: true,
  })
  const { data: patients, isFetching: searching } = usePatients({
    search: search.trim().length >= 2 ? search.trim() : undefined,
  })

  const walkIn = useWalkIn()
  const doctor = useMemo(() => doctors?.find((item) => item.id === doctorId), [doctors, doctorId])

  const ready =
    Boolean(doctorId) &&
    (mode === 'existing' ? Boolean(patient) : fresh.full_name.trim().length > 1 && fresh.email.includes('@'))

  async function submit() {
    if (!doctorId) return
    try {
      const created = await walkIn.mutateAsync({
        doctor: doctorId,
        patient: mode === 'existing' ? patient?.id : undefined,
        full_name: mode === 'new' ? fresh.full_name.trim() : undefined,
        email: mode === 'new' ? fresh.email.trim() : undefined,
        phone: mode === 'new' ? fresh.phone.trim() : undefined,
        reason: reason.trim() || undefined,
        priority,
      })
      setResult(created)
    } catch (error) {
      toast.error('Could not register that walk-in', { description: errorMessage(error) })
    }
  }

  function reset() {
    setResult(null)
    setPatient(null)
    setFresh({ full_name: '', email: '', phone: '' })
    setReason('')
    setPriority(0)
    setSearch('')
  }

  return (
    <>
      <PageHeader
        title="Walk-in registration"
        subtitle="No booking needed — this finds the next free slot and issues the token."
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Who is it?" icon={<UserRound className="size-4" />} />
            <CardBody className="space-y-4">
              <div className="flex rounded-md border border-line p-1">
                {(['existing', 'new'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMode(option)}
                    aria-pressed={mode === option}
                    className={cn(
                      'flex-1 rounded-sm px-3 py-2 text-sm font-medium transition-colors',
                      mode === option
                        ? 'bg-accent text-accent-ink shadow-sm'
                        : 'text-ink-2 hover:bg-surface-2',
                    )}
                  >
                    {option === 'existing' ? 'Already registered' : 'New patient'}
                  </button>
                ))}
              </div>

              {mode === 'existing' ? (
                <>
                  <Input
                    label="Find the patient"
                    leading={<Search className="size-4" />}
                    placeholder="Name, phone, email or MRN"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value)
                      setPatient(null)
                    }}
                    hint="Type at least two characters."
                  />
                  {search.trim().length >= 2 ? (
                    <div className="max-h-64 overflow-y-auto rounded-md border border-line">
                      {searching && !patients ? (
                        <p className="p-3 text-sm text-ink-3">Searching…</p>
                      ) : (patients?.results.length ?? 0) === 0 ? (
                        <div className="p-3">
                          <p className="text-sm text-ink-3">
                            Nobody matches that. Register them as a new patient instead.
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-2"
                            onClick={() => {
                              setMode('new')
                              setFresh((current) => ({ ...current, full_name: search.trim() }))
                            }}
                          >
                            <UserPlus className="size-3.5" />
                            New patient
                          </Button>
                        </div>
                      ) : (
                        <ul className="divide-y divide-line">
                          {patients?.results.map((row) => (
                            <li key={row.id}>
                              <button
                                type="button"
                                onClick={() => setPatient(row)}
                                className={cn(
                                  'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                                  patient?.id === row.id
                                    ? 'bg-accent-soft'
                                    : 'hover:bg-surface-2',
                                )}
                              >
                                <Avatar name={row.user.full_name} size="sm" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium text-ink">
                                    {row.user.full_name}
                                  </span>
                                  <span className="tabular block truncate text-xs text-ink-3">
                                    {row.mrn} · {row.user.phone || row.user.email}
                                    {row.age !== null ? ` · ${row.age}y` : ''}
                                  </span>
                                </span>
                                {row.allergies ? (
                                  <Badge tone="critical" icon={<AlertTriangle className="size-3" />}>
                                    Allergies
                                  </Badge>
                                ) : null}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Full name"
                    value={fresh.full_name}
                    onChange={(event) =>
                      setFresh((current) => ({ ...current, full_name: event.target.value }))
                    }
                    wrapperClassName="sm:col-span-2"
                  />
                  <Input
                    label="Email"
                    type="email"
                    hint="Their sign-in later, and where notifications go."
                    value={fresh.email}
                    onChange={(event) =>
                      setFresh((current) => ({ ...current, email: event.target.value }))
                    }
                  />
                  <Input
                    label="Phone"
                    value={fresh.phone}
                    onChange={(event) =>
                      setFresh((current) => ({ ...current, phone: event.target.value }))
                    }
                  />
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Who are they seeing?" icon={<Ticket className="size-4" />} />
            <CardBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="Department"
                  value={departmentId ?? ''}
                  onChange={(event) => {
                    setDepartmentId(event.target.value ? Number(event.target.value) : null)
                    setDoctorId(null)
                  }}
                >
                  <option value="">Choose a department</option>
                  {departments
                    ?.filter((item) => item.accepts_walk_ins)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </Select>
                <Select
                  label="Doctor"
                  hint="Only doctors who take walk-ins are listed."
                  value={doctorId ?? ''}
                  disabled={!departmentId}
                  onChange={(event) =>
                    setDoctorId(event.target.value ? Number(event.target.value) : null)
                  }
                >
                  <option value="">Choose a doctor</option>
                  {doctors?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.display_name} — {item.specialization}
                    </option>
                  ))}
                </Select>
              </div>

              <Textarea
                label="Reason for the visit"
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="What has brought them in today"
              />

              <fieldset>
                <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">
                  Priority
                </legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {priorities.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPriority(option.value)}
                      aria-pressed={priority === option.value}
                      className={cn(
                        'rounded-md border px-3 py-2.5 text-left transition-colors',
                        priority === option.value
                          ? option.value === 0
                            ? 'border-accent bg-accent-soft'
                            : option.value === 1
                              ? 'border-serious bg-serious-soft'
                              : 'border-critical bg-critical-soft'
                          : 'border-line hover:bg-surface-2',
                      )}
                    >
                      <span className="block text-sm font-semibold text-ink">{option.label}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-ink-3">
                        {option.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>

              {priority > 0 ? (
                <Alert tone="warning">
                  A raised priority moves this patient ahead of people already
                  waiting. Their token number does not change, so the board stays
                  honest about who arrived when.
                </Alert>
              ) : null}
            </CardBody>
          </Card>
        </div>

        <Card className="h-fit lg:sticky lg:top-24">
          <CardHeader title="Summary" />
          <CardBody className="space-y-3 text-sm">
            <Row
              label="Patient"
              value={mode === 'existing' ? patient?.user.full_name : fresh.full_name || undefined}
            />
            <Row label="Doctor" value={doctor?.display_name} />
            <Row
              label="Department"
              value={departments?.find((item) => item.id === departmentId)?.name}
            />
            <Row
              label="Priority"
              value={priorities.find((item) => item.value === priority)?.label}
            />
            {doctor ? (
              <div className="flex items-baseline justify-between border-t border-line pt-3">
                <span className="text-ink-3">Fee</span>
                <span className="font-semibold text-ink">
                  {formatMoney(doctor.consultation_fee)}
                </span>
              </div>
            ) : null}
            {patient?.allergies ? (
              <Alert tone="critical" title="Allergies on file">
                {patient.allergies}
              </Alert>
            ) : null}
            <Button
              className="w-full"
              size="lg"
              disabled={!ready}
              loading={walkIn.isPending}
              onClick={submit}
            >
              <Ticket className="size-4" />
              Register and issue token
            </Button>
            <p className="text-xs leading-relaxed text-ink-3">
              The patient is booked into the next free slot with this doctor today
              and checked in straight away.
            </p>
          </CardBody>
        </Card>
      </div>

      <Modal
        open={Boolean(result)}
        onClose={reset}
        size="sm"
        title="Registered"
        footer={
          <>
            <Button variant="ghost" onClick={reset}>
              Another walk-in
            </Button>
            <Button onClick={() => navigate('/desk/queues')}>
              <CheckCircle2 className="size-4" />
              View the queue
            </Button>
          </>
        }
      >
        {result ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-ink-3">Hand this number to the patient</p>
            <p className="tabular text-5xl font-black tracking-tight text-accent">
              {result.queue_entry.token_code}
            </p>
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-ink">{result.patient.user.full_name}</p>
              <p className="tabular text-ink-3">MRN {result.patient.mrn}</p>
              <p className="text-ink-3">
                {result.queue_entry.doctor_name}
                {result.queue_entry.room_name ? ` · ${result.queue_entry.room_name}` : ''}
              </p>
              {result.queue_entry.position ? (
                <p className="text-ink-2">
                  Position{' '}
                  <strong className="tabular">{result.queue_entry.position}</strong> in the
                  queue
                </p>
              ) : null}
            </div>
            <Alert tone="info">
              Their appointment code is{' '}
              <strong className="tabular">{result.appointment.code}</strong>. They can
              claim the account with this email address to track the queue on their
              phone.
            </Alert>
          </div>
        ) : null}
      </Modal>
    </>
  )
}

function Row({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-ink-3">{label}</span>
      <span className={cn('text-right font-medium', value ? 'text-ink' : 'text-ink-3')}>
        {value ?? 'Not chosen'}
      </span>
    </div>
  )
}
