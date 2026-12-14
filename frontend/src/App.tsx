import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell, PublicShell, RequireAnonymous, RequireAuth } from '@/components/layout'
import { LoadingBlock } from '@/components/ui'

/*
 * Eager: the three screens a cold visitor is most likely to land on. Everything
 * else is split per role area, so a patient never downloads the charting library
 * that only the admin dashboard needs — it is the single biggest dependency in
 * the bundle.
 */
import { LandingPage } from '@/pages/public/Landing'
import { LoginPage } from '@/pages/public/Login'
import { RegisterPage } from '@/pages/public/Register'

const DepartmentsPage = lazy(() =>
  import('@/pages/public/Departments').then((m) => ({ default: m.DepartmentsPage })),
)
const DoctorsPage = lazy(() =>
  import('@/pages/public/Doctors').then((m) => ({ default: m.DoctorsPage })),
)
const DisplayPickerPage = lazy(() =>
  import('@/pages/public/DisplayBoard').then((m) => ({ default: m.DisplayPickerPage })),
)
const DisplayBoardPage = lazy(() =>
  import('@/pages/public/DisplayBoard').then((m) => ({ default: m.DisplayBoardPage })),
)

const PatientDashboard = lazy(() =>
  import('@/pages/patient/Dashboard').then((m) => ({ default: m.PatientDashboard })),
)
const PatientQueuePage = lazy(() =>
  import('@/pages/patient/QueueTracker').then((m) => ({ default: m.PatientQueuePage })),
)
const PatientAppointmentsPage = lazy(() =>
  import('@/pages/patient/Appointments').then((m) => ({ default: m.PatientAppointmentsPage })),
)
const BookAppointmentPage = lazy(() =>
  import('@/pages/patient/BookAppointment').then((m) => ({ default: m.BookAppointmentPage })),
)

const DoctorConsolePage = lazy(() =>
  import('@/pages/doctor/Console').then((m) => ({ default: m.DoctorConsolePage })),
)
const DoctorAppointmentsPage = lazy(() =>
  import('@/pages/doctor/Appointments').then((m) => ({ default: m.DoctorAppointmentsPage })),
)
const DoctorSchedulePage = lazy(() =>
  import('@/pages/doctor/Schedule').then((m) => ({ default: m.DoctorSchedulePage })),
)

const CheckInDeskPage = lazy(() =>
  import('@/pages/desk/CheckIn').then((m) => ({ default: m.CheckInDeskPage })),
)
const WalkInPage = lazy(() =>
  import('@/pages/desk/WalkIn').then((m) => ({ default: m.WalkInPage })),
)
const QueueManagerPage = lazy(() =>
  import('@/pages/desk/QueueManager').then((m) => ({ default: m.QueueManagerPage })),
)
const PatientsPage = lazy(() =>
  import('@/pages/desk/Patients').then((m) => ({ default: m.PatientsPage })),
)

const AdminOverviewPage = lazy(() =>
  import('@/pages/admin/Overview').then((m) => ({ default: m.AdminOverviewPage })),
)
const AdminDepartmentsPage = lazy(() =>
  import('@/pages/admin/Departments').then((m) => ({ default: m.AdminDepartmentsPage })),
)
const AdminDoctorsPage = lazy(() =>
  import('@/pages/admin/Doctors').then((m) => ({ default: m.AdminDoctorsPage })),
)
const AdminStaffPage = lazy(() =>
  import('@/pages/admin/Staff').then((m) => ({ default: m.AdminStaffPage })),
)
const AdminUsersPage = lazy(() =>
  import('@/pages/admin/Users').then((m) => ({ default: m.AdminUsersPage })),
)
const AdminAuditPage = lazy(() =>
  import('@/pages/admin/Audit').then((m) => ({ default: m.AdminAuditPage })),
)

const NotificationsPage = lazy(() =>
  import('@/pages/shared/Notifications').then((m) => ({ default: m.NotificationsPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/shared/Settings').then((m) => ({ default: m.SettingsPage })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/shared/NotFound').then((m) => ({ default: m.NotFoundPage })),
)

const STAFF = ['RECEPTIONIST', 'NURSE', 'ADMIN'] as const

/**
 * The route table.
 *
 * Role lists here are convenience, not security: they keep a patient from being
 * shown a console whose every request would 403. The server's permission
 * classes are what actually decide, and they are checked on every request.
 */
export function App() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading…" className="min-h-dvh" />}>
      <Routes>
        {/* Anyone, signed in or not */}
        <Route element={<PublicShell />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/departments" element={<DepartmentsPage />} />
          <Route path="/doctors" element={<DoctorsPage />} />
          <Route path="/display" element={<DisplayPickerPage />} />
        </Route>

        {/* Full-screen, no chrome: this one lives on a waiting-room television. */}
        <Route path="/display/:code" element={<DisplayBoardPage />} />

        {/* Signed out only */}
        <Route element={<RequireAnonymous />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        {/* Any signed-in account */}
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        <Route element={<RequireAuth roles={['PATIENT']} />}>
          <Route element={<AppShell />}>
            <Route path="/patient" element={<PatientDashboard />} />
            <Route path="/patient/queue" element={<PatientQueuePage />} />
            <Route path="/patient/appointments" element={<PatientAppointmentsPage />} />
          </Route>
        </Route>

        {/* Booking: a patient books for themselves, the desk books for others. */}
        <Route element={<RequireAuth roles={['PATIENT', ...STAFF]} />}>
          <Route element={<AppShell />}>
            <Route path="/book" element={<BookAppointmentPage />} />
          </Route>
        </Route>

        <Route element={<RequireAuth roles={['DOCTOR']} />}>
          <Route element={<AppShell />}>
            <Route path="/doctor" element={<DoctorConsolePage />} />
            <Route path="/doctor/appointments" element={<DoctorAppointmentsPage />} />
            <Route path="/doctor/schedule" element={<DoctorSchedulePage />} />
          </Route>
        </Route>

        <Route element={<RequireAuth roles={[...STAFF]} />}>
          <Route element={<AppShell />}>
            <Route path="/desk" element={<CheckInDeskPage />} />
            <Route path="/desk/walk-in" element={<WalkInPage />} />
            <Route path="/desk/queues" element={<QueueManagerPage />} />
            <Route path="/desk/patients" element={<PatientsPage />} />
          </Route>
        </Route>

        <Route element={<RequireAuth roles={['ADMIN']} />}>
          <Route element={<AppShell />}>
            <Route path="/admin" element={<AdminOverviewPage />} />
            <Route path="/admin/departments" element={<AdminDepartmentsPage />} />
            <Route path="/admin/doctors" element={<AdminDoctorsPage />} />
            <Route path="/admin/staff" element={<AdminStaffPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/audit" element={<AdminAuditPage />} />
          </Route>
        </Route>

        {/* Links people may have bookmarked under older paths */}
        <Route path="/dashboard" element={<Navigate to="/patient" replace />} />
        <Route path="/queue" element={<Navigate to="/patient/queue" replace />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}

export default App
