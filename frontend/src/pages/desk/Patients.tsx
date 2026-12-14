import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CalendarPlus,
  HeartPulse,
  Pencil,
  Search,
  UserPlus,
  Users,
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
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Pagination,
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
import { usePatients } from '@/features/auth/hooks'
import { type PatientInput, useSavePatient } from '@/features/admin/hooks'
import { errorMessage } from '@/lib/api'
import { formatDate } from '@/lib/utils'
import type { Patient } from '@/types/api'

export function PatientsPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Patient | 'new' | null>(null)

  const { data, isLoading, error, refetch } = usePatients({
    search: search.trim() || undefined,
    page,
    ordering: '-created_at',
  })

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="The hospital's patient register. Charts are staff-only — patients read their own through their account."
        actions={
          <Button icon={<UserPlus className="size-4" />} onClick={() => setEditing('new')}>
            Register a patient
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Register"
          action={
            <Input
              leading={<Search className="size-4" />}
              placeholder="Name, MRN, phone or email"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              wrapperClassName="w-full sm:w-72"
              aria-label="Search patients"
            />
          }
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
              title={search ? 'Nobody matches that search' : 'No patients registered yet'}
              className="py-12"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Patient</TH>
                    <TH>MRN</TH>
                    <TH>Age / sex</TH>
                    <TH>Contact</TH>
                    <TH>Flags</TH>
                    <TH>Registered</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {data?.results.map((row) => (
                    <TR key={row.id}>
                      <TD>
                        <span className="flex items-center gap-3">
                          <Avatar name={row.user.full_name} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">
                              {row.user.full_name}
                            </span>
                            <span className="block truncate text-xs text-ink-3">
                              {row.city || '—'}
                            </span>
                          </span>
                        </span>
                      </TD>
                      <TD numeric>
                        <span className="tabular">{row.mrn}</span>
                      </TD>
                      <TD>
                        {row.age !== null ? `${row.age}y` : '—'}
                        {row.gender ? ` · ${row.gender}` : ''}
                      </TD>
                      <TD>
                        <span className="block truncate text-sm">{row.user.phone || '—'}</span>
                        <span className="block truncate text-xs text-ink-3">{row.user.email}</span>
                      </TD>
                      <TD>
                        <span className="flex flex-wrap gap-1.5">
                          {row.allergies ? (
                            <Badge tone="critical" icon={<AlertTriangle className="size-3" />}>
                              Allergies
                            </Badge>
                          ) : null}
                          {row.chronic_conditions ? (
                            <Badge tone="warning" icon={<HeartPulse className="size-3" />}>
                              Chronic
                            </Badge>
                          ) : null}
                          {row.blood_group ? <Badge tone="neutral">{row.blood_group}</Badge> : null}
                        </span>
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
                          <Link
                            to={`/book?patient=${row.id}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-[0.8125rem] font-medium text-accent hover:bg-accent-soft"
                          >
                            <CalendarPlus className="size-3.5" />
                            Book
                          </Link>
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

      {editing ? (
        <PatientModal
          patient={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  )
}

const genders = [
  { value: '', label: 'Not recorded' },
  { value: 'M', label: 'Male' },
  { value: 'F', label: 'Female' },
  { value: 'O', label: 'Other' },
  { value: 'U', label: 'Prefer not to say' },
]

function PatientModal({ patient, onClose }: { patient: Patient | null; onClose: () => void }) {
  const save = useSavePatient()
  const [form, setForm] = useState<PatientInput>({
    email: patient?.user.email ?? '',
    full_name: patient?.user.full_name ?? '',
    phone: patient?.user.phone ?? '',
    date_of_birth: patient?.date_of_birth ?? '',
    gender: patient?.gender ?? '',
    blood_group: patient?.blood_group ?? '',
    address: patient?.address ?? '',
    city: patient?.city ?? '',
    emergency_contact_name: patient?.emergency_contact_name ?? '',
    emergency_contact_phone: patient?.emergency_contact_phone ?? '',
    allergies: patient?.allergies ?? '',
    chronic_conditions: patient?.chronic_conditions ?? '',
    notes: patient?.notes ?? '',
  })

  function set<K extends keyof PatientInput>(key: K, value: PatientInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit() {
    try {
      await save.mutateAsync({
        id: patient?.id,
        ...form,
        date_of_birth: form.date_of_birth || null,
      })
      toast.success(patient ? 'Chart updated' : 'Patient registered')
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
      title={patient ? `Edit ${patient.user.full_name}` : 'Register a patient'}
      description={
        patient
          ? `MRN ${patient.mrn} · registered ${formatDate(patient.created_at)}`
          : 'Creates the account and the chart together. The patient claims it later with this email address.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            {patient ? 'Save chart' : 'Register patient'}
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
            disabled={Boolean(patient)}
            hint={patient ? 'Email changes go through an administrator.' : undefined}
            value={form.email}
            onChange={(event) => set('email', event.target.value)}
          />
          <Input
            label="Phone"
            value={form.phone ?? ''}
            onChange={(event) => set('phone', event.target.value)}
          />
          <Input
            label="Date of birth"
            type="date"
            value={form.date_of_birth ?? ''}
            onChange={(event) => set('date_of_birth', event.target.value)}
          />
          <Select
            label="Sex"
            value={form.gender ?? ''}
            onChange={(event) => set('gender', event.target.value)}
          >
            {genders.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Input
            label="Blood group"
            placeholder="O+"
            value={form.blood_group ?? ''}
            onChange={(event) => set('blood_group', event.target.value)}
          />
          <Input
            label="City"
            value={form.city ?? ''}
            onChange={(event) => set('city', event.target.value)}
          />
          <Input
            label="Address"
            value={form.address ?? ''}
            onChange={(event) => set('address', event.target.value)}
          />
          <Input
            label="Emergency contact"
            value={form.emergency_contact_name ?? ''}
            onChange={(event) => set('emergency_contact_name', event.target.value)}
          />
          <Input
            label="Emergency phone"
            value={form.emergency_contact_phone ?? ''}
            onChange={(event) => set('emergency_contact_phone', event.target.value)}
          />
        </div>

        <Textarea
          label="Allergies"
          rows={2}
          hint="Shown on the token card and the doctor's console — keep it short and specific."
          value={form.allergies ?? ''}
          onChange={(event) => set('allergies', event.target.value)}
          placeholder="Penicillin, sulfa drugs"
        />
        <Textarea
          label="Chronic conditions"
          rows={2}
          value={form.chronic_conditions ?? ''}
          onChange={(event) => set('chronic_conditions', event.target.value)}
        />
        <Textarea
          label="Notes"
          rows={2}
          value={form.notes ?? ''}
          onChange={(event) => set('notes', event.target.value)}
        />

        <Alert tone="info">
          Anything typed in <strong>Allergies</strong> appears wherever this patient's
          token does. That is deliberate — it is the field most worth seeing twice.
        </Alert>
      </div>
    </Modal>
  )
}
