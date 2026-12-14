from rest_framework import serializers

from apps.accounts.models import DoctorProfile

from .models import DoctorSchedule, TimeOff, Weekday


class DoctorScheduleSerializer(serializers.ModelSerializer):
    weekday_display = serializers.CharField(source="get_weekday_display", read_only=True)
    doctor_name = serializers.CharField(source="doctor.display_name", read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True, default=None)
    effective_slot_minutes = serializers.IntegerField(read_only=True)
    capacity = serializers.IntegerField(read_only=True)
    duration_minutes = serializers.IntegerField(read_only=True)

    class Meta:
        model = DoctorSchedule
        fields = [
            "id", "doctor", "doctor_name", "weekday", "weekday_display",
            "start_time", "end_time", "slot_duration_minutes", "effective_slot_minutes",
            "max_patients", "capacity", "duration_minutes", "room", "room_name",
            "valid_from", "valid_to", "is_active", "created_at",
        ]
        read_only_fields = ["id", "created_at", "capacity", "duration_minutes",
                            "effective_slot_minutes", "doctor_name", "room_name"]

    def validate(self, attrs):
        # Run the model's clean(): the overlap rule lives there so the admin and the
        # API cannot drift apart.
        instance = DoctorSchedule(**{**self._current_values(), **attrs})
        instance.pk = self.instance.pk if self.instance else None
        instance.full_clean(exclude=["doctor", "room", "deleted_at"])
        return attrs

    def _current_values(self) -> dict:
        if not self.instance:
            return {}
        fields = ["doctor_id", "weekday", "start_time", "end_time", "slot_duration_minutes",
                  "max_patients", "room_id", "valid_from", "valid_to", "is_active"]
        return {f: getattr(self.instance, f) for f in fields}


class ScheduleWindowSerializer(serializers.ModelSerializer):
    """
    One window inside a bulk replace.

    Deliberately not `DoctorScheduleSerializer`: that one requires `doctor` on
    every row, while a bulk replace carries the doctor once at the top level and
    ignores any per-row value. Reusing it made a correct request fail with
    "doctor: This field is required" against every window.
    """

    class Meta:
        model = DoctorSchedule
        fields = [
            "weekday", "start_time", "end_time", "slot_duration_minutes",
            "max_patients", "room", "valid_from", "valid_to", "is_active",
        ]
        extra_kwargs = {
            "max_patients": {"required": False},
            "slot_duration_minutes": {"required": False, "allow_null": True},
            "room": {"required": False, "allow_null": True},
            "valid_from": {"required": False, "allow_null": True},
            "valid_to": {"required": False, "allow_null": True},
            "is_active": {"required": False},
        }


class BulkScheduleSerializer(serializers.Serializer):
    """
    Replace a doctor's whole week in one call.

    Editing hours one window at a time trips the overlap guard constantly — move
    Tuesday later and it collides with the Tuesday row still in the table. Sending
    the intended week as a set sidesteps that entirely.
    """

    doctor = serializers.PrimaryKeyRelatedField(queryset=DoctorProfile.objects.all())
    windows = ScheduleWindowSerializer(many=True)

    def validate_windows(self, windows):
        seen: dict[int, list[tuple]] = {}
        for window in windows:
            day = window["weekday"]
            start, end = window["start_time"], window["end_time"]
            if end <= start:
                raise serializers.ValidationError(
                    f"{Weekday(day).label}: the window must end after it starts."
                )
            for other_start, other_end in seen.get(day, []):
                if start < other_end and end > other_start:
                    raise serializers.ValidationError(
                        f"{Weekday(day).label}: {start:%H:%M}–{end:%H:%M} overlaps "
                        f"{other_start:%H:%M}–{other_end:%H:%M}."
                    )
            seen.setdefault(day, []).append((start, end))
        return windows


class TimeOffSerializer(serializers.ModelSerializer):
    doctor_name = serializers.CharField(source="doctor.display_name", read_only=True)
    reason_display = serializers.CharField(source="get_reason_display", read_only=True)
    affected_appointments = serializers.SerializerMethodField()

    class Meta:
        model = TimeOff
        fields = [
            "id", "doctor", "doctor_name", "start_date", "end_date",
            "is_full_day", "start_time", "end_time",
            "reason", "reason_display", "note", "affected_appointments", "created_at",
        ]
        read_only_fields = ["id", "created_at", "doctor_name", "reason_display",
                            "affected_appointments"]

    def validate(self, attrs):
        merged = {**self._current(), **attrs}
        if merged["end_date"] < merged["start_date"]:
            raise serializers.ValidationError({"end_date": "The end date cannot precede the start date."})
        if not merged.get("is_full_day", True):
            if not (merged.get("start_time") and merged.get("end_time")):
                raise serializers.ValidationError(
                    {"start_time": "Partial time off needs both a start and an end time."}
                )
            if merged["end_time"] <= merged["start_time"]:
                raise serializers.ValidationError({"end_time": "The block must end after it starts."})
        return attrs

    def _current(self) -> dict:
        if not self.instance:
            return {}
        return {
            "start_date": self.instance.start_date,
            "end_date": self.instance.end_date,
            "is_full_day": self.instance.is_full_day,
            "start_time": self.instance.start_time,
            "end_time": self.instance.end_time,
        }

    def get_affected_appointments(self, obj) -> int:
        """Appointments already booked inside this block — the number staff must
        call and reschedule. Shown on the time-off form before it is saved."""
        from apps.appointments.models import ACTIVE_APPOINTMENT_STATUSES, Appointment

        qs = Appointment.objects.filter(
            doctor_id=obj.doctor_id,
            scheduled_date__gte=obj.start_date,
            scheduled_date__lte=obj.end_date,
            status__in=ACTIVE_APPOINTMENT_STATUSES,
        )
        if not obj.is_full_day and obj.start_time and obj.end_time:
            qs = qs.filter(scheduled_start__lt=obj.end_time, scheduled_end__gt=obj.start_time)
        return qs.count()


class SlotSerializer(serializers.Serializer):
    """Read-only shape mirroring `services.Slot`."""

    start = serializers.CharField()
    end = serializers.CharField()
    is_available = serializers.BooleanField()
    reason = serializers.CharField(allow_null=True)
    schedule_id = serializers.IntegerField(allow_null=True)
    room_id = serializers.IntegerField(allow_null=True)
    room_name = serializers.CharField(allow_null=True)


class DayAvailabilitySerializer(serializers.Serializer):
    date = serializers.DateField()
    doctor = serializers.IntegerField()
    weekday = serializers.IntegerField()
    is_working_day = serializers.BooleanField()
    total_slots = serializers.IntegerField()
    available_slots = serializers.IntegerField()
    note = serializers.CharField(allow_null=True)
    slots = SlotSerializer(many=True)


class AvailabilityDaySummarySerializer(serializers.Serializer):
    date = serializers.DateField()
    is_working_day = serializers.BooleanField()
    total_slots = serializers.IntegerField()
    available_slots = serializers.IntegerField()
    status = serializers.ChoiceField(choices=["available", "full", "closed", "time_off"])


class NextAvailableSerializer(serializers.Serializer):
    detail = serializers.CharField(allow_null=True)
    date = serializers.DateField(allow_null=True)
    slot = SlotSerializer(allow_null=True)


class WorkingWeekDaySerializer(serializers.Serializer):
    weekday = serializers.IntegerField()
    label = serializers.CharField()
    windows = serializers.ListField(child=serializers.CharField())


class WorkingWeekSerializer(serializers.Serializer):
    doctor = serializers.IntegerField()
    doctor_name = serializers.CharField()
    week = WorkingWeekDaySerializer(many=True)
