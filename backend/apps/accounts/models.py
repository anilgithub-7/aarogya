"""
People in the system.

One `User` table with a `role` column, plus a profile table per role carrying the
fields only that role has. The alternative — a profile-per-role with no role column —
makes "what can this person do?" a three-table question on every request.
"""

from __future__ import annotations

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.core.validators import MinValueValidator, RegexValidator
from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.models import SoftDeleteModel, TimeStampedModel, UUIDModel

phone_validator = RegexValidator(
    regex=r"^\+?[0-9\s\-()]{7,20}$",
    message="Enter a valid phone number (digits, spaces, +, - and brackets only).",
)


class Role(models.TextChoices):
    ADMIN = "ADMIN", _("Administrator")
    DOCTOR = "DOCTOR", _("Doctor")
    RECEPTIONIST = "RECEPTIONIST", _("Receptionist")
    NURSE = "NURSE", _("Nurse")
    PATIENT = "PATIENT", _("Patient")


STAFF_ROLES = (Role.ADMIN, Role.DOCTOR, Role.RECEPTIONIST, Role.NURSE)
FRONT_DESK_ROLES = (Role.ADMIN, Role.RECEPTIONIST, Role.NURSE)


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create(self, email: str, password: str | None, **extra):
        if not email:
            raise ValueError("An email address is required.")
        email = self.normalize_email(email).lower()
        user = self.model(email=email, **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.full_clean(exclude=["password", "last_login"])
        user.save(using=self._db)
        return user

    def create_user(self, email: str, password: str | None = None, **extra):
        extra.setdefault("role", Role.PATIENT)
        extra.setdefault("is_staff", False)
        extra.setdefault("is_superuser", False)
        return self._create(email, password, **extra)

    def create_superuser(self, email: str, password: str | None = None, **extra):
        extra.update(role=Role.ADMIN, is_staff=True, is_superuser=True, is_active=True)
        if not extra.get("full_name"):
            extra["full_name"] = email.split("@")[0].title()
        return self._create(email, password, **extra)

    # -- convenience querysets used across the API ------------------------------
    def doctors(self):
        return self.filter(role=Role.DOCTOR, is_active=True)

    def patients(self):
        return self.filter(role=Role.PATIENT, is_active=True)

    def staff_members(self):
        return self.filter(role__in=STAFF_ROLES, is_active=True)


class User(AbstractBaseUser, PermissionsMixin, UUIDModel, TimeStampedModel):
    email = models.EmailField(_("email address"), unique=True, db_index=True)
    full_name = models.CharField(_("full name"), max_length=150)
    phone = models.CharField(max_length=20, blank=True, validators=[phone_validator], db_index=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.PATIENT, db_index=True)
    avatar = models.ImageField(upload_to="avatars/", null=True, blank=True)

    is_active = models.BooleanField(
        default=True, help_text="Deactivate instead of deleting: history stays intact."
    )
    is_staff = models.BooleanField(default=False, help_text="Can sign in to the Django admin.")
    date_joined = models.DateTimeField(default=timezone.now)
    last_seen_at = models.DateTimeField(null=True, blank=True)
    must_change_password = models.BooleanField(
        default=False, help_text="Set when an admin issues a temporary password."
    )

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    objects = UserManager()

    class Meta:
        ordering = ["full_name"]
        indexes = [
            models.Index(fields=["role", "is_active"]),
        ]

    def __str__(self) -> str:
        return self.full_name or self.email

    def save(self, *args, **kwargs):
        self.email = self.email.lower().strip()
        super().save(*args, **kwargs)

    # -- role predicates -------------------------------------------------------
    @property
    def is_admin(self) -> bool:
        return self.role == Role.ADMIN or self.is_superuser

    @property
    def is_doctor(self) -> bool:
        return self.role == Role.DOCTOR

    @property
    def is_patient(self) -> bool:
        return self.role == Role.PATIENT

    @property
    def is_front_desk(self) -> bool:
        return self.role in FRONT_DESK_ROLES

    @property
    def is_clinical_staff(self) -> bool:
        return self.role in STAFF_ROLES

    @property
    def initials(self) -> str:
        parts = [p for p in (self.full_name or self.email).split() if p]
        if not parts:
            return "?"
        if len(parts) == 1:
            return parts[0][:2].upper()
        return (parts[0][0] + parts[-1][0]).upper()

    @property
    def display_name(self) -> str:
        return f"Dr. {self.full_name}" if self.is_doctor else self.full_name

    def touch(self) -> None:
        User.objects.filter(pk=self.pk).update(last_seen_at=timezone.now())


class Gender(models.TextChoices):
    MALE = "M", _("Male")
    FEMALE = "F", _("Female")
    OTHER = "O", _("Other")
    UNDISCLOSED = "U", _("Prefer not to say")


class DoctorProfile(SoftDeleteModel, TimeStampedModel):
    """
    Clinical and scheduling facts about a doctor.

    `avg_consultation_minutes` is the *declared* pace used before any real data
    exists; once consultations complete, the queue estimator prefers the measured
    median from `apps.queues.services`.
    """

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="doctor_profile")
    department = models.ForeignKey(
        "catalog.Department", on_delete=models.PROTECT, related_name="doctors"
    )
    room = models.ForeignKey(
        "catalog.Room", null=True, blank=True, on_delete=models.SET_NULL, related_name="doctors"
    )
    specialization = models.CharField(max_length=120)
    qualifications = models.CharField(max_length=200, blank=True, help_text="e.g. MBBS, MD")
    license_number = models.CharField(max_length=50, unique=True)
    years_of_experience = models.PositiveSmallIntegerField(default=0)
    bio = models.TextField(blank=True)
    languages = models.CharField(max_length=150, blank=True, help_text="Comma separated")

    consultation_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    slot_duration_minutes = models.PositiveSmallIntegerField(
        default=15,
        validators=[MinValueValidator(5)],
        help_text="Granularity of bookable slots.",
    )
    avg_consultation_minutes = models.PositiveSmallIntegerField(
        default=15,
        validators=[MinValueValidator(1)],
        help_text="Declared pace; measured history overrides this for wait estimates.",
    )

    is_accepting_appointments = models.BooleanField(default=True)
    accepts_walk_ins = models.BooleanField(default=True)
    rating = models.DecimalField(max_digits=3, decimal_places=2, default=0)
    rating_count = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["user__full_name"]
        indexes = [
            models.Index(fields=["department", "is_accepting_appointments"]),
        ]

    def __str__(self) -> str:
        return f"Dr. {self.user.full_name} — {self.specialization}"

    @property
    def display_name(self) -> str:
        return f"Dr. {self.user.full_name}"


class PatientProfile(SoftDeleteModel, TimeStampedModel):
    """Demographics and the medical record number staff actually search by."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="patient_profile")
    mrn = models.CharField(
        "medical record number", max_length=20, unique=True, blank=True, db_index=True
    )
    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=1, choices=Gender.choices, blank=True)
    blood_group = models.CharField(max_length=5, blank=True)

    address = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=80, blank=True)

    emergency_contact_name = models.CharField(max_length=120, blank=True)
    emergency_contact_phone = models.CharField(
        max_length=20, blank=True, validators=[phone_validator]
    )

    allergies = models.TextField(blank=True, help_text="Known allergies; shown on the doctor console.")
    chronic_conditions = models.TextField(blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.user.full_name} ({self.mrn})"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.mrn:
            # Derived from the primary key, so it is unique without a second
            # sequence to keep in step. Needs the insert to have happened first,
            # hence the targeted follow-up update rather than a pre-save guess.
            self.mrn = f"P-{self.pk:06d}"
            PatientProfile.objects.filter(pk=self.pk).update(mrn=self.mrn)

    @property
    def age(self) -> int | None:
        if not self.date_of_birth:
            return None
        today = timezone.localdate()
        born = self.date_of_birth
        return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


class StaffProfile(SoftDeleteModel, TimeStampedModel):
    """Receptionists, nurses and administrators."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="staff_profile")
    department = models.ForeignKey(
        "catalog.Department",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="staff",
        help_text="Blank for hospital-wide staff.",
    )
    designation = models.CharField(max_length=120, blank=True)
    employee_id = models.CharField(max_length=40, unique=True, blank=True, null=True)
    can_manage_queue = models.BooleanField(default=True)

    class Meta:
        ordering = ["user__full_name"]

    def __str__(self) -> str:
        return f"{self.user.full_name} — {self.designation or self.user.get_role_display()}"
