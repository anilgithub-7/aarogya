import { useState } from 'react'
import { Search } from 'lucide-react'
import { EmptyState, ErrorState, Input, Skeleton } from '@/components/ui'
import { DepartmentCard } from '@/components/domain'
import { useDepartments } from '@/features/catalog/hooks'
import { errorMessage } from '@/lib/api'

export function DepartmentsPage() {
  const [search, setSearch] = useState('')
  const { data, isLoading, error, refetch } = useDepartments({ is_active: true })

  const filtered = (data ?? []).filter((department) => {
    const needle = search.trim().toLowerCase()
    if (!needle) return true
    return (
      department.name.toLowerCase().includes(needle) ||
      department.code.toLowerCase().includes(needle) ||
      department.description.toLowerCase().includes(needle)
    )
  })

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Departments</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-3">
        Every department issues its own token series, so your ticket always tells you
        which queue you are in.
      </p>

      <div className="mt-6 max-w-sm">
        <Input
          placeholder="Search departments…"
          leading={<Search className="size-4" />}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search departments"
        />
      </div>

      <div className="mt-8">
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-44" />
            ))}
          </div>
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={refetch} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No departments match that"
            description="Try a different word, or clear the search."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((department) => (
              <DepartmentCard key={department.id} department={department} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
