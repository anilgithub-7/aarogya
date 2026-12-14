import { useState } from 'react'
import { toast } from 'sonner'
import { CalendarDays, Search, UserX } from 'lucide-react'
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
  Pagination,
  SkeletonRows,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  Tabs,
  type TabItem,
} from '@/components/ui'
import { AppointmentStatusBadge, PriorityBadge, StatTile } from '@/components/domain'
import { useAppointments, useMarkNoShow } from '@/features/appointments/hooks'
import { useAuth } from '@/stores/auth'
import { errorMessage } from '@/lib/api'
import { formatTime, friendlyDate } from '@/lib/utils'
import type { Appointment } from '@/types/api'

type Scope = 'today' | 'upcoming' | 'past'

const tabs: TabItem<Scope>[] = [
  { value: 'today', label: 'Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
]

export function DoctorAppointmentsPage() {
  const user = useAuth((state) => state.user)
  const doctorId = user?.doctor_profile?.id

  const [scope, setScope] = useState<Scope>('today')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [noShow, setNoShow] = useState<Appointment | null>(null)

  const { data, isLoading, error, refetch } = useAppointments({
    scope,
    search: search.trim() || undefined,
    page,
    page_size: 25,
    ordering:
      scope === 'past' ? '-scheduled_date,-scheduled_start' : 'scheduled_date,scheduled_start',
  })

  const markNoShow = useMarkNoShow()

  const rows = data?.results ?? []
  const counts = {
    booked: rows.length,
    arrived: rows.filter((row) => row.checked_in_at).length,
    done: rows.filter((row) => row.status === 'COMPLETED').length,
  }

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
        title="My appointments"
        subtitle="Everyone booked with you. The list is already scoped to your own clinic by the server."
      />

      {!doctorId ? (
        <Alert tone="warning" title="No doctor profile on this account">
          Appointments are listed against a clinical profile, which this account
          does not have yet.
        </Alert>
      ) : null}

      {scope === 'today' ? (
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <StatTile label="Booked today" value={counts.booked} icon={<CalendarDays className="size-4" />} />
          <StatTile label="Arrived" value={counts.arrived} tone="accent" />
          <StatTile label="Completed" value={counts.done} tone="good" />
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          items={tabs}
          value={scope}
          onChange={(value) => {
            setScope(value)
            setPage(1)
          }}
        />
        <Input
          leading={<Search className="size-4" />}
          placeholder="Patient name, MRN or code"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          wrapperClassName="w-full sm:w-72"
          aria-label="Search appointments"
        />
      </div>

      <Card>
        <CardHeader
          title={scope === 'today' ? "Today's list" : scope === 'upcoming' ? 'Coming up' : 'History'}
          action={data ? <Badge tone="neutral">{data.count} total</Badge> : undefined}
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
              icon={<CalendarDays className="size-6" />}
              title={search ? 'Nothing matches that search' : 'Nothing booked'}
              description={
                scope === 'today'
                  ? 'Your clinic is clear for today.'
                  : 'Patients booking online will appear here.'
              }
              className="py-12"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Time</TH>
                    <TH>Patient</TH>
                    <TH>Reason</TH>
                    <TH>Status</TH>
                    <TH>Token</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {rows.map((row) => (
                    <TR key={row.id}>
                      <TD>
                        <span className="tabular block text-sm font-semibold text-ink">
                          {formatTime(row.scheduled_start)}
                        </span>
                        <span className="block text-xs text-ink-3">
                          {friendlyDate(row.scheduled_date)}
                        </span>
                      </TD>
                      <TD>
                        <span className="block truncate font-medium text-ink">
                          {row.patient.full_name}
                        </span>
                        <span className="tabular block text-xs text-ink-3">
                          {row.patient_mrn ?? '—'} · {row.code}
                        </span>
                      </TD>
                      <TD className="max-w-[16rem]">
                        <span className="block truncate text-sm text-ink-2">
                          {row.reason || '—'}
                        </span>
                      </TD>
                      <TD>
                        <div className="flex flex-wrap gap-1.5">
                          <AppointmentStatusBadge status={row.status} />
                          <PriorityBadge priority={row.priority} />
                        </div>
                      </TD>
                      <TD numeric>
                        {row.queue_entry ? (
                          <span className="tabular font-semibold text-ink">
                            {row.queue_entry.token_code}
                          </span>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </TD>
                      <TD>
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
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      {data && data.pages > 1 ? (
        <div className="mt-4">
          <Pagination
            page={data.page}
            pages={data.pages}
            count={data.count}
            pageSize={data.page_size}
            onChange={setPage}
          />
        </div>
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
              <strong className="text-ink">{noShow.patient.full_name}</strong> was booked
              for {formatTime(noShow.scheduled_start)} on{' '}
              {friendlyDate(noShow.scheduled_date)}. Marking a no-show releases the slot
              and removes any queue token they held.
            </>
          ) : null
        }
      />
    </>
  )
}
