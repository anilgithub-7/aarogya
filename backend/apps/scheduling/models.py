"""
When doctors are available.

A `DoctorSchedule` is a *recurring weekly window*, not a list of slots. Slots are
derived on demand by `services.get_slots`. Storing slots as rows would mean
generating months of empty rows up front and migrating all of them whenever a
doctor changes their hours.
"""

from __future__ import annotations

import datetime as dt

from django.core.exceptions import ValidationError
from django.db import models
from django.utils.translation import gettext_lazy as _

from apps.core.models import SoftDeleteModel, TimeStampedModel
from apps.core.utils import minutes_between


class Weekday(models.IntegerChoices):
    MONDAY = 0, _("Monday")
    TUESDAY = 1, _("Tuesday")
    WEDNESDAY = 2, _("Wednesday")
    THURSDAY = 3, _("Thursday")
    FRIDAY = 4, _("Friday")
    SATURDAY = 5, _("Saturday")
    SUNDAY = 6, _("Sunday")


class DoctorSchedule(SoftDeleteModel, TimeStampedModel):
    doctor = models.ForeignKey(
        "accounts.DoctorProfile", on_delete=models.CASCADE, related_name="schedules"
    )
    weekday = models.IntegerField(choices=Weekday.choices, db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()

    slot_duration_minutes = models.PositiveSmallIntegerField(
        null=True, blank=True,
        help_text="Overrides the doctor's default for this window only.",
    )
    max_patients = models.PositiveSmallIntegerField(
        default=0,
        help_text="0 means the window's own length is the only limit.",
    )
    room = models.ForeignKey(
        "catalog.Room", null=True, blank=True, on_delete=models.SET_NULL, related_name="schedules"
    )

    # A schedule can be retired without deleting it, keeping past appointments
    # explicable: "this was booked when Tuesday clinic still ran until 5pm".
    valid_from = models.DateField(null=True, blank=True)
    valid_to = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["weekday", "start_time"]
        indexes = [models.Index(fields=["doctor", "weekday", "is_active"])]
        constraints = [
            models.UniqueConstraint(
                fields=["doctor", "weekday", "start_time"],
                condition=models.Q(deleted_at__isnull=True),
                name="unique_active_schedule_window",
            ),
            models.CheckConstraint(
                condition=models.Q(end_time__gt=models.F("start_time")),
                name="schedule_ends_after_it_starts",
            ),
        ]

    def __str__(self) -> str:
        return (
            f"{self.doctor.display_name} — {self.get_weekday_display()} "
            f"{self.start_time:%H:%M}–{self.end_time:%H:%M}"
        )

    def clean(self):
        if self.end_time <= self.start_time:
            raise ValidationError({"end_time": "The window must end after it starts."})
        if self.valid_from and self.valid_to and self.valid_to < self.valid_from:
            raise ValidationError({"valid_to": "The end date cannot precede the start date."})

        # Overlapping windows on the same weekday would offer the same minute twice.
        overlapping = (
            DoctorSchedule.objects.filter(doctor_id=self.doctor_id, weekday=self.weekday, is_active=True)
            .exclude(pk=self.pk)
            .filter(start_time__lt=self.end_time, end_time__gt=self.start_time)
        )
        if overlapping.exists():
            raise ValidationError(
                "This overlaps an existing window on the same day: "
                + ", ".join(f"{s.start_time:%H:%M}–{s.end_time:%H:%M}" for s in overlapping)
            )

    @property
    def effective_slot_minutes(self) -> int:
        return self.slot_duration_minutes or self.doctor.slot_duration_minutes or 15

    @property
    def duration_minutes(self) -> int:
        return minutes_between(self.start_time, self.end_time)

    @property
    def capacity(self) -> int:
        """How many patients this window can hold."""
        by_length = self.duration_minutes // self.effective_slot_minutes
        return min(by_length, self.max_patients) if self.max_patients else by_length

    def covers(self, date: dt.date) -> bool:
        if not self.is_active or self.deleted_at:
            return False
        if date.weekday() != self.weekday:
            return False
        if self.valid_from and date < self.valid_from:
            return False
        # Four parallel guards read better than one negated expression, which
        # is why the last one is not collapsed into the return.
        if self.valid_to and date > self.valid_to:  # noqa: SIM103
            return False
        return True


class TimeOff(TimeStampedModel):
    """
    Leave, surgery blocks, conference days. Takes precedence over any schedule, and
    may be partial so a doctor can block an afternoon without cancelling the day.
    """

    class Reason(models.TextChoices):
        LEAVE = "LEAVE", _("Leave")
        SURGERY = "SURGERY", _("Surgery / procedure")
        MEETING = "MEETING", _("Meeting")
        CONFERENCE = "CONFERENCE", _("Conference")
        SICK = "SICK", _("Sick")
        HOLIDAY = "HOLIDAY", _("Public holiday")
        OTHER = "OTHER", _("Other")

    doctor = models.ForeignKey(
        "accounts.DoctorProfile", on_delete=models.CASCADE, related_name="time_off"
    )
    start_date = models.DateField(db_index=True)
    end_date = models.DateField(db_index=True)
    is_full_day = models.BooleanField(default=True)
    start_time = models.TimeField(null=True, blank=True, help_text="Required when not a full day.")
    end_time = models.TimeField(null=True, blank=True)

    reason = models.CharField(max_length=20, choices=Reason.choices, default=Reason.LEAVE)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL, related_name="time_off_created"
    )

    class Meta:
        ordering = ["-start_date"]
        verbose_name = "time off"
        verbose_name_plural = "time off"
        indexes = [models.Index(fields=["doctor", "start_date", "end_date"])]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F("start_date")),
                name="time_off_ends_on_or_after_start",
            ),
        ]

    def __str__(self) -> str:
        span = f"{self.start_date}" if self.start_date == self.end_date else f"{self.start_date} → {self.end_date}"
        return f"{self.doctor.display_name} off {span} ({self.get_reason_display()})"

    def clean(self):
        if self.end_date < self.start_date:
            raise ValidationError({"end_date": "The end date cannot precede the start date."})
        if not self.is_full_day:
            if not (self.start_time and self.end_time):
                raise ValidationError(
                    {"start_time": "Partial time off needs both a start and an end time."}
                )
            if self.end_time <= self.start_time:
                raise ValidationError({"end_time": "The block must end after it starts."})

    def blocks(self, date: dt.date, start: dt.time, end: dt.time) -> bool:
        """Does this time off collide with the window [start, end) on `date`?"""
        if not (self.start_date <= date <= self.end_date):
            return False
        if self.is_full_day:
            return True
        return self.start_time < end and self.end_time > start
