"""Email delivery through Django's configured mailer."""

from __future__ import annotations

import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives

logger = logging.getLogger("aarogya.notifications")


def send(notification) -> None:
    recipient = notification.recipient
    if not recipient.email:
        raise ValueError("Recipient has no email address.")

    message = EmailMultiAlternatives(
        subject=notification.title,
        body=notification.body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient.email],
    )
    message.attach_alternative(_html(notification), "text/html")
    message.send(fail_silently=False)


def _html(notification) -> str:
    """
    Inline-styled HTML: email clients strip <style> blocks and have no CSS
    custom properties, so the design tokens used in the web app cannot be reused.
    """
    action = ""
    if notification.action_url:
        url = f"{settings.FRONTEND_URL.rstrip('/')}{notification.action_url}"
        action = (
            f'<p style="margin:28px 0 0"><a href="{url}" '
            'style="background:#6938ef;color:#fff;text-decoration:none;'
            'padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">'
            "Open Aarogya</a></p>"
        )
    body = notification.body.replace("\n", "<br>")
    return f"""\
<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;
            background:#f4f3fa;padding:32px 16px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;
              padding:32px;border:1px solid #e6e3f0">
    <p style="margin:0 0 4px;font-size:13px;letter-spacing:.08em;
              text-transform:uppercase;color:#5a2bd6;font-weight:700">Aarogya</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#15122b">{notification.title}</h1>
    <div style="font-size:15px;line-height:1.65;color:#4c4766">{body}</div>
    {action}
    <hr style="border:none;border-top:1px solid #e6e3f0;margin:28px 0 14px">
    <p style="margin:0;font-size:12px;color:#7d7898">
      You are receiving this because you have an account at this hospital.
      Manage what we send you in Settings → Notifications.
    </p>
  </div>
</div>"""
