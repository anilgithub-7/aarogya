# Aarogya — Hospital Appointment & Queue Management System
## Architecture & Implementation Plan

**Stack:** Django 6.1 + DRF + Channels (ASGI) · React 19 + Vite + TypeScript + Tailwind
**Decisions taken:** clean rebuild into `backend/` · TypeScript frontend · Notifications module included ·
Postgres/Redis-ready config with zero-install SQLite fallback

---

## 1. Problem being solved

A hospital has two interleaved problems that most student projects treat as one:

1. **Appointments** — a *future* promise of time. Needs availability computation, conflict
   prevention, rescheduling, cancellation policy, no-show handling.
2. **Queues** — a *present* ordering of people physically waiting. Needs atomic token
   issuing, priority handling (emergency jumps), live broadcast to three different
   audiences (patient phone, doctor console, waiting-room TV), and honest wait estimates.

The appointment is the booking; the queue entry is what happens when the patient walks in
and checks in. Keeping them as separate models joined by a one-to-one is the central
design choice of this system.

---

## 2. Repository layout

```
hospital_queue/
├── backend/
│   ├── config/
│   │   ├── settings/{base,dev,prod,test}.py   # env-driven, 12-factor
│   │   ├── asgi.py  wsgi.py  urls.py  celery.py
│   │   └── routing.py                        # websocket URL router
│   ├── apps/
│   │   ├── core/           # abstract models, permissions, pagination,
│   │   │                   # exception handler, AuditLog, state-machine base
│   │   ├── accounts/       # User (email login, roles) + Doctor/Patient/Staff profiles
│   │   ├── catalog/        # Hospital, Department, Room
│   │   ├── scheduling/     # DoctorSchedule, TimeOff, slot generation service
│   │   ├── appointments/   # Appointment + lifecycle state machine
│   │   ├── queues/         # QueueEntry, QueueSequence, live consumers, wait predictor
│   │   ├── notifications/  # Notification, templates, channel backends
│   │   └── dashboard/      # aggregated KPI endpoints
│   ├── tests/              # pytest-django, one module per app
│   ├── manage.py  requirements/{base,dev,prod}.txt  .env.example
├── frontend/
│   ├── src/
│   │   ├── app/            # router, providers, role guards
│   │   ├── components/ui/  # design-system primitives (button, card, dialog, table…)
│   │   ├── components/     # domain components (QueueCard, SlotPicker, StatTile…)
│   │   ├── features/       # auth, appointments, queue, doctors, admin, notifications
│   │   ├── pages/          # route-level screens grouped by role
│   │   ├── lib/            # api client, ws client, query client, utils
│   │   ├── hooks/  stores/ types/  styles/
│   └── vite.config.ts  tailwind  tsconfig  package.json
├── infra/                  # docker-compose.yml, Dockerfiles, nginx.conf
└── docs/                   # PLAN.md, API.md, SETUP.md, ERD
```

---

## 3. Domain model

### accounts
| Model | Key fields |
|---|---|
| `User` | `email` (login), `full_name`, `phone`, `role` ∈ {ADMIN, DOCTOR, RECEPTIONIST, NURSE, PATIENT}, `is_active`, `last_seen_at` |
| `DoctorProfile` | user 1-1, department, specialization, `license_number` uniq, `consultation_fee`, `avg_consultation_minutes`, `slot_duration_minutes`, room, `is_accepting_appointments`, bio, experience |
| `PatientProfile` | user 1-1, `mrn` auto (`P-000123`), dob, gender, blood group, address, emergency contact, allergies |
| `StaffProfile` | user 1-1, department, designation |

`AbstractBaseUser` + `PermissionsMixin` — no `username` column at all. Role is a single
enum on the user, and object-level permission classes read it; profiles carry role data.

### catalog
`Hospital` → `Department` (name, `code` used as token prefix, colour, icon, is_active)
→ `Room` (number, floor).

### scheduling
- `DoctorSchedule` — doctor, `weekday`, start/end time, `slot_duration_minutes`,
  `max_patients`, `valid_from`/`valid_to`, is_active.
- `TimeOff` — doctor, date range, full-day or partial, reason.
- **`availability_service.get_slots(doctor, date)`** — the single source of truth:
  `schedule windows − time-off − already-booked − capacity cap − past times`.
  Returns `[{start, end, is_available, reason}]`. Both the booking UI and the
  validator call it, so the UI can never offer a slot the API will reject.

### appointments
`Appointment` — `code` (`APT-7F3K2Q`), patient, doctor, department, `scheduled_date`,
`scheduled_start`/`scheduled_end`, `status`, `source` ∈ {ONLINE, WALK_IN, PHONE},
`priority` ∈ {NORMAL, URGENT, EMERGENCY}, reason, `created_by`, cancellation reason,
`checked_in_at`, `completed_at`.

**Lifecycle (enforced, not advisory):**
```
PENDING ──confirm──> CONFIRMED ──check_in──> CHECKED_IN ──(queue)──> COMPLETED
   │                     │                        │
   └──cancel──> CANCELLED┴──no_show──> NO_SHOW     └──cancel──> CANCELLED
         CONFIRMED ──reschedule──> CONFIRMED (new slot, audit trail kept)
```
Transitions live in `appointments/services.py` as a transition table; the serializer has
no `status` write field. Illegal transitions raise `InvalidTransition` → HTTP 409.

**Integrity:** `UniqueConstraint(doctor, scheduled_date, scheduled_start,
condition=Q(status__in=ACTIVE))` — the database refuses a double-booking even if two
requests race past the service layer.

### queues
- `QueueSequence` — `(department, queue_date) → last_number`, locked with
  `select_for_update()` to issue token numbers. This is why two receptionists checking
  patients in at the same instant cannot both get `CARD-014`.
- `QueueEntry` — appointment 1-1, department, doctor, `token_number`,
  `token_code` (`CARD-014`), `queue_date`, `status` ∈ {WAITING, CALLED, IN_CONSULTATION,
  COMPLETED, SKIPPED, LEFT}, `priority`, `position` (computed), `issued_at`,
  `called_at`, `started_at`, `completed_at`, `served_by`, `room`, `recall_count`.
- **Ordering** = `(-priority, token_number)` so an EMERGENCY entry takes the front
  without renumbering anyone's token.
- **Wait prediction** — rolling median of the last N *actual* `completed_at − started_at`
  durations for that doctor (falling back to `avg_consultation_minutes` when there is no
  history yet) × people ahead, offset by whoever is mid-consultation. A static
  15-minutes-each estimate is what makes these systems distrusted; this one learns.

### notifications
`Notification` — recipient, channel ∈ {IN_APP, EMAIL, SMS}, template key, title, body,
payload JSON, `status` ∈ {QUEUED, SENT, FAILED, READ}, related object GFK.
Channel backends behind one `dispatch(notification)` interface: console email in dev,
SMTP/provider in prod, SMS as a pluggable adapter, in-app pushed over the user's socket.
Triggers: booking confirmed · appointment reminder (T−24h, T−2h) · "you are next"
(fires when position ≤ 2) · cancellation · token called.

### core
`UUIDModel`, `TimeStampedModel`, `SoftDeleteModel`, `AuditLog`
(actor, verb, target GFK, before/after diff, IP) written on every clinical and
appointment mutation.

---

## 4. Real-time layer

Django Channels over ASGI. Redis channel layer in prod, in-memory in dev (same code).

| Group | Subscribers | Events |
|---|---|---|
| `queue.dept.<code>.<date>` | waiting-room display, reception, admin | `token.issued`, `token.called`, `queue.updated` |
| `queue.doctor.<id>.<date>` | doctor console | `queue.updated`, `patient.arrived` |
| `user.<id>` | patient app, any logged-in user | `your.position`, `your.turn`, `notification.new` |

Clients authenticate the socket with the JWT as a query param, validated in
`middleware.JWTAuthMiddleware` before the consumer accepts. Every broadcast is also
derivable from a REST endpoint, so the UI degrades to polling if the socket drops —
TanStack Query keeps a 30s background refetch as the safety net.

---

## 5. API surface (`/api/v1/`)

```
auth/          register · login · refresh · logout · me · change-password
catalog/       departments · rooms
accounts/      doctors · patients · staff
scheduling/    schedules · time-off · availability?doctor=&date=
appointments/  CRUD + @confirm @cancel @reschedule @check-in @complete @no-show
queues/        entries · live?department= · display?department= (public)
               + @call-next @start @complete @skip @recall
notifications/ list · @mark-read · unread-count
dashboard/     stats · queue-load · appointment-trends
schema/ docs/  OpenAPI 3 + Swagger UI (drf-spectacular)
```

Cross-cutting: JWT with refresh rotation + blacklist · role-scoped querysets (a doctor's
`/appointments/` returns only their own; a patient's only theirs) · cursor-free page
pagination with consistent envelope · `django-filter` on every list · throttling on auth
and booking endpoints · structured error body `{detail, code, field_errors}`.

---

## 6. Frontend

**Design language.** Clinical calm, not SaaS-neon: deep slate/ink surfaces, one teal
accent, semantic status colours (amber WAITING, blue CALLED, teal IN_CONSULTATION,
green COMPLETED, grey SKIPPED). Full dark/light with CSS custom properties. Inter + a
tabular-figure mono for token numbers so digits don't jitter as they tick. Motion only
where it carries meaning — a token card sliding to the front, a pulse on the live badge.

**Screens by role**

- *Public* — landing, departments, doctor directory, **waiting-room display board**
  (full-screen, high-contrast, now-serving + next-up, auto-refreshing over WS)
- *Patient* — dashboard (next appointment + live position), 4-step booking wizard
  (department → doctor → date/slot → confirm), my appointments, live queue tracker,
  notifications, profile
- *Doctor* — **today's console** (current patient, call-next, start, complete, skip,
  recall), schedule editor, appointment list, patient detail
- *Reception* — check-in desk (search → check in → token issued + printable slip),
  walk-in registration, queue manager (reorder, prioritise), day overview
- *Admin* — KPI dashboard with charts, departments, doctors, staff, users, schedules,
  audit log

**Engineering** — typed API client generated from the OpenAPI schema · TanStack Query
for all server state (no server data in Zustand) · Zustand only for auth + UI prefs ·
react-hook-form + zod validation mirroring DRF rules · route-level code splitting ·
error + suspense boundaries per feature · optimistic updates on queue actions with
rollback.

---

## 7. Scalability decisions

| Concern | Decision |
|---|---|
| DB | `DATABASE_URL` → SQLite today, Postgres unchanged tomorrow. Indexes on every queue/appointment lookup path: `(doctor, scheduled_date)`, `(department, queue_date, status)`, `(patient, status)` |
| Concurrency | `select_for_update` on token issue and queue advance; DB-level unique constraints as the real guard |
| N+1 | `select_related`/`prefetch_related` on every viewset queryset, asserted in tests |
| Fan-out | Channels groups, Redis-backed — horizontally scalable across workers |
| Background work | Celery + beat for reminders and no-show sweeps, each task also runnable as a management command so the system works without a broker |
| Caching | Per-department queue snapshot cached 5s, invalidated on mutation |
| Stateless app tier | JWT, no server sessions for the API; static via WhiteNoise/nginx |
| Observability | structured JSON logging, request IDs, `/healthz` + `/readyz` |

---

## 8. Build order

1. Repo scaffold, env-driven settings, dependency install
2. `core` + `accounts` — user model, JWT auth, roles, profiles
3. `catalog` + `scheduling` — departments, schedules, availability service
4. `appointments` — state machine, conflict constraints, booking API
5. `queues` — atomic tokens, advance actions, wait predictor, WebSockets
6. `notifications` — model, backends, triggers
7. `dashboard` stats, OpenAPI schema, seed command, test suite
8. Frontend scaffold + design system + auth shell
9. Patient, doctor, reception, admin, public-display screens
10. Docker compose, nginx, README/SETUP, final end-to-end check
