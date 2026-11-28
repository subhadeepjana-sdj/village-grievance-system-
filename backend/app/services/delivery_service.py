"""
Optional External Notification Delivery Service (Email via SMTP + SMS via HTTP).

Core app functionality remains 100% independent of external providers:
- IN_APP delivery is always recorded as SENT immediately.
- EMAIL (SMTP) and SMS (Twilio / MSG91 HTTP REST via httpx) execute only when
  configured via environment variables; otherwise gracefully record SKIPPED_UNCONFIGURED.
- Delivery failures are logged in ``notification_delivery_logs`` for admin inspection
  and retry without failing API transactions.
"""

import datetime
import logging
import smtplib
from email.message import EmailMessage
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.models.grievance_lifecycle import DeliveryChannel, DeliveryStatus, NotificationDeliveryLog
from app.models.user import User

logger = logging.getLogger("uvicorn.error")


def _send_smtp_email(to_email: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM_EMAIL or settings.SMTP_USER
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=8) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


def _send_sms(phone: str, message: str) -> None:
    provider = (settings.SMS_PROVIDER or "").strip().lower()
    if provider == "twilio":
        url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_ACCOUNT_SID}/Messages.json"
        resp = httpx.post(
            url,
            data={"To": phone, "From": settings.TWILIO_FROM_NUMBER, "Body": message[:320]},
            auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
            timeout=8.0,
        )
        resp.raise_for_status()
    elif provider == "msg91":
        resp = httpx.post(
            "https://control.msg91.com/api/v5/flow/",
            headers={"authkey": settings.SMS_API_KEY, "Content-Type": "application/json"},
            json={
                "sender": settings.SMS_SENDER_ID,
                "short_url": "0",
                "mobiles": phone.lstrip("+"),
                "message": message[:320],
            },
            timeout=8.0,
        )
        resp.raise_for_status()
    else:
        raise RuntimeError(f"Unsupported SMS provider '{provider}'")


def dispatch_notification_channels(
    db: Session,
    *,
    notification_id: str,
    recipient_user: Optional[User],
    title: str,
    message: str,
    send_email: bool = True,
    send_sms: bool = False,
) -> None:
    """Log IN_APP delivery and attempt optional EMAIL / SMS delivery without raising."""
    now = datetime.datetime.utcnow()

    # 1. IN_APP log (always delivered inside DB)
    db.add(
        NotificationDeliveryLog(
            notification_id=notification_id,
            channel=DeliveryChannel.IN_APP.value,
            recipient_address=recipient_user.email if recipient_user else "admin-broadcast",
            provider="internal-db",
            status=DeliveryStatus.SENT.value,
            retry_count=0,
            last_attempt_at=now,
            delivered_at=now,
            created_at=now,
        )
    )

    # 2. Optional SMTP EMAIL
    if send_email and recipient_user and recipient_user.email:
        if (settings.SMTP_HOST or "").strip():
            log_entry = NotificationDeliveryLog(
                notification_id=notification_id,
                channel=DeliveryChannel.EMAIL.value,
                recipient_address=recipient_user.email,
                provider=settings.SMTP_HOST,
                status=DeliveryStatus.PENDING.value,
                last_attempt_at=now,
                created_at=now,
            )
            try:
                _send_smtp_email(recipient_user.email, title, message)
                log_entry.status = DeliveryStatus.SENT.value
                log_entry.delivered_at = datetime.datetime.utcnow()
            except Exception as exc:
                logger.warning("Email delivery failed for %s: %s", recipient_user.email, exc)
                log_entry.status = DeliveryStatus.FAILED.value
                log_entry.error_message = str(exc)
            db.add(log_entry)
        else:
            db.add(
                NotificationDeliveryLog(
                    notification_id=notification_id,
                    channel=DeliveryChannel.EMAIL.value,
                    recipient_address=recipient_user.email,
                    provider="smtp-unconfigured",
                    status=DeliveryStatus.SKIPPED_UNCONFIGURED.value,
                    last_attempt_at=now,
                    created_at=now,
                )
            )

    # 3. Optional SMS
    if send_sms and recipient_user and recipient_user.phone:
        provider = (settings.SMS_PROVIDER or "").strip().lower()
        if provider:
            sms_entry = NotificationDeliveryLog(
                notification_id=notification_id,
                channel=DeliveryChannel.SMS.value,
                recipient_address=recipient_user.phone,
                provider=provider,
                status=DeliveryStatus.PENDING.value,
                last_attempt_at=now,
                created_at=now,
            )
            try:
                _send_sms(recipient_user.phone, f"{title}: {message}")
                sms_entry.status = DeliveryStatus.SENT.value
                sms_entry.delivered_at = datetime.datetime.utcnow()
            except Exception as exc:
                logger.warning("SMS delivery failed for %s: %s", recipient_user.phone, exc)
                sms_entry.status = DeliveryStatus.FAILED.value
                sms_entry.error_message = str(exc)
            db.add(sms_entry)
        else:
            db.add(
                NotificationDeliveryLog(
                    notification_id=notification_id,
                    channel=DeliveryChannel.SMS.value,
                    recipient_address=recipient_user.phone,
                    provider="sms-unconfigured",
                    status=DeliveryStatus.SKIPPED_UNCONFIGURED.value,
                    last_attempt_at=now,
                    created_at=now,
                )
            )

    db.commit()


def retry_delivery_log(db: Session, log_row: NotificationDeliveryLog, subject: str, body: str) -> NotificationDeliveryLog:
    """Retry a failed EMAIL or SMS delivery log row."""
    now = datetime.datetime.utcnow()
    log_row.retry_count = (log_row.retry_count or 0) + 1
    log_row.last_attempt_at = now

    try:
        if log_row.channel == DeliveryChannel.EMAIL.value:
            if not (settings.SMTP_HOST or "").strip():
                raise RuntimeError("SMTP_HOST is not configured")
            _send_smtp_email(log_row.recipient_address or "", subject, body)
        elif log_row.channel == DeliveryChannel.SMS.value:
            if not (settings.SMS_PROVIDER or "").strip():
                raise RuntimeError("SMS_PROVIDER is not configured")
            _send_sms(log_row.recipient_address or "", f"{subject}: {body}")
        log_row.status = DeliveryStatus.SENT.value
        log_row.delivered_at = datetime.datetime.utcnow()
        log_row.error_message = None
    except Exception as exc:
        log_row.status = DeliveryStatus.FAILED.value
        log_row.error_message = str(exc)

    db.commit()
    db.refresh(log_row)
    return log_row
