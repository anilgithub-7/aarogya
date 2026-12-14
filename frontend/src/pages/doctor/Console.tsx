import { useState } from 'react'
import { toast } from 'sonner'
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Megaphone,
  PhoneOutgoing,
  Play,
  RotateCcw,
  SkipForward,
  Stethoscope,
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
  LoadingBlock,
  Modal,
  Textarea,
} from '@/components/ui'
import {
  LiveIndicator,
  PriorityBadge,
  QueueStatusBadge,
  StatTile,
  TokenCard,
} from '@/components/domain'
import {
  fallbackInterval,
  useCallEntry,
  useCallNext,
  useCompleteConsultation,
  useDoctorConsole,
  useQueueFeed,
  useRecall,
  useRequeueEntry,
  useSkipEntry,
  useStartConsultation,
} from '@/features/queue/hooks'
import { keys } from '@/lib/queryClient'
import { errorMessage } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { formatMinutes, formatTime, todayISO } from '@/lib/utils'
import type { QueueEntry } from '@/types/api'

/**
 * The screen a doctor keeps open all day.
 *
 * One patient is in front of the doctor at a time, so exactly one action is
 * primary at any moment: call the next person, start, or complete. Every other
 * control is secondary, which is what stops a mis-tap from losing someone's
 * place in the queue.
 */
export function DoctorConsolePage() {
  const user = useAuth((state) => state.user)
  const doctorId = user?.doctor_profile?.id
  const date = todayISO()

  const [completing, setCompleting] = useState<QueueEntry | null>(null)
  const [note, setNote] = useState('')

  const status = useQueueFeed({
    path: `/ws/queue/doctor/${doctorId}/`,
    date,
    invalidate: [keys.queueConsole(doctorId, date), ['queue'], ['dashboard']],
    enabled: Boolean(doctorId),
  })

  const { data, isLoading, error, refetch } = useDoctorConsole(
    doctorId,
    date,
    fallbackInterval(status, 15_000),
  )

  const callNext = useCallNext()
  const callEntry = useCallEntry()
  const recall = useRecall()
  const start = useStartConsultation()
  const complete = useCompleteConsultation()
  const skip = useSkipEntry()
  const requeue = useRequeueEntry()

  const busy =
    callNext.isPending ||
    callEntry.isPending ||
    start.isPending ||
    complete.isPending ||
    skip.isPending ||
    recall.isPending ||
    requeue.isPending

  if (!doctorId) {
    return (
      <>
        <PageHeader title="Consultation console" />
        <Alert tone="warning" title="No doctor profile on this account">
          This screen reads your own queue, which needs a clinical profile. An
          administrator can attach one.
        </Alert>
      </>
    )
  }

  if (isLoading) return <LoadingBlock label="Opening your queue…" />
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
  if (!data) return null

  async function run(label: string, action: () => Promise<unknown>) {
    try {
      await action()
    } catch (requestError) {
      toast.error(label, { description: errorMessage(requestError) })
    }
  }

  async function onCallNext() {
    try {
      const entry = await callNext.mutateAsync({ doctor: doctorId })
      if (!entry) {
        toast.info('Nobody is waiting', { description: 'The queue is empty right now.' })
        return
      }
      toast.success(`Called ${entry.token_code}`, { description: entry.patient.full_name })
    } catch (requestError) {
      toast.error('Could not call the next patient', { description: errorMessage(requestError) })
    }
  }

  async function onComplete() {
    if (!completing) return
    await run('Could not complete the consultation', async () => {
      await complete.mutateAsync({ id: completing.id, note: note.trim() || undefined })
      toast.success(`${completing.token_code} seen`)
      setCompleting(null)
      setNote('')
    })
  }

  const current = data.current
  const calling = data.calling

  return (
    <>
      <PageHeader
        title="Consultation console"
        subtitle={`${data.doctor.department}${data.doctor.room ? ` · ${data.doctor.room}` : ''}`}
        actions={<LiveIndicator status={status} />}
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Waiting"
          value={data.counts.waiting}
          icon={<Users className="size-4" />}
          tone={data.counts.waiting > 8 ? 'warning' : 'neutral'}
          hint={data.counts.waiting > 8 ? 'Queue is building up' : 'In your queue now'}
        />
        <StatTile
          label="Seen today"
          value={data.completed_count}
          icon={<CheckCircle2 className="size-4" />}
          tone="good"
        />
        <StatTile
          label="Your pace"
          value={data.doctor.pace_minutes}
          unit="min"
          icon={<Clock className="size-4" />}
          hint="Median time per patient, measured"
        />
        <StatTile
          label="Tokens today"
          value={data.counts.total}
          icon={<Stethoscope className="size-4" />}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {/* The one thing the doctor is doing right now. */}
          {current ? (
            <Card>
              <CardHeader
                title="In consultation"
                subtitle={`Started ${current.started_at ? formatTime(current.started_at.slice(11, 16)) : 'just now'}`}
                icon={<Stethoscope className="size-4" />}
                action={<QueueStatusBadge status={current.status} />}
              />
              <CardBody>
                <TokenCard
                  entry={current}
                  emphasis="current"
                  actions={
                    <>
                      <Button
                        size="sm"
                        variant="success"
                        loading={complete.isPending}
                        disabled={busy}
                        icon={<CheckCircle2 className="size-3.5" />}
                        onClick={() => setCompleting(current)}
                      >
                        Mark seen
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        icon={<SkipForward className="size-3.5" />}
                        onClick={() =>
                          run('Could not skip', () => skip.mutateAsync({ id: current.id }))
                        }
                      >
                        Skip
                      </Button>
                    </>
                  }
                />
              </CardBody>
            </Card>
          ) : calling ? (
            <Card>
              <CardHeader
                title="Called — waiting for them to come in"
                subtitle={
                  calling.recall_count > 0
                    ? `Called ${calling.recall_count + 1} times`
                    : 'Announced on the board'
                }
                icon={<Megaphone className="size-4" />}
                action={<QueueStatusBadge status={calling.status} />}
              />
              <CardBody>
                <TokenCard
                  entry={calling}
                  emphasis="calling"
                  actions={
                    <>
                      <Button
                        size="sm"
                        loading={start.isPending}
                        disabled={busy}
                        icon={<Play className="size-3.5" />}
                        onClick={() =>
                          run('Could not start', () => start.mutateAsync(calling.id))
                        }
                      >
                        They are here — start
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        icon={<Megaphone className="size-3.5" />}
                        onClick={() =>
                          run('Could not re-announce', () => recall.mutateAsync(calling.id))
                        }
                      >
                        Call again
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        icon={<SkipForward className="size-3.5" />}
                        onClick={() =>
                          run('Could not skip', () => skip.mutateAsync({ id: calling.id }))
                        }
                      >
                        Not here — skip
                      </Button>
                    </>
                  }
                />
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardBody>
                <div className="flex flex-col items-center gap-4 py-8 text-center">
                  <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-soft-ink">
                    <PhoneOutgoing className="size-6" />
                  </span>
                  <div>
                    <p className="text-base font-semibold text-ink">
                      {data.counts.waiting > 0
                        ? `${data.counts.waiting} ${data.counts.waiting === 1 ? 'patient is' : 'patients are'} waiting`
                        : 'Nobody is waiting'}
                    </p>
                    <p className="mt-1 text-sm text-ink-3">
                      {data.counts.waiting > 0
                        ? 'Calling takes the highest priority first, then the lowest token number.'
                        : 'New tokens appear here the moment someone checks in.'}
                    </p>
                  </div>
                  <Button
                    size="lg"
                    loading={callNext.isPending}
                    disabled={busy || data.counts.waiting === 0}
                    onClick={onCallNext}
                    icon={<Megaphone className="size-4" />}
                  >
                    Call next patient
                  </Button>
                </div>
              </CardBody>
            </Card>
          )}

          {/* Waiting list */}
          <Card>
            <CardHeader
              title="Waiting"
              subtitle="In the order they will be called"
              icon={<Users className="size-4" />}
              action={
                <Badge tone="neutral">
                  {data.waiting.length} {data.waiting.length === 1 ? 'person' : 'people'}
                </Badge>
              }
            />
            <CardBody className="p-0">
              {data.waiting.length === 0 ? (
                <EmptyState title="The queue is empty" className="py-10" />
              ) : (
                <ul className="divide-y divide-line">
                  {data.waiting.map((entry, index) => (
                    <li
                      key={entry.id}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                    >
                      <span className="tabular grid size-9 shrink-0 place-items-center rounded-md bg-surface-3 text-sm font-bold text-ink-2">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="tabular text-sm font-bold text-ink">
                            {entry.token_code}
                          </span>
                          <span className="truncate text-sm text-ink-2">
                            {entry.patient.full_name}
                          </span>
                          <PriorityBadge priority={entry.priority} />
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-ink-3">
                          Booked {formatTime(entry.scheduled_start)} · waiting{' '}
                          {formatMinutes(entry.waited_minutes)}
                          {entry.appointment_reason ? ` · ${entry.appointment_reason}` : ''}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || Boolean(current) || Boolean(calling)}
                        title={
                          current || calling
                            ? 'Finish with the patient in front of you first'
                            : undefined
                        }
                        onClick={() =>
                          run('Could not call that patient', () => callEntry.mutateAsync(entry.id))
                        }
                      >
                        Call
                        <ChevronRight className="size-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Skipped — a parked patient, not a lost one. */}
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Skipped"
              subtitle="Stepped out, or did not answer"
              icon={<SkipForward className="size-4" />}
            />
            <CardBody className="p-0">
              {data.skipped.length === 0 ? (
                <EmptyState title="Nobody skipped" className="py-8" />
              ) : (
                <ul className="divide-y divide-line">
                  {data.skipped.map((entry) => (
                    <li key={entry.id} className="px-4 py-3">
                      <p className="flex items-center gap-2">
                        <span className="tabular text-sm font-bold text-ink">
                          {entry.token_code}
                        </span>
                        <span className="truncate text-sm text-ink-2">
                          {entry.patient.full_name}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-ink-3">
                        {entry.note || 'No note'}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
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
                          disabled={busy}
                          onClick={() =>
                            run('Could not move them to the front', () =>
                              requeue.mutateAsync({ id: entry.id, toFront: true }),
                            )
                          }
                        >
                          Next up
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Alert tone="info" title="Why tokens do not renumber">
            Putting someone back raises their priority instead of changing their
            token. The number a patient was handed stays theirs all day, so the
            board and the paper slip never disagree.
          </Alert>
        </div>
      </div>

      <Modal
        open={Boolean(completing)}
        onClose={() => {
          setCompleting(null)
          setNote('')
        }}
        title={completing ? `Finish with ${completing.token_code}` : ''}
        description={completing?.patient.full_name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCompleting(null)}>
              Not yet
            </Button>
            <Button variant="success" loading={complete.isPending} onClick={onComplete}>
              <CheckCircle2 className="size-4" />
              Mark seen
            </Button>
          </>
        }
      >
        <Textarea
          label="Consultation note"
          rows={4}
          hint="Optional. Visible to clinical staff on this visit."
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Advice given, follow-up, prescriptions issued…"
        />
      </Modal>
    </>
  )
}
