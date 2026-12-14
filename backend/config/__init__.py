"""
Expose the Celery app so `@shared_task` resolves, but never hard-fail: the project
must boot on a machine with no broker and no celery installed.
"""

try:
    from .celery import app as celery_app

    __all__ = ("celery_app",)
except Exception:  # pragma: no cover
    __all__ = ()
