"""Outgoing e-mail over SMTP (standard library)."""
from __future__ import annotations

import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailable
from app.core.logging import get_logger

log = get_logger("gridplan.mail")


def send_password_reset(settings: Settings, to: str, name: str, link: str, minutes: int) -> None:
    body = (
        f"Hello {name},\n\n"
        f"Someone (hopefully you) asked to reset the password of your GRIDPLAN account.\n\n"
        f"Choose a new password here (valid for {minutes} minutes, single use):\n{link}\n\n"
        "If you did not ask for this, you can ignore this e-mail; your password stays unchanged.\n\n"
        "GRIDPLAN"
    )
    if not settings.smtp_configured:
        if settings.environment in ("development", "test"):
            # Development convenience only: no mail server, so print the link for the developer.
            log.warning("SMTP not configured; password reset link for %s: %s", to, link)
            return
        raise ServiceUnavailable("Password reset e-mail is not configured on this server. Contact your administrator.")

    msg = EmailMessage()
    msg["Subject"] = "Reset your GRIDPLAN password"
    msg["From"] = settings.smtp_from
    msg["To"] = to
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            if settings.smtp_starttls:
                smtp.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(msg)
    except (OSError, smtplib.SMTPException) as exc:
        log.error("Could not send password reset e-mail: %s", type(exc).__name__)
        raise ServiceUnavailable("The reset e-mail could not be sent right now. Try again later.") from exc
