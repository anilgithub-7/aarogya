import { useState } from 'react'
import { toast } from 'sonner'
import {
  Copy,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  UserMinus,
} from 'lucide-react'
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
  Textarea,
} from '@/components/ui'
import { useDepartments, useDoctors, useRooms } from '@/features/catalog/hooks'
import {
  type DoctorInput,
  useDeactivateDoctor,
  useSaveDoctor,
} from '@/features/admin/hooks'
import { errorMessage } from '@/lib/api'
import { formatMoney } from '@/lib/utils'
import type { Doctor } from '@/types/api'

export function AdminDoctorsPage() {
  const [search, setSearch] = useState('')
  const [departmentId, setDepartmentId] = useState<number | null>(null)
  const [editing, setEditing] = useState<Doctor | 'new' | null>(null)
  const [deactivating, setDeactivating] = useState<Doctor | null>(null)
  const [password, setPassword] = useState<{ name: string; email: string; value: string } | null>(
    null,
  )

  const { data: departments } = useDepartments()
  const { data, isLoading, error, refetch } = useDoctors({
    search: search.trim() || undefined,
    department: departmentId ?? undefined,
  })
  const deactivate = useDeactivateDoctor()

  async function confirmDeactivate() {
    if (!deactivating) return
    try {
      await deactivate.mutateAsync(deactivating.id)
      toast.success(`${deactivating.display_name} deactivated`)
      setDeactivating(null)
    } catch (requestError) {
      toast.error('Could not deactivate', { description: errorMessage(requestError) })
    }
  }

  return (
    <>
      <PageHeader
        title="Doctors"
        subtitle="Clinical profiles and the accounts attached to them."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            Add a doctor
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Input
          label="Search"
          leading={<Search className="size-4" />}
          placeholder="Name, specialisation or department"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          wrapperClassName="w-full sm:w-80"
        />
        <Select
          label="Department"
          value={departmentId ?? ''}
          onChange={(event) =>
            setDepartmentId(event.target.value ? Number(event.target.value) : null)
          }
          wrapperClassName="w-full sm:w-56"
        >
          <option value="">Every department</option>
          {departments?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </div>

      <Card>
        <CardHeader
          title="Clinical staff"
          action={data ? <Badge tone="neutral">{data.length} listed</Badge> : undefined}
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
          ) : (data?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Stethoscope className="size-6" />}
              title={search ? 'Nobody matches that' : 'No doctors yet'}
              description="A doctor needs a department before patients can book with them."
              className="py-12"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Doctor</TH>
                    <TH>Department</TH>
                    <TH>Licence</TH>
                    <TH numeric>Fee</TH>
                    <TH numeric>Slot</TH>
                    <TH>Booking</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {data?.map((row) => (
                    <TR key={row.id}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <Avatar name={row.user.full_name} src={row.user.avatar} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">
                              {row.display_name}
                            </span>
                            <span className="block truncate text-xs text-ink-3">
                              {row.specialization} · {row.years_of_experience}y ·{' '}
                              {row.user.email}
                            </span>
                          </span>
                        </span>
                      </TD>
                      <TD>
                        <span className="block">{row.department.name}</span>
                        <span className="block text-xs text-ink-3">{row.room_name ?? '—'}</span>
                      </TD>
                      <TD>
                        <span className="tabular text-xs">{row.license_number ?? '—'}</span>
                      </TD>
                      <TD numeric>{formatMoney(row.consultation_fee)}</TD>
                      <TD numeric>
                        <span className="tabular">{row.slot_duration_minutes} min</span>
                      </TD>
                      <TD>
                        <span className="flex flex-wrap gap-1.5">
                          {row.is_accepting_appointments ? (
                            <Badge tone="good">Open</Badge>
                          ) : (
                            <Badge tone="neutral">Closed</Badge>
                          )}
                          {row.accepts_walk_ins ? <Badge tone="info">Walk-ins</Badge> : null}
                        </span>
                      </TD>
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
                            aria-label={`Deactivate ${row.display_name}`}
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
        <DoctorModal
          doctor={editing === 'new' ? null : editing}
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
        title="Deactivate this doctor?"
        message={
          <>
            <strong className="text-ink">{deactivating?.display_name}</strong> can no
            longer sign in and takes no new bookings. Appointments already in the
            diary are untouched — move or cancel those first if the doctor has gone
            for good.
          </>
        }
      />

      <PasswordModal detail={password} onClose={() => setPassword(null)} />
    </>
  )
}

function DoctorModal({
  doctor,
  onClose,
  onPassword,
}: {
  doctor: Doctor | null
  onClose: () => void
  onPassword: (detail: { name: string; email: string; value: string }) => void
}) {
  const { data: departments } = useDepartments()
  const save = useSaveDoctor()
  const [form, setForm] = useState<DoctorInput>({
    email: doctor?.user.email ?? '',
    full_name: doctor?.user.full_name ?? '',
    phone: doctor?.user.phone ?? '',
    password: '',
    department: doctor?.department.id ?? 0,
    room: doctor?.room ?? null,
    specialization: doctor?.specialization ?? '',
    qualifications: doctor?.qualifications ?? '',
    license_number: doctor?.license_number ?? '',
    years_of_experience: doctor?.years_of_experience ?? 0,
    bio: doctor?.bio ?? '',
    languages: doctor?.languages ?? '',
    consultation_fee: doctor?.consultation_fee ?? '500',
    slot_duration_minutes: doctor?.slot_duration_minutes ?? 15,
    avg_consultation_minutes: doctor?.avg_consultation_minutes ?? 12,
    is_accepting_appointments: doctor?.is_accepting_appointments ?? true,
    accepts_walk_ins: doctor?.accepts_walk_ins ?? true,
  })
  const { data: rooms } = useRooms({ department: form.department || undefined })

  function set<K extends keyof DoctorInput>(key: K, value: DoctorInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit() {
    try {
      const payload: Partial<DoctorInput> & { id?: number } = { id: doctor?.id, ...form }
      if (!payload.password) delete payload.password
      const saved = await save.mutateAsync(payload)
      if (saved.generated_password) {
        onPassword({
          name: saved.display_name,
          email: form.email,
          value: saved.generated_password,
        })
      } else {
        toast.success(doctor ? 'Doctor updated' : 'Doctor created')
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
      size="lg"
      title={doctor ? `Edit ${doctor.display_name}` : 'Add a doctor'}
      description={
        doctor
          ? undefined
          : 'Creates the sign-in account and the clinical profile in one go. Leave the password blank and one is generated for you.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            {doctor ? 'Save changes' : 'Create doctor'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="space-y-3">
          <h4 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">Account</h4>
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
              placeholder={doctor ? 'Leave blank to keep the current one' : 'Generated if blank'}
              hint="They are asked to change it at first sign-in either way."
              value={form.password ?? ''}
              onChange={(event) => set('password', event.target.value)}
            />
          </div>
        </section>

        <section className="space-y-3">
          <h4 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">Clinical</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Department"
              required
              value={form.department || ''}
              onChange={(event) => {
                set('department', Number(event.target.value))
                set('room', null)
              }}
            >
              <option value="">Choose a department</option>
              {departments?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <Select
              label="Usual room"
              value={form.room ?? ''}
              onChange={(event) => set('room', event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">No fixed room</option>
              {rooms?.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </Select>
            <Input
              label="Specialisation"
              required
              placeholder="Interventional cardiology"
              value={form.specialization}
              onChange={(event) => set('specialization', event.target.value)}
            />
            <Input
              label="Licence number"
              required
              hint="Unique. Never shown to patients."
              value={form.license_number}
              onChange={(event) => set('license_number', event.target.value)}
            />
            <Input
              label="Qualifications"
              placeholder="MBBS, MD"
              value={form.qualifications ?? ''}
              onChange={(event) => set('qualifications', event.target.value)}
            />
            <Input
              label="Languages"
              placeholder="English, Hindi, Nepali"
              value={form.languages ?? ''}
              onChange={(event) => set('languages', event.target.value)}
            />
            <Input
              label="Years of experience"
              type="number"
              min={0}
              value={form.years_of_experience ?? 0}
              onChange={(event) => set('years_of_experience', Number(event.target.value))}
            />
            <Input
              label="Consultation fee"
              type="number"
              min={0}
              step="0.01"
              value={form.consultation_fee}
              onChange={(event) => set('consultation_fee', event.target.value)}
            />
            <Input
              label="Slot length"
              type="number"
              min={5}
              max={120}
              step={5}
              hint="How long each bookable slot is."
              value={form.slot_duration_minutes ?? 15}
              onChange={(event) => set('slot_duration_minutes', Number(event.target.value))}
            />
            <Input
              label="Expected consultation"
              type="number"
              min={1}
              max={240}
              hint="A starting estimate only — measured pace overrides it after three patients."
              value={form.avg_consultation_minutes ?? 12}
              onChange={(event) => set('avg_consultation_minutes', Number(event.target.value))}
            />
          </div>

          <Textarea
            label="Bio"
            rows={3}
            hint="Shown on the public doctor directory."
            value={form.bio ?? ''}
            onChange={(event) => set('bio', event.target.value)}
          />

          <div className="space-y-1">
            <Checkbox
              label="Taking appointments"
              description="Turn off for leave or a closed list — existing bookings are unaffected."
              checked={Boolean(form.is_accepting_appointments)}
              onChange={(event) => set('is_accepting_appointments', event.target.checked)}
            />
            <Checkbox
              label="Takes walk-ins"
              description="Lets the front desk slot someone in without a booking."
              checked={Boolean(form.accepts_walk_ins)}
              onChange={(event) => set('accepts_walk_ins', event.target.checked)}
            />
          </div>
        </section>

        {!doctor ? (
          <Alert tone="info">
            A new doctor has no working week yet, so nothing is bookable until
            hours are set — they can do that themselves from <em>My schedule</em>.
          </Alert>
        ) : null}
      </div>
    </Modal>
  )
}

/**
 * The generated password, shown exactly once.
 *
 * It is not stored anywhere readable after this, which is the point: there is no
 * screen that can later leak it, so it has to be handed over now.
 */
export function PasswordModal({
  detail,
  onClose,
}: {
  detail: { name: string; email: string; value: string } | null
  onClose: () => void
}) {
  return (
    <Modal
      open={Boolean(detail)}
      onClose={onClose}
      size="sm"
      title="Account created"
      description="This password is shown once and cannot be retrieved later."
      footer={
        <Button className="w-full" onClick={onClose}>
          I have passed it on
        </Button>
      }
    >
      {detail ? (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-ink">{detail.name}</p>
            <p className="text-sm text-ink-3">{detail.email}</p>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-line-strong bg-surface-inset px-3 py-2.5">
            <KeyRound className="size-4 shrink-0 text-ink-3" />
            <code className="tabular flex-1 text-base font-bold tracking-wide text-ink">
              {detail.value}
            </code>
            <Button
              size="sm"
              variant="ghost"
              icon={<Copy className="size-3.5" />}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(detail.value)
                  toast.success('Copied')
                } catch {
                  toast.error('Could not copy — select it and copy by hand')
                }
              }}
            >
              Copy
            </Button>
          </div>
          <Alert tone="warning">
            They will be asked to change it the first time they sign in. Send it
            over something you trust.
          </Alert>
        </div>
      ) : null}
    </Modal>
  )
}
