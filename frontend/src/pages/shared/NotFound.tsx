import { Link } from 'react-router-dom'
import { ArrowLeft, Compass } from 'lucide-react'
import { homePathFor, useAuth } from '@/stores/auth'

export function NotFoundPage() {
  const user = useAuth((state) => state.user)

  return (
    <main className="grid min-h-dvh place-items-center bg-surface-2 px-6">
      <div className="w-full max-w-md text-center">
        <span className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-accent-soft text-accent-soft-ink">
          <Compass className="size-6" />
        </span>
        <p className="tabular text-sm font-semibold tracking-wider text-ink-3 uppercase">
          404
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
          That page is not here
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-3">
          The link may be out of date, or the page may only be open to a
          different kind of account.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to={user ? homePathFor(user) : '/'}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink shadow-sm transition-[filter] hover:brightness-110"
          >
            <ArrowLeft className="size-4" />
            {user ? 'Back to your dashboard' : 'Back to the home page'}
          </Link>
          <Link
            to="/display"
            className="inline-flex h-10 items-center rounded-md border border-line-strong px-4 text-sm font-semibold text-ink-2 transition-colors hover:bg-surface-2"
          >
            Display board
          </Link>
        </div>
      </div>
    </main>
  )
}
