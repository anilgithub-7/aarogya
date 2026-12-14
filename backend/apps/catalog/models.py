"""
The hospital's physical and organisational structure.

`Department.code` is load-bearing: it prefixes every queue token (CARD-014), so it is
short, uppercase, immutable in practice, and unique per hospital.
"""

from django.core.validators import RegexValidator
from django.db import models

from apps.core.models import SoftDeleteModel, TimeStampedModel, UUIDModel

code_validator = RegexValidator(
    regex=r"^[A-Z][A-Z0-9]{1,9}$",
    message="Use 2–10 uppercase letters or digits, starting with a letter (e.g. CARD).",
)


class Hospital(SoftDeleteModel, TimeStampedModel, UUIDModel):
    """
    Present from day one even though most deployments have exactly one row. Adding a
    tenant boundary later means rewriting every query; carrying one costs a column.
    """

    name = models.CharField(max_length=160)
    code = models.CharField(max_length=10, unique=True, validators=[code_validator])
    address = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=80, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    website = models.URLField(blank=True)
    logo = models.ImageField(upload_to="hospitals/", null=True, blank=True)

    opens_at = models.TimeField(null=True, blank=True)
    closes_at = models.TimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Department(SoftDeleteModel, TimeStampedModel, UUIDModel):
    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="departments", null=True, blank=True
    )
    name = models.CharField(max_length=120)
    code = models.CharField(
        max_length=10,
        unique=True,
        validators=[code_validator],
        help_text="Prefix for queue tokens, e.g. CARD gives CARD-001.",
    )
    description = models.TextField(blank=True)

    # Presentation hints the frontend reads instead of hard-coding a mapping.
    icon = models.CharField(max_length=40, blank=True, help_text="Lucide icon name, e.g. heart-pulse")
    color = models.CharField(max_length=7, blank=True, help_text="Hex accent, e.g. #0ea5a4")

    floor = models.CharField(max_length=20, blank=True)
    phone_extension = models.CharField(max_length=10, blank=True)

    is_active = models.BooleanField(default=True, db_index=True)
    accepts_walk_ins = models.BooleanField(default=True)
    is_emergency = models.BooleanField(
        default=False, help_text="Emergency departments queue by severity, not arrival."
    )
    display_order = models.PositiveSmallIntegerField(default=100)

    class Meta:
        ordering = ["display_order", "name"]
        indexes = [models.Index(fields=["is_active", "display_order"])]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"

    def save(self, *args, **kwargs):
        self.code = self.code.upper().strip()
        super().save(*args, **kwargs)

    @property
    def doctor_count(self) -> int:
        """Convenience for templates and the admin. API list views annotate
        `active_doctor_count` instead — one query for the page, not one per row."""
        return self.doctors.filter(user__is_active=True).count()


class Room(SoftDeleteModel, TimeStampedModel):
    """Consultation rooms and counters. Shown on the display board so patients
    know where to walk when their token is called."""

    class Kind(models.TextChoices):
        CONSULTATION = "CONSULTATION", "Consultation room"
        COUNTER = "COUNTER", "Reception counter"
        PROCEDURE = "PROCEDURE", "Procedure room"
        LAB = "LAB", "Laboratory"

    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name="rooms")
    name = models.CharField(max_length=60, help_text="e.g. Room 204 or Counter 3")
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.CONSULTATION)
    floor = models.CharField(max_length=20, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["department__name", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["department", "name"],
                condition=models.Q(deleted_at__isnull=True),
                name="unique_active_room_name_per_department",
            )
        ]

    def __str__(self) -> str:
        return f"{self.name} — {self.department.code}"
