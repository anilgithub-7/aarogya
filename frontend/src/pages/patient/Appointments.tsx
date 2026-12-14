import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { CalendarClock, CalendarPlus, CheckCircle2, RefreshCw, X } from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Button,
  ConfirmModal,
  EmptyState,
  ErrorState,
  Modal,
  Pagination,
  SkeletonRows,
  Tabs,
  Textarea,
  type TabItem,
} from '@/components/ui'
import { AppointmentCard, SlotPicker } from '@/components/domain'
import {
  useAppointments,
  useCancelAppointment,
  useRescheduleAppointment,
} from '@/features/appointments/hooks'
import { useAvailability, useAvailabilityCalendar } from '@/features/scheduling/hooks'
import { errorMessage } from '@/lib/api'
import { addDaysISO, cn, formatTime, friendlyDate, todayISO } from '@/lib/utils'
import type { Appointment } from '@/types/api'

type Scope = 'upcoming' | 'today' | 'past'

const tabs: TabItem<Scope>[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'today', label: 'Today' },
  { value: 'past', label: 'Past' },
]

export function PatientAppointmentsPage() {
  const [scope, setScope] = useState<Scope>('upcoming')
  const [page, setPage] = useState(1)
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null)

  const { data, isLoading, error, refetch } = useAppointments({
    scope,
    page,
    ordering: scope === 'past' ? '-scheduled_date,-scheduled_start' : 'scheduled_date,scheduled_start',
  })

  const cancel = useCancelAppointment()

  async function confirmCancel() {
    if (!cancelling) return
    try {
      await cancel.mutateAsync({ id: cancelling.id, reason: cancelReason.trim() || undefined })
      toast.success(`${cancelling.code} cancelled`, {
        description: 'The slot is free again for someone else.',
      })
      setCancelling(null)
      setCancelReason('')
    } catch (requestError) {
      toast.error('Could not cancel', { description: errorMessage(requestError) })
    }
  }

  return (
    <>
      <PageHeader title="My appointments" subtitle="Everything booked, past and future." />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          items={tabs}
          value={scope}
          onChange={(value) => {
            setScope(value)
            setPage(1)
          }}
        />
        <Link
          to="/book"
          className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink shadow-sm transition-[filter] hover:brightness-110"
        >
          <CalendarPlus className="size-4" />
          Book another
        </Link>
      </div>

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
      ) : (data?.results.length ?? 0) === 0 ? (
        <EmptyState
          icon={<CalendarClock className="size-6" />}
          title={
            scope === 'upcoming'
              ? 'Nothing booked yet'
              : scope === 'today'
                ? 'Nothing today'
                : 'No past visits'
          }
          description={
            scope === 'past'
              ? 'Appointments move here once the day has passed.'
              : 'Pick a department and a time that suits you.'
          }
          action={
            scope !== 'past' ? (
              <Link
                to="/book"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink"
              >
                <CalendarPlus className="size-4" />
                Book an appointment
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {data?.results.map((appointment) => (
            <AppointmentCard
              key={appointment.id}
              appointment={appointment}
              actions={
                <>
                  {appointment.can_be_cancelled ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<RefreshCw className="size-3.5" />}
                        onClick={() => setRescheduling(appointment)}
                      >
                        Reschedule
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<X className="size-3.5" />}
                        onClick={() => setCancelling(appointment)}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : null}
                  {appointment.queue_entry ? (
                    <Link
                      to="/patient/queue"
                      className="inline-flex h-8 items-center rounded-sm px-3 text-[0.8125rem] font-medium text-accent hover:bg-accent-soft"
                    >
                      Track token {appointment.queue_entry.token_code}
                    </Link>
                  ) : null}
                </>
              }
            />
          ))}

          {data && data.pages > 1 ? (
            <Pagination
              page={data.page}
              pages={data.pages}
              count={data.count}
              pageSize={data.page_size}
              onChange={setPage}
            />
          ) : null}
        </div>
      )}

      <ConfirmModal
        open={Boolean(cancelling)}
        onClose={() => {
          setCancelling(null)
          setCancelReason('')
        }}
        onConfirm={confirmCancel}
        tone="danger"
        loading={cancel.isPending}
        confirmLabel="Cancel appointment"
        title="Cancel this appointment?"
        message={
          <div className="space-y-3">
            <p>
              {cancelling ? (
                <>
                  <strong className="text-ink">{cancelling.code}</strong> with{' '}
                  {cancelling.doctor.display_name} on {friendlyDate(cancelling.scheduled_date)} at{' '}
                  {formatTime(cancelling.scheduled_start)} will be cancelled, and the slot released.
                </>
              ) : null}
            </p>
            <Textarea
              label="Reason (optional)"
              rows={2}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Something came up"
            />
          </div>
        }
      />

      {rescheduling ? (
        <RescheduleModal appointment={rescheduling} onClose={() => setRescheduling(null)} />
      ) : null}
    </>
  )
}

/**
 * Rescheduling keeps the same doctor.
 *
 * Changing the doctor as well is a different decision — and a different fee —
 * so that path is a fresh booking, not a reschedule.
 */
function RescheduleModal({
  appointment,
  onClose,
}: {
  appointment: Appointment
  onClose: () => void
}) {
  const [date, setDate] = useState(appointment.scheduled_date)
  const [slot, setSlot] = useState<string | null>(null)
  const { data: calendar } = useAvailabilityCalendar(appointment.doctor.id, todayISO(), 14)
  const { data: availability, isLoading } = useAvailability(appointment.doctor.id, date)
  const reschedule = useRescheduleAppointment()

  async function submit() {
    if (!slot) return
    try {
      const updated = await reschedule.mutateAsync({ id: appointment.id, date, start: slot })
      toast.success('Appointment moved', {
        description: `${updated.code} is now ${friendlyDate(updated.scheduled_date)} at ${formatTime(updated.scheduled_start)}`,
      })
      onClose()
    } catch (error) {
      toast.error('Could not move the appointment', { description: errorMessage(error) })
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Reschedule ${appointment.code}`}
      description={`${appointment.doctor.display_name} · currently ${friendlyDate(appointment.scheduled_date)} at ${formatTime(appointment.scheduled_start)}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep as it is
          </Button>
          <Button loading={reschedule.isPending} disabled={!slot} onClick={submit}>
            <CheckCircle2 className="size-4" />
            Move appointment
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="info">
          The new slot is taken first and the old one released only once that
          succeeds — if the new time is gone, you keep the appointment you have.
        </Alert>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {Array.from({ length: 14 }).map((_, offset) => {
            const iso = addDaysISO(todayISO(), offset)
            const summary = calendar?.find((row) => row.date === iso)
            const closed = summary && (summary.status === 'closed' || summary.status === 'time_off')
            const selected = iso === date
            return (
              <button
                key={iso}
                type="button"
                disabled={closed}
                onClick={() => {
                  setDate(iso)
                  setSlot(null)
                }}
                className={cn(
                  'flex min-w-[4.25rem] flex-col items-center gap-0.5 rounded-md border px-3 py-2 transition-colors',
                  selected
                    ? 'border-accent bg-accent text-accent-ink'
                    : closed
                      ? 'cursor-not-allowed border-line bg-surface-inset text-ink-3'
                      : 'border-line-strong bg-surface text-ink hover:border-accent',
                )}
              >
                <span className="text-[0.6875rem] opacity-80">{friendlyDate(iso).slice(0, 3)}</span>
                <span className="tabular text-base leading-none font-bold">{iso.slice(8)}</span>
                <span className="text-[0.625rem] opacity-75">
                  {closed ? 'closed' : summary ? `${summary.available_slots} free` : '—'}
                </span>
              </button>
            )
          })}
        </div>

        <SlotPicker
          availability={availability}
          value={slot}
          onChange={setSlot}
          loading={isLoading}
        />
      </div>
    </Modal>
  )
}
