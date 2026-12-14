import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  CalendarClock,
  DoorOpen,
  Search,
  Ticket,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmModal,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  SkeletonRows,
} from '@/components/ui'
import { AppointmentStatusBadge, PriorityBadge, StatTile } from '@/components/domain'
import { useAppointments, useCheckIn, useMarkNoShow } from '@/features/appointments/hooks'
import { useQueueOverview, fallbackInterval, useQueueFeed } from '@/features/queue/hooks'
import { useRooms } from '@/features/catalog/hooks'
import { errorMessage } from '@/lib/api'
import { formatTime, todayISO } from '@/lib/utils'
import type { Appointment, QueueEntry } from '@/types/api'

/**
 * The front desk's main screen: turning today's bookings into queue tokens.
 *
 * Check-in is the one moment a promise of time becomes a place in a line, so it
 * is the only action on the page that is visually loud. Everything else — search,
 * no-show, the summary tiles — is deliberately quiet.
 */
export function CheckInDeskPage() {
  const date = todayISO()
  const [search, setSearch] = useState('')
  const [checkingIn, setCheckingIn] = useState<Appointment | null>(null)
  const [noShow, setNoShow] = useState<Appointment | null>(null)
  const [issued, setIssued] = useState<{ entry: QueueEntry; appointment: Appointment } | null>(null)

  const status = useQueueFeed({
    path: '/ws/me/',
    invalidate: [['queue'], ['appointments'], ['dashboard']],
  })

  const { data, isLoading, error, refetch } = useAppointments({
    scope: 'today',
    search: search.trim() || undefined,
    page_size: 100,
    ordering: 'scheduled_start',
  })
  const { data: overview } = useQueueOverview(date, fallbackInterval(status, 20_000))

  const markNoShow = useMarkNoShow()

  const rows = data?.results ?? []
  const expected = rows.filter((row) => row.status === 'CONFIRMED' || row.status === 'PENDING')
  const arrived = rows.filter((row) => row.checked_in_at)
  const totals = (overview?.departments ?? []).reduce(
    (sum, snapshot) => ({
      waiting: sum.waiting + snapshot.counts.waiting,
      seen: sum.seen + snapshot.counts.completed,
    }),
    { waiting: 0, seen: 0 },
  )

  async function confirmNoShow() {
    if (!noShow) return
    try {
      await markNoShow.mutateAsync({ id: noShow.id })
      toast.success(`${noShow.code} marked as a no-show`)
      setNoShow(null)
    } catch (requestError) {
      toast.error('Could not mark that', { description: errorMessage(requestError) })
    }
  }

  return (
    <>
      <PageHeader
        title="Check-in desk"
        subtitle="Today's arrivals. Checking someone in issues their queue token."
        actions={
          <Link
            to="/desk/walk-in"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-line-strong px-4 text-sm font-semibold text-ink-2 transition-colors hover:bg-surface-2"
          >
            <UserPlus className="size-4" />
            Walk-in
          </Link>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Still expected"
          value={expected.length}
          icon={<CalendarClock className="size-4" />}
          hint="Booked today, not yet arrived"
        />
        <StatTile label="Checked in" value={arrived.length} tone="accent" icon={<DoorOpen className="size-4" />} />
        <StatTile
          label="Waiting now"
          value={totals.waiting}
          tone={totals.waiting > 15 ? 'warning' : 'neutral'}
          icon={<Users className="size-4" />}
          hint={totals.waiting > 15 ? 'Across all departments — busy' : 'Across all departments'}
        />
        <StatTile label="Seen today" value={totals.seen} tone="good" />
      </div>

      <Card>
        <CardHeader
          title="Today's bookings"
          subtitle="Earliest first"
          action={
            <Input
              leading={<Search className="size-4" />}
              placeholder="Name, MRN or code"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              wrapperClassName="w-full sm:w-64"
              aria-label="Search today's bookings"
            />
          }
        />
        <CardBody className="p-0">
          {isLoading ? (
            <div className="p-4">
              <SkeletonRows rows={6} />
            </div>
          ) : error ? (
            <div className="p-4">
              <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="size-6" />}
              title={search ? 'Nothing matches that search' : 'Nothing booked today'}
              description="Walk-ins can still be registered from the button above."
              className="py-12"
            />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((row) => {
                const canCheckIn = row.can_check_in
                return (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                  >
                    <span className="tabular w-16 shrink-0 text-sm font-bold text-ink">
                      {formatTime(row.scheduled_start)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-ink">
                          {row.patient.full_name}
                        </span>
                        <PriorityBadge priority={row.priority} />
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-ink-3">
                        {row.doctor.display_name} · {row.department.name} ·{' '}
                        <span className="tabular">{row.patient_mrn ?? row.code}</span>
                        {row.reason ? ` · ${row.reason}` : ''}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-2">
                      {row.queue_entry ? (
                        <Badge tone="accent" icon={<Ticket className="size-3" />}>
                          {row.queue_entry.token_code}
                          {row.queue_entry.position ? ` · #${row.queue_entry.position}` : ''}
                        </Badge>
                      ) : (
                        <AppointmentStatusBadge status={row.status} />
                      )}
                      {canCheckIn ? (
                        <Button size="sm" onClick={() => setCheckingIn(row)}>
                          <DoorOpen className="size-3.5" />
                          Check in
                        </Button>
                      ) : null}
                      {row.status === 'CONFIRMED' || row.status === 'PENDING' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<UserX className="size-3.5" />}
                          onClick={() => setNoShow(row)}
                        >
                          No show
                        </Button>
                      ) : null}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      {checkingIn ? (
        <CheckInModal
          appointment={checkingIn}
          onClose={() => setCheckingIn(null)}
          onDone={(result) => {
            setCheckingIn(null)
            setIssued(result)
          }}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(noShow)}
        onClose={() => setNoShow(null)}
        onConfirm={confirmNoShow}
        tone="danger"
        loading={markNoShow.isPending}
        confirmLabel="Mark as no-show"
        title="Mark this appointment as a no-show?"
        message={
          noShow ? (
            <>
              <strong className="text-ink">{noShow.patient.full_name}</strong> was due at{' '}
              {formatTime(noShow.scheduled_start)}. The slot is released and the patient
              is told.
            </>
          ) : null
        }
      />

      {/* The slip to read out loud. */}
      <Modal
        open={Boolean(issued)}
        onClose={() => setIssued(null)}
        title="Token issued"
        size="sm"
        footer={
          <Button onClick={() => setIssued(null)} className="w-full">
            Done
          </Button>
        }
      >
        {issued ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-ink-3">Hand this number to the patient</p>
            <p className="tabular text-5xl font-black tracking-tight text-accent">
              {issued.entry.token_code}
            </p>
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-ink">{issued.entry.patient.full_name}</p>
              <p className="text-ink-3">
                {issued.entry.doctor_name}
                {issued.entry.room_name ? ` · ${issued.entry.room_name}` : ''}
              </p>
              {issued.entry.position ? (
                <p className="text-ink-2">
                  Position <strong className="tabular">{issued.entry.position}</strong> in the
                  queue
                </p>
              ) : null}
              {issued.entry.estimated_wait_minutes !== null ? (
                <p className="text-ink-3">
                  Roughly {issued.entry.estimated_wait_minutes} minutes' wait
                </p>
              ) : null}
            </div>
            {issued.entry.patient_allergies ? (
              <Alert tone="critical" title="Allergies on file">
                {issued.entry.patient_allergies}
              </Alert>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  )
}

function CheckInModal({
  appointment,
  onClose,
  onDone,
}: {
  appointment: Appointment
  onClose: () => void
  onDone: (result: { entry: QueueEntry; appointment: Appointment }) => void
}) {
  const { data: rooms } = useRooms({ department: appointment.department.id })
  const [room, setRoom] = useState<string>(appointment.room ? String(appointment.room) : '')
  const checkIn = useCheckIn()

  async function submit() {
    try {
      const result = await checkIn.mutateAsync({
        id: appointment.id,
        room: room ? Number(room) : null,
      })
      onDone({ entry: result.queue_entry, appointment: result.appointment })
    } catch (error) {
      toast.error('Could not check that patient in', { description: errorMessage(error) })
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Check in ${appointment.patient.full_name}`}
      description={`${appointment.doctor.display_name} · ${formatTime(appointment.scheduled_start)}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={checkIn.isPending} onClick={submit}>
            <Ticket className="size-4" />
            Issue token
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select
          label="Room"
          hint="Leave as the department default if you are not sure."
          value={room}
          onChange={(event) => setRoom(event.target.value)}
        >
          <option value="">Doctor's usual room</option>
          {rooms?.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </Select>
        <Alert tone="info">
          The token number comes from the department's pot for today, so two
          doctors in the same department never hand out the same number.
        </Alert>
      </div>
    </Modal>
  )
}
