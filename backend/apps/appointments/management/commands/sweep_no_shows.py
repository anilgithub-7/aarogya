"""Close out appointments nobody turned up for. Celery runs this hourly; this
command is the same work, runnable with no broker."""

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Mark past confirmed appointments with no check-in as no-shows."

    def add_arguments(self, parser):
        parser.add_argument(
            "--grace-minutes", type=int, default=30,
            help="How long after the slot ends before it counts as a no-show.",
        )

    def handle(self, *args, **options):
        from apps.appointments.services import sweep_no_shows

        closed = sweep_no_shows(grace_minutes=options["grace_minutes"])
        self.stdout.write(self.style.SUCCESS(f"Closed {closed} appointment(s) as no-show."))
