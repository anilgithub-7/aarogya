"""
Every legal change to an appointment, in one module.

Views call these functions; they never assign `appointment.status` themselves.
That restraint is what makes the lifecycle diagram in docs/PLAN.md true of the
running code rather than aspirational.
"""

from __future__ import annotations

import datetime as dt
import logging

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.core.audit import record
from apps.core.exceptions import (
    DomainError,
    DuplicateBooking,
    InvalidTransition,
    SlotUnavailable,
)
from apps.core.models import AuditLog
from apps.scheduling.services import SlotReason, find_slot

from .models import (
    ACTIVE_APPOINTMENT_STATUSES,
    Appointment,
    AppointmentSource,
    AppointmentStatus,
    Priority,
    appointment_machine,
)

logger = logging.getLogger("aarogya.appointments")

_REASON_MESSAGES = {
    SlotReason.BOOKED: "That slot has just been taken.",
    SlotReason.TIME_OFF: "The doctor is unavailable at that time.",
    SlotReason.PAST: "That time has already passed.",
    SlotReason.WINDOW_FULL: "That clinic session is fully booked.",
    SlotReason.NOT_ACCEPTING: "This doctor is not accepting new appointments.",
}


# --------------------------------------------------------------------- booking
@transaction.atomic
def book(
    *,
    patient,
    doctor,
    date: dt.date,
    start: dt.time,
    reason: str = "",
    symptoms: str = "",
    source: str = AppointmentSource.ONLINE,
    priority: int = Priority.NORMAL,
    created_by=None,
    notes: str = "",
    auto_confirm: bool | None = None,
    rescheduled_from: Appointment | None = None,
) -> Appointment:
    """
    Reserve a slot.

    Validity is checked against the same availability service the UI reads, then
    the database's unique constraint has the final word. Both layers are needed:
    the service gives a useful message, the constraint gives correctness under
    concurrency.
    """
    slot = find_slot(doctor, date, start)
    if slot is None:
        raise SlotUnavailable(
            f"{doctor.display_name} has no {start:%H:%M} slot on {date:%d %b %Y}."
        )
    if not slot.is_available:
        # A walk-in may be squeezed into a session that is nominally full; a
        # patient booking online may not.
        overridable = slot.reason == SlotReason.WINDOW_FULL and source == AppointmentSource.WALK_IN
        if not overridable:
            raise SlotUnavailable(_REASON_MESSAGES.get(slot.reason, "That slot is unavailable."))

    clash = (
        Appointment.objects.filter(
            patient=patient, scheduled_date=date, status__in=ACTIVE_APPOINTMENT_STATUSES
        )
        .filter(scheduled_start__lt=slot.end, scheduled_end__gt=slot.start)
        .first()
    )
    if clash:
        raise DuplicateBooking(
            f"{patient.full_name} already has an appointment at "
            f"{clash.scheduled_start:%H:%M} that day ({clash.code})."
        )

    if auto_confirm is None:
        # Staff-made bookings are trusted immediately; online ones wait for
        # confirmation so the desk keeps a review step if it wants one.
        auto_confirm = source in (AppointmentSource.WALK_IN, AppointmentSource.PHONE)

    appointment = Appointment(
        patient=patient,
        doctor=doctor,
        department=doctor.department,
        room=doctor.room,
        scheduled_date=date,
        scheduled_start=slot.start,
        scheduled_end=slot.end,
        status=AppointmentStatus.CONFIRMED if auto_confirm else AppointmentStatus.PENDING,
        source=source,
        priority=priority,
        reason=reason,
        symptoms=symptoms,
        notes=notes,
        fee=doctor.consultation_fee,
        created_by=created_by or patient,
        rescheduled_from=rescheduled_from,
        confirmed_at=timezone.now() if auto_confirm else None,
    )
    try:
        appointment.save()
    except IntegrityError as exc:
        # Lost the race between `find_slot` and the insert.
        logger.info("Booking race lost for doctor=%s %s %s: %s", doctor.id, date, start, exc)
        raise SlotUnavailable(
            "Someone booked that slot a moment before you. Please choose another time."
        ) from exc

    record(
        verb=AuditLog.Verb.CREATE,
        target=appointment,
        actor=created_by,
        description=f"Booked {appointment.code} for {patient.full_name}",
        metadata={"source": source, "auto_confirmed": auto_confirm},
    )

    from apps.notifications.services import notify_appointment_booked

    notify_appointment_booked(appointment)
    return appointment


# --------------------------------------------------------------------- transitions
def _transition(appointment: Appointment, target: str, *, actor=None, **updates) -> Appointment:
    appointment_machine.ensure_allowed(appointment.status, target, subject="appointment")
    previous = appointment.status
    appointment.status = target
    fields = ["status", "updated_at"]
    for key, value in updates.items():
        setattr(appointment, key, value)
        fields.append(key)
    appointment.save(update_fields=list(dict.fromkeys(fields)))

    record(
        verb=AuditLog.Verb.TRANSITION,
        target=appointment,
        actor=actor,
        description=f"{appointment.code}: {previous} → {target}",
        changes={"status": [previous, target]},
    )
    return appointment


def confirm(appointment: Appointment, *, actor=None) -> Appointment:
    appointment = _transition(
        appointment, AppointmentStatus.CONFIRMED, actor=actor, confirmed_at=timezone.now()
    )
    from apps.notifications.services import notify_appointment_confirmed

    notify_appointment_confirmed(appointment)
    return appointment


def cancel(appointment: Appointment, *, actor=None, reason: str = "") -> Appointment:
    if appointment.status == AppointmentStatus.IN_PROGRESS:
        raise InvalidTransition(
            "This consultation has already started; complete it instead of cancelling."
        )
    appointment = _transition(
        appointment,
        AppointmentStatus.CANCELLED,
        actor=actor,
        cancelled_at=timezone.now(),
        cancelled_by=actor,
        cancellation_reason=reason[:255],
    )

    # A cancelled appointment must not leave a live token standing in the queue.
    from apps.queues.services import drop_entry_for_appointment

    drop_entry_for_appointment(appointment, actor=actor, note="Appointment cancelled")

    from apps.notifications.services import notify_appointment_cancelled

    notify_appointment_cancelled(appointment, reason=reason)
    return appointment


@transaction.atomic
def check_in(appointment: Appointment, *, actor=None, room=None):
    """
    The patient has arrived. This is the moment an appointment becomes a queue
    position, and the only place a token is issued.
    """
    today = timezone.localdate()
    if appointment.scheduled_date != today:
        raise DomainError(
            f"{appointment.code} is scheduled for {appointment.scheduled_date:%d %b %Y}, "
            f"not today. Reschedule it before checking in."
        )
    if appointment.status == AppointmentStatus.PENDING:
        # Arriving in person is confirmation enough.
        appointment = confirm(appointment, actor=actor)

    appointment = _transition(
        appointment, AppointmentStatus.CHECKED_IN, actor=actor, checked_in_at=timezone.now()
    )

    from apps.queues.services import issue_token

    entry = issue_token(appointment, actor=actor, room=room)
    return appointment, entry


def start_consultation(appointment: Appointment, *, actor=None) -> Appointment:
    return _transition(
        appointment, AppointmentStatus.IN_PROGRESS, actor=actor, started_at=timezone.now()
    )


def complete(appointment: Appointment, *, actor=None) -> Appointment:
    return _transition(
        appointment, AppointmentStatus.COMPLETED, actor=actor, completed_at=timezone.now()
    )


def mark_no_show(appointment: Appointment, *, actor=None, reason: str = "") -> Appointment:
    appointment = _transition(
        appointment,
        AppointmentStatus.NO_SHOW,
        actor=actor,
        cancellation_reason=reason[:255] or "Did not attend",
    )
    from apps.queues.services import drop_entry_for_appointment

    drop_entry_for_appointment(appointment, actor=actor, note="Marked no-show")
    return appointment


@transaction.atomic
def reschedule(
    appointment: Appointment,
    *,
    date: dt.date,
    start: dt.time,
    actor=None,
    reason: str = "",
    doctor=None,
) -> Appointment:
    """
    Book the new slot first, then release the old one.

    Doing it the other way round means a failure halfway leaves the patient with
    no appointment at all — the one outcome a reschedule must never produce.
    """
    if appointment.status not in (AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED):
        raise InvalidTransition(
            f"An appointment that is {appointment.get_status_display().lower()} cannot be rescheduled."
        )

    target_doctor = doctor or appointment.doctor
    if target_doctor.id == appointment.doctor_id and date == appointment.scheduled_date \
            and start == appointment.scheduled_start:
        raise DomainError("That is the time it is already booked for.")

    # Free the old slot inside the transaction so the constraint does not see the
    # patient double-booked against themselves.
    old_code = appointment.code
    appointment.status = AppointmentStatus.CANCELLED
    appointment.cancelled_at = timezone.now()
    appointment.cancelled_by = actor
    appointment.cancellation_reason = f"Rescheduled: {reason}".strip(": ")[:255]
    appointment.save(update_fields=["status", "cancelled_at", "cancelled_by",
                                    "cancellation_reason", "updated_at"])

    try:
        replacement = book(
            patient=appointment.patient,
            doctor=target_doctor,
            date=date,
            start=start,
            reason=appointment.reason,
            symptoms=appointment.symptoms,
            source=appointment.source,
            priority=appointment.priority,
            created_by=actor,
            notes=appointment.notes,
            auto_confirm=True,
            rescheduled_from=appointment,
        )
    except Exception:
        # Roll the original back rather than stranding the patient.
        transaction.set_rollback(True)
        raise

    record(
        verb=AuditLog.Verb.ACTION,
        target=replacement,
        actor=actor,
        description=f"Rescheduled {old_code} → {replacement.code}",
        metadata={
            "from": f"{appointment.scheduled_date} {appointment.scheduled_start:%H:%M}",
            "to": f"{date} {start:%H:%M}",
            "reason": reason,
        },
    )

    from apps.notifications.services import notify_appointment_rescheduled

    notify_appointment_rescheduled(replacement, previous=appointment)
    return replacement


# --------------------------------------------------------------------- batch jobs
def sweep_no_shows(*, grace_minutes: int = 30, date: dt.date | None = None) -> int:
    """
    Close out confirmed appointments whose time passed without a check-in.

    Run from Celery beat, or by hand with `manage.py sweep_no_shows`. Without it
    yesterday's unattended appointments sit CONFIRMED forever and every "today's
    load" figure is wrong.
    """
    date = date or timezone.localdate()
    cutoff = timezone.localtime() - dt.timedelta(minutes=grace_minutes)
    stale = Appointment.objects.filter(
        status=AppointmentStatus.CONFIRMED,
        scheduled_date__lte=date,
    )
    closed = 0
    for appointment in stale.iterator():
        slot_end = dt.datetime.combine(appointment.scheduled_date, appointment.scheduled_end)
        if timezone.make_aware(slot_end, timezone.get_current_timezone()) <= cutoff:
            try:
                mark_no_show(appointment, reason="Automatically closed: no check-in")
                closed += 1
            except InvalidTransition:  # pragma: no cover - raced with a human
                continue
    if closed:
        logger.info("Swept %s appointments to NO_SHOW", closed)
    return closed


def send_due_reminders() -> int:
    """Fire reminders for appointments inside the configured offsets."""
    from django.conf import settings

    from apps.notifications.services import notify_appointment_reminder

    now = timezone.now()
    sent = 0
    for minutes in sorted(settings.APPOINTMENT_REMINDER_OFFSETS_MINUTES, reverse=True):
        window_start = now + dt.timedelta(minutes=minutes - 15)
        window_end = now + dt.timedelta(minutes=minutes + 15)
        candidates = Appointment.objects.filter(
            status=AppointmentStatus.CONFIRMED,
            reminder_sent_at__isnull=True,
            scheduled_date__gte=window_start.date(),
            scheduled_date__lte=window_end.date(),
        ).with_related()
        for appointment in candidates:
            when = appointment.scheduled_at
            if window_start <= when <= window_end:
                notify_appointment_reminder(appointment, minutes_before=minutes)
                Appointment.objects.filter(pk=appointment.pk).update(reminder_sent_at=now)
                sent += 1
    return sent
