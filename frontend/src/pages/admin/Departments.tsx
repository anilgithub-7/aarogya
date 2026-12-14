import { useState } from 'react'
import { toast } from 'sonner'
import {
  Building2,
  DoorClosed,
  Pencil,
  Plus,
  Siren,
  Trash2,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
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
  Textarea,
} from '@/components/ui'
import { useDepartments } from '@/features/catalog/hooks'
import {
  type DepartmentInput,
  type RoomInput,
  useDeleteDepartment,
  useDeleteRoom,
  useSaveDepartment,
  useSaveRoom,
} from '@/features/admin/hooks'
import { errorMessage } from '@/lib/api'
import type { Department, Room } from '@/types/api'

/** Six hues wide apart on the wheel, so two departments are never confusable. */
const swatches = [
  '#0f766e',
  '#257de0',
  '#b4418f',
  '#c2410c',
  '#15803d',
  '#6d28d9',
  '#a16207',
  '#be123c',
]

export function AdminDepartmentsPage() {
  const { data, isLoading, error, refetch } = useDepartments()
  const [editing, setEditing] = useState<Department | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Department | null>(null)
  const [roomFor, setRoomFor] = useState<{ department: Department; room: Room | null } | null>(null)

  const remove = useDeleteDepartment()

  async function confirmDelete() {
    if (!deleting) return
    try {
      await remove.mutateAsync(deleting.id)
      toast.success(`${deleting.name} archived`)
      setDeleting(null)
    } catch (requestError) {
      toast.error('Could not archive that department', {
        description: errorMessage(requestError),
      })
    }
  }

  return (
    <>
      <PageHeader
        title="Departments"
        subtitle="Clinics, their rooms, and the colour each wears on the display boards."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            New department
          </Button>
        }
      />

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Building2 className="size-6" />}
          title="No departments yet"
          description="A department is the unit a queue belongs to, so start here."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data?.map((department) => (
            <Card key={department.id}>
              <CardHeader
                title={
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="size-3 rounded-full"
                      style={{ background: department.color || 'var(--accent)' }}
                    />
                    {department.name}
                  </span>
                }
                subtitle={
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="tabular">{department.code}</span>
                    {department.floor ? <span>· {department.floor}</span> : null}
                    {department.phone_extension ? <span>· ext {department.phone_extension}</span> : null}
                  </span>
                }
                action={
                  <span className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Pencil className="size-3.5" />}
                      onClick={() => setEditing(department)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Archive ${department.name}`}
                      onClick={() => setDeleting(department)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </span>
                }
              />
              <CardBody className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {department.is_active ? (
                    <Badge tone="good">Active</Badge>
                  ) : (
                    <Badge tone="neutral">Archived</Badge>
                  )}
                  {department.is_emergency ? (
                    <Badge tone="critical" icon={<Siren className="size-3" />}>
                      Emergency
                    </Badge>
                  ) : null}
                  {department.accepts_walk_ins ? (
                    <Badge tone="info">Walk-ins</Badge>
                  ) : (
                    <Badge tone="neutral">Booking only</Badge>
                  )}
                  <Badge tone="accent">
                    {department.doctor_count}{' '}
                    {department.doctor_count === 1 ? 'doctor' : 'doctors'}
                  </Badge>
                </div>

                {department.description ? (
                  <p className="text-sm leading-relaxed text-ink-3">{department.description}</p>
                ) : null}

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
                      Rooms
                    </h4>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Plus className="size-3.5" />}
                      onClick={() => setRoomFor({ department, room: null })}
                    >
                      Add room
                    </Button>
                  </div>
                  {department.rooms.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line px-3 py-3 text-xs text-ink-3">
                      No rooms yet. Tokens still work without one — the board simply
                      shows no room against a call.
                    </p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {department.rooms.map((room) => (
                        <li key={room.id}>
                          <button
                            type="button"
                            onClick={() => setRoomFor({ department, room })}
                            className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:border-accent hover:text-ink"
                          >
                            <DoorClosed className="size-3.5 text-ink-3" />
                            {room.name}
                            {!room.is_active ? (
                              <span className="text-ink-3">(closed)</span>
                            ) : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {editing ? (
        <DepartmentModal
          department={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      {roomFor ? (
        <RoomModal
          department={roomFor.department}
          room={roomFor.room}
          onClose={() => setRoomFor(null)}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        tone="danger"
        loading={remove.isPending}
        confirmLabel="Archive department"
        title="Archive this department?"
        message={
          <>
            <strong className="text-ink">{deleting?.name}</strong> disappears from the
            public pages and from new bookings. Nothing historic is deleted —
            appointments and tokens already recorded against it stay exactly as they
            are.
          </>
        }
      />
    </>
  )
}

function DepartmentModal({
  department,
  onClose,
}: {
  department: Department | null
  onClose: () => void
}) {
  const save = useSaveDepartment()
  const [form, setForm] = useState<DepartmentInput>({
    name: department?.name ?? '',
    code: department?.code ?? '',
    description: department?.description ?? '',
    floor: department?.floor ?? '',
    phone_extension: department?.phone_extension ?? '',
    color: department?.color || swatches[0],
    icon: department?.icon ?? '',
    is_emergency: department?.is_emergency ?? false,
    accepts_walk_ins: department?.accepts_walk_ins ?? true,
    is_active: department?.is_active ?? true,
    display_order: department?.display_order ?? 0,
  })

  function set<K extends keyof DepartmentInput>(key: K, value: DepartmentInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit() {
    try {
      await save.mutateAsync({ id: department?.id, ...form, code: form.code.toUpperCase() })
      toast.success(department ? 'Department updated' : 'Department created')
      onClose()
    } catch (error) {
      toast.error('Could not save', { description: errorMessage(error) })
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={department ? `Edit ${department.name}` : 'New department'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            {department ? 'Save changes' : 'Create department'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Name"
            required
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
          />
          <Input
            label="Code"
            required
            maxLength={8}
            hint="Short, uppercase. It prefixes every token: CARD-014."
            value={form.code}
            onChange={(event) => set('code', event.target.value.toUpperCase())}
            className="tabular uppercase"
          />
          <Input
            label="Floor"
            placeholder="2nd floor, east wing"
            value={form.floor ?? ''}
            onChange={(event) => set('floor', event.target.value)}
          />
          <Input
            label="Phone extension"
            value={form.phone_extension ?? ''}
            onChange={(event) => set('phone_extension', event.target.value)}
          />
        </div>

        <Textarea
          label="Description"
          rows={2}
          hint="Shown to patients choosing a department."
          value={form.description ?? ''}
          onChange={(event) => set('description', event.target.value)}
        />

        <fieldset>
          <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">
            Colour
          </legend>
          <div className="flex flex-wrap gap-2">
            {swatches.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Use ${swatch}`}
                aria-pressed={form.color === swatch}
                onClick={() => set('color', swatch)}
                className="size-8 rounded-md border-2 transition-transform hover:scale-105"
                style={{
                  background: swatch,
                  borderColor: form.color === swatch ? 'var(--ink)' : 'transparent',
                }}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-3">
            This colour labels the department on cards and boards. It is not used
            inside charts — there, colour carries the number being measured.
          </p>
        </fieldset>

        <div className="space-y-1">
          <Checkbox
            label="Takes walk-ins"
            description="Lets the front desk register someone without a booking."
            checked={Boolean(form.accepts_walk_ins)}
            onChange={(event) => set('accepts_walk_ins', event.target.checked)}
          />
          <Checkbox
            label="Emergency department"
            description="Marked on public pages, and allowed to use emergency priority."
            checked={Boolean(form.is_emergency)}
            onChange={(event) => set('is_emergency', event.target.checked)}
          />
          <Checkbox
            label="Active"
            description="Inactive departments are hidden from patients but keep their history."
            checked={Boolean(form.is_active)}
            onChange={(event) => set('is_active', event.target.checked)}
          />
        </div>

        <Input
          label="Display order"
          type="number"
          hint="Lower numbers come first on the public list."
          value={form.display_order ?? 0}
          onChange={(event) => set('display_order', Number(event.target.value))}
        />
      </div>
    </Modal>
  )
}

const roomKinds: { value: Room['kind']; label: string }[] = [
  { value: 'CONSULTATION', label: 'Consultation room' },
  { value: 'COUNTER', label: 'Counter' },
  { value: 'PROCEDURE', label: 'Procedure room' },
  { value: 'LAB', label: 'Lab' },
]

function RoomModal({
  department,
  room,
  onClose,
}: {
  department: Department
  room: Room | null
  onClose: () => void
}) {
  const save = useSaveRoom()
  const remove = useDeleteRoom()
  const [form, setForm] = useState<RoomInput>({
    department: department.id,
    name: room?.name ?? '',
    kind: room?.kind ?? 'CONSULTATION',
    floor: room?.floor ?? department.floor ?? '',
    is_active: room?.is_active ?? true,
  })

  async function submit() {
    try {
      await save.mutateAsync({ id: room?.id, ...form })
      toast.success(room ? 'Room updated' : 'Room added')
      onClose()
    } catch (error) {
      toast.error('Could not save the room', { description: errorMessage(error) })
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={room ? `Edit ${room.name}` : `Add a room to ${department.name}`}
      footer={
        <>
          {room ? (
            <Button
              variant="ghost"
              loading={remove.isPending}
              onClick={async () => {
                try {
                  await remove.mutateAsync(room.id)
                  toast.success('Room removed')
                  onClose()
                } catch (error) {
                  toast.error('Could not remove the room', {
                    description: errorMessage(error),
                  })
                }
              }}
            >
              <Trash2 className="size-4" />
              Remove
            </Button>
          ) : null}
          <Button loading={save.isPending} onClick={submit}>
            {room ? 'Save room' : 'Add room'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label="Name"
          required
          placeholder="Room 204"
          value={form.name}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
        />
        <Select
          label="Kind"
          value={form.kind}
          onChange={(event) =>
            setForm((current) => ({ ...current, kind: event.target.value as Room['kind'] }))
          }
        >
          {roomKinds.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </Select>
        <Input
          label="Floor"
          value={form.floor ?? ''}
          onChange={(event) => setForm((current) => ({ ...current, floor: event.target.value }))}
        />
        <Checkbox
          label="In use"
          description="A closed room stays on past records but cannot be assigned."
          checked={Boolean(form.is_active)}
          onChange={(event) =>
            setForm((current) => ({ ...current, is_active: event.target.checked }))
          }
        />
        <Alert tone="info">
          The room on a token comes from the schedule window first, then the
          doctor's usual room. Patients see it on the board when they are called.
        </Alert>
      </div>
    </Modal>
  )
}
