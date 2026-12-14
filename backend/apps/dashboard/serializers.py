"""
Response shapes for the dashboards.

Declared explicitly rather than left to schema inference, because the frontend's
typed API client is generated from this contract — an untyped `dict` here becomes
an `any` in every chart component downstream.
"""

from rest_framework import serializers


class HeadlineSerializer(serializers.Serializer):
    date = serializers.DateField()
    appointments_today = serializers.IntegerField()
    completed_today = serializers.IntegerField()
    cancelled_today = serializers.IntegerField()
    no_shows_today = serializers.IntegerField()
    no_show_rate = serializers.FloatField()
    currently_waiting = serializers.IntegerField()
    in_consultation = serializers.IntegerField()
    tokens_issued_today = serializers.IntegerField()
    average_wait_minutes = serializers.IntegerField(allow_null=True)
    median_wait_minutes = serializers.IntegerField(allow_null=True)
    doctors_on_duty = serializers.IntegerField()
    active_doctors = serializers.IntegerField()
    total_patients = serializers.IntegerField()
    revenue_today = serializers.FloatField()


class AppointmentTrendPointSerializer(serializers.Serializer):
    date = serializers.DateField()
    label = serializers.CharField()
    total = serializers.IntegerField()
    completed = serializers.IntegerField()
    cancelled = serializers.IntegerField()
    no_show = serializers.IntegerField()


class WaitTimePointSerializer(serializers.Serializer):
    date = serializers.DateField()
    label = serializers.CharField()
    median_wait = serializers.IntegerField(allow_null=True)
    average_wait = serializers.IntegerField(allow_null=True)
    patients = serializers.IntegerField()


class DepartmentLoadSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    code = serializers.CharField()
    color = serializers.CharField(allow_blank=True)
    icon = serializers.CharField(allow_blank=True)
    tokens = serializers.IntegerField()
    waiting = serializers.IntegerField()
    completed = serializers.IntegerField()
    booked = serializers.IntegerField()


class HourlyLoadSerializer(serializers.Serializer):
    hour = serializers.IntegerField()
    label = serializers.CharField()
    appointments = serializers.IntegerField()
    average_per_day = serializers.FloatField()


class DoctorUtilisationSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    department = serializers.CharField()
    specialization = serializers.CharField()
    booked = serializers.IntegerField()
    seen = serializers.IntegerField()
    waiting = serializers.IntegerField()
    pace_minutes = serializers.FloatField()
    utilisation = serializers.FloatField()


class AdminDashboardSerializer(serializers.Serializer):
    headline = HeadlineSerializer()
    appointment_trend = AppointmentTrendPointSerializer(many=True)
    wait_time_trend = WaitTimePointSerializer(many=True)
    department_load = DepartmentLoadSerializer(many=True)
    hourly_load = HourlyLoadSerializer(many=True)
    doctor_utilisation = DoctorUtilisationSerializer(many=True)


class PatientSummarySerializer(serializers.Serializer):
    upcoming_count = serializers.IntegerField()
    completed_count = serializers.IntegerField()
    cancelled_count = serializers.IntegerField()
    visits_this_year = serializers.IntegerField()
    has_live_token = serializers.BooleanField()


class DoctorSummarySerializer(serializers.Serializer):
    date = serializers.DateField()
    booked_today = serializers.IntegerField()
    checked_in = serializers.IntegerField()
    waiting = serializers.IntegerField()
    seen_today = serializers.IntegerField()
    no_shows = serializers.IntegerField()
    pace_minutes = serializers.FloatField()
    average_consultation_minutes = serializers.IntegerField(allow_null=True)
    upcoming_week = serializers.IntegerField()


class MyDashboardSerializer(serializers.Serializer):
    """
    Union-ish payload: which keys are present depends on the caller's role, so each
    is optional. One endpoint the client can call before it knows what it is.
    """

    role = serializers.CharField()
    detail = serializers.CharField(required=False, allow_null=True)
    headline = HeadlineSerializer(required=False)
    department_load = DepartmentLoadSerializer(many=True, required=False)
    appointment_trend = AppointmentTrendPointSerializer(many=True, required=False)
    doctor = serializers.DictField(required=False)
    summary = serializers.DictField(required=False)


class AuditEntrySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    created_at = serializers.DateTimeField()
    actor = serializers.CharField()
    verb = serializers.CharField()
    description = serializers.CharField()
    target = serializers.CharField()
    changes = serializers.DictField()
    ip_address = serializers.CharField(allow_null=True)
