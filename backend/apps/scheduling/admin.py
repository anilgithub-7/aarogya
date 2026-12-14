from django.contrib import admin

from .models import DoctorSchedule, TimeOff


@admin.register(DoctorSchedule)
class DoctorScheduleAdmin(admin.ModelAdmin):
    list_display = ("doctor", "get_weekday_display", "start_time", "end_time",
                    "effective_slot_minutes", "max_patients", "room", "is_active")
    list_filter = ("weekday", "is_active", "doctor__department")
    search_fields = ("doctor__user__full_name",)
    autocomplete_fields = ("doctor", "room")


@admin.register(TimeOff)
class TimeOffAdmin(admin.ModelAdmin):
    list_display = ("doctor", "start_date", "end_date", "is_full_day", "reason", "note")
    list_filter = ("reason", "is_full_day")
    search_fields = ("doctor__user__full_name", "note")
    autocomplete_fields = ("doctor",)
