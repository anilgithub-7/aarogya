"""
Celery app and the periodic schedule.

Every task here is a thin wrapper over a service function that also has a
management command, so the system is fully operable with no broker running — you
lose automatic reminders, not the ability to run them.
"""

import os

from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

app = Celery("aarogya")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()


@app.task(name="appointments.send_due_reminders")
def send_due_reminders():
    from apps.appointments.services import send_due_reminders as run

    return run()


@app.task(name="appointments.sweep_no_shows")
def sweep_no_shows(grace_minutes: int = 30):
    from apps.appointments.services import sweep_no_shows as run

    return run(grace_minutes=grace_minutes)


app.conf.beat_schedule = {
    "send-due-reminders": {
        "task": "appointments.send_due_reminders",
        # Reminder offsets are matched within a ±15 minute window, so a 10-minute
        # tick cannot miss one or fire it twice.
        "schedule": crontab(minute="*/10"),
    },
    "sweep-no-shows": {
        "task": "appointments.sweep_no_shows",
        "schedule": crontab(minute=5),  # hourly, just after the hour
    },
}
