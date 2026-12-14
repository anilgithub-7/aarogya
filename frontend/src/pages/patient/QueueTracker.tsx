import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { BellRing, CalendarPlus, Clock, Ticket } from 'lucide-react'
import { PageHeader } from '@/components/layout'
import { Button, Card, CardBody, CardHeader, EmptyState, Skeleton } from '@/components/ui'
import { BoardToken, LiveIndicator, MyTokenCard } from '@/components/domain'
import {
  fallbackInterval,
  useMyToken,
  useQueueBoard,
  useQueueFeed,
  useTurnAlert,
} from '@/features/queue/hooks'
import { formatDuration, formatMinutes } from '@/lib/utils'

export function PatientQueuePage() {
  const alert = useTurnAlert()
  const announced = useRef(false)

  const socketStatus = useQueueFeed({
    path: '/ws/me/',
    invalidate: [['queue'], ['notifications']],
    onEvent: (message) => {
      // "It is your turn" is the one event worth interrupting someone for.
      if (message.event === 'your.turn') {
        const payload = message.payload as { token_code?: string; room?: string | null }
        const where = payload.room ? `Room ${payload.room}` : 'the consultation area'
        toast.success(`It is your turn — ${payload.token_code ?? ''}`, {
          description: `Please make your way to ${where}.`,
          duration: 30_000,
        })
        if (!announced.current) {
          announced.current = true
          alert('It is your turn', `Go to ${where}`)
        }
      }
    },
  })

  const { data: token, isLoading } = useMyToken(fallbackInterval(socketStatus, 15_000))
  const { data: board } = useQueueBoard(
    token?.department_code,
    undefined,
    fallbackInterval(socketStatus, 20_000),
  )

  // Ask for notification permission only once there is a token to alert about.
  useEffect(() => {
    if (!token || typeof Notification === 'undefined') return
    if (Notification.permission === 'default') void Notification.requestPermission()
  }, [token])

  if (isLoading) {
    return (
      <>
        <PageHeader title="My queue" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </>
    )
  }

  if (!token) {
    return (
      <>
        <PageHeader title="My queue" subtitle="Your live token and position appear here." />
        <Card>
          <EmptyState
            icon={<Ticket className="size-5" />}
            title="You have no token today"
            description="A token is issued when reception checks you in for an appointment. Until then there is nothing to track."
            action={
              <Link to="/book">
                <Button icon={<CalendarPlus className="size-[1.1rem]" />}>
                  Book an appointment
                </Button>
              </Link>
            }
          />
        </Card>
      </>
    )
  }

  const isTurn = token.status === 'CALLED'

  return (
    <>
      <PageHeader
        title="My queue"
        subtitle={`${token.department_name} · ${token.doctor_name}`}
        actions={<LiveIndicator status={socketStatus} />}
      />

      {isTurn ? (
        <div className="mb-5 flex items-start gap-3 rounded-lg border border-accent/50 bg-accent-soft px-5 py-4">
          <BellRing className="mt-0.5 size-5 shrink-0 text-accent-soft-ink" />
          <div>
            <p className="font-semibold text-accent-soft-ink">You are being called now</p>
            <p className="mt-0.5 text-sm text-accent-soft-ink/90">
              Please go to {token.room_name ? `room ${token.room_name}` : 'the consultation area'}{' '}
              for {token.doctor_name}.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <MyTokenCard
          token={token.token_code}
          position={token.position}
          peopleAhead={token.people_ahead}
          wait={token.estimated_wait ?? token.estimated_wait_minutes}
          doctor={token.doctor_name}
          room={token.room_name}
          status={token.status}
        />

        <div className="space-y-4">
          <Card>
            <CardHeader
              title={`${token.department_name} queue`}
              subtitle="What the waiting-room board is showing"
              icon={<Clock className="size-4" />}
            />
            <CardBody className="space-y-4">
              <div>
                <p className="text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase">
                  Now serving
                </p>
                <div className="mt-2 space-y-2">
                  {(board?.now_serving.length ?? 0) + (board?.calling.length ?? 0) === 0 ? (
                    <p className="rounded-md bg-surface-2 px-4 py-3 text-sm text-ink-3">
                      Nobody is in consultation at the moment.
                    </p>
                  ) : (
                    <>
                      {board?.calling.map((row) => (
                        <BoardToken
                          key={row.id}
                          token={row.token_code}
                          room={row.room}
                          doctor={row.doctor_name}
                          tone="calling"
                        />
                      ))}
                      {board?.now_serving.map((row) => (
                        <BoardToken
                          key={row.id}
                          token={row.token_code}
                          room={row.room}
                          doctor={row.doctor_name}
                          tone="serving"
                        />
                      ))}
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 border-t border-line pt-4">
                {[
                  { label: 'Waiting', value: board?.counts.waiting ?? 0 },
                  { label: 'Seen today', value: board?.counts.completed ?? 0 },
                  {
                    label: 'Average wait',
                    value: formatMinutes(board?.average_wait_minutes),
                  },
                ].map((item) => (
                  <div key={item.label}>
                    <p className="text-[0.75rem] text-ink-3">{item.label}</p>
                    <p className="tabular mt-0.5 text-lg font-bold text-ink">{item.value}</p>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="text-sm leading-relaxed text-ink-2">
              {/* Advice that fits where the patient actually is. Telling someone
                  already in the room to stay nearby reads as a system that is
                  not following along. */}
              {token.status === 'IN_CONSULTATION' ? (
                <p>
                  You are with{' '}
                  <strong className="font-semibold text-ink">{token.doctor_name}</strong>{' '}
                  now. This page will update once the consultation is closed.
                </p>
              ) : token.status === 'CALLED' ? (
                <p>
                  You have been called. Please go to{' '}
                  <strong className="font-semibold text-ink">
                    {token.room_name ? `room ${token.room_name}` : 'the consultation area'}
                  </strong>
                  . If you miss it, reception can put you back in the line, but you will
                  lose your place.
                </p>
              ) : (
                <p>
                  You have been waiting{' '}
                  <strong className="font-semibold text-ink">
                    {formatDuration(token.waited_minutes)}
                  </strong>
                  . Please stay nearby — if you are not there when your token is called,
                  reception can put you back in the line, but you will lose your place.
                </p>
              )}
              {socketStatus !== 'open' ? (
                <p className="mt-3 text-ink-3">
                  The live connection dropped, so this page is refreshing on a timer
                  instead. The numbers are still correct, just up to 15 seconds behind.
                </p>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  )
}
