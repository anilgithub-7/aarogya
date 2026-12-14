import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  BellRing,
  CalendarCheck,
  Clock,
  Monitor,
  ShieldCheck,
  Stethoscope,
  Ticket,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Button, Skeleton } from '@/components/ui'
import { DepartmentCard } from '@/components/domain'
import { LogoMark } from '@/components/layout'
import { useDepartments } from '@/features/catalog/hooks'

const steps = [
  {
    icon: <CalendarCheck className="size-5" />,
    title: 'Book a slot',
    body: 'Pick a department, a doctor and a time. You only ever see times that are genuinely free — the booking page and the server share one availability engine.',
  },
  {
    icon: <Ticket className="size-5" />,
    title: 'Check in, get a token',
    body: 'Reception checks you in and the system issues your token — CARD-014, on the slip and on your phone. The number stays yours all day.',
  },
  {
    icon: <TrendingUp className="size-5" />,
    title: 'Watch the queue move',
    body: 'Your place and your wait update live, from how fast consultations are actually finishing today — not from a figure on a noticeboard.',
  },
]

const assurances = [
  {
    icon: <Activity className="size-[1.1rem]" />,
    title: 'Honest waits',
    body: 'Estimates come from the measured median of today’s consultations, and say so when there is too little data to be sure.',
  },
  {
    icon: <BellRing className="size-[1.1rem]" />,
    title: 'Told before your turn',
    body: 'A message a couple of places ahead, by app, email or text — whichever you choose.',
  },
  {
    icon: <ShieldCheck className="size-[1.1rem]" />,
    title: 'Only your own record',
    body: 'Charts are scoped per person on the server. Another patient’s URL returns nothing at all.',
  },
  {
    icon: <Users className="size-[1.1rem]" />,
    title: 'Fair ordering',
    body: 'An emergency is seen first without renumbering anybody — the slip in your hand never stops matching the board.',
  },
]

export function LandingPage() {
  const { data: departments, isLoading } = useDepartments({ is_active: true })

  return (
    <>
      {/* ---------------------------------------------------------------- hero */}
      <section className="relative isolate overflow-hidden border-b border-line bg-surface">
        <div aria-hidden="true" className="aurora" />
        <div aria-hidden="true" className="grain absolute inset-0" />

        <div className="relative mx-auto grid w-full max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:py-24">
          <div className="rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-semibold text-ink-2 backdrop-blur">
              <span className="pulse-dot size-1.5 rounded-full bg-good text-good" />
              Live queues, updating as you watch
            </span>

            <h1 className="mt-6 text-[2.5rem] leading-[1.05] font-bold tracking-tight text-ink sm:text-[3.5rem]">
              Hospital visits
              <br />
              without the{' '}
              <span className="brand-text">guesswork</span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-2 sm:text-[1.0625rem]">
              Book an appointment, check in when you arrive, and follow your place in
              the queue in real time. Aarogya keeps the promise of a time and the
              reality of a waiting room in step — so nobody has to stand at a counter
              asking how long.
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <Link to="/register">
                <Button size="lg" icon={<CalendarCheck className="size-[1.1rem]" />}>
                  Book an appointment
                </Button>
              </Link>
              <Link to="/display">
                <Button size="lg" variant="outline" icon={<Monitor className="size-[1.1rem]" />}>
                  See live queues
                </Button>
              </Link>
            </div>

            <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4">
              {[
                { k: 'Wait estimates from', v: 'measured pace' },
                { k: 'Token numbers', v: 'never reused' },
                { k: 'Display boards', v: 'no sign-in' },
              ].map((item) => (
                <div key={item.k}>
                  <dt className="text-[0.6875rem] tracking-wide text-ink-3 uppercase">
                    {item.k}
                  </dt>
                  <dd className="text-sm font-semibold text-ink">{item.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* The hero shows the actual product, not an illustration of one. */}
          <div className="rise rise-2 relative">
            <div className="card relative mx-auto max-w-sm overflow-hidden shadow-[var(--shadow-float)]">
              <div className="flex items-center justify-between border-b border-line bg-surface-2 px-5 py-3">
                <span className="flex items-center gap-2 text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase">
                  <Stethoscope className="size-3.5" />
                  Cardiology
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-good-soft px-2 py-0.5 text-[0.6875rem] font-bold text-good-ink">
                  <span className="pulse-dot size-1.5 rounded-full bg-good" />
                  LIVE
                </span>
              </div>

              <div className="brand-gradient relative px-5 py-8 text-center text-white">
                <div aria-hidden="true" className="grain absolute inset-0" />
                <p className="relative text-[0.75rem] font-semibold tracking-[0.14em] uppercase opacity-80">
                  Now serving
                </p>
                <p className="tabular relative mt-1.5 text-[3.25rem] leading-none font-black tracking-tight">
                  CARD-011
                </p>
                <p className="relative mt-3 text-sm opacity-90">Room 204 · Dr. Aarav Sharma</p>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[var(--line)] text-center">
                {[
                  { label: 'Your token', value: 'CARD-014' },
                  { label: 'Place', value: '#3' },
                  { label: 'Wait', value: '~34m' },
                ].map((item) => (
                  <div key={item.label} className="px-2 py-4">
                    <p className="text-[0.6875rem] text-ink-3">{item.label}</p>
                    <p className="tabular mt-0.5 text-[0.9375rem] font-bold text-ink">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* A second card, half-seen behind the first: depth without clutter. */}
            <div
              aria-hidden="true"
              className="card absolute -top-5 left-1/2 -z-10 h-24 w-[19rem] -translate-x-1/2 opacity-60"
            />
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- how it works */}
      <section className="mx-auto w-full max-w-7xl px-4 py-18 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-[1.75rem] font-bold tracking-tight text-ink sm:text-3xl">
            Three steps, and no counter queue
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            The whole journey, from choosing a time to being called into the room.
          </p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {steps.map((step, index) => (
            <div key={step.title} className="card relative overflow-hidden p-6 transition-shadow hover:shadow-[var(--shadow-float)]">
              <span
                aria-hidden="true"
                className="tabular absolute -top-3 right-4 text-[4.5rem] leading-none font-black text-surface-3 select-none"
              >
                {index + 1}
              </span>
              <span className="brand-gradient relative grid size-11 place-items-center rounded-md text-white shadow-[var(--shadow-accent)]">
                {step.icon}
              </span>
              <h3 className="relative mt-5 text-base font-semibold text-ink">{step.title}</h3>
              <p className="relative mt-2 text-sm leading-relaxed text-ink-2">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ assurances */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto w-full max-w-7xl px-4 py-18 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[22rem_1fr] lg:items-start">
            <div>
              <LogoMark className="size-11 text-xl" />
              <h2 className="mt-5 text-[1.75rem] font-bold tracking-tight text-ink">
                Built to be trusted on a busy morning
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">
                A queue system is only worth having if the number on the screen and
                the number in your hand always agree. These are the four places that
                usually breaks — and what Aarogya does instead.
              </p>
            </div>

            <ul className="grid gap-4 sm:grid-cols-2">
              {assurances.map((item) => (
                <li
                  key={item.title}
                  className="rounded-lg border border-line bg-surface-2 p-5 transition-colors hover:border-line-strong"
                >
                  <span className="grid size-9 place-items-center rounded-md bg-accent-soft text-accent-soft-ink">
                    {item.icon}
                  </span>
                  <h3 className="mt-3.5 text-sm font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-2">
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- departments */}
      <section className="mx-auto w-full max-w-7xl px-4 py-18 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[1.75rem] font-bold tracking-tight text-ink">Departments</h2>
            <p className="mt-1.5 text-sm text-ink-2">
              Choose one to see its doctors and the next free slot.
            </p>
          </div>
          <Link
            to="/departments"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
          >
            All departments <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading
            ? Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-44" />
              ))
            : departments
                ?.slice(0, 6)
                .map((department) => (
                  <DepartmentCard key={department.id} department={department} />
                ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ CTA */}
      <section className="mx-auto w-full max-w-7xl px-4 pb-18 sm:px-6">
        <div className="brand-gradient relative isolate overflow-hidden rounded-2xl px-8 py-12 text-white">
          <div aria-hidden="true" className="grain absolute inset-0" />
          <div className="relative flex flex-wrap items-center justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="text-2xl font-bold tracking-tight">Running a waiting room?</h2>
              <p className="mt-3 text-sm leading-relaxed opacity-90">
                Open the display board on any screen in the department. It needs no
                sign-in, shows the token being served and who is next, and redraws
                itself the instant the queue moves — with a patient’s full name never
                on it.
              </p>
            </div>
            <Link
              to="/display"
              className="inline-flex h-12 shrink-0 items-center gap-2.5 rounded-md bg-white px-6 text-[0.9375rem] font-semibold text-ink shadow-lg transition-transform hover:-translate-y-0.5"
            >
              <Clock className="size-[1.1rem]" />
              Open a display board
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
