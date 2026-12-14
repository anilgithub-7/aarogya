import django_filters as filters

from .models import Appointment, AppointmentStatus


class AppointmentFilter(filters.FilterSet):
    """
    Query surface for every appointment list screen.

    `scope` is the one staff reach for most: "today", "upcoming", "past".
    """

    date_from = filters.DateFilter(field_name="scheduled_date", lookup_expr="gte")
    date_to = filters.DateFilter(field_name="scheduled_date", lookup_expr="lte")
    date = filters.DateFilter(field_name="scheduled_date")
    status = filters.MultipleChoiceFilter(choices=AppointmentStatus.choices)
    department = filters.NumberFilter(field_name="department_id")
    doctor = filters.NumberFilter(field_name="doctor_id")
    patient = filters.NumberFilter(field_name="patient_id")
    scope = filters.CharFilter(method="filter_scope")

    class Meta:
        model = Appointment
        fields = ["status", "doctor", "patient", "department", "priority", "source",
                  "date", "date_from", "date_to"]

    def filter_scope(self, queryset, name, value):
        from django.utils import timezone

        today = timezone.localdate()
        value = (value or "").lower()
        if value == "today":
            return queryset.filter(scheduled_date=today)
        if value == "upcoming":
            return queryset.active().filter(scheduled_date__gte=today)
        if value == "past":
            return queryset.filter(scheduled_date__lt=today)
        if value == "active":
            return queryset.active()
        return queryset
