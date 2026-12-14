from rest_framework import serializers

from apps.accounts.serializers import UserMiniSerializer
from apps.catalog.serializers import DepartmentSummarySerializer

from .models import QueueEntry, QueueStatus


class QueueEntrySerializer(serializers.ModelSerializer):
    """Full entry, for staff consoles."""

    patient = UserMiniSerializer(source="appointment.patient", read_only=True)
    patient_mrn = serializers.CharField(
        source="appointment.patient.patient_profile.mrn", read_only=True, default=None
    )
    patient_allergies = serializers.CharField(
        source="appointment.patient.patient_profile.allergies", read_only=True, default=""
    )
    appointment_code = serializers.CharField(source="appointment.code", read_only=True)
    appointment_reason = serializers.CharField(source="appointment.reason", read_only=True)
    scheduled_start = serializers.TimeField(source="appointment.scheduled_start", read_only=True)

    department = DepartmentSummarySerializer(read_only=True)
    doctor_name = serializers.CharField(source="doctor.display_name", read_only=True)
    doctor_id = serializers.IntegerField(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True, default=None)
    served_by_name = serializers.CharField(source="served_by.full_name", read_only=True, default=None)

    status_display = serializers.CharField(source="get_status_display", read_only=True)
    allowed_transitions = serializers.ListField(child=serializers.CharField(), read_only=True)
    waited_minutes = serializers.IntegerField(read_only=True)
    consultation_minutes = serializers.IntegerField(read_only=True, allow_null=True)

    # Attached in memory by services.annotate_positions; absent on closed entries.
    position = serializers.IntegerField(read_only=True, required=False, allow_null=True)
    estimated_wait = serializers.IntegerField(read_only=True, required=False, allow_null=True)

    class Meta:
        model = QueueEntry
        fields = [
            "id", "token_code", "token_number", "queue_date",
            "appointment", "appointment_code", "appointment_reason", "scheduled_start",
            "patient", "patient_mrn", "patient_allergies",
            "department", "doctor", "doctor_id", "doctor_name", "room", "room_name",
            "status", "status_display", "priority", "allowed_transitions",
            "position", "estimated_wait", "estimated_wait_minutes", "estimated_start_at",
            "issued_at", "called_at", "started_at", "completed_at",
            "waited_minutes", "consultation_minutes",
            "recall_count", "served_by", "served_by_name", "note",
        ]
        read_only_fields = fields


class MyQueueEntrySerializer(serializers.ModelSerializer):
    """
    What a patient sees about their own token.

    No other patient's data, and no internal notes — a patient polling this
    endpoint should learn only about themselves.
    """

    doctor_name = serializers.CharField(source="doctor.display_name", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    department_code = serializers.CharField(source="department.code", read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    appointment_code = serializers.CharField(source="appointment.code", read_only=True)
    position = serializers.IntegerField(read_only=True, required=False, allow_null=True)
    estimated_wait = serializers.IntegerField(read_only=True, required=False, allow_null=True)
    people_ahead = serializers.SerializerMethodField()

    class Meta:
        model = QueueEntry
        fields = [
            "id", "token_code", "token_number", "queue_date", "appointment_code",
            "doctor_name", "department_name", "department_code", "room_name",
            "status", "status_display", "position", "people_ahead",
            "estimated_wait", "estimated_wait_minutes", "estimated_start_at",
            "issued_at", "called_at", "started_at", "waited_minutes",
        ]
        read_only_fields = fields

    def get_people_ahead(self, obj) -> int | None:
        position = getattr(obj, "position", None)
        if position is None:
            return None
        return max(position - 1, 0)


class BoardRowSerializer(serializers.Serializer):
    """Mirrors `services._board_row`, for schema generation."""

    id = serializers.IntegerField()
    token_code = serializers.CharField()
    token_number = serializers.IntegerField()
    status = serializers.ChoiceField(choices=QueueStatus.choices)
    priority = serializers.IntegerField()
    patient_display = serializers.CharField()
    doctor_name = serializers.CharField()
    doctor_id = serializers.IntegerField()
    room = serializers.CharField(allow_null=True)
    position = serializers.IntegerField(allow_null=True)
    estimated_wait_minutes = serializers.IntegerField(allow_null=True)
    called_at = serializers.DateTimeField(allow_null=True)
    recall_count = serializers.IntegerField()


class QueueSnapshotSerializer(serializers.Serializer):
    department = serializers.DictField()
    date = serializers.DateField()
    generated_at = serializers.DateTimeField()
    counts = serializers.DictField(child=serializers.IntegerField())
    average_wait_minutes = serializers.IntegerField(allow_null=True)
    now_serving = BoardRowSerializer(many=True)
    calling = BoardRowSerializer(many=True)
    next_up = BoardRowSerializer(many=True)
    by_doctor = serializers.ListField(child=serializers.DictField())


class QueueOverviewSerializer(serializers.Serializer):
    date = serializers.DateField()
    departments = QueueSnapshotSerializer(many=True)


class CallNextSerializer(serializers.Serializer):
    doctor = serializers.IntegerField(
        required=False, help_text="Admin/reception only; a doctor is resolved from the token."
    )
    room = serializers.IntegerField(required=False, allow_null=True)


class QueueNoteSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)


class RequeueSerializer(serializers.Serializer):
    to_front = serializers.BooleanField(
        default=False, help_text="Raise priority instead of renumbering the token."
    )


class SetPrioritySerializer(serializers.Serializer):
    priority = serializers.IntegerField(min_value=0, max_value=2)


class WalkInSerializer(serializers.Serializer):
    """
    Register a walk-in and issue a token in one call.

    The desk gets one action instead of four, which matters when there is a queue
    of people in front of them: find-or-create the patient, book the next free
    slot, confirm, check in.
    """

    doctor = serializers.IntegerField()
    patient = serializers.IntegerField(required=False, allow_null=True)
    full_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=20)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    priority = serializers.IntegerField(default=0, min_value=0, max_value=2)

    def validate(self, attrs):
        if not attrs.get("patient") and not (attrs.get("full_name") and attrs.get("email")):
            raise serializers.ValidationError(
                "Supply an existing patient id, or a full name and email to register a new one."
            )
        return attrs
