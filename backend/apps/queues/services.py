"""
Queue mechanics: issuing tokens, advancing the line, and estimating waits.

Two things in here are load-bearing and deserve the attention:

1. `issue_token` locks a single counter row, so concurrent check-ins cannot collide
   on a token number. The unique constraint behind it is the backstop.
2. `estimate_wait_minutes` uses the *measured* median of recent consultations for
   that doctor rather than a declared average. A board that promises 15 minutes and
   delivers 50 is worse than no board at all.
"""

from __future__ import annotations

import datetime as dt
import logging
import statistics

from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.core.audit import record
from apps.core.exceptions import DomainError, QueueConflict
from apps.core.models import AuditLog
from apps.core.realtime import broadcast, department_group, doctor_group, user_group

from .models import (
    CLOSED_QUEUE_STATUSES,
    OPEN_QUEUE_STATUSES,
    QueueEntry,
    QueueSequence,
    QueueStatus,
    queue_machine,
)

logger = logging.getLogger("aarogya.queues")


# --------------------------------------------------------------------- issuing
@transaction.atomic
def issue_token(appointment, *, actor=None, room=None, priority: int | None = None) -> QueueEntry:
    """
    Hand the patient a token. Called only from `appointments.services.check_in`.

    The sequence row is locked for the duration, which serialises concurrent
    check-ins in the same department on the same day — the one place in this system
    where two users genuinely race for the same resource.
    """
    existing = QueueEntry.objects.filter(appointment=appointment).first()
    if existing:
        if existing.is_open:
            return existing
        raise DomainError(
            f"{appointment.code} already had token {existing.token_code} today "
            f"({existing.get_status_display().lower()})."
        )

    department = appointment.department
    queue_date = timezone.localdate()

    sequence, _created = QueueSequence.objects.get_or_create(
        department=department, queue_date=queue_date
    )
    sequence = QueueSequence.objects.select_for_update().get(pk=sequence.pk)
    sequence.last_number += 1
    sequence.save(update_fields=["last_number"])

    token_number = sequence.last_number
    entry = QueueEntry(
        appointment=appointment,
        department=department,
        doctor=appointment.doctor,
        room=room or appointment.room or appointment.doctor.room,
        token_number=token_number,
        token_code=f"{department.code}-{token_number:03d}",
        queue_date=queue_date,
        status=QueueStatus.WAITING,
        priority=appointment.priority if priority is None else priority,
    )

    estimate = estimate_wait_minutes(appointment.doctor, queue_date, priority=entry.priority)
    entry.estimated_wait_minutes = estimate
    entry.estimated_start_at = timezone.now() + dt.timedelta(minutes=estimate)

    try:
        entry.save()
    except IntegrityError as exc:  # pragma: no cover - the lock should prevent this
        logger.error("Token collision for %s on %s: %s", department.code, queue_date, exc)
        raise QueueConflict("Token numbering collided. Please retry the check-in.") from exc

    record(
        verb=AuditLog.Verb.CREATE,
        target=entry,
        actor=actor,
        description=f"Issued {entry.token_code} to {appointment.patient.full_name}",
        metadata={"appointment": appointment.code, "estimated_wait_minutes": estimate},
    )

    _invalidate(department.code, queue_date)
    _broadcast_issued(entry)
    _broadcast_queue_changed(entry.department, entry.doctor_id, queue_date)

    from apps.notifications.services import notify_token_issued

    notify_token_issued(entry)
    _notify_positions(entry.department, queue_date)
    return entry


def drop_entry_for_appointment(appointment, *, actor=None, note: str = "") -> None:
    """
    Remove a live token when its appointment is cancelled or marked no-show.

    Without this, a cancelled patient keeps a place in the line and the doctor's
    "call next" lands on someone who went home.
    """
    entry = QueueEntry.objects.filter(appointment=appointment, status__in=OPEN_QUEUE_STATUSES).first()
    if not entry:
        return
    entry.status = QueueStatus.LEFT
    entry.note = (note or "Removed from queue")[:255]
    entry.completed_at = timezone.now()
    entry.save(update_fields=["status", "note", "completed_at", "updated_at"])

    record(verb=AuditLog.Verb.TRANSITION, target=entry, actor=actor,
           description=f"{entry.token_code} removed from the queue: {note}")
    _invalidate(entry.department.code, entry.queue_date)
    _broadcast_queue_changed(entry.department, entry.doctor_id, entry.queue_date)
    _notify_positions(entry.department, entry.queue_date)


# --------------------------------------------------------------------- advancing
def _move(entry: QueueEntry, target: str, *, actor=None, **updates) -> QueueEntry:
    queue_machine.ensure_allowed(entry.status, target, subject="token")
    previous = entry.status
    entry.status = target
    fields = ["status", "updated_at"]
    for key, value in updates.items():
        setattr(entry, key, value)
        fields.append(key)
    entry.save(update_fields=list(dict.fromkeys(fields)))

    record(verb=AuditLog.Verb.TRANSITION, target=entry, actor=actor,
           description=f"{entry.token_code}: {previous} → {target}",
           changes={"status": [previous, target]})

    _invalidate(entry.department.code, entry.queue_date)
    _broadcast_queue_changed(entry.department, entry.doctor_id, entry.queue_date)
    _notify_positions(entry.department, entry.queue_date)
    return entry


@transaction.atomic
def call_next(doctor, *, actor=None, date: dt.date | None = None, room=None) -> QueueEntry | None:
    """
    Call the next patient for this doctor.

    Locks the doctor's open entries so two consoles — a doctor's tablet and the
    reception desk — cannot call two different patients to the same room at once.
    Anyone already CALLED is returned instead of calling a second person: the fix
    for a patient who has not appeared yet is `recall` or `skip`, not another call.
    """
    date = date or timezone.localdate()

    # No select_related on the locked queries: Postgres refuses FOR UPDATE on the
    # nullable side of an outer join, and `room`/`served_by` are both nullable.
    already = (
        QueueEntry.objects.select_for_update()
        .filter(
            doctor=doctor,
            queue_date=date,
            status__in=(QueueStatus.CALLED, QueueStatus.IN_CONSULTATION),
        )
        .in_service_order()
        .first()
    )
    if already:
        raise QueueConflict(
            f"{already.token_code} ({already.patient_name}) is already "
            f"{already.get_status_display().lower()}. Complete or skip them first."
        )

    entry = (
        QueueEntry.objects.select_for_update()
        .filter(doctor=doctor, queue_date=date, status=QueueStatus.WAITING)
        .in_service_order()
        .first()
    )
    if not entry:
        return None

    entry = _move(
        entry,
        QueueStatus.CALLED,
        actor=actor,
        called_at=timezone.now(),
        served_by=actor,
        **({"room": room} if room else {}),
    )
    _broadcast_called(entry)

    from apps.notifications.services import notify_token_called

    notify_token_called(entry)
    return entry


def call_entry(entry: QueueEntry, *, actor=None) -> QueueEntry:
    """Call one specific token out of order — staff override for a late arrival."""
    entry = _move(entry, QueueStatus.CALLED, actor=actor, called_at=timezone.now(), served_by=actor)
    _broadcast_called(entry)
    from apps.notifications.services import notify_token_called

    notify_token_called(entry)
    return entry


def recall(entry: QueueEntry, *, actor=None) -> QueueEntry:
    """Announce an already-called token again."""
    if entry.status != QueueStatus.CALLED:
        raise DomainError("Only a token that is currently being called can be recalled.")
    entry.recall_count += 1
    entry.called_at = timezone.now()
    entry.save(update_fields=["recall_count", "called_at", "updated_at"])
    record(verb=AuditLog.Verb.ACTION, target=entry, actor=actor,
           description=f"Recalled {entry.token_code} (attempt {entry.recall_count + 1})")
    _broadcast_called(entry, recall=True)
    from apps.notifications.services import notify_token_called

    notify_token_called(entry, recall=True)
    return entry


def start_consultation(entry: QueueEntry, *, actor=None) -> QueueEntry:
    """The patient is in the room. Also moves the appointment to IN_PROGRESS."""
    entry = _move(entry, QueueStatus.IN_CONSULTATION, actor=actor,
                  started_at=timezone.now(), served_by=actor or entry.served_by)

    from apps.appointments.models import AppointmentStatus
    from apps.appointments.services import start_consultation as start_appointment

    if entry.appointment.status == AppointmentStatus.CHECKED_IN:
        start_appointment(entry.appointment, actor=actor)
    return entry


def complete(entry: QueueEntry, *, actor=None, note: str = "") -> QueueEntry:
    """Consultation over. Closes the appointment too, and the measured duration
    immediately improves the estimate shown to everyone still waiting."""
    if entry.status == QueueStatus.CALLED:
        # Doctors routinely finish a patient without pressing "start" first.
        entry = start_consultation(entry, actor=actor)

    entry = _move(entry, QueueStatus.COMPLETED, actor=actor,
                  completed_at=timezone.now(),
                  note=(note or entry.note)[:255])

    from apps.appointments.models import AppointmentStatus
    from apps.appointments.services import complete as complete_appointment

    if entry.appointment.status in (AppointmentStatus.IN_PROGRESS, AppointmentStatus.CHECKED_IN):
        complete_appointment(entry.appointment, actor=actor)

    _invalidate_estimates(entry.doctor_id)
    return entry


def skip(entry: QueueEntry, *, actor=None, note: str = "") -> QueueEntry:
    """Patient did not appear. They can be put back with `requeue`."""
    return _move(entry, QueueStatus.SKIPPED, actor=actor,
                 note=(note or "Did not respond when called")[:255])


def requeue(entry: QueueEntry, *, actor=None, to_front: bool = False) -> QueueEntry:
    """
    Put a skipped patient back in line.

    `to_front` raises their priority rather than rewriting token numbers — the
    token on the patient's slip must never change meaning.
    """
    if entry.status not in (QueueStatus.SKIPPED, QueueStatus.CALLED):
        raise DomainError("Only a skipped or currently-called token can be put back in line.")
    updates = {"called_at": None}
    if to_front:
        updates["priority"] = max(entry.priority, 1)
    return _move(entry, QueueStatus.WAITING, actor=actor, **updates)


def mark_left(entry: QueueEntry, *, actor=None, note: str = "") -> QueueEntry:
    return _move(entry, QueueStatus.LEFT, actor=actor,
                 completed_at=timezone.now(),
                 note=(note or "Left without being seen")[:255])


def set_priority(entry: QueueEntry, priority: int, *, actor=None) -> QueueEntry:
    """Escalate or de-escalate. The token code is untouched by design."""
    if entry.status in CLOSED_QUEUE_STATUSES:
        raise DomainError("This token is already closed.")
    previous = entry.priority
    entry.priority = priority
    entry.save(update_fields=["priority", "updated_at"])
    record(verb=AuditLog.Verb.UPDATE, target=entry, actor=actor,
           description=f"{entry.token_code} priority {previous} → {priority}",
           changes={"priority": [previous, priority]})
    _invalidate(entry.department.code, entry.queue_date)
    _broadcast_queue_changed(entry.department, entry.doctor_id, entry.queue_date)
    _notify_positions(entry.department, entry.queue_date)
    return entry


# --------------------------------------------------------------------- estimates
def median_consultation_minutes(doctor_id: int) -> float | None:
    """
    Median of this doctor's recent completed consultations.

    Median, not mean: one two-hour case should not drag the whole board's estimate
    with it. Cached briefly because the display board asks constantly.
    """
    key = f"queue:median:{doctor_id}"
    cached = cache.get(key)
    if cached is not None:
        return cached or None

    sample = settings.WAIT_ESTIMATE_SAMPLE_SIZE
    rows = (
        QueueEntry.objects.filter(
            doctor_id=doctor_id,
            status=QueueStatus.COMPLETED,
            started_at__isnull=False,
            completed_at__isnull=False,
        )
        .order_by("-completed_at")
        .values_list("started_at", "completed_at")[:sample]
    )
    durations = [
        (completed - started).total_seconds() / 60
        for started, completed in rows
        if completed > started
    ]
    # Fewer than three data points is noise, not a pattern.
    value = statistics.median(durations) if len(durations) >= 3 else 0
    cache.set(key, value, 120)
    return value or None


def _invalidate_estimates(doctor_id: int) -> None:
    cache.delete(f"queue:median:{doctor_id}")


def pace_for(doctor, doctor_id: int | None = None) -> float:
    """Minutes per patient to plan with: measured if known, declared otherwise."""
    measured = median_consultation_minutes(doctor_id or doctor.id)
    if measured:
        return measured
    return float(doctor.avg_consultation_minutes or 15)


def estimate_wait_minutes(doctor, date: dt.date, *, priority: int = 0,
                          ahead_override: int | None = None) -> int:
    """
    How long a patient joining now should expect to wait.

    = (people genuinely ahead of them) × (measured pace)
      + whatever is left of the consultation currently running
    """
    pace = pace_for(doctor)

    if ahead_override is not None:
        ahead = ahead_override
    else:
        ahead = (
            QueueEntry.objects.filter(
                doctor=doctor, queue_date=date, status=QueueStatus.WAITING
            )
            .filter(priority__gte=priority)
            .count()
        )

    remainder = 0.0
    current = QueueEntry.objects.filter(
        doctor=doctor, queue_date=date, status=QueueStatus.IN_CONSULTATION
    ).first()
    if current and current.started_at:
        elapsed = (timezone.now() - current.started_at).total_seconds() / 60
        remainder = max(pace - elapsed, 2.0)  # never promise "any second now"

    return round(ahead * pace + remainder)


def _ahead_filter(entry: QueueEntry):
    """Rows served before `entry` under the (-priority, token_number) ordering."""
    from django.db.models import Q

    return Q(priority__gt=entry.priority) | Q(
        priority=entry.priority, token_number__lt=entry.token_number
    )


def position_of(entry: QueueEntry) -> int:
    """
    1-based place in the line. 0 means "being seen now".

    Computed from the same ordering the doctor's console uses, so the number the
    patient sees and the order they are called in cannot disagree.
    """
    if entry.status == QueueStatus.IN_CONSULTATION:
        return 0
    ahead = (
        QueueEntry.objects.filter(
            doctor_id=entry.doctor_id, queue_date=entry.queue_date,
            status__in=(QueueStatus.WAITING, QueueStatus.CALLED),
        )
        .filter(_ahead_filter(entry))
        .count()
    )
    return ahead + 1


def annotate_positions(entries: list[QueueEntry]) -> list[QueueEntry]:
    """
    Attach `position` and `estimated_wait` to an ordered list in memory.

    One pass over a list the caller already has, instead of a COUNT query per row —
    the difference between a display board that costs 3 queries and one that costs 60.
    """
    by_doctor: dict[int, int] = {}
    paces: dict[int, float] = {}
    for entry in sorted(entries, key=lambda e: (-e.priority, e.token_number)):
        doctor_id = entry.doctor_id
        if doctor_id not in paces:
            paces[doctor_id] = pace_for(entry.doctor, doctor_id)
        pace = paces[doctor_id]

        if entry.status == QueueStatus.IN_CONSULTATION:
            entry.position = 0
            entry.estimated_wait = 0
        elif entry.status in CLOSED_QUEUE_STATUSES:
            entry.position = None
            entry.estimated_wait = None
        else:
            index = by_doctor.get(doctor_id, 0)
            by_doctor[doctor_id] = index + 1
            entry.position = index + 1
            entry.estimated_wait = round(index * pace)
    return entries


# --------------------------------------------------------------------- snapshots
def queue_snapshot(department, date: dt.date | None = None, *, use_cache: bool = True) -> dict:
    """
    Everything the display board needs, in one object.

    Cached for a few seconds: a waiting room with one board and forty phones all
    polling the same department should not mean forty identical query sets.
    """
    date = date or timezone.localdate()
    key = f"queue:snapshot:{department.code}:{date.isoformat()}"
    if use_cache:
        cached = cache.get(key)
        if cached is not None:
            return cached

    entries = list(
        QueueEntry.objects.filter(department=department, queue_date=date)
        .with_related()
        .in_service_order()
    )
    annotate_positions([e for e in entries if e.is_open])

    now_serving = [e for e in entries if e.status == QueueStatus.IN_CONSULTATION]
    called = [e for e in entries if e.status == QueueStatus.CALLED]
    waiting = [e for e in entries if e.status == QueueStatus.WAITING]
    completed = [e for e in entries if e.status == QueueStatus.COMPLETED]

    waits = [e.waited_minutes for e in completed if e.started_at]
    snapshot = {
        "department": {
            "id": department.id, "name": department.name, "code": department.code,
            "color": department.color, "icon": department.icon,
        },
        "date": date.isoformat(),
        "generated_at": timezone.now().isoformat(),
        "counts": {
            "waiting": len(waiting),
            "called": len(called),
            "in_consultation": len(now_serving),
            "completed": len(completed),
            "skipped": sum(1 for e in entries if e.status == QueueStatus.SKIPPED),
            "left": sum(1 for e in entries if e.status == QueueStatus.LEFT),
            "total": len(entries),
        },
        "average_wait_minutes": round(statistics.mean(waits)) if waits else None,
        "now_serving": [_board_row(e) for e in now_serving],
        "calling": [_board_row(e) for e in called],
        "next_up": [_board_row(e) for e in waiting[:5]],
        "by_doctor": _per_doctor(entries),
    }

    if use_cache:
        cache.set(key, snapshot, settings.QUEUE_SNAPSHOT_CACHE_SECONDS)
    return snapshot


def _board_row(entry: QueueEntry) -> dict:
    """
    Display-board shape. Deliberately not the full patient record: a screen in a
    public waiting room gets a token, a first name and a room, nothing more.
    """
    full_name = entry.appointment.patient.full_name
    first = full_name.split()[0] if full_name else "Patient"
    last_initial = full_name.split()[-1][0] + "." if len(full_name.split()) > 1 else ""
    return {
        "id": entry.id,
        "token_code": entry.token_code,
        "token_number": entry.token_number,
        "status": entry.status,
        "priority": entry.priority,
        "patient_display": f"{first} {last_initial}".strip(),
        "doctor_name": entry.doctor.display_name,
        "doctor_id": entry.doctor_id,
        "room": entry.room.name if entry.room else None,
        "position": getattr(entry, "position", None),
        "estimated_wait_minutes": getattr(entry, "estimated_wait", None),
        "called_at": entry.called_at.isoformat() if entry.called_at else None,
        "recall_count": entry.recall_count,
    }


def _per_doctor(entries: list[QueueEntry]) -> list[dict]:
    grouped: dict[int, dict] = {}
    for entry in entries:
        bucket = grouped.setdefault(
            entry.doctor_id,
            {
                "doctor_id": entry.doctor_id,
                "doctor_name": entry.doctor.display_name,
                "room": entry.room.name if entry.room else None,
                "waiting": 0, "completed": 0, "current_token": None,
                "pace_minutes": round(pace_for(entry.doctor, entry.doctor_id), 1),
            },
        )
        if entry.status == QueueStatus.WAITING:
            bucket["waiting"] += 1
        elif entry.status == QueueStatus.COMPLETED:
            bucket["completed"] += 1
        elif entry.status in (QueueStatus.IN_CONSULTATION, QueueStatus.CALLED):
            bucket["current_token"] = entry.token_code
    return sorted(grouped.values(), key=lambda d: d["doctor_name"])


def _invalidate(department_code: str, date: dt.date) -> None:
    cache.delete(f"queue:snapshot:{department_code}:{date.isoformat()}")


# --------------------------------------------------------------------- realtime
def _broadcast_issued(entry: QueueEntry) -> None:
    broadcast(
        department_group(entry.department.code, entry.queue_date.isoformat()),
        "token.issued",
        _board_row(entry),
    )


def _broadcast_called(entry: QueueEntry, *, recall: bool = False) -> None:
    payload = {**_board_row(entry), "is_recall": recall}
    broadcast(
        [
            department_group(entry.department.code, entry.queue_date.isoformat()),
            doctor_group(entry.doctor_id, entry.queue_date.isoformat()),
        ],
        "token.called",
        payload,
    )
    broadcast(user_group(entry.appointment.patient_id), "your.turn", payload)


def _broadcast_queue_changed(department, doctor_id: int, date: dt.date) -> None:
    payload = {"department": department.code, "doctor_id": doctor_id, "date": date.isoformat()}
    broadcast(
        [
            department_group(department.code, date.isoformat()),
            doctor_group(doctor_id, date.isoformat()),
        ],
        "queue.updated",
        payload,
    )


def _notify_positions(department, date: dt.date) -> None:
    """
    Push each waiting patient their new position and estimate.

    Done on every queue change rather than on a timer: the number in a patient's
    pocket should move the instant the line does, otherwise they sit watching a
    stale "3rd in line" and lose faith in it.
    """
    entries = list(
        QueueEntry.objects.filter(department=department, queue_date=date)
        .open()
        .with_related()
        .in_service_order()
    )
    annotate_positions(entries)
    for entry in entries:
        payload = {
            "token_code": entry.token_code,
            "status": entry.status,
            "position": getattr(entry, "position", None),
            "estimated_wait_minutes": getattr(entry, "estimated_wait", None),
            "doctor_name": entry.doctor.display_name,
            "room": entry.room.name if entry.room else None,
            "department": department.code,
        }
        broadcast(user_group(entry.appointment.patient_id), "your.position", payload)

    from apps.notifications.services import notify_near_turn

    notify_near_turn(entries)
