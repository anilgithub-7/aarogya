import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  CalendarCheck,
  CalendarX,
  Clock,
  Stethoscope,
  TrendingUp,
  UserX,
  Users,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Select,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from '@/components/ui'
import { Meter, StatTile } from '@/components/domain'
import {
  AppointmentTrendChart,
  DepartmentLoadChart,
  HourlyLoadChart,
  WaitTimeChart,
} from '@/components/charts'
import { useAdminDashboard } from '@/features/dashboard/hooks'
import { errorMessage } from '@/lib/api'
import { formatMinutes, formatMoney, formatNumber } from '@/lib/utils'

const ranges = [
  { value: 7, label: 'Last 7 days' },
  { value: 14, label: 'Last 14 days' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 90 days' },
]

export function AdminOverviewPage() {
  const [days, setDays] = useState(14)
  const { data, isLoading, error, refetch } = useAdminDashboard(undefined, days)

  if (isLoading) return <LoadingBlock label="Working out today's numbers…" />
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
  if (!data) return null

  const { headline } = data

  return (
    <>
      <PageHeader
        title="Hospital overview"
        subtitle="Today's operations, and how the last few weeks have gone."
        actions={
          <Select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            aria-label="Period"
            wrapperClassName="w-44"
          >
            {ranges.map((range) => (
              <option key={range.value} value={range.value}>
                {range.label}
              </option>
            ))}
          </Select>
        }
      />

      {/* Today */}
      <h2 className="mb-3 text-xs font-semibold tracking-wider text-ink-3 uppercase">
        Right now
      </h2>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Waiting"
          value={headline.currently_waiting}
          icon={<Users className="size-4" />}
          tone={headline.currently_waiting > 25 ? 'warning' : 'neutral'}
          hint={
            headline.currently_waiting > 25
              ? 'Busier than usual — consider opening another room'
              : 'Across every department'
          }
        />
        <StatTile
          label="In consultation"
          value={headline.in_consultation}
          icon={<Stethoscope className="size-4" />}
          tone="accent"
        />
        <StatTile
          label="Median wait"
          value={
            headline.median_wait_minutes === null
              ? '—'
              : Math.round(headline.median_wait_minutes)
          }
          unit={headline.median_wait_minutes === null ? undefined : 'min'}
          icon={<Clock className="size-4" />}
          tone={
            headline.median_wait_minutes !== null && headline.median_wait_minutes > 40
              ? 'warning'
              : 'neutral'
          }
          hint={
            headline.average_wait_minutes !== null
              ? `Mean ${formatMinutes(headline.average_wait_minutes)}`
              : 'Nobody has waited yet today'
          }
        />
        <StatTile
          label="Doctors on duty"
          value={headline.doctors_on_duty}
          icon={<Activity className="size-4" />}
          hint={`${headline.active_doctors} on the books`}
        />
      </div>

      {/* Today's totals */}
      <h2 className="mb-3 text-xs font-semibold tracking-wider text-ink-3 uppercase">Today</h2>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile
          label="Appointments"
          value={headline.appointments_today}
          icon={<CalendarCheck className="size-4" />}
        />
        <StatTile label="Completed" value={headline.completed_today} tone="good" />
        <StatTile
          label="Cancelled"
          value={headline.cancelled_today}
          icon={<CalendarX className="size-4" />}
        />
        <StatTile
          label="No-shows"
          value={headline.no_shows_today}
          icon={<UserX className="size-4" />}
          tone={headline.no_show_rate > 10 ? 'critical' : 'neutral'}
          hint={`${headline.no_show_rate.toFixed(1)}% of today's list`}
        />
        <StatTile
          label="Fees billed"
          value={formatMoney(headline.revenue_today)}
          hint="Completed consultations only"
        />
      </div>

      {/* Trends */}
      <h2 className="mb-3 text-xs font-semibold tracking-wider text-ink-3 uppercase">
        Trends
      </h2>
      <div className="mb-6 grid gap-5 xl:grid-cols-2">
        <AppointmentTrendChart data={data.appointment_trend} />
        <WaitTimeChart data={data.wait_time_trend} />
        <DepartmentLoadChart data={data.department_load} />
        <HourlyLoadChart data={data.hourly_load} />
      </div>

      {/* Doctors */}
      <h2 className="mb-3 text-xs font-semibold tracking-wider text-ink-3 uppercase">
        Doctors today
      </h2>
      <Card>
        <CardHeader
          title="Who is carrying the day"
          subtitle="Booked, seen, and the pace each doctor is actually keeping"
          action={
            <Link to="/admin/doctors" className="text-xs font-medium text-accent hover:underline">
              Manage doctors
            </Link>
          }
        />
        <CardBody className="p-0">
          {data.doctor_utilisation.length === 0 ? (
            <EmptyState
              icon={<Stethoscope className="size-6" />}
              title="No clinics running today"
              className="py-10"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Doctor</TH>
                    <TH>Department</TH>
                    <TH numeric>Booked</TH>
                    <TH numeric>Seen</TH>
                    <TH numeric>Waiting</TH>
                    <TH numeric>Pace</TH>
                    <TH className="w-48">Progress</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.doctor_utilisation.map((row) => (
                    <TR key={row.id}>
                      <TD>
                        <span className="block truncate font-medium text-ink">{row.name}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {row.specialization}
                        </span>
                      </TD>
                      <TD>{row.department}</TD>
                      <TD numeric>{formatNumber(row.booked)}</TD>
                      <TD numeric>{formatNumber(row.seen)}</TD>
                      <TD numeric>
                        {row.waiting > 0 ? (
                          <Badge tone={row.waiting > 6 ? 'warning' : 'neutral'}>{row.waiting}</Badge>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </TD>
                      <TD numeric>
                        <span className="tabular">{row.pace_minutes} min</span>
                      </TD>
                      <TD>
                        <Meter
                          value={row.seen}
                          max={Math.max(row.booked, row.seen, 1)}
                          caption={`${Math.round(row.utilisation)}% of today's list seen`}
                        />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      <Alert tone="info" className="mt-5" title="How the pace figure is worked out">
        Pace is the <strong>median</strong> of each doctor's recent completed
        consultations, not the average they declared on their profile. Three
        samples are needed before it is used at all — below that it is noise, and
        the profile figure stands in. Wait estimates on the patient's screen come
        from the same number, which is why they move during a clinic.
      </Alert>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-3">
        <TrendingUp className="size-3.5" />
        {formatNumber(headline.total_patients)} patients registered ·{' '}
        {formatNumber(headline.tokens_issued_today)} tokens issued today
      </p>
    </>
  )
}
