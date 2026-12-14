"""
The live queue.

An appointment is a promise; a `QueueEntry` is a person in a chair. The two are
joined one-to-one at check-in. Keeping them apart is what lets a token be skipped,
recalled or re-prioritised without touching the appointment's own history.
"""

from __future__ import annotations

from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.models import TimeStampedModel
from apps.core.transitions import StateMachine


class QueueStatus(models.TextChoices):
    WAITING = "WAITING", _("Waiting")
    CALLED = "CALLED", _("Called")
    IN_CONSULTATION = "IN_CONSULTATION", _("In consultation")
    COMPLETED = "COMPLETED", _("Completed")
    SKIPPED = "SKIPPED", _("Skipped")
    LEFT = "LEFT", _("Left without being seen")


#: Entries still in the room, waiting their turn.
OPEN_QUEUE_STATUSES = (QueueStatus.WAITING, QueueStatus.CALLED, QueueStatus.IN_CONSULTATION)
#: Entries that are done with, one way or another.
CLOSED_QUEUE_STATUSES = (QueueStatus.COMPLETED, QueueStatus.SKIPPED, QueueStatus.LEFT)

queue_machine = StateMachine(
    transitions={
        QueueStatus.WAITING: {QueueStatus.CALLED, QueueStatus.IN_CONSULTATION,
                              QueueStatus.SKIPPED, QueueStatus.LEFT},
        # A called patient who does not appear goes back to WAITING on recall, or
        # to SKIPPED if the doctor moves on.
        QueueStatus.CALLED: {QueueStatus.IN_CONSULTATION, QueueStatus.WAITING,
                             QueueStatus.SKIPPED, QueueStatus.LEFT},
        QueueStatus.IN_CONSULTATION: {QueueStatus.COMPLETED, QueueStatus.SKIPPED},
        # A skipped patient can be put back in line — they were in the toilet, not gone.
        QueueStatus.SKIPPED: {QueueStatus.WAITING, QueueStatus.LEFT},
        QueueStatus.COMPLETED: set(),
        QueueStatus.LEFT: set(),
    },
    labels={s.value: str(s.label).lower() for s in QueueStatus},
)


class QueueSequence(models.Model):
    """
    The token counter for one department on one day.

    This table exists for exactly one reason: `SELECT ... FOR UPDATE` on a single
    row is how two receptionists checking patients in at the same instant are
    stopped from both being handed CARD-014. Deriving the next number with
    `MAX(token_number) + 1` has a race window; this does not.
    """

    department = models.ForeignKey(
        "catalog.Department", on_delete=models.CASCADE, related_name="queue_sequences"
    )
    queue_date = models.DateField(db_index=True)
    last_number = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["department", "queue_date"], name="one_sequence_per_department_day"
            )
        ]
        verbose_name = "queue sequence"

    def __str__(self) -> str:
        return f"{self.department.code} {self.queue_date}: {self.last_number}"


class QueueEntryQuerySet(models.QuerySet):
    def open(self):
        return self.filter(status__in=OPEN_QUEUE_STATUSES)

    def closed(self):
        return self.filter(status__in=CLOSED_QUEUE_STATUSES)

    def for_date(self, date):
        return self.filter(queue_date=date)

    def today(self):
        return self.for_date(timezone.localdate())

    def in_service_order(self):
        """
        The order patients are actually seen in.

        Priority first, then token number — so an emergency case goes to the front
        without renumbering anyone's ticket, which is what would otherwise make the
        display board appear to lie.
        """
        return self.order_by("-priority", "token_number")

    def visible_to(self, user):
        if not (user and getattr(user, "is_authenticated", False)):
            return self.none()
        if user.is_superuser or user.role in ("ADMIN", "RECEPTIONIST", "NURSE"):
            return self
        if user.role == "DOCTOR":
            return self.filter(doctor__user_id=user.id)
        if user.role == "PATIENT":
            return self.filter(appointment__patient_id=user.id)
        return self.none()

    def with_related(self):
        return self.select_related(
            "appointment", "appointment__patient", "appointment__patient__patient_profile",
            "department", "doctor", "doctor__user", "room", "served_by",
        )


class QueueEntry(TimeStampedModel):
    appointment = models.OneToOneField(
        "appointments.Appointment", on_delete=models.CASCADE, related_name="queue_entry"
    )
    department = models.ForeignKey(
        "catalog.Department", on_delete=models.PROTECT, related_name="queue_entries"
    )
    doctor = models.ForeignKey(
        "accounts.DoctorProfile", on_delete=models.PROTECT, related_name="queue_entries"
    )
    room = models.ForeignKey(
        "catalog.Room", null=True, blank=True, on_delete=models.SET_NULL, related_name="queue_entries"
    )

    token_number = models.PositiveIntegerField()
    token_code = models.CharField(max_length=24, db_index=True, help_text="e.g. CARD-014")
    queue_date = models.DateField(default=timezone.localdate, db_index=True)

    status = models.CharField(max_length=20, choices=QueueStatus.choices,
                              default=QueueStatus.WAITING, db_index=True)
    priority = models.IntegerField(
        default=0, db_index=True,
        help_text="Copied from the appointment at check-in; staff may raise it.",
    )

    issued_at = models.DateTimeField(auto_now_add=True)
    called_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    recall_count = models.PositiveSmallIntegerField(
        default=0, help_text="How many times the patient has been called again."
    )
    served_by = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="queue_entries_served",
    )
    note = models.CharField(max_length=255, blank=True)

    #: Snapshot of the estimate shown to the patient when the token was issued,
    #: kept so predicted-versus-actual can be measured later.
    estimated_wait_minutes = models.PositiveIntegerField(null=True, blank=True)
    estimated_start_at = models.DateTimeField(null=True, blank=True)

    objects = QueueEntryQuerySet.as_manager()

    class Meta:
        ordering = ["queue_date", "-priority", "token_number"]
        indexes = [
            models.Index(fields=["department", "queue_date", "status"]),
            models.Index(fields=["doctor", "queue_date", "status"]),
            models.Index(fields=["queue_date", "status"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["department", "queue_date", "token_number"],
                name="unique_token_number_per_department_day",
            ),
        ]
        verbose_name_plural = "queue entries"

    def __str__(self) -> str:
        return f"{self.token_code} — {self.get_status_display()}"

    # -- derived ---------------------------------------------------------------
    @property
    def patient_name(self) -> str:
        return self.appointment.patient.full_name

    @property
    def is_open(self) -> bool:
        return self.status in OPEN_QUEUE_STATUSES

    @property
    def allowed_transitions(self) -> list[str]:
        return sorted(queue_machine.allowed_from(self.status))

    @property
    def waited_minutes(self) -> int:
        """How long this patient has actually been waiting, so far."""
        end = self.started_at or self.called_at or timezone.now()
        return max(int((end - self.issued_at).total_seconds() // 60), 0)

    @property
    def consultation_minutes(self) -> int | None:
        if self.started_at and self.completed_at:
            return max(int((self.completed_at - self.started_at).total_seconds() // 60), 0)
        return None
