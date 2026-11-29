"""
Idempotent Background Job & Multi-Tier SLA Escalation Runner (Phase 2).

Designed for BOTH stateless cron invocations (Vercel Cron / GitHub Actions / OS cron)
and synchronous Admin sweeps while remaining retry-safe via `background_job_runs`
and unique constraint `(complaint_id, level)` on `complaint_escalations`.
"""

import datetime
import json
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.complaint import Complaint, ComplaintStatus, ComplaintStatusHistory
from app.models.governance import (
    BackgroundJobRun,
    ComplaintEscalation,
    EscalationRule,
    Officer,
)
from app.models.notification import NotificationCategory, NotificationSeverity
from app.models.user import User, UserRole
from app.services.notification_service import (
    get_category_sla_hours,
    notify_event,
    record_audit_event,
)


def run_escalation_and_sla_sweep(
    db: Session,
    *,
    trigger_source: str = "manual",
    run_key: Optional[str] = None,
    actor_user: Optional[User] = None,
) -> Dict[str, Any]:
    """
    Execute an idempotent SLA deadline check, officer overdue reminder, and
    multi-tier escalation sweep across all active open grievances.
    """
    if run_key:
        existing_run = (
            db.query(BackgroundJobRun)
            .filter(BackgroundJobRun.run_key == run_key, BackgroundJobRun.status == "COMPLETED")
            .first()
        )
        if existing_run:
            try:
                details = json.loads(existing_run.details_json or "{}")
            except Exception:
                details = {}
            return {
                "job_run_id": existing_run.id,
                "idempotent_replay": True,
                "reminders_emitted": details.get("reminders_emitted", 0),
                "escalations_created": details.get("escalations_created", 0),
                "evaluated_complaints": details.get("evaluated_complaints", 0),
            }

    now = datetime.datetime.utcnow()
    job_run = BackgroundJobRun(
        job_name="sla_escalation_sweep",
        run_key=run_key,
        status="RUNNING",
        processed_count=0,
        started_at=now,
    )
    db.add(job_run)
    db.flush()

    try:
        open_statuses = (
            ComplaintStatus.SUBMITTED,
            ComplaintStatus.ACKNOWLEDGED,
            ComplaintStatus.ASSIGNED,
            ComplaintStatus.UNDER_REVIEW,
            ComplaintStatus.IN_PROGRESS,
            ComplaintStatus.AWAITING_CITIZEN_RESPONSE,
        )
        active_complaints = db.query(Complaint).filter(Complaint.status.in_(open_statuses)).all()
        rules: List[EscalationRule] = (
            db.query(EscalationRule)
            .filter(EscalationRule.is_active.is_(True))
            .order_by(EscalationRule.level.asc(), EscalationRule.trigger_after_hours.asc())
            .all()
        )

        day_bucket = now.strftime("%Y-%m-%d")
        reminders_emitted = 0
        escalations_created = 0

        for c in active_complaints:
            sla_policy = get_category_sla_hours(db, c.category, default_hours=48)
            effective_hours = int(sla_policy.sla_hours or 48)
            deadline = c.expected_resolution_date or (
                (c.created_at + datetime.timedelta(hours=effective_hours)) if c.created_at else None
            )
            if not deadline or deadline >= now:
                continue

            hours_overdue = max(1.0, (now - deadline).total_seconds() / 3600.0)

            # 1. Automated daily reminder to responsible officer (idempotent group_key per day)
            if c.assigned_officer and c.assigned_officer.user_id:
                notify_event(
                    db,
                    title=f"SLA Overdue Reminder: {c.complaint_number}",
                    message=(
                        f"{c.complaint_number} ({c.title}) is {int(hours_overdue)}h past SLA deadline. "
                        "Please post an interim update or submit Action Taken Report."
                    ),
                    category=NotificationCategory.DEADLINE_ESCALATION.value,
                    severity=NotificationSeverity.WARNING.value,
                    recipient_id=c.assigned_officer.user_id,
                    recipient_role="ADMIN",
                    related_complaint_id=c.id,
                    related_complaint_number=c.complaint_number,
                    action_url=f"/admin/complaints/{c.id}",
                    action_label="Open case",
                    requires_action=True,
                    group_key=f"auto_officer_reminder:{c.complaint_number}:{day_bucket}",
                )
                reminders_emitted += 1

            # 2. Match applicable EscalationRule tiers (category-specific first, fallback to Default)
            cat_rules = [r for r in rules if r.category.lower() == (c.category or "").lower()]
            applicable_rules = cat_rules if cat_rules else [r for r in rules if r.category.lower() == "default"]

            for rule in applicable_rules:
                if hours_overdue < rule.trigger_after_hours:
                    continue

                # Idempotency check: never create duplicate escalation for same (complaint_id, level)
                already = (
                    db.query(ComplaintEscalation)
                    .filter(
                        ComplaintEscalation.complaint_id == c.id,
                        ComplaintEscalation.level == rule.level,
                    )
                    .first()
                )
                if already:
                    continue

                target_officer = None
                if rule.target_officer_id:
                    target_officer = db.query(Officer).filter(
                        Officer.id == rule.target_officer_id, Officer.is_active.is_(True)
                    ).first()
                elif c.department_id:
                    target_officer = (
                        db.query(Officer)
                        .filter(
                            Officer.department_id == c.department_id,
                            Officer.is_nodal_officer.is_(True),
                            Officer.is_active.is_(True),
                        )
                        .first()
                    )

                reason_text = (
                    f"Auto-escalated (Level {rule.level} — '{rule.name}'): "
                    f"exceeded SLA deadline by {int(hours_overdue)}h (threshold: {rule.trigger_after_hours}h)."
                )
                esc = ComplaintEscalation(
                    complaint_id=c.id,
                    rule_id=rule.id,
                    level=rule.level,
                    escalated_from_id=c.assigned_officer_id,
                    escalated_to_id=target_officer.id if target_officer else None,
                    reason=reason_text,
                    is_auto=True,
                    created_at=now,
                )
                db.add(esc)
                db.add(
                    ComplaintStatusHistory(
                        complaint_id=c.id,
                        old_status=c.status.value if hasattr(c.status, "value") else str(c.status),
                        new_status=c.status.value if hasattr(c.status, "value") else str(c.status),
                        changed_by=f"SLA Scheduler ({trigger_source})",
                        remarks=reason_text,
                    )
                )
                db.flush()
                escalations_created += 1

                notify_event(
                    db,
                    title=f"Level {rule.level} Escalation: {c.complaint_number}",
                    message=reason_text,
                    category=NotificationCategory.DEADLINE_ESCALATION.value,
                    severity=NotificationSeverity.CRITICAL.value,
                    recipient_id=(target_officer.user_id if target_officer and target_officer.user_id else None),
                    recipient_role="ADMIN",
                    related_complaint_id=c.id,
                    related_complaint_number=c.complaint_number,
                    action_url=f"/admin/complaints/{c.id}",
                    action_label="Review escalation",
                    requires_action=True,
                    group_key=f"escalation_lvl:{c.complaint_number}:{rule.level}",
                )
                if rule.notify_citizen and c.user_id:
                    notify_event(
                        db,
                        title=f"Complaint {c.complaint_number} escalated (Level {rule.level})",
                        message="Your pending grievance has been escalated automatically to supervisory officials for priority action.",
                        category=NotificationCategory.COMPLAINT.value,
                        severity=NotificationSeverity.INFO.value,
                        recipient_id=c.user_id,
                        recipient_role="CITIZEN",
                        related_complaint_id=c.id,
                        related_complaint_number=c.complaint_number,
                        action_url=f"/citizen/complaints/{c.id}",
                        action_label="Track grievance",
                    )

                record_audit_event(
                    db,
                    event_type="SYSTEM",
                    action="COMPLAINT_AUTO_ESCALATED",
                    entity_type="complaint_escalation",
                    entity_id=str(esc.id),
                    actor=actor_user,
                    new_value=f"Level {rule.level}",
                    description=reason_text,
                )

        summary = {
            "evaluated_complaints": len(active_complaints),
            "reminders_emitted": reminders_emitted,
            "escalations_created": escalations_created,
            "trigger_source": trigger_source,
        }
        job_run.status = "COMPLETED"
        job_run.processed_count = escalations_created + reminders_emitted
        job_run.details_json = json.dumps(summary)
        job_run.completed_at = datetime.datetime.utcnow()
        db.commit()

        return {
            "job_run_id": job_run.id,
            "idempotent_replay": False,
            **summary,
        }
    except Exception as exc:
        job_run.status = "FAILED"
        job_run.error_message = str(exc)
        job_run.completed_at = datetime.datetime.utcnow()
        db.commit()
        raise
