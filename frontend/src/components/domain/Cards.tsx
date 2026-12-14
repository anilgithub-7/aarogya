import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  DoorClosed,
  GraduationCap,
  Languages,
  Star,
  Stethoscope,
  Users,
} from 'lucide-react'
import { Avatar, Badge, Button } from '@/components/ui'
import { cn, formatMoney, formatTime, friendlyDate } from '@/lib/utils'
import type { Appointment, Department, Doctor } from '@/types/api'
import { AppointmentStatusBadge, PriorityBadge } from './StatusBadge'

export function DepartmentCard({
  department,
  to,
}: {
  department: Department
  to?: string
}) {
  const accent = department.color || 'var(--accent)'
  return (
    <Link
      to={to ?? `/doctors?department=${department.id}`}
      className="card card-lift group relative overflow-hidden p-5"
    >
      {/* The accent comes from the department's own stored colour, so adding a
          department in the admin needs no code change here. */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ background: accent }}
      />
      <div className="flex items-start justify-between gap-3">
        <span
          className="grid size-11 place-items-center rounded-md text-base font-bold"
          style={{ background: `${accent}1a`, color: accent }}
        >
          {department.code.slice(0, 2)}
        </span>
        {department.is_emergency ? <Badge tone="critical">24×7</Badge> : null}
      </div>
      <h3 className="mt-4 font-semibold text-ink">{department.name}</h3>
      <p className="mt-1 line-clamp-2 text-[0.8125rem] leading-snug text-ink-3">
        {department.description || 'Specialist consultations and follow-up care.'}
      </p>
      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <Users className="size-3.5" />
          {department.doctor_count} {department.doctor_count === 1 ? 'doctor' : 'doctors'}
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-accent opacity-0 transition-opacity group-hover:opacity-100">
          Book <ArrowRight className="size-3.5" />
        </span>
      </div>
    </Link>
  )
}

export function DoctorCard({
  doctor,
  onBook,
  compact,
}: {
  doctor: Doctor
  onBook?: (doctor: Doctor) => void
  compact?: boolean
}) {
  return (
    <div className="card flex flex-col p-5 transition-shadow hover:shadow-[var(--shadow-float)]">
      <div className="flex items-start gap-4">
        <Avatar name={doctor.user.full_name} src={doctor.user.avatar} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold text-ink">{doctor.display_name}</h3>
          <p className="truncate text-[0.8125rem] text-accent">{doctor.specialization}</p>
          <p className="mt-0.5 truncate text-xs text-ink-3">{doctor.department.name}</p>
        </div>
        {Number(doctor.rating) > 0 ? (
          <span className="tabular inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-ink">
            <Star className="size-3 fill-current" />
            {Number(doctor.rating).toFixed(1)}
          </span>
        ) : null}
      </div>

      {!compact ? (
        <>
          {doctor.bio ? (
            <p className="mt-3 line-clamp-2 text-[0.8125rem] leading-relaxed text-ink-3">
              {doctor.bio}
            </p>
          ) : null}
          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="inline-flex items-center gap-1.5 text-ink-3">
                <GraduationCap className="size-3.5" />
                Experience
              </dt>
              <dd className="mt-0.5 font-semibold text-ink">
                {doctor.years_of_experience} years
              </dd>
            </div>
            <div>
              <dt className="inline-flex items-center gap-1.5 text-ink-3">
                <Clock className="size-3.5" />
                Slot length
              </dt>
              <dd className="mt-0.5 font-semibold text-ink">
                {doctor.slot_duration_minutes} min
              </dd>
            </div>
            {doctor.qualifications ? (
              <div className="col-span-2">
                <dt className="inline-flex items-center gap-1.5 text-ink-3">
                  <Stethoscope className="size-3.5" />
                  Qualifications
                </dt>
                <dd className="mt-0.5 font-semibold text-ink">{doctor.qualifications}</dd>
              </div>
            ) : null}
            {doctor.languages ? (
              <div className="col-span-2">
                <dt className="inline-flex items-center gap-1.5 text-ink-3">
                  <Languages className="size-3.5" />
                  Speaks
                </dt>
                <dd className="mt-0.5 font-semibold text-ink">{doctor.languages}</dd>
              </div>
            ) : null}
          </dl>
        </>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
        <div>
          <p className="text-[0.6875rem] text-ink-3">Consultation</p>
          <p className="font-semibold text-ink">{formatMoney(doctor.consultation_fee)}</p>
        </div>
        {doctor.is_accepting_appointments ? (
          onBook ? (
            <Button size="sm" onClick={() => onBook(doctor)}>
              Book
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Link
              to={`/book?doctor=${doctor.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent px-3 text-[0.8125rem] font-medium text-accent-ink transition-colors hover:bg-accent-hover"
            >
              Book
              <ArrowRight className="size-4" />
            </Link>
          )
        ) : (
          <Badge tone="neutral">Not taking bookings</Badge>
        )}
      </div>
    </div>
  )
}

export function AppointmentCard({
  appointment,
  actions,
  showPatient,
  className,
}: {
  appointment: Appointment
  actions?: React.ReactNode
  showPatient?: boolean
  className?: string
}) {
  const person = showPatient ? appointment.patient.full_name : appointment.doctor.display_name
  const detail = showPatient
    ? (appointment.patient_mrn ?? appointment.patient.phone)
    : appointment.doctor.specialization

  return (
    <div className={cn('card p-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar
            name={person}
            src={showPatient ? appointment.patient.avatar : appointment.doctor.avatar}
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{person}</p>
            <p className="truncate text-xs text-ink-3">{detail}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.8125rem] font-semibold text-ink">
            {friendlyDate(appointment.scheduled_date)}
          </p>
          <p className="tabular text-xs text-ink-3">
            {formatTime(appointment.scheduled_start)}
          </p>
        </div>
      </div>

      {appointment.reason ? (
        <p className="mt-3 line-clamp-2 text-[0.8125rem] leading-snug text-ink-2">
          {appointment.reason}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <AppointmentStatusBadge status={appointment.status} />
        <PriorityBadge priority={appointment.priority} />
        <span className="tabular text-xs text-ink-3">{appointment.code}</span>
        {appointment.queue_entry ? (
          <span className="tabular inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-soft-ink">
            <DoorClosed className="size-3" />
            {appointment.queue_entry.token_code}
          </span>
        ) : null}
      </div>

      {actions ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">{actions}</div>
      ) : null}
    </div>
  )
}

export function NextAppointmentBanner({
  appointment,
}: {
  appointment: Appointment
}) {
  return (
    <div className="card overflow-hidden shadow-[var(--shadow-accent)]">
      <div className="brand-gradient relative isolate flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-white">
        <div aria-hidden="true" className="grain absolute inset-0" />
        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-white/15 text-white ring-1 ring-inset ring-white/25">
            <Calendar className="size-5" />
          </span>
          <div>
            <p className="text-[0.75rem] font-semibold tracking-wide text-white/80 uppercase">
              Your next appointment
            </p>
            <p className="font-semibold text-white">
              {friendlyDate(appointment.scheduled_date)} at{' '}
              <span className="tabular">{formatTime(appointment.scheduled_start)}</span>
            </p>
          </div>
        </div>
        <div className="relative">
          <AppointmentStatusBadge status={appointment.status} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm text-ink-2">
        <span className="inline-flex items-center gap-2">
          <Stethoscope className="size-4 text-ink-3" />
          {appointment.doctor.display_name}
        </span>
        <span className="inline-flex items-center gap-2">
          <DoorClosed className="size-4 text-ink-3" />
          {appointment.department.name}
        </span>
        <span className="tabular inline-flex items-center gap-2">
          <CheckCircle2 className="size-4 text-ink-3" />
          {appointment.code}
        </span>
      </div>
    </div>
  )
}
