"""Appointment serialization. Note what is *not* writable: status."""

from __future__ import annotations

from rest_framework import serializers

from apps.accounts.models import DoctorProfile, Role, User
from apps.accounts.serializers import UserMiniSerializer
from apps.catalog.models import Room
from apps.catalog.serializers import DepartmentSummarySerializer

from .models import Appointment, AppointmentSource, Priority


class DoctorBriefSerializer(serializers.ModelSerializer):
    """Just enough doctor to render an appointment card."""

    full_name = serializers.CharField(source="user.full_name", read_only=True)
    display_name = serializers.CharField(read_only=True)
    avatar = serializers.ImageField(source="user.avatar", read_only=True)
    initials = serializers.CharField(source="user.initials", read_only=True)

    class Meta:
        model = DoctorProfile
        fields = ["id", "full_name", "display_name", "initials", "avatar",
                  "specialization", "consultation_fee"]


class AppointmentSerializer(serializers.ModelSerializer):
    patient = UserMiniSerializer(read_only=True)
    patient_mrn = serializers.CharField(source="patient.patient_profile.mrn", read_only=True, default=None)
    doctor = DoctorBriefSerializer(read_only=True)
    department = DepartmentSummarySerializer(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True, default=None)

    status_display = serializers.CharField(source="get_status_display", read_only=True)
    source_display = serializers.CharField(source="get_source_display", read_only=True)
    priority_display = serializers.CharField(source="get_priority_display", read_only=True)

    duration_minutes = serializers.IntegerField(read_only=True)
    allowed_transitions = serializers.ListField(child=serializers.CharField(), read_only=True)
    can_be_cancelled = serializers.BooleanField(read_only=True)
    can_check_in = serializers.BooleanField(read_only=True)
    queue_entry = serializers.SerializerMethodField()

    class Meta:
        model = Appointment
        fields = [
            "id", "public_id", "code",
            "patient", "patient_mrn", "doctor", "department", "room", "room_name",
            "scheduled_date", "scheduled_start", "scheduled_end", "duration_minutes",
            "status", "status_display", "source", "source_display",
            "priority", "priority_display",
            "reason", "symptoms", "notes", "fee",
            "confirmed_at", "checked_in_at", "started_at", "completed_at",
            "cancelled_at", "cancellation_reason",
            "allowed_transitions", "can_be_cancelled", "can_check_in",
            "queue_entry", "created_at", "updated_at",
        ]
        read_only_fields = fields

    def get_queue_entry(self, obj) -> dict | None:
        """Inlined so the patient's "my appointment" card can show the live token
        without a second round trip."""
        entry = getattr(obj, "queue_entry", None)
        if not entry:
            return None
        return {
            "id": entry.id,
            "token_code": entry.token_code,
            "token_number": entry.token_number,
            "status": entry.status,
            "position": getattr(entry, "position", None),
        }


class AppointmentListSerializer(AppointmentSerializer):
    """Leaner payload for long lists — drops the fields only a detail view uses."""

    class Meta(AppointmentSerializer.Meta):
        fields = [
            "id", "code", "patient", "patient_mrn", "doctor", "department",
            "scheduled_date", "scheduled_start", "scheduled_end",
            "status", "status_display", "source", "priority", "priority_display",
            "reason", "checked_in_at", "queue_entry", "created_at",
        ]
        read_only_fields = fields


class BookAppointmentSerializer(serializers.Serializer):
    """
    Booking input.

    `patient` is optional: a patient booking for themselves may omit it, and the
    view refuses to honour it from anyone who is not staff.
    """

    doctor = serializers.PrimaryKeyRelatedField(queryset=DoctorProfile.objects.all())
    date = serializers.DateField()
    start = serializers.TimeField()
    patient = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(role=Role.PATIENT), required=False, allow_null=True
    )
    reason = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    symptoms = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    source = serializers.ChoiceField(choices=AppointmentSource.choices,
                                     default=AppointmentSource.ONLINE)
    priority = serializers.ChoiceField(choices=Priority.choices, default=Priority.NORMAL)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=255)

    def validate_doctor(self, doctor: DoctorProfile) -> DoctorProfile:
        if not doctor.user.is_active:
            raise serializers.ValidationError("That doctor's account is inactive.")
        return doctor


class RescheduleSerializer(serializers.Serializer):
    date = serializers.DateField()
    start = serializers.TimeField()
    doctor = serializers.PrimaryKeyRelatedField(
        queryset=DoctorProfile.objects.all(), required=False, allow_null=True,
        help_text="Supply only when moving the patient to a different doctor.",
    )
    reason = serializers.CharField(required=False, allow_blank=True, max_length=255)


class CancelSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, max_length=255)


class CheckInSerializer(serializers.Serializer):
    room = serializers.PrimaryKeyRelatedField(
        queryset=Room.objects.filter(is_active=True), required=False, allow_null=True,
        help_text="Overrides the doctor's default room for this visit.",
    )


class AppointmentStatsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    by_status = serializers.DictField(child=serializers.IntegerField())
    today = serializers.IntegerField()
    upcoming = serializers.IntegerField()
