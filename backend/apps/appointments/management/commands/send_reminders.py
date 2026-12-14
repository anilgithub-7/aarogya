"""Send appointment reminders that are due now."""

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Send reminders for appointments inside the configured lead times."

    def handle(self, *args, **options):
        from apps.appointments.services import send_due_reminders

        sent = send_due_reminders()
        self.stdout.write(self.style.SUCCESS(f"Sent {sent} reminder(s)."))
