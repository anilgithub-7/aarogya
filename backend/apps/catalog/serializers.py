from rest_framework import serializers

from .models import Department, Hospital, Room


class RoomSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True)

    class Meta:
        model = Room
        fields = [
            "id", "department", "department_code", "name", "kind",
            "floor", "is_active", "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class DepartmentSerializer(serializers.ModelSerializer):
    # Sourced from the viewset's annotation, not the model property: the property
    # would fire one COUNT per row.
    doctor_count = serializers.IntegerField(source="active_doctor_count", read_only=True)
    rooms = RoomSerializer(many=True, read_only=True)

    class Meta:
        model = Department
        fields = [
            "id", "public_id", "hospital", "name", "code", "description",
            "icon", "color", "floor", "phone_extension",
            "is_active", "accepts_walk_ins", "is_emergency", "display_order",
            "doctor_count", "rooms", "created_at",
        ]
        read_only_fields = ["id", "public_id", "doctor_count", "rooms", "created_at"]

    def validate_code(self, value: str) -> str:
        return value.upper().strip()


class DepartmentSummarySerializer(serializers.ModelSerializer):
    """Nested inside doctors, appointments and queue entries — deliberately thin."""

    class Meta:
        model = Department
        fields = ["id", "name", "code", "icon", "color", "is_emergency"]


class HospitalSerializer(serializers.ModelSerializer):
    departments = DepartmentSummarySerializer(many=True, read_only=True)

    class Meta:
        model = Hospital
        fields = [
            "id", "public_id", "name", "code", "address", "city", "phone", "email",
            "website", "logo", "opens_at", "closes_at", "is_active", "departments",
        ]
        read_only_fields = ["id", "public_id"]
