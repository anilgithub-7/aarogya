"""
Notifications.

Each row is one message on one channel to one person. Fanning a single event out
to three channels produces three rows, so a failed SMS does not hide the fact that
the email went, and a retry targets exactly what failed.
"""

from __future__ import annotations

from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.models import TimeStampedModel


class Channel(models.TextChoices):
    IN_APP = "IN_APP", _("In-app")
    EMAIL = "EMAIL", _("Email")
    SMS = "SMS", _("SMS")


class NotificationKind(models.TextChoices):
    WELCOME = "WELCOME", _("Welcome")
    APPOINTMENT_BOOKED = "APPOINTMENT_BOOKED", _("Appointment booked")
    APPOINTMENT_CONFIRMED = "APPOINTMENT_CONFIRMED", _("Appointment confirmed")
    APPOINTMENT_REMINDER = "APPOINTMENT_REMINDER", _("Appointment reminder")
    APPOINTMENT_CANCELLED = "APPOINTMENT_CANCELLED", _("Appointment cancelled")
    APPOINTMENT_RESCHEDULED = "APPOINTMENT_RESCHEDULED", _("Appointment rescheduled")
    TOKEN_ISSUED = "TOKEN_ISSUED", _("Token issued")
    NEAR_TURN = "NEAR_TURN", _("Your turn is near")
    TOKEN_CALLED = "TOKEN_CALLED", _("Token called")
    SYSTEM = "SYSTEM", _("System message")


class DeliveryStatus(models.TextChoices):
    QUEUED = "QUEUED", _("Queued")
    SENT = "SENT", _("Sent")
    FAILED = "FAILED", _("Failed")
    SKIPPED = "SKIPPED", _("Skipped by preference")


class NotificationQuerySet(models.QuerySet):
    def in_app(self):
        return self.filter(channel=Channel.IN_APP)

    def unread(self):
        return self.filter(read_at__isnull=True)

    def for_user(self, user):
        return self.filter(recipient=user)


class Notification(TimeStampedModel):
    recipient = models.ForeignKey(
        "accounts.User", on_delete=models.CASCADE, related_name="notifications"
    )
    channel = models.CharField(max_length=10, choices=Channel.choices, default=Channel.IN_APP)
    kind = models.CharField(max_length=30, choices=NotificationKind.choices,
                            default=NotificationKind.SYSTEM, db_index=True)

    title = models.CharField(max_length=160)
    body = models.TextField()
    #: Where the frontend should send the user when they tap it.
    action_url = models.CharField(max_length=255, blank=True)
    payload = models.JSONField(default=dict, blank=True)

    status = models.CharField(max_length=10, choices=DeliveryStatus.choices,
                              default=DeliveryStatus.QUEUED, db_index=True)
    error = models.CharField(max_length=255, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)

    content_type = models.ForeignKey(ContentType, null=True, blank=True, on_delete=models.SET_NULL)
    object_id = models.CharField(max_length=64, blank=True)
    related = GenericForeignKey("content_type", "object_id")

    objects = NotificationQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["recipient", "channel", "-created_at"]),
            models.Index(fields=["recipient", "read_at"]),
            models.Index(fields=["status", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"[{self.channel}] {self.title} → {self.recipient.email}"

    def mark_read(self) -> None:
        if not self.read_at:
            self.read_at = timezone.now()
            self.save(update_fields=["read_at", "updated_at"])

    @property
    def is_read(self) -> bool:
        return self.read_at is not None


class NotificationPreference(TimeStampedModel):
    """
    Per-user opt-outs.

    A hospital sends few but important messages, so the defaults are all on; the
    channel a patient can realistically ignore is email, and SMS costs money, so
    both are switchable per category.
    """

    user = models.OneToOneField(
        "accounts.User", on_delete=models.CASCADE, related_name="notification_preference"
    )
    email_appointments = models.BooleanField(default=True)
    email_reminders = models.BooleanField(default=True)
    sms_appointments = models.BooleanField(default=False)
    sms_reminders = models.BooleanField(default=True)
    sms_queue_alerts = models.BooleanField(
        default=True, help_text="Texts when the patient's turn is close."
    )
    in_app = models.BooleanField(default=True)

    class Meta:
        verbose_name = "notification preference"

    def __str__(self) -> str:
        return f"Preferences for {self.user.email}"

    def allows(self, channel: str, kind: str) -> bool:
        if channel == Channel.IN_APP:
            return self.in_app
        is_reminder = kind in (NotificationKind.APPOINTMENT_REMINDER,)
        is_queue = kind in (NotificationKind.NEAR_TURN, NotificationKind.TOKEN_CALLED,
                            NotificationKind.TOKEN_ISSUED)
        if channel == Channel.EMAIL:
            if is_reminder:
                return self.email_reminders
            if is_queue:
                # Email is too slow to be useful for a queue alert.
                return False
            return self.email_appointments
        if channel == Channel.SMS:
            if is_reminder:
                return self.sms_reminders
            if is_queue:
                return self.sms_queue_alerts
            return self.sms_appointments
        return True
