from django.contrib import admin

from .models import QueueEntry, QueueSequence


@admin.register(QueueEntry)
class QueueEntryAdmin(admin.ModelAdmin):
    list_display = ("token_code", "queue_date", "department", "doctor", "status",
                    "priority", "issued_at", "called_at", "completed_at")
    list_filter = ("status", "priority", "department", "queue_date")
    search_fields = ("token_code", "appointment__code", "appointment__patient__full_name")
    date_hierarchy = "queue_date"
    autocomplete_fields = ("appointment", "doctor", "room", "served_by")
    readonly_fields = ("token_number", "token_code", "issued_at", "created_at", "updated_at")


@admin.register(QueueSequence)
class QueueSequenceAdmin(admin.ModelAdmin):
    list_display = ("department", "queue_date", "last_number")
    list_filter = ("department", "queue_date")
