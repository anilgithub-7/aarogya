from rest_framework import serializers

from .models import Notification, NotificationPreference


class NotificationSerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source="get_kind_display", read_only=True)
    is_read = serializers.BooleanField(read_only=True)

    class Meta:
        model = Notification
        fields = [
            "id", "kind", "kind_display", "channel", "title", "body",
            "action_url", "payload", "status", "is_read", "read_at", "created_at",
        ]
        read_only_fields = fields


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = [
            "email_appointments", "email_reminders",
            "sms_appointments", "sms_reminders", "sms_queue_alerts",
            "in_app", "updated_at",
        ]
        read_only_fields = ["updated_at"]
