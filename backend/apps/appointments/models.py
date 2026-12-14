"""
Appointments: a promise of a future minute with a named doctor.

Status is never written directly by a serializer. `apps.appointments.services`
owns every transition, so the set of reachable states is readable in one place
instead of being an emergent property of whatever views exist.
"""

from __future__ import annotations

import datetime as dt

from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.models import TimeStampedModel, UUIDModel
from apps.core.transitions import StateMachine
from apps.core.utils import combine, reference_code


class AppointmentStatus(models.TextChoices):
    PENDING = "PENDING", _("Awaiting confirmation")
    CONFIRMED = "CONFIRMED", _("Confirmed")
    CHECKED_IN = "CHECKED_IN", _("Checked in")
    IN_PROGRESS = "IN_PROGRESS", _("In consultation")
    COMPLETED = "COMPLETED", _("Completed")
    CANCELLED = "CANCELLED", _("Cancelled")
    NO_SHOW = "NO_SHOW", _("No show")


class AppointmentSource(models.TextChoices):
    ONLINE = "ONLINE", _("Booked online")
    WALK_IN = "WALK_IN", _("Walk-in")
    PHONE = "PHONE", _("Phone")
    REFERRAL = "REFERRAL", _("Referral")


class Priority(models.IntegerChoices):
    NORMAL = 0, _("Normal")
    URGENT = 1, _("Urgent")
    EMERGENCY = 2, _("Emergency")


#: Statuses that still occupy the doctor's slot. The double-booking constraint and
#: every availability query key off this tuple — change it here and both follow.
ACTIVE_APPOINTMENT_STATUSES = (
    AppointmentStatus.PENDING,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.IN_PROGRESS,
)

#: Statuses no longer consuming capacity.
CLOSED_APPOINTMENT_STATUSES = (
    AppointmentStatus.COMPLETED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
)

appointment_machine = StateMachine(
    transitions={
        AppointmentStatus.PENDING: {
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.CANCELLED,
        },
        AppointmentStatus.CONFIRMED: {
            AppointmentStatus.CHECKED_IN,
            AppointmentStatus.CANCELLED,
            AppointmentStatus.NO_SHOW,
        },
        AppointmentStatus.CHECKED_IN: {
            AppointmentStatus.IN_PROGRESS,
            AppointmentStatus.COMPLETED,
            AppointmentStatus.CANCELLED,
            AppointmentStatus.NO_SHOW,
        },
        AppointmentStatus.IN_PROGRESS: {
            AppointmentStatus.COMPLETED,
        },
        AppointmentStatus.COMPLETED: set(),
        AppointmentStatus.CANCELLED: set(),
        AppointmentStatus.NO_SHOW: set(),
    },
    labels={s.value: str(s.label).lower() for s in AppointmentStatus},
)


class AppointmentQuerySet(models.QuerySet):
    def active(self):
        return self.filter(status__in=ACTIVE_APPOINTMENT_STATUSES)

    def closed(self):
        return self.filter(status__in=CLOSED_APPOINTMENT_STATUSES)

    def for_day(self, date: dt.date):
        return self.filter(scheduled_date=date)

    def today(self):
        return self.for_day(timezone.localdate())

    def upcoming(self):
        today = timezone.localdate()
        return self.active().filter(scheduled_date__gte=today).order_by("scheduled_date", "scheduled_start")

    def visible_to(self, user):
        """Row-level scoping. Paired with the permission classes, never instead of them."""
        if not (user and getattr(user, "is_authenticated", False)):
            return self.none()
        if user.is_superuser or user.role in ("ADMIN", "RECEPTIONIST", "NURSE"):
            return self
        if user.role == "DOCTOR":
            return self.filter(doctor__user_id=user.id)
        if user.role == "PATIENT":
            return self.filter(patient_id=user.id)
        return self.none()

    def with_related(self):
        return self.select_related(
            "patient", "patient__patient_profile", "doctor", "doctor__user",
            "doctor__department", "department", "room", "created_by",
        )


class Appointment(UUIDModel, TimeStampedModel):
    code = models.CharField(max_length=16, unique=True, editable=False, db_index=True)

    patient = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, related_name="appointments",
        limit_choices_to={"role": "PATIENT"},
    )
    doctor = models.ForeignKey(
        "accounts.DoctorProfile", on_delete=models.PROTECT, related_name="appointments"
    )
    department = models.ForeignKey(
        "catalog.Department", on_delete=models.PROTECT, related_name="appointments"
    )
    room = models.ForeignKey(
        "catalog.Room", null=True, blank=True, on_delete=models.SET_NULL, related_name="appointments"
    )

    scheduled_date = models.DateField(db_index=True)
    scheduled_start = models.TimeField()
    scheduled_end = models.TimeField()

    status = models.CharField(
        max_length=20, choices=AppointmentStatus.choices,
        default=AppointmentStatus.PENDING, db_index=True,
    )
    source = models.CharField(max_length=20, choices=AppointmentSource.choices,
                              default=AppointmentSource.ONLINE)
    priority = models.IntegerField(choices=Priority.choices, default=Priority.NORMAL, db_index=True)

    reason = models.TextField(blank=True, help_text="Why the patient is coming, in their words.")
    symptoms = models.TextField(blank=True)
    notes = models.CharField(max_length=255, blank=True, help_text="Internal note for staff.")

    fee = models.DecimalField(max_digits=10, decimal_places=2, default=0,
                              help_text="Snapshot of the fee when booked.")

    created_by = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="appointments_created",
        help_text="Differs from the patient when reception books on their behalf.",
    )
    confirmed_at = models.DateTimeField(null=True, blank=True)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="appointments_cancelled",
    )
    cancellation_reason = models.CharField(max_length=255, blank=True)

    rescheduled_from = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="reschedules",
        help_text="Set when this appointment replaced an earlier one.",
    )
    reminder_sent_at = models.DateTimeField(null=True, blank=True)

    objects = AppointmentQuerySet.as_manager()

    class Meta:
        ordering = ["-scheduled_date", "scheduled_start"]
        indexes = [
            models.Index(fields=["doctor", "scheduled_date"]),
            models.Index(fields=["patient", "status"]),
            models.Index(fields=["department", "scheduled_date", "status"]),
            models.Index(fields=["scheduled_date", "status"]),
        ]
        constraints = [
            # The real guard against double-booking. Two concurrent requests that
            # both pass the service-layer check still cannot both commit.
            models.UniqueConstraint(
                fields=["doctor", "scheduled_date", "scheduled_start"],
                condition=models.Q(status__in=ACTIVE_APPOINTMENT_STATUSES),
                name="one_live_appointment_per_doctor_slot",
            ),
            # And the patient cannot be in two places at once either.
            models.UniqueConstraint(
                fields=["patient", "scheduled_date", "scheduled_start"],
                condition=models.Q(status__in=ACTIVE_APPOINTMENT_STATUSES),
                name="one_live_appointment_per_patient_slot",
            ),
            models.CheckConstraint(
                condition=models.Q(scheduled_end__gt=models.F("scheduled_start")),
                name="appointment_ends_after_it_starts",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.patient.full_name} with {self.doctor.display_name} on {self.scheduled_date}"

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = self._unique_code()
        super().save(*args, **kwargs)

    @staticmethod
    def _unique_code() -> str:
        for _attempt in range(10):
            candidate = reference_code("APT")
            if not Appointment.objects.filter(code=candidate).exists():
                return candidate
        # Astronomically unlikely; fall back to a longer code rather than loop.
        return reference_code("APT", length=10)  # pragma: no cover

    # -- derived ---------------------------------------------------------------
    @property
    def scheduled_at(self) -> dt.datetime:
        return combine(self.scheduled_date, self.scheduled_start)

    @property
    def duration_minutes(self) -> int:
        start = dt.datetime.combine(self.scheduled_date, self.scheduled_start)
        end = dt.datetime.combine(self.scheduled_date, self.scheduled_end)
        return int((end - start).total_seconds() // 60)

    @property
    def is_active(self) -> bool:
        return self.status in ACTIVE_APPOINTMENT_STATUSES

    @property
    def is_past(self) -> bool:
        return self.scheduled_at < timezone.now()

    @property
    def can_be_cancelled(self) -> bool:
        return appointment_machine.can(self.status, AppointmentStatus.CANCELLED)

    @property
    def can_check_in(self) -> bool:
        return appointment_machine.can(self.status, AppointmentStatus.CHECKED_IN)

    @property
    def allowed_transitions(self) -> list[str]:
        return sorted(appointment_machine.allowed_from(self.status))

    @property
    def consultation_minutes(self) -> int | None:
        """Actual time with the doctor, once known. Feeds the wait-time estimator."""
        if self.started_at and self.completed_at:
            return max(int((self.completed_at - self.started_at).total_seconds() // 60), 0)
        return None
