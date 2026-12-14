import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Clock, Maximize2, Minimize2, Monitor, Users } from 'lucide-react'
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { BoardToken, LiveIndicator } from '@/components/domain'
import { Logo, LogoMark } from '@/components/layout'
import { useDepartments } from '@/features/catalog/hooks'
import { fallbackInterval, useQueueBoard, useQueueFeed } from '@/features/queue/hooks'
import { errorMessage } from '@/lib/api'
import { formatMinutes } from '@/lib/utils'

/** Department chooser, for when the board is opened without a code. */
export function DisplayPickerPage() {
  const { data, isLoading } = useDepartments({ is_active: true })
  const navigate = useNavigate()

  return (
    <div className="relative isolate mx-auto w-full max-w-3xl px-4 py-14 sm:px-6">
      <div aria-hidden="true" className="aurora absolute inset-x-0 -top-24 -z-10 h-96" />
      <div className="text-center">
        <span className="brand-gradient inline-grid size-12 place-items-center rounded-full text-white shadow-[var(--shadow-accent)]">
          <Monitor className="size-6" />
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">Waiting-room display</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-3">
          Pick a department. The board needs no sign-in, so it can be left running on a
          screen in the waiting area.
        </p>
      </div>

      <div className="mt-9 grid gap-3 sm:grid-cols-2">
        {isLoading
          ? Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-20" />)
          : data?.map((department) => (
              <button
                key={department.id}
                type="button"
                onClick={() => navigate(`/display/${department.code}`)}
                className="card card-lift flex items-center gap-4 p-4 text-left"
              >
                <span
                  className="grid size-11 shrink-0 place-items-center rounded-md font-bold"
                  style={{
                    background: `${department.color || 'var(--accent)'}1a`,
                    color: department.color || 'var(--accent)',
                  }}
                >
                  {department.code.slice(0, 2)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{department.name}</span>
                  <span className="tabular block text-xs text-ink-3">
                    tokens prefixed {department.code}-
                  </span>
                </span>
              </button>
            ))}
      </div>
    </div>
  )
}

export function DisplayBoardPage() {
  const { code } = useParams<{ code: string }>()
  const department = (code ?? '').toUpperCase()
  const [fullscreen, setFullscreen] = useState(false)

  // The socket says "something changed"; the query refetches the truth. If the
  // socket is down, the fallback poll keeps the screen honest.
  const socketStatus = useQueueFeed({
    path: `/ws/queue/${department}/`,
    invalidate: [['queue']],
    enabled: Boolean(department),
  })

  const { data, isLoading, error, refetch } = useQueueBoard(
    department,
    undefined,
    fallbackInterval(socketStatus, 15_000),
  )

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      // Denied without a user gesture, or unsupported. Nothing to recover.
    }
  }

  const serving = data?.now_serving ?? []
  const calling = data?.calling ?? []
  const next = data?.next_up ?? []

  const clock = useClock()

  if (error) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20">
        <ErrorState message={errorMessage(error)} onRetry={refetch} />
      </div>
    )
  }

  return (
    <div className="relative isolate min-h-dvh bg-plane">
      {/* The board is the one screen nobody interacts with — it is furniture in
          a waiting room — so it gets the most atmosphere: a wash of brand light
          behind a solid header, and grain so a large flat area does not band on
          a cheap panel. */}
      <div aria-hidden="true" className="aurora absolute inset-x-0 top-0 -z-10 h-[32rem]" />
      <div aria-hidden="true" className="grain absolute inset-0 -z-10" />

      <header className="border-b border-line bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[100rem] flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-4">
            <span
              className="grid size-12 place-items-center rounded-lg text-lg font-bold"
              style={{
                background: `${data?.department.color || 'var(--accent)'}1a`,
                color: data?.department.color || 'var(--accent)',
                // An inset ring in the department's own colour, written as a
                // shadow so the colour can come from the API rather than a class.
                boxShadow: `inset 0 0 0 1px ${data?.department.color || 'var(--accent)'}40`,
              }}
            >
              {department.slice(0, 2)}
            </span>
            <div>
              <h1 className="text-xl leading-tight font-bold tracking-tight text-ink sm:text-2xl">
                {data?.department.name ?? department}
              </h1>
              <p className="text-[0.8125rem] text-ink-3">Token series {department}-</p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <p className="tabular hidden text-3xl leading-none font-bold tracking-tight text-ink sm:block">
              {clock}
            </p>
            <LiveIndicator status={socketStatus} />
            <Button variant="ghost" size="icon" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
              {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </Button>
            <LogoMark className="hidden size-9 lg:block" />
          </div>
        </div>
      </header>

      <div className="mx-auto flex min-h-[calc(100dvh-5.5rem)] w-full max-w-[100rem] flex-col px-5 py-6">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-40" />
            <Skeleton className="h-64" />
          </div>
        ) : (
          <div className="grid flex-1 gap-6 lg:grid-cols-[1.35fr_1fr]">
            {/* Now serving — the biggest thing on the screen, readable across a room.
                A flex column so the token grows into whatever height the screen
                has and the counters stay pinned to the bottom of it. */}
            <section className="flex flex-col">
              <h2 className="flex items-center gap-3 text-[0.8125rem] font-semibold tracking-[0.1em] text-ink-3 uppercase">
                Now serving
                <span aria-hidden="true" className="h-px flex-1 bg-line" />
              </h2>
              <div className="mt-3 flex flex-1 flex-col justify-center gap-3">
                {serving.length === 0 && calling.length === 0 ? (
                  <div className="card">
                    <EmptyState
                      icon={<Clock className="size-5" />}
                      title="No one is being seen right now"
                      description="The next token will appear here the moment a doctor calls it."
                    />
                  </div>
                ) : (
                  <>
                    {calling.map((row) => (
                      <BoardToken
                        key={row.id}
                        token={row.token_code}
                        name={row.patient_display}
                        room={row.room}
                        doctor={row.doctor_name}
                        tone="calling"
                        size="lg"
                      />
                    ))}
                    {serving.map((row) => (
                      <BoardToken
                        key={row.id}
                        token={row.token_code}
                        name={row.patient_display}
                        room={row.room}
                        doctor={row.doctor_name}
                        tone="serving"
                        size="lg"
                      />
                    ))}
                  </>
                )}
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Waiting', value: data?.counts.waiting ?? 0 },
                  { label: 'Being seen', value: data?.counts.in_consultation ?? 0 },
                  { label: 'Seen today', value: data?.counts.completed ?? 0 },
                  {
                    label: 'Average wait',
                    value: formatMinutes(data?.average_wait_minutes),
                    wide: true,
                  },
                ].map((item) => (
                  <div key={item.label} className="card px-4 py-4 lg:px-5 lg:py-5">
                    <p className="text-[0.8125rem] font-medium tracking-wide text-ink-3">
                      {item.label}
                    </p>
                    <p className="tabular mt-1.5 text-2xl leading-none font-bold tracking-tight text-ink lg:text-4xl">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h2 className="flex items-center gap-3 text-[0.8125rem] font-semibold tracking-[0.1em] text-ink-3 uppercase">
                Next up
                <span aria-hidden="true" className="h-px flex-1 bg-line" />
              </h2>
              <div className="mt-3 space-y-2">
                {next.length === 0 ? (
                  <div className="card">
                    <EmptyState
                      icon={<Users className="size-5" />}
                      title="Nobody waiting"
                      description="Check in at reception to join the queue."
                      className="py-10"
                    />
                  </div>
                ) : (
                  next.map((row) => (
                    <BoardToken
                      key={row.id}
                      token={row.token_code}
                      name={row.patient_display}
                      room={row.room}
                      doctor={row.doctor_name}
                      tone="waiting"
                    />
                  ))
                )}
              </div>

              {data && data.by_doctor.length > 0 ? (
                <div className="card mt-6 overflow-hidden">
                  <p className="border-b border-line bg-surface-2 px-4 py-2.5 text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase">
                    By doctor
                  </p>
                  <ul className="divide-y divide-[var(--line)]">
                    {data.by_doctor.map((row) => (
                      <li
                        key={row.doctor_id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[0.875rem] font-medium text-ink">
                            {row.doctor_name}
                          </p>
                          <p className="text-xs text-ink-3">
                            {row.room ?? 'Room to be announced'} · about{' '}
                            {row.pace_minutes} min each
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="tabular text-sm font-bold text-ink">
                            {row.current_token ?? '—'}
                          </p>
                          <p className="tabular text-xs text-ink-3">{row.waiting} waiting</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line pt-5 text-xs text-ink-3">
          <Logo className="opacity-70" size="sm" />
          <span aria-hidden="true">·</span>
          <Link to="/display" className="hover:text-ink-2 hover:underline">
            Switch department
          </Link>
          <span aria-hidden="true">·</span>
          <span className="tabular">
            Updated {data ? new Date(data.generated_at).toLocaleTimeString() : '—'}
          </span>
        </div>
      </div>
    </div>
  )
}

/** A ticking wall clock for the board. */
function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return useMemo(
    () => now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
    [now],
  )
}
