import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { EmptyState, ErrorState, Input, Select, Skeleton } from '@/components/ui'
import { DoctorCard } from '@/components/domain'
import { useDepartments, useDoctors } from '@/features/catalog/hooks'
import { errorMessage } from '@/lib/api'

export function DoctorsPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')

  const departmentId = params.get('department')
  const { data: departments } = useDepartments({ is_active: true })
  const { data, isLoading, error, refetch } = useDoctors({
    department: departmentId ? Number(departmentId) : undefined,
    search: search.trim() || undefined,
    ordering: '-years_of_experience',
  })

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Find a doctor</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-3">
        Pick a doctor to see their available times. You will need an account to confirm a
        booking.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Input
          placeholder="Name, specialisation…"
          leading={<Search className="size-4" />}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          wrapperClassName="w-full sm:w-72"
          aria-label="Search doctors"
        />
        <Select
          value={departmentId ?? ''}
          onChange={(event) => {
            const next = new URLSearchParams(params)
            if (event.target.value) next.set('department', event.target.value)
            else next.delete('department')
            setParams(next, { replace: true })
          }}
          wrapperClassName="w-full sm:w-56"
          aria-label="Filter by department"
        >
          <option value="">All departments</option>
          {departments?.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-8">
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-72" />
            ))}
          </div>
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={refetch} />
        ) : (data?.length ?? 0) === 0 ? (
          <EmptyState
            title="No doctors found"
            description="Try another department, or clear the filters."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data?.map((doctor) => (
              <DoctorCard
                key={doctor.id}
                doctor={doctor}
                onBook={(selected) => navigate(`/book?doctor=${selected.id}`)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
