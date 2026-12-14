import { useState } from 'react'
import { toast } from 'sonner'
import { Pencil, Plus, Search, UserCog, UserMinus } from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmModal,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  SkeletonRows,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from '@/components/ui'
import { useDepartments } from '@/features/catalog/hooks'
import { useStaff } from '@/features/auth/hooks'
import { type StaffInput, useDeactivateStaff, useSaveStaff } from '@/features/admin/hooks'
import { PasswordModal } from './Doctors'
import { errorMessage } from '@/lib/api'
import { formatDate } from '@/lib/utils'
import type { StaffMember } from '@/types/api'

const roles = [
  { value: 'RECEPTIONIST', label: 'Receptionist' },
  { value: 'NURSE', label: 'Nurse' },
  { value: 'ADMIN', label: 'Administrator' },
] as const

export function AdminStaffPage() {
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<StaffMember | 'new' | null>(null)
  const [deactivating, setDeactivating] = useState<StaffMember | null>(null)
  const [password, setPassword] = useState<{ name: string; email: string; value: string } | null>(
    null,
  )

  const { data, isLoading, error, refetch } = useStaff({ search: search.trim() || undefined })
  const deactivate = useDeactivateStaff()

  async function confirmDeactivate() {
    if (!deactivating) return
    try {
      await deactivate.mutateAsync(deactivating.id)
      toast.success(`${deactivating.user.full_name} deactivated`)
      setDeactivating(null)
    } catch (requestError) {
      toast.error('Could not deactivate', { description: errorMessage(requestError) })
    }
  }

  return (
    <>
      <PageHeader
        title="Staff"
        subtitle="Front desk, nursing and administration accounts."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            Add a staff account
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Staff accounts"
          action={
            <Input
              leading={<Search className="size-4" />}
              placeholder="Name, email or employee ID"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              wrapperClassName="w-full sm:w-72"
              aria-label="Search staff"
            />
          }
        />
        <CardBody className="p-0">
          {isLoading ? (
            <div className="p-4">
              <SkeletonRows rows={5} />
            </div>
          ) : error ? (
            <div className="p-4">
              <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
            </div>
          ) : (data?.results.length ?? 0) === 0 ? (
            <EmptyState
              icon={<UserCog className="size-6" />}
              title={search ? 'Nobody matches that' : 'No staff accounts yet'}
              description="Receptionists check patients in; nurses can manage queues if you let them."
              className="py-12"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Person</TH>
                    <TH>Role</TH>
                    <TH>Department</TH>
                    <TH>Employee ID</TH>
                    <TH>Queue rights</TH>
                    <TH>Added</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {data?.results.map((row) => (
                    <TR key={row.id}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <Avatar name={row.user.full_name} src={row.user.avatar} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">
                              {row.user.full_name}
                            </span>
                            <span className="block truncate text-xs text-ink-3">
                              {row.user.email}
                            </span>
                          </span>
                        </span>
                      </TD>
                      <TD>
                        <Badge tone={row.user.role === 'ADMIN' ? 'accent' : 'neutral'}>
                          {roles.find((item) => item.value === row.user.role)?.label ??
                            row.user.role}
                        </Badge>
                      </TD>
                      <TD>{row.department?.name ?? 'Hospital-wide'}</TD>
                      <TD>
                        <span className="tabular text-xs">{row.employee_id ?? '—'}</span>
                      </TD>
                      <TD>
                        {row.can_manage_queue ? (
                          <Badge tone="good">Can manage</Badge>
                        ) : (
                          <Badge tone="neutral">View only</Badge>
                        )}
                      </TD>
                      <TD>{formatDate(row.created_at)}</TD>
                      <TD>
                        <span className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Pencil className="size-3.5" />}
                            onClick={() => setEditing(row)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Deactivate ${row.user.full_name}`}
                            onClick={() => setDeactivating(row)}
                          >
                            <UserMinus className="size-4" />
                          </Button>
                        </span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      {editing ? (
        <StaffModal
          member={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onPassword={setPassword}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(deactivating)}
        onClose={() => setDeactivating(null)}
        onConfirm={confirmDeactivate}
        tone="danger"
        loading={deactivate.isPending}
        confirmLabel="Deactivate"
        title="Deactivate this account?"
        message={
          <>
            <strong className="text-ink">{deactivating?.user.full_name}</strong> can no
            longer sign in. Everything they did stays in the audit log under their
            name.
          </>
        }
      />

      <PasswordModal detail={password} onClose={() => setPassword(null)} />
    </>
  )
}

function StaffModal({
  member,
  onClose,
  onPassword,
}: {
  member: StaffMember | null
  onClose: () => void
  onPassword: (detail: { name: string; email: string; value: string }) => void
}) {
  const { data: departments } = useDepartments()
  const save = useSaveStaff()
  const [form, setForm] = useState<StaffInput>({
    email: member?.user.email ?? '',
    full_name: member?.user.full_name ?? '',
    phone: member?.user.phone ?? '',
    password: '',
    role: (member?.user.role as StaffInput['role']) ?? 'RECEPTIONIST',
    department: member?.department?.id ?? null,
    designation: member?.designation ?? '',
    employee_id: member?.employee_id ?? '',
    can_manage_queue: member?.can_manage_queue ?? true,
  })

  function set<K extends keyof StaffInput>(key: K, value: StaffInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit() {
    try {
      const payload: Partial<StaffInput> & { id?: number } = { id: member?.id, ...form }
      if (!payload.password) delete payload.password
      // The role lives on the user, and the server will not move an existing one.
      if (member) delete payload.role
      const saved = await save.mutateAsync(payload)
      if (saved.generated_password) {
        onPassword({
          name: form.full_name,
          email: form.email,
          value: saved.generated_password,
        })
      } else {
        toast.success(member ? 'Account updated' : 'Account created')
      }
      onClose()
    } catch (error) {
      toast.error('Could not save', { description: errorMessage(error) })
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={member ? `Edit ${member.user.full_name}` : 'Add a staff account'}
      description={
        member ? undefined : 'Leave the password blank and one is generated for you.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            {member ? 'Save changes' : 'Create account'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Full name"
            required
            value={form.full_name}
            onChange={(event) => set('full_name', event.target.value)}
          />
          <Input
            label="Email"
            type="email"
            required
            value={form.email}
            onChange={(event) => set('email', event.target.value)}
          />
          <Input
            label="Phone"
            value={form.phone ?? ''}
            onChange={(event) => set('phone', event.target.value)}
          />
          <Input
            label="Password"
            type="password"
            placeholder={member ? 'Leave blank to keep the current one' : 'Generated if blank'}
            value={form.password ?? ''}
            onChange={(event) => set('password', event.target.value)}
          />
          <Select
            label="Role"
            disabled={Boolean(member)}
            hint={member ? 'Changing a role is a separate, deliberate act.' : undefined}
            value={form.role}
            onChange={(event) => set('role', event.target.value as StaffInput['role'])}
          >
            {roles.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </Select>
          <Select
            label="Department"
            hint="Leave blank for someone who works across the hospital."
            value={form.department ?? ''}
            onChange={(event) =>
              set('department', event.target.value ? Number(event.target.value) : null)
            }
          >
            <option value="">Hospital-wide</option>
            {departments?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
          <Input
            label="Designation"
            placeholder="Senior receptionist"
            value={form.designation ?? ''}
            onChange={(event) => set('designation', event.target.value)}
          />
          <Input
            label="Employee ID"
            value={form.employee_id ?? ''}
            onChange={(event) => set('employee_id', event.target.value)}
          />
        </div>

        <Checkbox
          label="Can manage queues"
          description="Call, recall, reorder and release patients. Starting and completing a consultation stays with the doctor."
          checked={Boolean(form.can_manage_queue)}
          onChange={(event) => set('can_manage_queue', event.target.checked)}
        />

        {form.role === 'ADMIN' ? (
          <Alert tone="warning" title="Administrators can do everything">
            That includes creating other administrators and reading the audit log.
            Give it out sparingly.
          </Alert>
        ) : null}
      </div>
    </Modal>
  )
}
