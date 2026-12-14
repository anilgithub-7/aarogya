from django.contrib import admin

from .models import Appointment


@admin.register(Appointment)
class AppointmentAdmin(admin.ModelAdmin):
    list_display = ("code", "patient", "doctor", "scheduled_date", "scheduled_start",
                    "status", "priority", "source")
    list_filter = ("status", "priority", "source", "department", "scheduled_date")
    search_fields = ("code", "patient__full_name", "patient__email", "doctor__user__full_name")
    date_hierarchy = "scheduled_date"
    autocomplete_fields = ("patient", "doctor", "room", "created_by")
    readonly_fields = ("code", "public_id", "confirmed_at", "checked_in_at", "started_at",
                       "completed_at", "cancelled_at", "created_at", "updated_at")

    def has_delete_permission(self, request, obj=None):
        # Cancel, don't delete: the record is part of the patient's history.
        return False
