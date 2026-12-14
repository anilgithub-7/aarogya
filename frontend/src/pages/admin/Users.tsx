import { useState } from 'react'
import { toast } from 'sonner'
import { Search, ShieldCheck, UserCheck, UserX, Users } from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Avatar,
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
  Select,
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
import { useSetUserActive, useUsers } from '@/features/auth/hooks'
import { errorMessage } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { formatDate, fromNow } from '@/lib/utils'
import type { Me, Role } from '@/types/api'

type Status = 'all' | 'active' | 'inactive'

const statusTabs: TabItem<Status>[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Deactivated' },
]

const roleOptions: { value: Role | ''; label: string }[] = [
  { value: '', label: 'Every role' },
  { value: 'PATIENT', label: 'Patients' },
  { value: 'DOCTOR', label: 'Doctors' },
  { value: 'RECEPTIONIST', label: 'Receptionists' },
  { value: 'NURSE', label: 'Nurses' },
  { value: 'ADMIN', label: 'Administrators' },
]

const roleTone: Record<Role, 'accent' | 'info' | 'neutral' | 'good'> = {
  ADMIN: 'accent',
  DOCTOR: 'info',
  RECEPTIONIST: 'neutral',
  NURSE: 'neutral',
  PATIENT: 'good',
}

/**
 * Every account, in one flat list.
 *
 * Deliberately read-only apart from the active switch: a role change rewrites
 * what somebody can see across the whole system, so it is done by creating the
 * right kind of account rather than by flipping a dropdown here.
 */
export function AdminUsersPage() {
  const me = useAuth((state) => state.user)
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<Role | ''>('')
  const [status, setStatus] = useState<Status>('all')
  const [page, setPage] = useState(1)
  const [target, setTarget] = useState<Me | null>(null)

  const { data, isLoading, error, refetch } = useUsers({
    search: search.trim() || undefined,
    role: role || undefined,
    is_active: status === 'all' ? undefined : status === 'active',
    page,
  })
  const setActive = useSetUserActive()

  async function confirmToggle() {
    if (!target) return
    try {
      await setActive.mutateAsync({ id: target.id, is_active: !target.is_active })
      toast.success(target.is_active ? 'Account deactivated' : 'Account reactivated')
      setTarget(null)
    } catch (requestError) {
      toast.error('Could not change that', { description: errorMessage(requestError) })
    }
  }

  return (
    <>
      <PageHeader title="Accounts" subtitle="Every sign-in the system knows about." />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Input
          label="Search"
          leading={<Search className="size-4" />}
          placeholder="Name, email or phone"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          wrapperClassName="w-full sm:w-72"
        />
        <Select
          label="Role"
          value={role}
          onChange={(event) => {
            setRole(event.target.value as Role | '')
            setPage(1)
          }}
          wrapperClassName="w-full sm:w-48"
        >
          {roleOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <div className="pb-0.5">
          <Tabs
            items={statusTabs}
            value={status}
            onChange={(value) => {
              setStatus(value)
              setPage(1)
            }}
          />
        </div>
      </div>

      <Card>
        <CardHeader
          title="All accounts"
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
          ) : (data?.results.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Users className="size-6" />}
              title="No accounts match those filters"
              className="py-12"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Person</TH>
                    <TH>Role</TH>
                    <TH>Status</TH>
                    <TH>Joined</TH>
                    <TH>Last seen</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {data?.results.map((row) => (
                    <TR key={row.id}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <Avatar name={row.full_name} src={row.avatar} size="sm" />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-medium text-ink">
                                {row.full_name}
                              </span>
                              {row.is_superuser ? (
                                <span
                                  className="shrink-0 text-accent"
                                  title="Superuser — can do everything"
                                >
                                  <ShieldCheck className="size-3.5" />
                                  <span className="sr-only">Superuser</span>
                                </span>
                              ) : null}
                              {row.id === me?.id ? (
                                <Badge tone="accent">You</Badge>
                              ) : null}
                            </span>
                            <span className="block truncate text-xs text-ink-3">
                              {row.email}
                              {row.phone ? ` · ${row.phone}` : ''}
                            </span>
                          </span>
                        </span>
                      </TD>
                      <TD>
                        <Badge tone={roleTone[row.role] ?? 'neutral'}>{row.role_display}</Badge>
                      </TD>
                      <TD>
                        <span className="flex flex-wrap gap-1.5">
                          {row.is_active ? (
                            <Badge tone="good" icon={<UserCheck className="size-3" />}>
                              Active
                            </Badge>
                          ) : (
                            <Badge tone="critical" icon={<UserX className="size-3" />}>
                              Deactivated
                            </Badge>
                          )}
                          {row.must_change_password ? (
                            <Badge tone="warning">Must change password</Badge>
                          ) : null}
                        </span>
                      </TD>
                      <TD>{formatDate(row.date_joined)}</TD>
                      <TD>{row.last_seen_at ? fromNow(row.last_seen_at) : 'Never'}</TD>
                      <TD>
                        {row.id === me?.id ? (
                          <span className="text-xs text-ink-3">—</span>
                        ) : (
                          <Button
                            size="sm"
                            variant={row.is_active ? 'ghost' : 'outline'}
                            onClick={() => setTarget(row)}
                          >
                            {row.is_active ? 'Deactivate' : 'Reactivate'}
                          </Button>
                        )}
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

      <Alert tone="info" className="mt-5">
        Deactivating is not deleting. The account cannot sign in, but every
        appointment, token and audit entry under it stays — a patient record that
        vanished would be worse than one that is closed.
      </Alert>

      <ConfirmModal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        onConfirm={confirmToggle}
        tone={target?.is_active ? 'danger' : 'primary'}
        loading={setActive.isPending}
        confirmLabel={target?.is_active ? 'Deactivate account' : 'Reactivate account'}
        title={target?.is_active ? 'Deactivate this account?' : 'Reactivate this account?'}
        message={
          <>
            <strong className="text-ink">{target?.full_name}</strong> ({target?.email}){' '}
            {target?.is_active
              ? 'will be signed out and unable to sign back in.'
              : 'will be able to sign in again with their existing password.'}
          </>
        }
      />
    </>
  )
}
