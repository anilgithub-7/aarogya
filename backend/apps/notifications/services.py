"""
Notification triggers.

Domain code calls the `notify_*` helpers and never touches channels or templates.
Each helper decides *who* hears about an event and *which channels suit it* — a
queue alert goes by SMS and socket because email arrives too late to be useful,
while a booking confirmation goes by email because the patient wants it on record.

Every send is wrapped so a mail server being down can never fail a check-in.
"""

from __future__ import annotations

import logging

from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.utils import timezone

from .models import (
    Channel,
    DeliveryStatus,
    Notification,
    NotificationKind,
    NotificationPreference,
)

logger = logging.getLogger("aarogya.notifications")

_BACKENDS = {
    Channel.IN_APP: "apps.notifications.backends.in_app",
    Channel.EMAIL: "apps.notifications.backends.email",
    Channel.SMS: "apps.notifications.backends.sms",
}


def _preference(user) -> NotificationPreference:
    preference, _ = NotificationPreference.objects.get_or_create(user=user)
    return preference


def dispatch(
    *,
    recipient,
    kind: str,
    title: str,
    body: str,
    channels: tuple[str, ...] = (Channel.IN_APP,),
    action_url: str = "",
    payload: dict | None = None,
    related=None,
) -> list[Notification]:
    """
    Create and attempt one notification per channel.

    Returns the rows, already updated with their delivery outcome. Failures are
    recorded on the row and logged; they are never raised at the caller, because
    the caller is in the middle of a clinical action.
    """
    from importlib import import_module

    if not recipient or not recipient.is_active:
        return []

    preference = _preference(recipient)
    content_type = ContentType.objects.get_for_model(related.__class__) if related else None
    created: list[Notification] = []

    for channel in channels:
        notification = Notification(
            recipient=recipient,
            channel=channel,
            kind=kind,
            title=title[:160],
            body=body,
            action_url=action_url[:255],
            payload=payload or {},
            content_type=content_type,
            object_id=str(related.pk) if related else "",
        )

        if not preference.allows(channel, kind):
            notification.status = DeliveryStatus.SKIPPED
            notification.save()
            created.append(notification)
            continue
        if channel == Channel.SMS and not recipient.phone:
            notification.status = DeliveryStatus.SKIPPED
            notification.error = "No phone number on file."
            notification.save()
            created.append(notification)
            continue

        notification.save()
        try:
            import_module(_BACKENDS[channel]).send(notification)
            notification.status = DeliveryStatus.SENT
            notification.sent_at = timezone.now()
        except Exception as exc:
            logger.warning("Notification %s via %s failed: %s", notification.pk, channel, exc)
            notification.status = DeliveryStatus.FAILED
            notification.error = str(exc)[:255]
        notification.save(update_fields=["status", "sent_at", "error", "updated_at"])
        created.append(notification)

    return created


def _when(appointment) -> str:
    return (
        f"{appointment.scheduled_date:%A %d %B %Y} at "
        f"{appointment.scheduled_start:%H:%M}"
    )


# --------------------------------------------------------------------- accounts
def notify_welcome(user):
    return dispatch(
        recipient=user,
        kind=NotificationKind.WELCOME,
        title="Welcome to Aarogya",
        body=(
            f"Hello {user.full_name},\n\n"
            "Your account is ready. You can book appointments, see which doctors are "
            "available, and follow your place in the queue live on the day of your "
            "visit — so you need not sit in the waiting room wondering.\n"
        ),
        channels=(Channel.IN_APP, Channel.EMAIL),
        action_url="/patient",
        related=user,
    )


# --------------------------------------------------------------------- appointments
def notify_appointment_booked(appointment):
    return dispatch(
        recipient=appointment.patient,
        kind=NotificationKind.APPOINTMENT_BOOKED,
        title=f"Appointment booked — {appointment.code}",
        body=(
            f"Your appointment with {appointment.doctor.display_name} "
            f"({appointment.department.name}) is booked for {_when(appointment)}.\n\n"
            f"Reference: {appointment.code}\n"
            f"Status: {appointment.get_status_display()}\n\n"
            "Please arrive about ten minutes early and check in at reception to "
            "receive your queue token."
        ),
        channels=(Channel.IN_APP, Channel.EMAIL),
        action_url=f"/patient/appointments/{appointment.id}",
        payload={"code": appointment.code, "date": appointment.scheduled_date.isoformat()},
        related=appointment,
    )


def notify_appointment_confirmed(appointment):
    return dispatch(
        recipient=appointment.patient,
        kind=NotificationKind.APPOINTMENT_CONFIRMED,
        title=f"Appointment confirmed — {appointment.code}",
        body=(
            f"{appointment.doctor.display_name} has confirmed your appointment on "
            f"{_when(appointment)}."
        ),
        channels=(Channel.IN_APP, Channel.EMAIL),
        action_url=f"/patient/appointments/{appointment.id}",
        related=appointment,
    )


def notify_appointment_cancelled(appointment, *, reason: str = ""):
    tail = f"\n\nReason given: {reason}" if reason else ""
    return dispatch(
        recipient=appointment.patient,
        kind=NotificationKind.APPOINTMENT_CANCELLED,
        title=f"Appointment cancelled — {appointment.code}",
        body=(
            f"Your appointment with {appointment.doctor.display_name} on "
            f"{_when(appointment)} has been cancelled.{tail}\n\n"
            "You can book another time whenever suits you."
        ),
        channels=(Channel.IN_APP, Channel.EMAIL, Channel.SMS),
        action_url="/patient/book",
        related=appointment,
    )


def notify_appointment_rescheduled(appointment, *, previous=None):
    was = f"\n\nPreviously: {_when(previous)}." if previous else ""
    return dispatch(
        recipient=appointment.patient,
        kind=NotificationKind.APPOINTMENT_RESCHEDULED,
        title=f"Appointment moved — {appointment.code}",
        body=(
            f"Your appointment with {appointment.doctor.display_name} is now on "
            f"{_when(appointment)}.{was}"
        ),
        channels=(Channel.IN_APP, Channel.EMAIL, Channel.SMS),
        action_url=f"/patient/appointments/{appointment.id}",
        related=appointment,
    )


def notify_appointment_reminder(appointment, *, minutes_before: int):
    if minutes_before >= 1440:
        lead = f"tomorrow at {appointment.scheduled_start:%H:%M}"
    else:
        hours = minutes_before // 60
        lead = f"in about {hours} hour{'s' if hours != 1 else ''}"
    return dispatch(
        recipient=appointment.patient,
        kind=NotificationKind.APPOINTMENT_REMINDER,
        title=f"Reminder: appointment {lead}",
        body=(
            f"You are seeing {appointment.doctor.display_name} "
            f"({appointment.department.name}) {lead} — {_when(appointment)}.\n\n"
            f"Reference {appointment.code}. Check in at reception when you arrive."
        ),
        channels=(Channel.IN_APP, Channel.EMAIL, Channel.SMS),
        action_url=f"/patient/appointments/{appointment.id}",
        related=appointment,
    )


# --------------------------------------------------------------------- queue
def notify_token_issued(entry):
    return dispatch(
        recipient=entry.appointment.patient,
        kind=NotificationKind.TOKEN_ISSUED,
        title=f"Token {entry.token_code}",
        body=(
            f"You are checked in for {entry.doctor.display_name}. "
            f"Your token is {entry.token_code}"
            + (f", room {entry.room.name}" if entry.room else "")
            + f". Estimated wait: about {entry.estimated_wait_minutes} minutes.\n\n"
            "Watch your place in the queue live in the app."
        ),
        channels=(Channel.IN_APP, Channel.SMS),
        action_url="/patient/queue",
        payload={"token_code": entry.token_code},
        related=entry,
    )


def notify_near_turn(entries) -> int:
    """
    Nudge patients who are nearly at the front.

    Fires once per token, tracked on the notification table rather than a flag on
    the entry, so a patient who is skipped and requeued is nudged again when they
    come back round.
    """
    threshold = settings.QUEUE_ALERT_POSITION
    sent = 0
    for entry in entries:
        position = getattr(entry, "position", None)
        if position is None or position > threshold or position < 1:
            continue
        already = Notification.objects.filter(
            recipient_id=entry.appointment.patient_id,
            kind=NotificationKind.NEAR_TURN,
            object_id=str(entry.pk),
        ).exists()
        if already:
            continue
        ahead = position - 1
        ahead_text = "You are next." if ahead == 0 else (
            f"There {'is' if ahead == 1 else 'are'} {ahead} "
            f"{'person' if ahead == 1 else 'people'} ahead of you."
        )
        dispatch(
            recipient=entry.appointment.patient,
            kind=NotificationKind.NEAR_TURN,
            title=f"Almost your turn — {entry.token_code}",
            body=(
                f"{ahead_text} Please make your way to "
                + (f"room {entry.room.name}" if entry.room else "the consultation area")
                + f" for {entry.doctor.display_name}."
            ),
            channels=(Channel.IN_APP, Channel.SMS),
            action_url="/patient/queue",
            payload={"token_code": entry.token_code, "position": position},
            related=entry,
        )
        sent += 1
    return sent


def notify_token_called(entry, *, recall: bool = False):
    where = f"room {entry.room.name}" if entry.room else "the consultation area"
    prefix = "Calling again" if recall else "It is your turn"
    return dispatch(
        recipient=entry.appointment.patient,
        kind=NotificationKind.TOKEN_CALLED,
        title=f"{prefix} — {entry.token_code}",
        body=f"{prefix}. Please go to {where} for {entry.doctor.display_name} now.",
        channels=(Channel.IN_APP, Channel.SMS),
        action_url="/patient/queue",
        payload={"token_code": entry.token_code, "is_recall": recall},
        related=entry,
    )


def notify_staff(users, *, title: str, body: str, action_url: str = "") -> int:
    """Broadcast to a set of staff accounts — used for system announcements."""
    count = 0
    for user in users:
        dispatch(
            recipient=user,
            kind=NotificationKind.SYSTEM,
            title=title,
            body=body,
            channels=(Channel.IN_APP,),
            action_url=action_url,
        )
        count += 1
    return count
