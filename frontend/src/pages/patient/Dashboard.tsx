import { Link } from 'react-router-dom'
import {
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  Clock,
  History,
  Ticket,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import { Button, Card, CardBody, CardHeader, EmptyState, SkeletonRows } from '@/components/ui'
import {
  AppointmentCard,
  MyTokenCard,
  NextAppointmentBanner,
  StatTile,
} from '@/components/domain'
import { useAppointments, useNextAppointment } from '@/features/appointments/hooks'
import { fallbackInterval, useMyToken, useQueueFeed } from '@/features/queue/hooks'
import { useMyDashboard } from '@/features/dashboard/hooks'
import { useAuth } from '@/stores/auth'
import type { PatientSummary } from '@/types/api'

export function PatientDashboard() {
  const user = useAuth((state) => state.user)
  const { data: dashboard, isLoading: loadingStats } = useMyDashboard()
  const { data: next } = useNextAppointment()

  const socketStatus = useQueueFeed({
    path: '/ws/me/',
    invalidate: [['queue'], ['notifications']],
  })
  const { data: token } = useMyToken(fallbackInterval(socketStatus, 20_000))

  const { data: recent, isLoading: loadingRecent } = useAppointments({
    scope: 'past',
    page_size: 4,
    ordering: '-scheduled_date',
  })

  const summary = dashboard?.summary as PatientSummary | undefined
  const firstName = user?.full_name?.split(' ')[0] ?? 'there'

  return (
    <>
      <PageHeader
        title={`Hello, ${firstName}`}
        subtitle="Your appointments and your place in today's queue."
        actions={
          <Link to="/book">
            <Button icon={<CalendarPlus className="size-[1.1rem]" />}>Book appointment</Button>
          </Link>
        }
      />

      {/* A live token outranks everything else on this page. */}
      {token ? (
        <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <MyTokenCard
            token={token.token_code}
            position={token.position}
            peopleAhead={token.people_ahead}
            wait={token.estimated_wait ?? token.estimated_wait_minutes}
            doctor={token.doctor_name}
            room={token.room_name}
            status={token.status}
          />
          <Card className="flex flex-col justify-center p-6">
            <h3 className="font-semibold text-ink">You are checked in</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">
              Your place updates by itself as the clinic moves — there is no need to
              refresh. We will alert you when you are two away from the front.
            </p>
            <Link to="/patient/queue" className="mt-4">
              <Button variant="outline" icon={<Ticket className="size-[1.1rem]" />}>
                Open the live tracker
              </Button>
            </Link>
          </Card>
        </div>
      ) : next ? (
        <div className="mb-6">
          <NextAppointmentBanner appointment={next} />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Upcoming"
          value={summary?.upcoming_count ?? 0}
          icon={<CalendarCheck className="size-5" />}
          tone="accent"
          loading={loadingStats}
          hint="Confirmed or awaiting confirmation"
        />
        <StatTile
          label="Visits completed"
          value={summary?.completed_count ?? 0}
          icon={<CheckCircle2 className="size-5" />}
          tone="good"
          loading={loadingStats}
        />
        <StatTile
          label="This year"
          value={summary?.visits_this_year ?? 0}
          icon={<History className="size-5" />}
          loading={loadingStats}
          hint="Consultations attended"
        />
        <StatTile
          label="Live token"
          value={token ? token.token_code : '—'}
          icon={<Clock className="size-5" />}
          tone={token ? 'warning' : 'neutral'}
          hint={token ? token.status_display : 'Check in at reception to get one'}
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Recent visits"
            subtitle="Your last few appointments"
            icon={<History className="size-4" />}
            action={
              <Link
                to="/patient/appointments"
                className="text-xs font-medium text-accent hover:underline"
              >
                See all
              </Link>
            }
          />
          <CardBody>
            {loadingRecent ? (
              <SkeletonRows rows={3} />
            ) : (recent?.results.length ?? 0) === 0 ? (
              <EmptyState
                title="No past visits yet"
                description="Once you have attended an appointment it will show up here."
                className="py-8"
              />
            ) : (
              <div className="space-y-3">
                {recent?.results.map((appointment) => (
                  <AppointmentCard key={appointment.id} appointment={appointment} />
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Getting seen quickly"
            subtitle="How the queue actually works here"
            icon={<Ticket className="size-4" />}
          />
          <CardBody className="space-y-4 text-sm leading-relaxed text-ink-2">
            <p>
              <strong className="font-semibold text-ink">Arrive and check in.</strong>{' '}
              Reception checks you in and the system hands you a token for your
              department, like <span className="tabular font-medium">CARD-014</span>.
            </p>
            <p>
              <strong className="font-semibold text-ink">Watch, do not queue.</strong>{' '}
              Your position and estimated wait appear on this page and update the
              moment the line moves.
            </p>
            <p>
              <strong className="font-semibold text-ink">Estimates are measured.</strong>{' '}
              The wait is worked out from how long consultations are genuinely taking
              with your doctor today, so it tightens as the clinic runs.
            </p>
            <p className="text-ink-3">
              Urgent and emergency cases are seen first. That can push an estimate out —
              your token number never changes.
            </p>
          </CardBody>
        </Card>
      </div>
    </>
  )
}
