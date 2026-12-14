from django.contrib import admin

from .models import Notification, NotificationPreference


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("created_at", "recipient", "channel", "kind", "title", "status", "read_at")
    list_filter = ("channel", "kind", "status")
    search_fields = ("recipient__email", "recipient__full_name", "title", "body")
    date_hierarchy = "created_at"
    readonly_fields = ("sent_at", "created_at", "updated_at")


@admin.register(NotificationPreference)
class NotificationPreferenceAdmin(admin.ModelAdmin):
    list_display = ("user", "email_appointments", "email_reminders", "sms_reminders",
                    "sms_queue_alerts", "in_app")
    search_fields = ("user__email", "user__full_name")
