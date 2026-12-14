import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Stethoscope,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Avatar,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Skeleton,
  Textarea,
} from '@/components/ui'
import { SlotPicker } from '@/components/domain'
import { useDepartments, useDoctors } from '@/features/catalog/hooks'
import { useAvailability, useAvailabilityCalendar } from '@/features/scheduling/hooks'
import { useBookAppointment } from '@/features/appointments/hooks'
import { errorMessage } from '@/lib/api'
import { addDaysISO, cn, formatMoney, formatTime, friendlyDate, todayISO } from '@/lib/utils'

type Step = 1 | 2 | 3 | 4

const stepMeta: { step: Step; label: string; icon: React.ReactNode }[] = [
  { step: 1, label: 'Department', icon: <Building2 className="size-4" /> },
  { step: 2, label: 'Doctor', icon: <Stethoscope className="size-4" /> },
  { step: 3, label: 'Date & time', icon: <CalendarDays className="size-4" /> },
  { step: 4, label: 'Confirm', icon: <CheckCircle2 className="size-4" /> },
]

/**
 * Four-step booking.
 *
 * The slot list and the server's validator share one availability service, so a
 * time shown here cannot be refused on submit — the usual failure of hospital
 * booking forms, where a visible slot yields an opaque error.
 */
export function BookAppointmentPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const doctorFromUrl = params.get('doctor') ? Number(params.get('doctor')) : null

  // Arriving from a doctor's card answers the first two questions, so start on
  // the third. Read once, at mount — an effect would render step 1 first and
  // then jump, which looks like a glitch.
  const [step, setStep] = useState<Step>(doctorFromUrl ? 3 : 1)
  const [chosenDepartmentId, setChosenDepartmentId] = useState<number | null>(null)
  const [doctorId, setDoctorId] = useState<number | null>(doctorFromUrl)
  const [date, setDate] = useState<string>(todayISO())
  /** The slot, with the day and doctor it was chosen for — see `slot` below. */
  const [slotChoice, setSlotChoice] = useState<{
    date: string
    doctor: number
    start: string
  } | null>(null)
  const [reason, setReason] = useState('')

  const { data: departments, isLoading: loadingDepartments } = useDepartments({ is_active: true })
  const { data: allDoctors } = useDoctors({ is_accepting_appointments: true })

  // The department is whichever was picked, or — when a doctor came in on the
  // URL — the one that doctor belongs to. Derived rather than copied into state,
  // so it is never briefly out of step with the chosen doctor.
  const doctorFromAll = allDoctors?.find((item) => item.id === doctorId)
  const departmentId = chosenDepartmentId ?? doctorFromAll?.department.id ?? null

  const { data: doctors, isLoading: loadingDoctors } = useDoctors({
    department: departmentId ?? undefined,
    is_accepting_appointments: true,
  })
  const doctor = useMemo(
    () => doctors?.find((item) => item.id === doctorId) ?? doctorFromAll,
    [doctors, doctorId, doctorFromAll],
  )

  const { data: calendar } = useAvailabilityCalendar(doctorId ?? undefined, todayISO(), 14)
  const {
    data: availability,
    isLoading: loadingSlots,
    error: slotsError,
  } = useAvailability(doctorId ?? undefined, date)

  const book = useBookAppointment()

  /*
   * A slot only means anything together with its day and doctor.
   *
   * Storing just "09:20" and clearing it from an effect whenever the date
   * changes leaves one render where the new day is showing and yesterday's time
   * is still selected. Keeping the three together makes a stale choice simply
   * not match, with no effect and no intermediate state.
   */
  const slot =
    slotChoice && slotChoice.date === date && slotChoice.doctor === doctorId
      ? slotChoice.start
      : null

  function chooseSlot(start: string) {
    if (!doctorId) return
    setSlotChoice({ date, doctor: doctorId, start })
  }

  async function submit() {
    if (!doctorId || !slot) return
    try {
      const appointment = await book.mutateAsync({
        doctor: doctorId,
        date,
        start: slot,
        reason: reason.trim() || undefined,
      })
      toast.success(`Appointment booked — ${appointment.code}`, {
        description: `${friendlyDate(appointment.scheduled_date)} at ${formatTime(appointment.scheduled_start)}`,
      })
      navigate('/patient/appointments')
    } catch (error) {
      toast.error('Could not book that slot', { description: errorMessage(error) })
    }
  }

  const canContinue =
    (step === 1 && departmentId !== null) ||
    (step === 2 && doctorId !== null) ||
    (step === 3 && slot !== null)

  return (
    <>
      <PageHeader
        title="Book an appointment"
        subtitle="Four steps. You will only be shown times that are genuinely free."
      />

      {/* Stepper */}
      <ol className="mb-6 flex flex-wrap gap-2">
        {stepMeta.map((item) => {
          const state = item.step === step ? 'current' : item.step < step ? 'done' : 'todo'
          return (
            <li key={item.step} className="flex-1 basis-40">
              <button
                type="button"
                disabled={item.step > step}
                onClick={() => setStep(item.step)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md border px-3 py-2.5 text-left text-[0.8125rem] font-medium transition-colors',
                  state === 'current' && 'border-accent bg-accent-soft text-accent-soft-ink',
                  state === 'done' &&
                    'border-line bg-surface text-ink-2 hover:bg-surface-2',
                  state === 'todo' && 'border-line bg-surface-inset text-ink-3',
                )}
              >
                <span
                  className={cn(
                    'tabular grid size-6 shrink-0 place-items-center rounded-full text-[0.6875rem] font-bold',
                    state === 'current' && 'bg-accent text-accent-ink',
                    state === 'done' && 'bg-good-soft text-good-ink',
                    state === 'todo' && 'bg-surface-3 text-ink-3',
                  )}
                >
                  {state === 'done' ? <CheckCircle2 className="size-3.5" /> : item.step}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            </li>
          )
        })}
      </ol>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <Card>
          {step === 1 ? (
            <>
              <CardHeader title="Which department?" icon={<Building2 className="size-4" />} />
              <CardBody>
                {loadingDepartments ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: 6 }).map((_, index) => (
                      <Skeleton key={index} className="h-16" />
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {departments?.map((department) => (
                      <button
                        key={department.id}
                        type="button"
                        onClick={() => {
                          setChosenDepartmentId(department.id)
                          setDoctorId(null)
                          setStep(2)
                        }}
                        className={cn(
                          'flex items-center gap-3 rounded-md border px-4 py-3 text-left transition-colors',
                          departmentId === department.id
                            ? 'border-accent bg-accent-soft'
                            : 'border-line hover:border-accent hover:bg-surface-2',
                        )}
                      >
                        <span
                          className="grid size-10 shrink-0 place-items-center rounded-md text-sm font-bold"
                          style={{
                            background: `${department.color || 'var(--accent)'}1a`,
                            color: department.color || 'var(--accent)',
                          }}
                        >
                          {department.code.slice(0, 2)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-ink">
                            {department.name}
                          </span>
                          <span className="block text-xs text-ink-3">
                            {department.doctor_count}{' '}
                            {department.doctor_count === 1 ? 'doctor' : 'doctors'}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </CardBody>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <CardHeader
                title="Which doctor?"
                subtitle="Only doctors currently taking bookings are listed."
                icon={<Stethoscope className="size-4" />}
              />
              <CardBody>
                {loadingDoctors ? (
                  <div className="space-y-3">
                    {Array.from({ length: 3 }).map((_, index) => (
                      <Skeleton key={index} className="h-20" />
                    ))}
                  </div>
                ) : (doctors?.length ?? 0) === 0 ? (
                  <EmptyState
                    title="No doctors are taking bookings here"
                    description="Try another department, or call the hospital to be added to a list."
                  />
                ) : (
                  <div className="space-y-3">
                    {doctors?.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setDoctorId(item.id)
                          setStep(3)
                        }}
                        className={cn(
                          'flex w-full items-center gap-4 rounded-md border px-4 py-3 text-left transition-colors',
                          doctorId === item.id
                            ? 'border-accent bg-accent-soft'
                            : 'border-line hover:border-accent hover:bg-surface-2',
                        )}
                      >
                        <Avatar name={item.user.full_name} src={item.user.avatar} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">
                            {item.display_name}
                          </span>
                          <span className="block truncate text-xs text-ink-3">
                            {item.specialization} · {item.years_of_experience} years ·{' '}
                            {item.slot_duration_minutes} min slots
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-ink">
                          {formatMoney(item.consultation_fee)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </CardBody>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <CardHeader
                title="Pick a date and time"
                subtitle={doctor ? `${doctor.display_name} · ${doctor.specialization}` : undefined}
                icon={<CalendarDays className="size-4" />}
              />
              <CardBody className="space-y-5">
                {/* Day strip: the calendar endpoint tells us which days to grey out
                    before the patient taps one. */}
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {Array.from({ length: 14 }).map((_, offset) => {
                    const iso = addDaysISO(todayISO(), offset)
                    const summary = calendar?.find((row) => row.date === iso)
                    const closed =
                      summary && (summary.status === 'closed' || summary.status === 'time_off')
                    const full = summary?.status === 'full'
                    const selected = iso === date
                    return (
                      <button
                        key={iso}
                        type="button"
                        disabled={closed}
                        onClick={() => setDate(iso)}
                        className={cn(
                          'flex min-w-[4.5rem] flex-col items-center gap-0.5 rounded-md border px-3 py-2.5 transition-colors',
                          selected
                            ? 'border-accent bg-accent text-accent-ink'
                            : closed
                              ? 'cursor-not-allowed border-line bg-surface-inset text-ink-3'
                              : 'border-line-strong bg-surface text-ink hover:border-accent hover:bg-surface-2',
                        )}
                      >
                        <span className="text-[0.6875rem] font-medium opacity-80">
                          {friendlyDate(iso).slice(0, 3)}
                        </span>
                        <span className="tabular text-lg leading-none font-bold">
                          {iso.slice(8)}
                        </span>
                        <span className="text-[0.625rem] opacity-75">
                          {closed
                            ? 'closed'
                            : full
                              ? 'full'
                              : summary
                                ? `${summary.available_slots} free`
                                : '—'}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <SlotPicker
                  availability={availability}
                  value={slot}
                  onChange={chooseSlot}
                  loading={loadingSlots}
                  error={slotsError ? errorMessage(slotsError) : undefined}
                />
              </CardBody>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <CardHeader
                title="Confirm your booking"
                subtitle="Add anything the doctor should know before you arrive."
                icon={<CheckCircle2 className="size-4" />}
              />
              <CardBody className="space-y-5">
                <Textarea
                  label="Why are you coming in?"
                  placeholder="e.g. Chest tightness when climbing stairs, for about two weeks"
                  hint="Optional, but it helps the doctor prepare."
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={4}
                />
                <Alert tone="info">
                  Your appointment will be created as{' '}
                  <strong>awaiting confirmation</strong>. The hospital confirms it, and
                  you will get an email either way. Arrive about ten minutes early and
                  check in at reception to receive your queue token.
                </Alert>
              </CardBody>
            </>
          ) : null}

          <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2 px-5 py-3">
            <Button
              variant="ghost"
              icon={<ArrowLeft className="size-4" />}
              disabled={step === 1}
              onClick={() => setStep((current) => (current - 1) as Step)}
            >
              Back
            </Button>
            {step < 4 ? (
              <Button
                disabled={!canContinue}
                onClick={() => setStep((current) => (current + 1) as Step)}
              >
                Continue
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button loading={book.isPending} onClick={submit}>
                Confirm booking
                <CheckCircle2 className="size-4" />
              </Button>
            )}
          </div>
        </Card>

        {/* Running summary, so the choices so far stay visible. */}
        <Card className="h-fit lg:sticky lg:top-24">
          <CardHeader title="Your booking" />
          <CardBody className="space-y-4 text-sm">
            <SummaryRow
              label="Department"
              value={departments?.find((item) => item.id === departmentId)?.name}
            />
            <SummaryRow label="Doctor" value={doctor?.display_name} />
            <SummaryRow label="Date" value={date ? friendlyDate(date) : undefined} />
            <SummaryRow
              label="Time"
              value={
                slot ? (
                  <span className="tabular inline-flex items-center gap-1.5">
                    <Clock className="size-3.5 text-ink-3" />
                    {formatTime(slot)}
                  </span>
                ) : undefined
              }
            />
            {doctor ? (
              <div className="flex items-baseline justify-between border-t border-line pt-3">
                <span className="text-ink-3">Consultation fee</span>
                <span className="font-semibold text-ink">
                  {formatMoney(doctor.consultation_fee)}
                </span>
              </div>
            ) : null}
            <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-3">
              Need to come in today without a booking? Walk in and ask at reception —
              they can register you against the next free slot.
            </p>
            <Link to="/doctors" className="block text-xs font-medium text-accent hover:underline">
              Browse all doctors instead
            </Link>
          </CardBody>
        </Card>
      </div>
    </>
  )
}

function SummaryRow({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-ink-3">{label}</span>
      <span className={cn('text-right font-medium', value ? 'text-ink' : 'text-ink-3')}>
        {value ?? 'Not chosen'}
      </span>
    </div>
  )
}
