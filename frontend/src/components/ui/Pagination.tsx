import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'

export function Pagination({
  page,
  pages,
  count,
  pageSize,
  onChange,
}: {
  page: number
  pages: number
  count: number
  pageSize: number
  onChange: (page: number) => void
}) {
  if (pages <= 1) {
    return (
      <p className="px-5 py-3 text-xs text-ink-3">
        {count} {count === 1 ? 'record' : 'records'}
      </p>
    )
  }
  const from = (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, count)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
      <p className="tabular text-xs text-ink-3">
        {from}–{to} of {count}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          icon={<ChevronLeft className="size-4" />}
        >
          Previous
        </Button>
        <span className="tabular px-1 text-xs text-ink-3">
          {page} / {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          Next
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  )
}
