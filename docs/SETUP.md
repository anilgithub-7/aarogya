# Setup

Three ways to run Aarogya, from least to most infrastructure. The first needs
nothing installed beyond Python and Node; the others are what you reach for when
the project grows into them.

- [1. Local, zero install](#1-local-zero-install)
- [2. Local with Postgres and Redis](#2-local-with-postgres-and-redis)
- [3. Docker, the whole system](#3-docker-the-whole-system)
- [Configuration reference](#configuration-reference)
- [Background jobs](#background-jobs)
- [Going live](#going-live)
- [Troubleshooting](#troubleshooting)

---

## 1. Local, zero install

This is the default, and it is not a toy mode: it runs every feature, including
the live queue boards.

```bash
cd backend
python -m venv ../venv
../venv/Scripts/activate          # Linux/macOS: source ../venv/bin/activate
pip install -r requirements/dev.txt
cp .env.example .env              # works unedited
python manage.py migrate
python manage.py seed_demo
python manage.py runserver
```

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api`, `/ws` and `/media` to the
backend on port 8000, so the browser sees a single origin — the same arrangement
nginx provides in production, which is why there is no CORS to think about in
either place.

**What you get without Postgres or Redis**

| | Instead of | Consequence |
|---|---|---|
| Database | SQLite, with WAL journaling | Fine for one clinic's worth of data and for development. SQLite serialises writes at the file level, so it ignores `SELECT … FOR UPDATE` |
| Channel layer | In-memory | Websockets work, but only within one process. Two `runserver` processes would not see each other's broadcasts |
| Cache | Local memory, per process | Queue snapshots are cached for 5 seconds per process rather than shared |
| Celery | Not running | Reminders and the no-show sweep do not fire on their own. Both are also management commands — see [Background jobs](#background-jobs) |

One test skips itself here and says why: the concurrent token-issuing test needs
a database that honours row locks. Two other tests cover the same invariant in a
vendor-independent way, so the guarantee is not untested — only one route to it
is.

### Useful commands

```bash
python manage.py seed_demo              # add demo data (idempotent)
python manage.py seed_demo --reset      # wipe and rebuild it
python manage.py createsuperuser        # your own admin account
python manage.py send_reminders         # what Celery beat would have run
python manage.py sweep_no_shows
python manage.py spectacular --file schema.yml
```

`seed_demo` builds its hospital through the real services, not by inserting
rows — so the demo data obeys every constraint the application does, and today
looks the same whether you seed it at eight in the morning or six at night.

---

## 2. Local with Postgres and Redis

Worth doing before you trust the concurrency behaviour, and necessary if you
want to run more than one backend process.

```bash
docker compose -f infra/docker-compose.dev.yml up -d
```

Then add to `backend/.env`:

```ini
DATABASE_URL=postgres://aarogya:aarogya@localhost:5432/aarogya
REDIS_URL=redis://localhost:6379/0
```

```bash
cd backend
python manage.py migrate
python manage.py seed_demo
python -m pytest                  # all 96 now run, nothing skipped
```

Setting `REDIS_URL` switches the channel layer to Redis and the cache to Redis
automatically; nothing else changes. If you prefer your own Postgres and Redis,
only the two URLs matter.

---

## 3. Docker, the whole system

```bash
cp infra/.env.example infra/.env
# Fill in SECRET_KEY and POSTGRES_PASSWORD — compose refuses to start without them.
python -c "import secrets; print(secrets.token_urlsafe(64))"

docker compose -f infra/docker-compose.yml --env-file infra/.env up -d --build
docker compose -f infra/docker-compose.yml --env-file infra/.env exec api python manage.py seed_demo
```

The app is then on <http://localhost> (change `WEB_PORT` to move it).

What runs:

| Service | What it is | Notes |
|---|---|---|
| `db` | Postgres 18 | Everything else waits on its health check |
| `cache` | Redis 8 | Channel layer and cache. No persistence — both are rebuildable — but a bounded memory policy |
| `migrate` | one-shot | Runs migrations and exits. Separate so two API replicas starting together cannot race to migrate |
| `api` | Daphne (ASGI) | Serves HTTP *and* websockets on one port, which is why it is not gunicorn |
| `worker` | Celery worker | Reminders, sweeps, notification delivery |
| `beat` | Celery beat | The clock for those jobs |
| `web` | nginx + the built SPA | Serves the app, proxies `/api`, `/ws`, `/media`, `/static` |

Both Dockerfiles take the **repository root** as their build context, since each
needs to see one of `backend/` and `frontend/` plus `infra/nginx.conf`. Run the
compose commands from the root, as above.

The front end's configuration is baked in at build time, because Vite inlines
`VITE_*` variables. Both default to empty, meaning same origin, which is what
the nginx setup wants. Only override them if the API lives on a different host:

```bash
docker compose -f infra/docker-compose.yml build \
  --build-arg VITE_API_BASE_URL=https://api.hospital.example \
  --build-arg VITE_WS_BASE_URL=wss://api.hospital.example web
```

---

## Configuration reference

Every setting is read from the environment — see `backend/.env.example` for the
full annotated list. The ones that change behaviour most:

| Variable | Default | What it does |
|---|---|---|
| `DJANGO_SETTINGS_MODULE` | `config.settings.dev` | `config.settings.prod` enables HSTS, secure cookies, and turns off the browsable API |
| `SECRET_KEY` | dev default | **No default in production** — `prod.py` refuses to start without it |
| `DATABASE_URL` | unset → SQLite | Any URL `dj-database-url` understands |
| `REDIS_URL` | unset → in-memory | Switches both the channel layer and the cache |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated, no scheme |
| `CORS_ALLOWED_ORIGINS` | the Vite dev server | Not needed when nginx serves both on one origin |
| `ACCESS_TOKEN_LIFETIME_MINUTES` | `60` | Refresh tokens rotate and the old one is blacklisted |
| `EMAIL_BACKEND` | console | Prints instead of sending. **Change this before go-live** |
| `SMS_BACKEND` | console | Logs the message. Swap in a real backend class |
| `WAIT_ESTIMATE_SAMPLE_SIZE` | `20` | How many recent consultations the median pace is taken over |
| `QUEUE_ALERT_POSITION` | `2` | How many places ahead the "almost your turn" alert fires |
| `QUEUE_SNAPSHOT_CACHE_SECONDS` | `5` | How long a board snapshot is cached |

---

## Background jobs

Two jobs matter, and **each is a management command as well as a Celery task**.
That is deliberate: without Celery they are a cron line away, and losing the
worker delays them rather than making them impossible.

| Job | Task | Command | Schedule |
|---|---|---|---|
| Appointment reminders | `appointments.send_due_reminders` | `manage.py send_reminders` | every 10 minutes |
| No-show sweep | `appointments.sweep_no_shows` | `manage.py sweep_no_shows` | hourly, at :05 |

Reminders match their offsets within a ±15-minute window, so a 10-minute tick
can neither miss one nor fire it twice.

Without Docker:

```bash
celery -A config worker --loglevel=info
celery -A config beat   --loglevel=info
```

Or with cron, and no broker at all:

```cron
*/10 * * * * cd /srv/aarogya/backend && ../venv/bin/python manage.py send_reminders
5    * * * * cd /srv/aarogya/backend && ../venv/bin/python manage.py sweep_no_shows
```

---

## Going live

A short list, in the order it bites.

1. **`SECRET_KEY`** — long, random, and never in version control.
2. **`DJANGO_SETTINGS_MODULE=config.settings.prod`**, and `ALLOWED_HOSTS` set to
   the real hostname.
3. **TLS.** `prod.py` assumes something in front terminates it and trusts
   `X-Forwarded-Proto`. Leave `SECURE_SSL_REDIRECT=False` when nginx does the
   redirect, or the container's own health probe redirects itself and fails.
4. **Real email.** The console backend is the default, and a patient who gets no
   confirmation will assume the booking failed.
5. **Real SMS**, if you want the near-turn alert to reach a phone. It is the one
   notification patients actually act on.
6. **Postgres, not SQLite.** SQLite serialises writes at the file level and
   ignores row locks; the token sequence is correct under either, but only
   Postgres gives you concurrency to go with it.
7. **Back up the database.** Appointments and the audit log are not
   reconstructable.
8. **A second API replica**, once one is not enough. This is why `migrate` is
   its own service and why the channel layer must be Redis before you scale —
   with the in-memory layer, a broadcast reaches only the process that sent it.
9. **Change the demo passwords**, or do not run `seed_demo` in production at
   all. Every demo account shares one password and the sign-in page lists them.

### Health probes

| Path | Meaning |
|---|---|
| `/healthz` | The process is up. Cheap; no dependencies touched |
| `/readyz` | The database answers. Use this one for load-balancer readiness |

---

## Troubleshooting

**The sign-in page loads but nothing else works.** The backend is not running,
or not on port 8000. Vite's proxy targets `127.0.0.1:8000`; change it in
`frontend/vite.config.ts` if yours is elsewhere.

**"Live" never appears on a queue board — it says "Updating every 30s".** The
websocket did not connect. Check that the backend is running under ASGI
(`runserver` is, via Channels) and that nothing between you and it is stripping
the `Upgrade` header. The screen is still correct; it is polling.

**A board connects and then shows nothing.** Each board subscribes to one
department *and one date*. A client asking for a different date than the
broadcasts use stays connected and silent — the client defaults to today for
exactly this reason.

**`database table is locked` in the tests.** You are on SQLite and hit the
concurrency test. It skips itself normally; if you forced it, use Postgres.

**`SECRET_KEY` errors on startup.** You are on `config.settings.prod`, which has
no default for it. That is the point.

**Emails never arrive.** Look at the server log — the default backend prints
them there rather than sending them.
