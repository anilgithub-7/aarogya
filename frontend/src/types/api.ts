/**
 * The API contract, typed by hand against the DRF serializers.
 *
 * Kept hand-written rather than generated so it can be read: every field here
 * is one a screen actually uses. Regenerate from /api/schema/ if it drifts —
 * `npm run types` is wired for that.
 */

export type Role = 'ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'NURSE' | 'PATIENT'

export type AppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW'

export type AppointmentSource = 'ONLINE' | 'WALK_IN' | 'PHONE' | 'REFERRAL'

export type QueueStatus =
  | 'WAITING'
  | 'CALLED'
  | 'IN_CONSULTATION'
  | 'COMPLETED'
  | 'SKIPPED'
  | 'LEFT'

/** 0 normal · 1 urgent · 2 emergency */
export type Priority = 0 | 1 | 2

export interface Paginated<T> {
  count: number
  page: number
  pages: number
  page_size: number
  next: string | null
  previous: string | null
  results: T[]
}

/** Every error the API returns has this shape — see apps/core/exceptions.py. */
export interface ApiError {
  detail: string
  code: string
  field_errors: Record<string, string[]>
  request_id?: string
}

// ---------------------------------------------------------------- people
export interface UserMini {
  id: number
  full_name: string
  display_name: string
  email: string
  phone: string
  role: Role
  initials: string
  avatar: string | null
}

export interface Permissions {
  manage_catalog: boolean
  manage_staff: boolean
  manage_schedules: boolean
  manage_queue: boolean
  serve_queue: boolean
  book_for_others: boolean
  view_analytics: boolean
}

export interface PatientProfile {
  id: number
  mrn: string
  date_of_birth: string | null
  age: number | null
  gender: '' | 'M' | 'F' | 'O' | 'U'
  blood_group: string
  address: string
  city: string
  emergency_contact_name: string
  emergency_contact_phone: string
  allergies: string
  chronic_conditions: string
  notes: string
  created_at: string
}

export interface DepartmentSummary {
  id: number
  name: string
  code: string
  icon: string
  color: string
  is_emergency: boolean
}

export interface Department extends DepartmentSummary {
  public_id: string
  hospital: number | null
  description: string
  floor: string
  phone_extension: string
  is_active: boolean
  accepts_walk_ins: boolean
  display_order: number
  doctor_count: number
  rooms: Room[]
  created_at: string
}

export interface Room {
  id: number
  department: number
  department_code: string
  name: string
  kind: 'CONSULTATION' | 'COUNTER' | 'PROCEDURE' | 'LAB'
  floor: string
  is_active: boolean
  created_at: string
}

export interface Doctor {
  id: number
  user: UserMini
  display_name: string
  department: DepartmentSummary
  room?: number | null
  room_name?: string | null
  specialization: string
  qualifications: string
  license_number?: string
  years_of_experience: number
  bio: string
  languages: string
  consultation_fee: string
  slot_duration_minutes: number
  avg_consultation_minutes?: number
  is_accepting_appointments: boolean
  accepts_walk_ins: boolean
  rating: string
  rating_count: number
  created_at?: string
}

export interface Patient {
  id: number
  user: UserMini
  mrn: string
  date_of_birth: string | null
  age: number | null
  gender: string
  blood_group: string
  address: string
  city: string
  emergency_contact_name: string
  emergency_contact_phone: string
  allergies: string
  chronic_conditions: string
  notes: string
  created_at: string
}

export interface StaffMember {
  id: number
  user: UserMini
  department: DepartmentSummary | null
  designation: string
  employee_id: string | null
  can_manage_queue: boolean
  created_at: string
}

export interface Me {
  id: number
  public_id: string
  email: string
  full_name: string
  phone: string
  role: Role
  role_display: string
  avatar: string | null
  initials: string
  is_active: boolean
  is_superuser: boolean
  must_change_password: boolean
  date_joined: string
  last_seen_at: string | null
  patient_profile: PatientProfile | null
  doctor_profile: Doctor | null
  staff_profile: StaffMember | null
  permissions: Permissions
}

export interface AuthResponse {
  access: string
  refresh: string
  user: Me
}

// ---------------------------------------------------------------- scheduling
export type SlotReason =
  | 'past'
  | 'booked'
  | 'time_off'
  | 'window_full'
  | 'not_accepting'
  | 'too_far_ahead'
  | 'no_schedule'

export interface Slot {
  start: string
  end: string
  is_available: boolean
  reason: SlotReason | null
  schedule_id: number | null
  room_id: number | null
  room_name: string | null
}

export interface DayAvailability {
  date: string
  doctor: number
  weekday: number
  is_working_day: boolean
  total_slots: number
  available_slots: number
  note: string | null
  slots: Slot[]
}

export interface DaySummary {
  date: string
  is_working_day: boolean
  total_slots: number
  available_slots: number
  status: 'available' | 'full' | 'closed' | 'time_off'
}

export interface DoctorSchedule {
  id: number
  doctor: number
  doctor_name: string
  weekday: number
  weekday_display: string
  start_time: string
  end_time: string
  slot_duration_minutes: number | null
  effective_slot_minutes: number
  max_patients: number
  capacity: number
  duration_minutes: number
  room: number | null
  room_name: string | null
  valid_from: string | null
  valid_to: string | null
  is_active: boolean
  created_at: string
}

export interface TimeOff {
  id: number
  doctor: number
  doctor_name: string
  start_date: string
  end_date: string
  is_full_day: boolean
  start_time: string | null
  end_time: string | null
  reason: 'LEAVE' | 'SURGERY' | 'MEETING' | 'CONFERENCE' | 'SICK' | 'HOLIDAY' | 'OTHER'
  reason_display: string
  note: string
  affected_appointments: number
  created_at: string
}

export interface WorkingWeek {
  doctor: number
  doctor_name: string
  week: { weekday: number; label: string; windows: string[] }[]
}

// ---------------------------------------------------------------- appointments
export interface DoctorBrief {
  id: number
  full_name: string
  display_name: string
  initials: string
  avatar: string | null
  specialization: string
  consultation_fee: string
}

export interface QueueEntryRef {
  id: number
  token_code: string
  token_number: number
  status: QueueStatus
  position: number | null
}

export interface Appointment {
  id: number
  public_id?: string
  code: string
  patient: UserMini
  patient_mrn: string | null
  doctor: DoctorBrief
  department: DepartmentSummary
  room?: number | null
  room_name?: string | null
  scheduled_date: string
  scheduled_start: string
  scheduled_end: string
  duration_minutes?: number
  status: AppointmentStatus
  status_display: string
  source: AppointmentSource
  source_display?: string
  priority: Priority
  priority_display: string
  reason: string
  symptoms?: string
  notes?: string
  fee?: string
  confirmed_at?: string | null
  checked_in_at: string | null
  started_at?: string | null
  completed_at?: string | null
  cancelled_at?: string | null
  cancellation_reason?: string
  allowed_transitions?: AppointmentStatus[]
  can_be_cancelled?: boolean
  can_check_in?: boolean
  queue_entry: QueueEntryRef | null
  created_at: string
  updated_at?: string
}

export interface BookPayload {
  doctor: number
  date: string
  start: string
  patient?: number
  reason?: string
  symptoms?: string
  source?: AppointmentSource
  priority?: Priority
  notes?: string
}

// ---------------------------------------------------------------- queues
export interface QueueEntry {
  id: number
  token_code: string
  token_number: number
  queue_date: string
  appointment: number
  appointment_code: string
  appointment_reason: string
  scheduled_start: string
  patient: UserMini
  patient_mrn: string | null
  patient_allergies: string
  department: DepartmentSummary
  doctor: number
  doctor_id: number
  doctor_name: string
  room: number | null
  room_name: string | null
  status: QueueStatus
  status_display: string
  priority: Priority
  allowed_transitions: QueueStatus[]
  position: number | null
  estimated_wait: number | null
  estimated_wait_minutes: number | null
  estimated_start_at: string | null
  issued_at: string
  called_at: string | null
  started_at: string | null
  completed_at: string | null
  waited_minutes: number
  consultation_minutes: number | null
  recall_count: number
  served_by: number | null
  served_by_name: string | null
  note: string
}

export interface MyQueueEntry {
  id: number
  token_code: string
  token_number: number
  queue_date: string
  appointment_code: string
  doctor_name: string
  department_name: string
  department_code: string
  room_name: string | null
  status: QueueStatus
  status_display: string
  position: number | null
  people_ahead: number | null
  estimated_wait: number | null
  estimated_wait_minutes: number | null
  estimated_start_at: string | null
  issued_at: string
  called_at: string | null
  started_at: string | null
  waited_minutes: number
}

export interface BoardRow {
  id: number
  token_code: string
  token_number: number
  status: QueueStatus
  priority: Priority
  patient_display: string
  doctor_name: string
  doctor_id: number
  room: string | null
  position: number | null
  estimated_wait_minutes: number | null
  called_at: string | null
  recall_count: number
}

export interface QueueSnapshot {
  department: { id: number; name: string; code: string; color: string; icon: string }
  date: string
  generated_at: string
  counts: {
    waiting: number
    called: number
    in_consultation: number
    completed: number
    skipped: number
    left: number
    total: number
  }
  average_wait_minutes: number | null
  now_serving: BoardRow[]
  calling: BoardRow[]
  next_up: BoardRow[]
  by_doctor: {
    doctor_id: number
    doctor_name: string
    room: string | null
    waiting: number
    completed: number
    current_token: string | null
    pace_minutes: number
  }[]
}

export interface DoctorConsole {
  doctor: {
    id: number
    name: string
    department: string
    room: string | null
    pace_minutes: number
  }
  date: string
  current: QueueEntry | null
  calling: QueueEntry | null
  waiting: QueueEntry[]
  completed_count: number
  skipped: QueueEntry[]
  counts: { waiting: number; completed: number; total: number }
}

export interface WalkInResult {
  patient: Patient
  appointment: Appointment
  queue_entry: QueueEntry
}

// ---------------------------------------------------------------- notifications
export type NotificationKind =
  | 'WELCOME'
  | 'APPOINTMENT_BOOKED'
  | 'APPOINTMENT_CONFIRMED'
  | 'APPOINTMENT_REMINDER'
  | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_RESCHEDULED'
  | 'TOKEN_ISSUED'
  | 'NEAR_TURN'
  | 'TOKEN_CALLED'
  | 'SYSTEM'

export interface AppNotification {
  id: number
  kind: NotificationKind
  kind_display: string
  channel: 'IN_APP' | 'EMAIL' | 'SMS'
  title: string
  body: string
  action_url: string
  payload: Record<string, unknown>
  status: 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED'
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface NotificationPreference {
  email_appointments: boolean
  email_reminders: boolean
  sms_appointments: boolean
  sms_reminders: boolean
  sms_queue_alerts: boolean
  in_app: boolean
  updated_at: string
}

// ---------------------------------------------------------------- dashboard
export interface Headline {
  date: string
  appointments_today: number
  completed_today: number
  cancelled_today: number
  no_shows_today: number
  no_show_rate: number
  currently_waiting: number
  in_consultation: number
  tokens_issued_today: number
  average_wait_minutes: number | null
  median_wait_minutes: number | null
  doctors_on_duty: number
  active_doctors: number
  total_patients: number
  revenue_today: number
}

export interface TrendPoint {
  date: string
  label: string
  total: number
  completed: number
  cancelled: number
  no_show: number
}

export interface WaitPoint {
  date: string
  label: string
  median_wait: number | null
  average_wait: number | null
  patients: number
}

export interface DepartmentLoad {
  id: number
  name: string
  code: string
  color: string
  icon: string
  tokens: number
  waiting: number
  completed: number
  booked: number
}

export interface HourlyLoad {
  hour: number
  label: string
  appointments: number
  average_per_day: number
}

export interface DoctorUtilisation {
  id: number
  name: string
  department: string
  specialization: string
  booked: number
  seen: number
  waiting: number
  pace_minutes: number
  utilisation: number
}

export interface AdminDashboard {
  headline: Headline
  appointment_trend: TrendPoint[]
  wait_time_trend: WaitPoint[]
  department_load: DepartmentLoad[]
  hourly_load: HourlyLoad[]
  doctor_utilisation: DoctorUtilisation[]
}

export interface PatientSummary {
  upcoming_count: number
  completed_count: number
  cancelled_count: number
  visits_this_year: number
  has_live_token: boolean
}

export interface DoctorSummary {
  date: string
  booked_today: number
  checked_in: number
  waiting: number
  seen_today: number
  no_shows: number
  pace_minutes: number
  average_consultation_minutes: number | null
  upcoming_week: number
}

export interface MyDashboard {
  role: Role
  detail?: string | null
  headline?: Headline
  department_load?: DepartmentLoad[]
  appointment_trend?: TrendPoint[]
  doctor?: { id: number; name: string; department: string }
  summary?: PatientSummary | DoctorSummary
}

export interface AuditEntry {
  id: number
  created_at: string
  actor: string
  verb: string
  description: string
  target: string
  changes: Record<string, unknown>
  ip_address: string | null
}
