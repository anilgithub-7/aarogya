import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  CalendarOff,
  CalendarRange,
  Clock,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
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
  EmptyState,
  Input,
  LoadingBlock,
  Modal,
  Select,
  Textarea,
} from '@/components/ui'
import { useRooms } from '@/features/catalog/hooks'
import {
  type ScheduleWindowInput,
  useCreateTimeOff,
  useDeleteTimeOff,
  useReplaceSchedule,
  useSchedules,
  useTimeOff,
} from '@/features/scheduling/hooks'
import { errorMessage } from '@/lib/api'
import { useAuth } from '@/stores/auth'
import { WEEKDAYS, cn, formatDate, formatTime, todayISO } from '@/lib/utils'

interface DraftWindow extends ScheduleWindowInput {
  key: string
}

let counter = 0
const nextKey = () => `w${++counter}`

/**
 * A doctor's working week, edited as a whole.
 *
 * Saving sends the intended week as one set and the server replaces the lot.
 * Editing windows one at a time trips its overlap guard constantly — move
 * Tuesday later and it collides with the Tuesday row still in the table.
 */
export function DoctorSchedulePage() {
  const user = useAuth((state) => state.user)
  const doctorId = user?.doctor_profile?.id
  const departmentId = user?.doctor_profile?.department?.id

  const { data: schedules, isLoading } = useSchedules({ doctor: doctorId, is_active: true })
  const { data: rooms } = useRooms({ department: departmentId })
  const replace = useReplaceSchedule()

  /**
   * Local edits, or nothing yet.
   *
   * The week on screen is `edits ?? the server's week` — derived, not copied in
   * by an effect. That way there is no render showing an empty week before the
   * copy lands, and discarding is a single `setEdits(null)` that cannot drift
   * from what the server actually holds.
   */
  const [edits, setEdits] = useState<DraftWindow[] | null>(null)

  const fromServer = useMemo<DraftWindow[] | null>(
    () =>
      schedules
        ? schedules.map((row) => ({
            key: nextKey(),
            weekday: row.weekday,
            start_time: row.start_time.slice(0, 5),
            end_time: row.end_time.slice(0, 5),
            slot_duration_minutes: row.slot_duration_minutes,
            max_patients: row.max_patients,
            room: row.room,
          }))
        : null,
    [schedules],
  )

  const draft = edits ?? fromServer

  const dirty = useMemo(() => {
    if (!schedules || !draft) return false
    const asKey = (row: ScheduleWindowInput) =>
      `${row.weekday}|${row.start_time}|${row.end_time}|${row.slot_duration_minutes ?? ''}|${row.max_patients ?? ''}|${row.room ?? ''}`
    const left = schedules
      .map((row) =>
        asKey({
          weekday: row.weekday,
          start_time: row.start_time.slice(0, 5),
          end_time: row.end_time.slice(0, 5),
          slot_duration_minutes: row.slot_duration_minutes,
          max_patients: row.max_patients,
          room: row.room,
        }),
      )
      .sort()
    const right = draft.map(asKey).sort()
    return JSON.stringify(left) !== JSON.stringify(right)
  }, [schedules, draft])

  if (!doctorId) {
    return (
      <>
        <PageHeader title="My schedule" />
        <Alert tone="warning" title="No doctor profile on this account">
          A working week belongs to a clinical profile. An administrator can attach one.
        </Alert>
      </>
    )
  }

  if (isLoading || !draft) return <LoadingBlock label="Loading your week…" />

  function addWindow(weekday: number) {
    setEdits((current) => [
      ...(current ?? draft ?? []),
      {
        key: nextKey(),
        weekday,
        start_time: '09:00',
        end_time: '13:00',
        slot_duration_minutes: null,
        max_patients: 0,
        room: null,
      },
    ])
  }

  function update(key: string, patch: Partial<ScheduleWindowInput>) {
    setEdits((current) =>
      (current ?? draft ?? []).map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
  }

  function remove(key: string) {
    setEdits((current) => (current ?? draft ?? []).filter((row) => row.key !== key))
  }

  async function save() {
    try {
      await replace.mutateAsync({
        doctor: doctorId!,
        windows: draft!.map(({ key: _key, ...window }) => window),
      })
      toast.success('Your week is saved', {
        description: 'Bookings from now on follow the new hours.',
      })
      setEdits(null) // Back to the server's canonical copy.
    } catch (error) {
      toast.error('Could not save your week', { description: errorMessage(error) })
    }
  }

  return (
    <>
      <PageHeader
        title="My schedule"
        subtitle="The hours patients can book. Slots are generated from these windows."
        actions={
          <>
            {dirty ? (
              <Button variant="ghost" onClick={() => setEdits(null)}>
                Discard changes
              </Button>
            ) : null}
            <Button
              loading={replace.isPending}
              disabled={!dirty}
              icon={<Save className="size-4" />}
              onClick={save}
            >
              {dirty ? 'Save week' : 'Saved'}
            </Button>
          </>
        }
      />

      {dirty ? (
        <Alert tone="warning" className="mb-5" title="Unsaved changes">
          Nothing is live until you save. Shortening a window will not cancel
          appointments already booked inside it — move those yourself.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_21rem]">
        <div className="space-y-3">
          {WEEKDAYS.map((label, weekday) => {
            const windows = draft.filter((row) => row.weekday === weekday)
            return (
              <Card key={label}>
                <CardHeader
                  title={label}
                  subtitle={
                    windows.length === 0
                      ? 'No clinic'
                      : `${windows.length} ${windows.length === 1 ? 'window' : 'windows'}`
                  }
                  icon={<CalendarRange className="size-4" />}
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Plus className="size-3.5" />}
                      onClick={() => addWindow(weekday)}
                    >
                      Add window
                    </Button>
                  }
                />
                {windows.length > 0 ? (
                  <CardBody className="space-y-3">
                    {windows.map((window) => (
                      <div
                        key={window.key}
                        className="grid gap-3 rounded-md border border-line bg-surface-2 p-3 sm:grid-cols-[repeat(4,1fr)_auto]"
                      >
                        <Input
                          label="From"
                          type="time"
                          value={window.start_time}
                          onChange={(event) =>
                            update(window.key, { start_time: event.target.value })
                          }
                        />
                        <Input
                          label="To"
                          type="time"
                          value={window.end_time}
                          onChange={(event) => update(window.key, { end_time: event.target.value })}
                        />
                        <Input
                          label="Slot length"
                          type="number"
                          min={5}
                          max={120}
                          step={5}
                          placeholder="Default"
                          hint="Blank uses your profile default"
                          value={window.slot_duration_minutes ?? ''}
                          onChange={(event) =>
                            update(window.key, {
                              slot_duration_minutes: event.target.value
                                ? Number(event.target.value)
                                : null,
                            })
                          }
                        />
                        <Input
                          label="Max patients"
                          type="number"
                          min={0}
                          hint="0 means as many as fit"
                          value={window.max_patients ?? 0}
                          onChange={(event) =>
                            update(window.key, { max_patients: Number(event.target.value) })
                          }
                        />
                        <div className="flex items-end gap-2">
                          <Select
                            label="Room"
                            value={window.room ?? ''}
                            onChange={(event) =>
                              update(window.key, {
                                room: event.target.value ? Number(event.target.value) : null,
                              })
                            }
                          >
                            <option value="">Your usual room</option>
                            {rooms?.map((room) => (
                              <option key={room.id} value={room.id}>
                                {room.name}
                              </option>
                            ))}
                          </Select>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Remove this window"
                            onClick={() => remove(window.key)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </CardBody>
                ) : null}
              </Card>
            )
          })}
        </div>

        <div className="space-y-5">
          <TimeOffPanel doctorId={doctorId} />
          <Card>
            <CardHeader title="How slots are worked out" icon={<Clock className="size-4" />} />
            <CardBody className="space-y-2.5 text-xs leading-relaxed text-ink-3">
              <p>
                Each window is chopped into slots of the length given, or your
                profile default when blank.
              </p>
              <p>
                A window's <strong className="text-ink-2">max patients</strong> caps
                it regardless of how many slots fit — useful for a clinic that
                overruns.
              </p>
              <p>
                Time off wins over the week: a slot inside a day off is never
                offered, and the booking page says the doctor is away rather than
                showing it as full.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  )
}

const reasons = [
  { value: 'LEAVE', label: 'Leave' },
  { value: 'SURGERY', label: 'Surgery' },
  { value: 'MEETING', label: 'Meeting' },
  { value: 'CONFERENCE', label: 'Conference' },
  { value: 'SICK', label: 'Sick' },
  { value: 'HOLIDAY', label: 'Holiday' },
  { value: 'OTHER', label: 'Other' },
] as const

function TimeOffPanel({ doctorId }: { doctorId: number }) {
  const { data, isLoading } = useTimeOff({ doctor: doctorId })
  const create = useCreateTimeOff()
  const remove = useDeleteTimeOff()
  const [open, setOpen] = useState(false)

  const [form, setForm] = useState({
    start_date: todayISO(),
    end_date: todayISO(),
    is_full_day: true,
    start_time: '09:00',
    end_time: '13:00',
    reason: 'LEAVE' as (typeof reasons)[number]['value'],
    note: '',
  })

  async function submit() {
    try {
      const created = await create.mutateAsync({
        doctor: doctorId,
        start_date: form.start_date,
        end_date: form.end_date,
        is_full_day: form.is_full_day,
        start_time: form.is_full_day ? null : form.start_time,
        end_time: form.is_full_day ? null : form.end_time,
        reason: form.reason,
        note: form.note,
      })
      toast.success('Time off recorded', {
        description:
          created.affected_appointments > 0
            ? `${created.affected_appointments} appointment${created.affected_appointments === 1 ? '' : 's'} already booked in that period — contact those patients.`
            : 'No appointments were booked in that period.',
      })
      setOpen(false)
    } catch (error) {
      toast.error('Could not record that', { description: errorMessage(error) })
    }
  }

  return (
    <Card>
      <CardHeader
        title="Time off"
        subtitle="Days you are away"
        icon={<CalendarOff className="size-4" />}
        action={
          <Button size="sm" variant="outline" icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>
            Add
          </Button>
        }
      />
      <CardBody className="p-0">
        {isLoading ? (
          <div className="p-4">
            <LoadingBlock />
          </div>
        ) : (data?.length ?? 0) === 0 ? (
          <EmptyState title="No time off booked" className="py-8" />
        ) : (
          <ul className="divide-y divide-line">
            {data?.map((row) => (
              <li key={row.id} className="flex items-start gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink">
                      {row.start_date === row.end_date
                        ? formatDate(row.start_date)
                        : `${formatDate(row.start_date)} – ${formatDate(row.end_date)}`}
                    </span>
                    <Badge tone="neutral">{row.reason_display}</Badge>
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-3">
                    {row.is_full_day
                      ? 'All day'
                      : `${formatTime(row.start_time)} – ${formatTime(row.end_time)}`}
                    {row.note ? ` · ${row.note}` : ''}
                  </span>
                  {row.affected_appointments > 0 ? (
                    <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-warning-ink">
                      <TriangleAlert className="size-3" />
                      {row.affected_appointments} appointment
                      {row.affected_appointments === 1 ? '' : 's'} still booked
                    </span>
                  ) : null}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remove this time off"
                  onClick={() => remove.mutate(row.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add time off"
        description="Slots inside this period stop being offered immediately."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button loading={create.isPending} onClick={submit}>
              Record time off
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="From"
              type="date"
              value={form.start_date}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  start_date: event.target.value,
                  // Keep the range valid without making the user fix it.
                  end_date:
                    current.end_date < event.target.value ? event.target.value : current.end_date,
                }))
              }
            />
            <Input
              label="To"
              type="date"
              min={form.start_date}
              value={form.end_date}
              onChange={(event) => setForm((current) => ({ ...current, end_date: event.target.value }))}
            />
          </div>

          <Select
            label="Reason"
            value={form.reason}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                reason: event.target.value as typeof current.reason,
              }))
            }
          >
            {reasons.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </Select>

          <Checkbox
            label="All day"
            description="Turn this off to block only part of the day."
            checked={form.is_full_day}
            onChange={(event) =>
              setForm((current) => ({ ...current, is_full_day: event.target.checked }))
            }
          />

          <div className={cn('grid gap-3 sm:grid-cols-2', form.is_full_day && 'hidden')}>
            <Input
              label="From"
              type="time"
              value={form.start_time}
              onChange={(event) => setForm((current) => ({ ...current, start_time: event.target.value }))}
            />
            <Input
              label="To"
              type="time"
              value={form.end_time}
              onChange={(event) => setForm((current) => ({ ...current, end_time: event.target.value }))}
            />
          </div>

          <Textarea
            label="Note"
            rows={2}
            value={form.note}
            onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
            placeholder="Anything the front desk should know"
          />
        </div>
      </Modal>
    </Card>
  )
}
