import { useState } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowUpNarrowWide,
  LogOut,
  Megaphone,
  RotateCcw,
  Search,
  SkipForward,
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
  EmptyState,
  ErrorState,
  Input,
  LoadingBlock,
  Modal,
  Select,
  Tabs,
  Textarea,
  type TabItem,
} from '@/components/ui'
import {
  LiveIndicator,
  PriorityBadge,
  QueueStatusBadge,
  StatTile,
} from '@/components/domain'
import { useDepartments } from '@/features/catalog/hooks'
import {
  fallbackInterval,
  useCallEntry,
  useMarkLeft,
  useQueueBoard,
  useQueueEntries,
  useQueueFeed,
  useRecall,
  useRequeueEntry,
  useSetPriority,
  useSkipEntry,
} from '@/features/queue/hooks'
import { keys } from '@/lib/queryClient'
import { errorMessage } from '@/lib/api'
import { formatMinutes, formatTime, todayISO } from '@/lib/utils'
import type { Priority, QueueEntry, QueueStatus } from '@/types/api'

type View = 'live' | 'waiting' | 'done'

const tabs: TabItem<View>[] = [
  { value: 'live', label: 'Live' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'done', label: 'Finished' },
]

/**
 * Which statuses each tab shows.
 *
 * Filtered here rather than by query parameter: the server's `status` filter is
 * an exact match, so asking it for three statuses at once would quietly return
 * nothing. One request per day per department is small enough to slice locally.
 */
const statusesFor: Record<View, QueueStatus[]> = {
  live: ['WAITING', 'CALLED', 'IN_CONSULTATION'],
  waiting: ['WAITING'],
  done: ['COMPLETED', 'LEFT', 'SKIPPED'],
}

/**
 * The desk's view of a whole department's queue.
 *
 * Reception can reorder, recall and release people, but never advance a
 * consultation — starting and completing belong to the doctor who is actually in
 * the room, and the server enforces that split too.
 */
export function QueueManagerPage() {
  const date = todayISO()
  const { data: departments } = useDepartments({ is_active: true })
  const [chosenCode, setChosenCode] = useState<string | null>(null)
  const [view, setView] = useState<View>('live')
  const [search, setSearch] = useState('')
  const [priorityFor, setPriorityFor] = useState<QueueEntry | null>(null)
  const [leaving, setLeaving] = useState<QueueEntry | null>(null)
  const [note, setNote] = useState('')

  // Land on the first department rather than an empty screen — derived, so there
  // is no render where the page is loaded but nothing is selected.
  const code = chosenCode ?? departments?.[0]?.code ?? ''
  const department = departments?.find((item) => item.code === code)

  const status = useQueueFeed({
    path: `/ws/queue/${code}/`,
    date,
    invalidate: [keys.queueBoard(code, date), ['queue'], ['dashboard']],
    enabled: Boolean(code),
  })

  const { data: snapshot } = useQueueBoard(code, date, fallbackInterval(status, 15_000))
  const {
    data: entries,
    isLoading,
    error,
    refetch,
  } = useQueueEntries({
    department: department?.id,
    queue_date: date,
    search: search.trim() || undefined,
  })

  const call = useCallEntry()
  const recall = useRecall()
  const skip = useSkipEntry()
  const requeue = useRequeueEntry()
  const markLeft = useMarkLeft()
  const setPriority = useSetPriority()

  async function run(label: string, action: () => Promise<unknown>) {
    try {
      await action()
    } catch (requestError) {
      toast.error(label, { description: errorMessage(requestError) })
    }
  }

  const rows = (entries?.results ?? []).filter((row) =>
    statusesFor[view].includes(row.status),
  )

  if (!departments) return <LoadingBlock label="Loading departments…" />

  return (
    <>
      <PageHeader
        title="Queue manager"
        subtitle="Reorder, recall and release. Starting and finishing a consultation is the doctor's call."
        actions={<LiveIndicator status={status} />}
      />

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Select
          label="Department"
          value={code}
          onChange={(event) => setChosenCode(event.target.value)}
          wrapperClassName="w-full sm:w-60"
        >
          {departments.map((item) => (
            <option key={item.id} value={item.code}>
              {item.name}
            </option>
          ))}
        </Select>
        <Input
          label="Search"
          leading={<Search className="size-4" />}
          placeholder="Token or patient"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          wrapperClassName="w-full sm:w-64"
        />
      </div>

      {snapshot ? (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Waiting"
            value={snapshot.counts.waiting}
            icon={<Users className="size-4" />}
            tone={snapshot.counts.waiting > 12 ? 'warning' : 'neutral'}
          />
          <StatTile label="In consultation" value={snapshot.counts.in_consultation} tone="accent" />
          <StatTile label="Seen today" value={snapshot.counts.completed} tone="good" />
          <StatTile
            label="Average wait"
            value={
              snapshot.average_wait_minutes === null
                ? '—'
                : Math.round(snapshot.average_wait_minutes)
            }
            unit={snapshot.average_wait_minutes === null ? undefined : 'min'}
            hint="Measured today, in this department"
          />
        </div>
      ) : null}

      <div className="mb-4">
        <Tabs items={tabs} value={view} onChange={setView} />
      </div>

      <Card>
        <CardHeader
          title={department?.name ?? 'Queue'}
          subtitle="Highest priority first, then token order"
          action={<Badge tone="neutral">{rows.length} shown</Badge>}
        />
        <CardBody className="p-0">
          {isLoading ? (
            <div className="p-4">
              <LoadingBlock />
            </div>
          ) : error ? (
            <div className="p-4">
              <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Users className="size-6" />}
              title={view === 'done' ? 'Nobody finished yet' : 'No one in the queue'}
              description="Tokens appear here as patients check in."
              className="py-12"
            />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((entry) => (
                <li key={entry.id} className="px-4 py-3 transition-colors hover:bg-surface-2">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="tabular grid size-11 shrink-0 place-items-center rounded-md bg-surface-3 text-sm font-bold text-ink">
                      {entry.token_number}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular text-sm font-bold text-ink">
                          {entry.token_code}
                        </span>
                        <span className="truncate text-sm text-ink-2">
                          {entry.patient.full_name}
                        </span>
                        <QueueStatusBadge status={entry.status} />
                        <PriorityBadge priority={entry.priority} />
                        {entry.recall_count > 0 ? (
                          <Badge tone="warning">Called {entry.recall_count + 1}×</Badge>
                        ) : null}
                        {entry.patient_allergies ? (
                          <Badge tone="critical" icon={<AlertTriangle className="size-3" />}>
                            Allergies
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-3">
                        {entry.doctor_name}
                        {entry.room_name ? ` · ${entry.room_name}` : ''} · booked{' '}
                        {formatTime(entry.scheduled_start)} · waiting{' '}
                        {formatMinutes(entry.waited_minutes)}
                        {entry.position ? ` · #${entry.position} in line` : ''}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      {entry.status === 'WAITING' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<Megaphone className="size-3.5" />}
                          onClick={() => run('Could not call them', () => call.mutateAsync(entry.id))}
                        >
                          Call
                        </Button>
                      ) : null}
                      {entry.status === 'CALLED' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<Megaphone className="size-3.5" />}
                          onClick={() =>
                            run('Could not re-announce', () => recall.mutateAsync(entry.id))
                          }
                        >
                          Call again
                        </Button>
                      ) : null}
                      {entry.status === 'WAITING' || entry.status === 'CALLED' ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<ArrowUpNarrowWide className="size-3.5" />}
                            onClick={() => setPriorityFor(entry)}
                          >
                            Priority
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<SkipForward className="size-3.5" />}
                            onClick={() => run('Could not skip', () => skip.mutateAsync({ id: entry.id }))}
                          >
                            Skip
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<LogOut className="size-3.5" />}
                            onClick={() => setLeaving(entry)}
                          >
                            Left
                          </Button>
                        </>
                      ) : null}
                      {entry.status === 'SKIPPED' ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<RotateCcw className="size-3.5" />}
                            onClick={() =>
                              run('Could not put them back', () =>
                                requeue.mutateAsync({ id: entry.id }),
                              )
                            }
                          >
                            Back in queue
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              run('Could not move them to the front', () =>
                                requeue.mutateAsync({ id: entry.id, toFront: true }),
                              )
                            }
                          >
                            Next up
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {entry.note ? (
                    <p className="mt-2 rounded-sm bg-surface-inset px-2.5 py-1.5 text-xs text-ink-3">
                      {entry.note}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* Priority */}
      <Modal
        open={Boolean(priorityFor)}
        onClose={() => setPriorityFor(null)}
        size="sm"
        title={priorityFor ? `Priority for ${priorityFor.token_code}` : ''}
        description={priorityFor?.patient.full_name}
      >
        <div className="space-y-3">
          {([0, 1, 2] as Priority[]).map((value) => (
            <Button
              key={value}
              variant={
                value === 0 ? 'outline' : value === 1 ? 'secondary' : 'danger'
              }
              className="w-full justify-start"
              disabled={priorityFor?.priority === value}
              loading={setPriority.isPending}
              onClick={async () => {
                if (!priorityFor) return
                await run('Could not change the priority', async () => {
                  await setPriority.mutateAsync({ id: priorityFor.id, priority: value })
                  toast.success('Priority updated')
                  setPriorityFor(null)
                })
              }}
            >
              {value === 0 ? 'Normal' : value === 1 ? 'Urgent' : 'Emergency'}
              {priorityFor?.priority === value ? ' (current)' : ''}
            </Button>
          ))}
          <Alert tone="info">
            Raising a priority changes the calling order, not the token number. The
            slip the patient is holding stays correct.
          </Alert>
        </div>
      </Modal>

      {/* Left without being seen */}
      <Modal
        open={Boolean(leaving)}
        onClose={() => {
          setLeaving(null)
          setNote('')
        }}
        size="sm"
        title={leaving ? `${leaving.token_code} left without being seen` : ''}
        description="Their place is released and the slot frees up."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setLeaving(null)
                setNote('')
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={markLeft.isPending}
              onClick={async () => {
                if (!leaving) return
                await run('Could not record that', async () => {
                  await markLeft.mutateAsync({ id: leaving.id, note: note.trim() || undefined })
                  toast.success(`${leaving.token_code} released`)
                  setLeaving(null)
                  setNote('')
                })
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <Textarea
          label="Note"
          rows={3}
          hint="Optional, but useful if they ask about it later."
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Said they would come back tomorrow"
        />
      </Modal>
    </>
  )
}
