# Aarogya

Hospital appointment booking and live queue management. Django REST API with
websockets, React front end, no required infrastructure to run it.

Two problems are solved side by side, and keeping them distinct is the whole
design:

- **Appointments** are a promise about *future time* — a slot, held for a person.
- **Queues** are an ordering of *people present now* — a token, called in turn.

They meet at exactly one moment: check-in. That is the only place a token is
issued, and the state machines on either side are what stop the two views of a
patient from ever disagreeing.

![The live queue board](docs/screenshots/p-board.png)

<table>
<tr>
<td width="50%"><img src="docs/screenshots/p-desk.png" alt="Reception desk: call, recall, skip, reorder"></td>
<td width="50%"><img src="docs/screenshots/p-patient-queue.png" alt="Patient view of their place in the queue"></td>
</tr>
</table>

More in [docs/screenshots/](docs/screenshots/), and a walkthrough of every role
in [the illustrated guide](docs/Aarogya-Guide.pdf).

---

## Run it

Python 3.13+ and Node 20+. No database server, no Redis, no Docker.

```bash
# Backend
cd backend
python -m venv ../venv && ../venv/Scripts/activate      # Linux/macOS: source ../venv/bin/activate
pip install -r requirements/dev.txt
cp .env.example .env
python manage.py migrate
python manage.py seed_demo                              # a believable hospital, with data
python manage.py runserver

# Front end, in a second terminal
cd frontend
npm install
npm run dev
```

Then open <http://localhost:5173>.

With `DATABASE_URL` and `REDIS_URL` unset the backend uses a SQLite file and an
in-memory channel layer. Everything works, including the live boards — the only
thing that needs Postgres is one row-locking test, which skips itself and says
so. See [docs/SETUP.md](docs/SETUP.md) for Postgres, Redis, Celery and Docker.

### Demo accounts

`seed_demo` creates these; the password is `aarogya123` for all of them. The
sign-in page has a button for each, so there is nothing to type.

| Role | Email |
|---|---|
| Administrator | `admin@aarogya.local` |
| Doctor | `aarav.sharma@aarogya.local` |
| Reception | `reception@aarogya.local` |
| Nurse | `nurse@aarogya.local` |
| Patient | any of the seeded patients, listed by the command |

---

## What is in it

**Booking.** A shared availability service generates slots from each doctor's
working week, minus time off, minus what is already taken. The same service
answers the booking page and validates the submission, so the UI cannot offer a
time the API will then refuse — the usual failure of hospital booking forms.

**Queues.** Tokens come from a per-department, per-day sequence held under a row
lock, with a database-level unique constraint behind it. Two receptionists
checking people in at the same second cannot produce the same number. Priority
changes the calling order and never the numbering, so the board and the paper
slip in the patient's hand always agree.

**Wait estimates** come from the *measured median* of each doctor's recent
consultations, not the average they declared — and need three samples before
they are trusted, because below that it is noise.

**Live updates.** Websockets per department, per doctor, and per user. The
socket only ever says "something changed"; the client refetches. A dropped frame
therefore cannot leave a stale token on a waiting-room screen, and when the
socket is down the UI says so and falls back to polling rather than quietly
freezing.

**Lifecycles are enforced, not suggested.** Appointment and queue states move
through explicit transition tables, and an illegal jump raises an error naming
the legal next steps. No serializer can write a status.

**Roles.** Reception runs the line — call, recall, skip, reorder, release.
The doctor runs the room — only they (or an administrator, for corrections) can
start or complete a consultation. Row-level scoping means one patient's URL
guess returns 404, not 403.

**Notifications** on three channels (in-app, email, SMS) with per-patient
preferences, a pluggable SMS backend, and de-duplication so a patient who was
skipped and requeued is nudged again rather than once ever.

**Audit log**: append-only, every change, no edit path.

---

## Layout

```
backend/            Django project
  config/           settings (base/dev/prod/test), ASGI, Celery, routing
  apps/
    core/           base models, state machines, error envelope, audit, seeder
    accounts/       users, doctor/patient/staff profiles, auth
    catalog/        hospitals, departments, rooms
    scheduling/     working weeks, time off, the availability engine
    appointments/   booking, the appointment lifecycle
    queues/         tokens, the queue lifecycle, pace, websockets
    notifications/  dispatch, channels, preferences
    dashboard/      aggregates for the KPI screens
  tests/            96 tests
frontend/           React 19 + Vite + TypeScript
  src/
    components/     ui primitives, domain components, charts, layout
    features/       one hooks module per domain, all server state via React Query
    pages/          public / patient / doctor / desk / admin / shared
    lib/            api client, query client, websocket client, formatting
    styles/         the token system, light and dark
infra/              Dockerfiles, compose, nginx
docs/               PLAN.md (the architecture), SETUP.md (running it properly)
```

## Checks

```bash
cd backend
python -m pytest                 # 95 passed, 1 skipped (needs Postgres)
python manage.py check
python manage.py spectacular     # 108 operations, zero warnings
ruff check .                     # config lives in backend/pyproject.toml

cd ../frontend
npm run build                    # tsc --strict, then Vite
npm run lint
```

The API documents itself at `/api/docs/` (Swagger) and `/api/redoc/`, from the
same schema the front end's types are written against.

## Reading the code

[docs/Aarogya-Guide.pdf](docs/Aarogya-Guide.pdf) is the illustrated guide: how
the system is built, how to run it, and a walkthrough for each role, with
screenshots. Rebuild it with `python docs/build_guide.py` (needs `reportlab`).

Start with [docs/PLAN.md](docs/PLAN.md) — it is the architecture, written before
the code, and it explains the decisions rather than restating them. After that,
the three files that carry most of the thinking are:

- `backend/apps/scheduling/services.py` — what can be booked, and why not
- `backend/apps/queues/services.py` — tokens, calling order, measured pace
- `backend/apps/core/transitions.py` — the state machines everything else obeys
