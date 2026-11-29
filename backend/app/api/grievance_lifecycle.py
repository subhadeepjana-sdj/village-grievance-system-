"""
CPGRAMS-Inspired Advanced Grievance Lifecycle REST API (Features 1–8).

Routes:
  Feature 1 (Reminders):
    POST   /api/complaints/{id}/reminders
    GET    /api/complaints/{id}/reminders
    GET    /api/admin/reminders
    PATCH  /api/admin/reminders/{reminder_id}/acknowledge

  Feature 2 (Clarifications):
    POST   /api/admin/complaints/{id}/clarifications
    GET    /api/complaints/{id}/clarifications
    POST   /api/complaints/{id}/clarifications/{clarification_id}/respond

  Feature 3 (Grievance Feedback & Rating — separate from AI Feedback):
    POST   /api/complaints/{id}/feedback
    GET    /api/complaints/{id}/feedback
    GET    /api/feedback/my-grievances
    GET    /api/admin/complaint-feedback
    GET    /api/admin/complaint-feedback/stats
    PATCH  /api/admin/complaint-feedback/{feedback_id}/review

  Features 4 & 5 (Appeals & Appeal Tracking):
    POST   /api/complaints/{id}/appeals
    GET    /api/appeals/my
    GET    /api/appeals/{appeal_id}
    POST   /api/appeals/{appeal_id}/respond
    GET    /api/admin/appeals
    GET    /api/admin/appeals/{appeal_id}
    PATCH  /api/admin/appeals/{appeal_id}/assign
    PATCH  /api/admin/appeals/{appeal_id}/status

  Feature 6 (Resolution Reports / ATR):
    POST   /api/admin/complaints/{id}/resolution-report
    GET    /api/complaints/{id}/resolution-report
    GET    /api/complaints/{id}/resolution-reports

  Feature 7 (Interim Updates, Transfers & Configurable SLA Policies):
    POST   /api/admin/complaints/{id}/interim-updates
    GET    /api/complaints/{id}/interim-updates
    POST   /api/admin/complaints/{id}/transfer
    GET    /api/admin/sla-policies
    PUT    /api/admin/sla-policies

  Feature 8 (User Notifications Inbox & Delivery Logs):
    GET    /api/notifications
    GET    /api/notifications/unread-count
    PATCH  /api/notifications/{notif_id}/read
    PATCH  /api/notifications/mark-all-read
    GET    /api/admin/notifications/delivery-logs
    POST   /api/admin/notifications/delivery-logs/{log_id}/retry
"""

import datetime
import random
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user
from app.api.complaints import _build_complaint_out, _mirror_complaint_to_mongo
from app.database.mongodb import mongodb_service
from app.database.session import get_db
from app.models.complaint import Complaint, ComplaintStatus, ComplaintStatusHistory
from app.models.department import Department
from app.models.grievance_lifecycle import (
    Appeal,
    AppealStatus,
    AppealStatusHistory,
    ClarificationResponse,
    ComplaintClarification,
    ComplaintFeedback,
    ComplaintReminder,
    InterimUpdate,
    NotificationDeliveryLog,
    ResolutionReport,
    SLAPolicy,
)
from app.models.notification import Notification, NotificationCategory, NotificationSeverity
from app.models.governance import AppealReview, AppellateAuthority, ComplaintTransfer, Officer, OfficerAssignment
from app.models.user import User, UserRole
from app.schemas.complaint import ComplaintOut
from app.schemas.grievance_lifecycle import (
    AppealAssignRequest,
    AppealOut,
    AppealStatusHistoryOut,
    AppealStatusUpdateRequest,
    ClarificationCreate,
    ClarificationOut,
    ClarificationResponseOut,
    ComplaintFeedbackCreate,
    ComplaintFeedbackOut,
    ComplaintFeedbackReviewUpdate,
    ComplaintFeedbackStatsOut,
    ComplaintTransferRequest,
    DeliveryLogOut,
    DepartmentSatisfactionStat,
    InterimUpdateCreate,
    InterimUpdateOut,
    ReminderAckRequest,
    ReminderCreate,
    ReminderOut,
    ResolutionReportOut,
    SLAPolicyOut,
    SLAPolicyUpdate,
)
from app.schemas.notification import NotificationOut, UnreadCountOut
from app.services.delivery_service import retry_delivery_log
from app.services.notification_service import (
    compute_unread_summary,
    get_category_sla_hours,
    list_user_notifications,
    notify_event,
    record_audit_event,
)
from app.utils.file_upload import save_uploaded_file

router = APIRouter(tags=["Grievance Lifecycle Workflows"])

STAFF_ROLES = (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.DEPARTMENT_OFFICIAL)
APPEAL_REVIEW_ROLES = (UserRole.ADMIN, UserRole.APPELLATE_OFFICER)


# ------------------------------------------------------------------ #
#  Helpers                                                            #
# ------------------------------------------------------------------ #

def _find_complaint(db: Session, complaint_id: str) -> Complaint:
    c = None
    if str(complaint_id).isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(str(complaint_id))).first()
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    return c


def _ensure_complaint_access(c: Complaint, user: User) -> None:
    if user.role == UserRole.CITIZEN and c.user_id != user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to this complaint.")
    if user.role == UserRole.DEPARTMENT_OFFICIAL and user.department_id and c.department_id and c.department_id != user.department_id:
        raise HTTPException(status_code=403, detail="Complaint belongs to a different department.")


def _require_staff_or_official(user: User, complaint: Optional[Complaint] = None) -> None:
    if user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Department Official, Panchayat Staff, or Admin role required.")
    if complaint and user.role == UserRole.DEPARTMENT_OFFICIAL and user.department_id and complaint.department_id != user.department_id:
        raise HTTPException(status_code=403, detail="Complaint is not assigned to your department.")


def _require_admin_or_appellate(user: User, db: Optional[Session] = None) -> None:
    if user.role in APPEAL_REVIEW_ROLES or user.role == UserRole.PANCHAYAT_STAFF:
        return
    if db is not None:
        off = db.query(Officer).filter(Officer.user_id == user.id, Officer.is_active.is_(True)).first()
        if off and db.query(AppellateAuthority).filter(
            AppellateAuthority.officer_id == off.id, AppellateAuthority.is_active.is_(True)
        ).first():
            return
    raise HTTPException(status_code=403, detail="Appellate Officer or Admin role required.")


def _get_appeal_conflict_user_ids(db: Session, complaint_id: int) -> set:
    """Collect user IDs of original complaint handlers or Resolution Report authors to prevent self-appeal review."""
    conflict_ids = set()
    c = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if c and c.assigned_officer and c.assigned_officer.user_id:
        conflict_ids.add(c.assigned_officer.user_id)
    for rep in db.query(ResolutionReport).filter(ResolutionReport.complaint_id == complaint_id).all():
        if rep.submitted_by_id:
            conflict_ids.add(rep.submitted_by_id)
    for asn in (
        db.query(OfficerAssignment)
        .options(joinedload(OfficerAssignment.officer))
        .filter(OfficerAssignment.complaint_id == complaint_id)
        .all()
    ):
        if asn.officer and asn.officer.user_id:
            conflict_ids.add(asn.officer.user_id)
    return conflict_ids


def _get_designated_appellate_officer(db: Session, user: User) -> Optional[Officer]:
    off = db.query(Officer).filter(Officer.user_id == user.id, Officer.is_active.is_(True)).first()
    if user.role in (UserRole.ADMIN, UserRole.APPELLATE_OFFICER):
        return off
    if off:
        auth = (
            db.query(AppellateAuthority)
            .filter(AppellateAuthority.officer_id == off.id, AppellateAuthority.is_active.is_(True))
            .first()
        )
        if auth:
            return off
    return None


def _sync_complaint_snapshot(complaint: Complaint) -> None:
    out = _build_complaint_out(complaint)
    citizen_email = complaint.citizen.email if complaint.citizen else None
    _mirror_complaint_to_mongo(out, citizen_email=citizen_email)


def _format_reminder(r: ComplaintReminder) -> ReminderOut:
    c = r.complaint
    return ReminderOut(
        id=r.id,
        complaint_id=r.complaint_id,
        complaint_number=c.complaint_number if c else None,
        citizen_id=r.citizen_id,
        citizen_name=r.citizen.name if r.citizen else None,
        department_name=(c.department.name if c and c.department else "Unassigned"),
        officer_name=(r.acknowledged_by.name if r.acknowledged_by else None),
        message=r.message,
        reminder_number=r.reminder_number,
        status=r.status,
        acknowledged_by_id=r.acknowledged_by_id,
        acknowledged_at=r.acknowledged_at,
        acknowledgement_note=r.acknowledgement_note,
        created_at=r.created_at,
    )


def _format_clarification(cl: ComplaintClarification) -> ClarificationOut:
    return ClarificationOut(
        id=cl.id,
        complaint_id=cl.complaint_id,
        complaint_number=cl.complaint.complaint_number if cl.complaint else None,
        requested_by_id=cl.requested_by_id,
        requested_by_name=cl.requested_by.name if cl.requested_by else "Department Official",
        message=cl.message,
        requested_documents_note=cl.requested_documents_note,
        requires_document=cl.requires_document,
        due_date=cl.due_date,
        status=cl.status,
        created_at=cl.created_at,
        resolved_at=cl.resolved_at,
        responses=[
            ClarificationResponseOut(
                id=resp.id,
                clarification_id=resp.clarification_id,
                citizen_id=resp.citizen_id,
                citizen_name=resp.citizen.name if resp.citizen else "Citizen",
                response_text=resp.response_text,
                attachment_path=resp.attachment_path,
                attachment_name=resp.attachment_name,
                created_at=resp.created_at,
            )
            for resp in cl.responses
        ],
    )


def _format_report(rep: ResolutionReport) -> ResolutionReportOut:
    return ResolutionReportOut(
        id=rep.id,
        complaint_id=rep.complaint_id,
        complaint_number=rep.complaint.complaint_number if rep.complaint else None,
        department_id=rep.department_id,
        department_name=rep.department.name if rep.department else "Unassigned",
        submitted_by_id=rep.submitted_by_id,
        officer_name=rep.officer_name,
        officer_designation=rep.officer_designation,
        investigation_details=rep.investigation_details,
        action_taken_report=rep.action_taken_report,
        actions_performed=rep.actions_performed,
        resolution_explanation=rep.resolution_explanation,
        supporting_doc_path=rep.supporting_doc_path,
        supporting_doc_name=rep.supporting_doc_name,
        resolution_date=rep.resolution_date,
        is_exception_waiver=rep.is_exception_waiver,
        exception_reason=rep.exception_reason,
        created_at=rep.created_at,
    )


def _format_appeal(ap: Appeal) -> AppealOut:
    c = ap.complaint
    return AppealOut(
        id=ap.id,
        appeal_number=ap.appeal_number,
        complaint_id=ap.complaint_id,
        complaint_number=c.complaint_number if c else None,
        complaint_title=c.title if c else None,
        complaint_status=(c.status.value if c and hasattr(c.status, "value") else (str(c.status) if c else None)),
        citizen_id=ap.citizen_id,
        citizen_name=ap.citizen.name if ap.citizen else "Citizen",
        resolution_report_id=ap.resolution_report_id,
        department_id=ap.department_id,
        department_name=ap.department.name if ap.department else (c.department.name if c and c.department else "Unassigned"),
        assigned_officer_id=ap.assigned_officer_id,
        assigned_officer_name=ap.assigned_officer.name if ap.assigned_officer else None,
        reason=ap.reason,
        supporting_doc_path=ap.supporting_doc_path,
        supporting_doc_name=ap.supporting_doc_name,
        status=ap.status,
        additional_info_request=ap.additional_info_request,
        decision_reason=ap.decision_reason,
        decided_by_id=ap.decided_by_id,
        decided_at=ap.decided_at,
        created_at=ap.created_at,
        updated_at=ap.updated_at,
        history=[
            AppealStatusHistoryOut(
                id=h.id,
                appeal_id=h.appeal_id,
                old_status=h.old_status,
                new_status=h.new_status,
                changed_by_name=h.changed_by_name,
                remarks=h.remarks,
                created_at=h.created_at,
            )
            for h in sorted(ap.history, key=lambda x: x.created_at)
        ],
        resolution_report=_format_report(ap.resolution_report) if ap.resolution_report else None,
    )


# ------------------------------------------------------------------ #
#  FEATURE 1: SEND REMINDER                                           #
# ------------------------------------------------------------------ #

@router.post("/complaints/{complaint_id}/reminders", response_model=ReminderOut, status_code=201)
def send_complaint_reminder(
    complaint_id: str,
    payload: Optional[ReminderCreate] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role != UserRole.CITIZEN or c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the complainant citizen can send a reminder.")

    cur_status = c.status.value if hasattr(c.status, "value") else str(c.status)
    if cur_status in ("RESOLVED", "CLOSED", "REJECTED"):
        raise HTTPException(status_code=400, detail=f"Cannot send reminder for a {cur_status.lower()} complaint.")

    policy = get_category_sla_hours(db, c.category)
    existing = (
        db.query(ComplaintReminder)
        .filter(ComplaintReminder.complaint_id == c.id)
        .order_by(ComplaintReminder.created_at.desc())
        .all()
    )
    if len(existing) >= (policy.max_reminders or 5):
        raise HTTPException(status_code=429, detail=f"Maximum reminder limit ({policy.max_reminders}) reached for this grievance.")

    if existing:
        last = existing[0]
        cooldown_hours = policy.reminder_cooldown_hours or 12
        elapsed = datetime.datetime.utcnow() - last.created_at
        if elapsed < datetime.timedelta(hours=cooldown_hours):
            remaining_min = max(1, int((datetime.timedelta(hours=cooldown_hours) - elapsed).total_seconds() // 60))
            raise HTTPException(
                status_code=429,
                detail=f"Reminder cooldown active. Please wait {remaining_min} minute(s) before sending another reminder.",
            )

    reminder = ComplaintReminder(
        complaint_id=c.id,
        citizen_id=current_user.id,
        message=(payload.message.strip() if payload and payload.message else "Citizen requested a status reminder on pending grievance."),
        reminder_number=len(existing) + 1,
        status="SENT",
    )
    db.add(reminder)
    db.commit()
    db.refresh(reminder)

    dept_name = c.department.name if c.department else "Unassigned"
    notify_event(
        db,
        title=f"Citizen reminder #{reminder.reminder_number} submitted",
        message=f"{c.complaint_number} ({dept_name}) reminded by {current_user.name}: {reminder.message}",
        category=NotificationCategory.DEADLINE_ESCALATION.value,
        severity=NotificationSeverity.WARNING.value,
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/track?id={c.complaint_number}",
        action_label="Acknowledge reminder",
        requires_action=True,
        group_key=f"reminder:{c.complaint_number}",
        allow_grouping=False,
    )
    if c.assigned_officer and c.assigned_officer.user_id:
        notify_event(
            db,
            title=f"Action Reminder #{reminder.reminder_number} on Assigned Complaint",
            message=f"{c.complaint_number}: {current_user.name} sent a reminder: {reminder.message}",
            category=NotificationCategory.DEADLINE_ESCALATION.value,
            severity=NotificationSeverity.WARNING.value,
            recipient_id=c.assigned_officer.user_id,
            recipient_role="DEPARTMENT_OFFICIAL",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/track?id={c.complaint_number}",
            action_label="Review & acknowledge",
            requires_action=True,
        )
    notify_event(
        db,
        title=f"Reminder sent for {c.complaint_number}",
        message=f"Reminder #{reminder.reminder_number} delivered to {dept_name}.",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=current_user.id,
        recipient_role="CITIZEN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/citizen/complaints/{c.complaint_number}",
        action_label="View complaint",
    )
    record_audit_event(
        db,
        event_type="USER_ACTION",
        action="REMINDER_SENT",
        entity_type="complaint_reminder",
        entity_id=str(reminder.id),
        actor=current_user,
        description=f"Citizen sent reminder #{reminder.reminder_number} for {c.complaint_number}",
    )
    return _format_reminder(reminder)


@router.get("/complaints/{complaint_id}/reminders", response_model=List[ReminderOut])
def list_complaint_reminders(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _ensure_complaint_access(c, current_user)
    rows = (
        db.query(ComplaintReminder)
        .filter(ComplaintReminder.complaint_id == c.id)
        .order_by(ComplaintReminder.created_at.desc())
        .all()
    )
    return [_format_reminder(r) for r in rows]


@router.get("/admin/reminders", response_model=List[ReminderOut])
def list_admin_reminders(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_staff_or_official(current_user)
    q = db.query(ComplaintReminder).join(Complaint)
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL and current_user.department_id:
        q = q.filter(Complaint.department_id == current_user.department_id)
    if status:
        q = q.filter(ComplaintReminder.status == status.upper())
    rows = q.order_by(ComplaintReminder.created_at.desc()).all()
    return [_format_reminder(r) for r in rows]


@router.patch("/admin/reminders/{reminder_id}/acknowledge", response_model=ReminderOut)
def acknowledge_reminder(
    reminder_id: int,
    payload: Optional[ReminderAckRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    r = db.query(ComplaintReminder).filter(ComplaintReminder.id == reminder_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    _require_staff_or_official(current_user, r.complaint)

    r.status = "ACKNOWLEDGED"
    r.acknowledged_by_id = current_user.id
    r.acknowledged_at = datetime.datetime.utcnow()
    r.acknowledgement_note = payload.acknowledgement_note if payload and payload.acknowledgement_note else f"Acknowledged by {current_user.name}"
    db.commit()
    db.refresh(r)

    c = r.complaint
    notify_event(
        db,
        title=f"Reminder acknowledged for {c.complaint_number}",
        message=f"{current_user.name} acknowledged reminder #{r.reminder_number}: {r.acknowledgement_note}",
        category=NotificationCategory.DEPARTMENT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=c.user_id,
        recipient_role="CITIZEN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/citizen/complaints/{c.complaint_number}",
        action_label="View complaint",
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="REMINDER_ACKNOWLEDGED",
        entity_type="complaint_reminder",
        entity_id=str(r.id),
        actor=current_user,
        description=f"Acknowledged reminder #{r.reminder_number} for {c.complaint_number}",
    )
    return _format_reminder(r)


# ------------------------------------------------------------------ #
#  FEATURE 2: REQUEST FOR CLARIFICATION                               #
# ------------------------------------------------------------------ #

@router.post("/admin/complaints/{complaint_id}/clarifications", response_model=ClarificationOut, status_code=201)
def request_clarification(
    complaint_id: str,
    payload: ClarificationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _require_staff_or_official(current_user, c)

    old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
    cl = ComplaintClarification(
        complaint_id=c.id,
        requested_by_id=current_user.id,
        message=payload.message.strip(),
        requested_documents_note=payload.requested_documents_note,
        requires_document=payload.requires_document,
        due_date=payload.due_date,
        status="OPEN",
    )
    c.status = ComplaintStatus.AWAITING_CITIZEN_RESPONSE
    c.updated_at = datetime.datetime.utcnow()

    db.add(cl)
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=ComplaintStatus.AWAITING_CITIZEN_RESPONSE.value,
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=f"Clarification requested: {payload.message.strip()}",
        )
    )
    db.commit()
    db.refresh(cl)
    db.refresh(c)
    _sync_complaint_snapshot(c)

    notify_event(
        db,
        title=f"Clarification requested for {c.complaint_number}",
        message=f"{current_user.name} requested clarification: {cl.message}",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.WARNING.value,
        recipient_id=c.user_id,
        recipient_role="CITIZEN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/citizen/complaints/{c.complaint_number}",
        action_label="Respond now",
        requires_action=True,
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="CLARIFICATION_REQUESTED",
        entity_type="complaint_clarification",
        entity_id=str(cl.id),
        actor=current_user,
        old_value=old_st,
        new_value=ComplaintStatus.AWAITING_CITIZEN_RESPONSE.value,
        description=f"Requested clarification for {c.complaint_number}",
    )
    return _format_clarification(cl)


@router.get("/complaints/{complaint_id}/clarifications", response_model=List[ClarificationOut])
def list_clarifications(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _ensure_complaint_access(c, current_user)
    rows = (
        db.query(ComplaintClarification)
        .options(joinedload(ComplaintClarification.responses))
        .filter(ComplaintClarification.complaint_id == c.id)
        .order_by(ComplaintClarification.created_at.desc())
        .all()
    )
    return [_format_clarification(r) for r in rows]


@router.post("/complaints/{complaint_id}/clarifications/{clarification_id}/respond", response_model=ClarificationOut)
def respond_to_clarification(
    complaint_id: str,
    clarification_id: int,
    response_text: str = Form(...),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role != UserRole.CITIZEN or c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the complainant citizen can respond to clarification requests.")

    cl = (
        db.query(ComplaintClarification)
        .filter(ComplaintClarification.id == clarification_id, ComplaintClarification.complaint_id == c.id)
        .first()
    )
    if not cl:
        raise HTTPException(status_code=404, detail="Clarification request not found.")
    if not response_text.strip():
        raise HTTPException(status_code=422, detail="Response text cannot be empty.")

    attach_path = None
    attach_name = None
    if file and file.filename:
        _, attach_path = save_uploaded_file(file, subfolder="clarifications", use_mongo_url=True)
        attach_name = file.filename

    resp = ClarificationResponse(
        clarification_id=cl.id,
        citizen_id=current_user.id,
        response_text=response_text.strip(),
        attachment_path=attach_path,
        attachment_name=attach_name,
    )
    cl.status = "RESPONDED"
    cl.resolved_at = datetime.datetime.utcnow()

    old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
    c.status = ComplaintStatus.UNDER_REVIEW
    c.updated_at = datetime.datetime.utcnow()

    db.add(resp)
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=ComplaintStatus.UNDER_REVIEW.value,
            changed_by=current_user.name,
            remarks="Citizen submitted clarification response" + (f" with document '{attach_name}'." if attach_name else "."),
        )
    )
    db.commit()
    db.refresh(cl)
    db.refresh(c)
    _sync_complaint_snapshot(c)

    notify_event(
        db,
        title="Citizen clarification response received",
        message=f"{current_user.name} responded to clarification on {c.complaint_number}. Review required.",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.WARNING.value,
        recipient_id=cl.requested_by_id,
        recipient_role="ADMIN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/track?id={c.complaint_number}",
        action_label="View response",
        requires_action=True,
    )
    if c.assigned_officer and c.assigned_officer.user_id and c.assigned_officer.user_id != cl.requested_by_id:
        notify_event(
            db,
            title="Citizen responded to clarification",
            message=f"{current_user.name} replied on your assigned grievance {c.complaint_number}.",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.WARNING.value,
            recipient_id=c.assigned_officer.user_id,
            recipient_role="DEPARTMENT_OFFICIAL",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/track?id={c.complaint_number}",
            action_label="Review response",
            requires_action=True,
        )
    record_audit_event(
        db,
        event_type="USER_ACTION",
        action="CLARIFICATION_RESPONDED",
        entity_type="clarification_response",
        entity_id=str(resp.id),
        actor=current_user,
        old_value=old_st,
        new_value=ComplaintStatus.UNDER_REVIEW.value,
        description=f"Citizen responded to clarification #{cl.id} for {c.complaint_number}",
    )
    return _format_clarification(cl)


# ------------------------------------------------------------------ #
#  FEATURE 3: GRIEVANCE FEEDBACK & RATING (separate from AI Feedback) #
# ------------------------------------------------------------------ #

@router.post("/complaints/{complaint_id}/feedback", response_model=ComplaintFeedbackOut, status_code=201)
def submit_complaint_feedback(
    complaint_id: str,
    payload: ComplaintFeedbackCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role != UserRole.CITIZEN or c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the complainant citizen can submit grievance feedback.")

    cur_status = c.status.value if hasattr(c.status, "value") else str(c.status)
    if cur_status not in ("RESOLVED", "CLOSED"):
        raise HTTPException(status_code=400, detail="Feedback can only be submitted after complaint resolution.")

    existing = db.query(ComplaintFeedback).filter(ComplaintFeedback.complaint_id == c.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this complaint.")

    flagged = payload.rating <= 2 or not payload.is_issue_resolved
    fb = ComplaintFeedback(
        complaint_id=c.id,
        citizen_id=current_user.id,
        department_id=c.department_id,
        rating=payload.rating,
        comment=payload.comment,
        is_issue_resolved=payload.is_issue_resolved,
        flagged_negative=flagged,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)

    if flagged:
        notify_event(
            db,
            title="Negative grievance satisfaction rating reported",
            message=f"{c.complaint_number} received {payload.rating}/5 rating (resolved={payload.is_issue_resolved}).",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.WARNING.value,
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url="/research",
            action_label="Review feedback",
            requires_action=True,
        )
    record_audit_event(
        db,
        event_type="USER_ACTION",
        action="FEEDBACK_SUBMITTED",
        entity_type="complaint_feedback",
        entity_id=str(fb.id),
        actor=current_user,
        description=f"Submitted {payload.rating}-star grievance feedback for {c.complaint_number}",
    )
    return _format_complaint_feedback(fb)


def _format_complaint_feedback(fb: ComplaintFeedback) -> ComplaintFeedbackOut:
    c = fb.complaint
    return ComplaintFeedbackOut(
        id=fb.id,
        complaint_id=fb.complaint_id,
        complaint_number=c.complaint_number if c else None,
        complaint_title=c.title if c else None,
        citizen_id=fb.citizen_id,
        citizen_name=fb.citizen.name if fb.citizen else "Citizen",
        department_id=fb.department_id,
        department_name=fb.department.name if fb.department else "Unassigned",
        rating=fb.rating,
        comment=fb.comment,
        is_issue_resolved=fb.is_issue_resolved,
        flagged_negative=fb.flagged_negative,
        reviewed_by_id=fb.reviewed_by_id,
        admin_review_note=fb.admin_review_note,
        reviewed_at=fb.reviewed_at,
        created_at=fb.created_at,
    )


@router.get("/complaints/{complaint_id}/feedback", response_model=ComplaintFeedbackOut)
def get_complaint_feedback(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _ensure_complaint_access(c, current_user)
    fb = db.query(ComplaintFeedback).filter(ComplaintFeedback.complaint_id == c.id).first()
    if not fb:
        raise HTTPException(status_code=404, detail="No feedback submitted for this complaint yet.")
    return _format_complaint_feedback(fb)


@router.get("/feedback/my-grievances", response_model=List[ComplaintFeedbackOut])
def get_my_grievance_feedback(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(ComplaintFeedback)
        .filter(ComplaintFeedback.citizen_id == current_user.id)
        .order_by(ComplaintFeedback.created_at.desc())
        .all()
    )
    return [_format_complaint_feedback(r) for r in rows]


@router.get("/admin/complaint-feedback", response_model=List[ComplaintFeedbackOut])
def list_admin_complaint_feedback(
    department_id: Optional[int] = Query(None),
    negative_only: bool = Query(False),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.RESEARCHER, UserRole.DEPARTMENT_OFFICIAL):
        raise HTTPException(status_code=403, detail="Authorized role required.")
    q = db.query(ComplaintFeedback)
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL and current_user.department_id:
        q = q.filter(ComplaintFeedback.department_id == current_user.department_id)
    elif department_id is not None:
        q = q.filter(ComplaintFeedback.department_id == department_id)
    if negative_only:
        q = q.filter(ComplaintFeedback.flagged_negative.is_(True))
    if date_from:
        q = q.filter(ComplaintFeedback.created_at >= datetime.datetime.fromisoformat(date_from.replace("Z", "")))
    if date_to:
        q = q.filter(ComplaintFeedback.created_at <= datetime.datetime.fromisoformat(date_to.replace("Z", "")))
    rows = q.order_by(ComplaintFeedback.created_at.desc()).all()
    return [_format_complaint_feedback(r) for r in rows]


@router.get("/admin/complaint-feedback/stats", response_model=ComplaintFeedbackStatsOut)
def get_complaint_feedback_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.RESEARCHER, UserRole.DEPARTMENT_OFFICIAL):
        raise HTTPException(status_code=403, detail="Authorized role required.")

    rows = db.query(ComplaintFeedback).all()
    total = len(rows)
    if total == 0:
        return ComplaintFeedbackStatsOut(
            total_feedback=0,
            average_rating=0.0,
            resolved_yes_count=0,
            negative_feedback_count=0,
            by_department=[],
        )

    avg_rating = round(sum(r.rating for r in rows) / total, 2)
    resolved_yes = sum(1 for r in rows if r.is_issue_resolved)
    neg_count = sum(1 for r in rows if r.flagged_negative)

    by_dept_map = {}
    for r in rows:
        dname = r.department.name if r.department else "Unassigned"
        key = (r.department_id, dname)
        by_dept_map.setdefault(key, []).append(r)

    dept_stats = []
    for (did, dname), items in by_dept_map.items():
        cnt = len(items)
        dept_stats.append(
            DepartmentSatisfactionStat(
                department_id=did,
                department_name=dname,
                total_ratings=cnt,
                average_rating=round(sum(i.rating for i in items) / cnt, 2),
                resolved_yes_percentage=round((sum(1 for i in items if i.is_issue_resolved) / cnt) * 100.0, 1),
                negative_count=sum(1 for i in items if i.flagged_negative),
            )
        )

    return ComplaintFeedbackStatsOut(
        total_feedback=total,
        average_rating=avg_rating,
        resolved_yes_count=resolved_yes,
        negative_feedback_count=neg_count,
        by_department=dept_stats,
    )


@router.patch("/admin/complaint-feedback/{feedback_id}/review", response_model=ComplaintFeedbackOut)
def review_complaint_feedback(
    feedback_id: int,
    payload: ComplaintFeedbackReviewUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF):
        raise HTTPException(status_code=403, detail="Admin or Panchayat Staff role required.")
    fb = db.query(ComplaintFeedback).filter(ComplaintFeedback.id == feedback_id).first()
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback entry not found.")
    fb.reviewed_by_id = current_user.id
    fb.admin_review_note = payload.admin_review_note.strip()
    fb.reviewed_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(fb)
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="COMPLAINT_FEEDBACK_REVIEWED",
        entity_type="complaint_feedback",
        entity_id=str(fb.id),
        actor=current_user,
        description=f"Reviewed complaint feedback #{fb.id}",
    )
    return _format_complaint_feedback(fb)


# ------------------------------------------------------------------ #
#  FEATURE 6: RESOLUTION REPORT / ACTION TAKEN REPORT                 #
# ------------------------------------------------------------------ #

@router.post("/admin/complaints/{complaint_id}/resolution-report", response_model=ResolutionReportOut, status_code=201)
def submit_resolution_report(
    complaint_id: str,
    officer_name: Optional[str] = Form(None),
    officer_designation: Optional[str] = Form(None),
    investigation_details: str = Form(...),
    action_taken_report: str = Form(...),
    actions_performed: Optional[str] = Form(None),
    resolution_explanation: Optional[str] = Form(None),
    resolution_date: Optional[str] = Form(None),
    resolve_complaint: Optional[bool] = Form(None),
    mark_resolved: Optional[bool] = Form(None),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _require_staff_or_official(current_user, c)

    eff_officer_name = (officer_name or current_user.name or "Department Official").strip()
    eff_designation = (officer_designation or current_user.role.value.replace("_", " ").title()).strip()
    eff_actions = (actions_performed or action_taken_report).strip()
    eff_explanation = (resolution_explanation or action_taken_report).strip()
    should_resolve = mark_resolved if mark_resolved is not None else (resolve_complaint if resolve_complaint is not None else True)

    if not investigation_details.strip() or not action_taken_report.strip():
        raise HTTPException(status_code=422, detail="Investigation details and Action Taken Report are required.")

    doc_path = None
    doc_name = None
    if file and file.filename:
        _, doc_path = save_uploaded_file(file, subfolder="resolution_reports", use_mongo_url=True)
        doc_name = file.filename

    res_dt = datetime.datetime.utcnow()
    if resolution_date:
        try:
            res_dt = datetime.datetime.fromisoformat(resolution_date.replace("Z", ""))
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid resolution_date format.")

    report = ResolutionReport(
        complaint_id=c.id,
        department_id=c.department_id,
        submitted_by_id=current_user.id,
        officer_name=eff_officer_name,
        officer_designation=eff_designation,
        investigation_details=investigation_details.strip(),
        action_taken_report=action_taken_report.strip(),
        actions_performed=eff_actions,
        resolution_explanation=eff_explanation,
        supporting_doc_path=doc_path,
        supporting_doc_name=doc_name,
        resolution_date=res_dt,
    )
    db.add(report)

    if should_resolve:
        old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
        c.status = ComplaintStatus.RESOLVED
        c.updated_at = datetime.datetime.utcnow()
        db.add(
            ComplaintStatusHistory(
                complaint_id=c.id,
                old_status=old_st,
                new_status=ComplaintStatus.RESOLVED.value,
                changed_by=f"{eff_officer_name} ({eff_designation})",
                remarks=f"Resolved with Action Taken Report: {eff_explanation[:220]}",
            )
        )

    db.commit()
    db.refresh(report)
    db.refresh(c)
    _sync_complaint_snapshot(c)

    if should_resolve:
        notify_event(
            db,
            title=f"Complaint {c.complaint_number} resolved",
            message=f"Resolution Report submitted by {report.officer_name} ({report.officer_designation}). Please share your feedback.",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=c.user_id,
            recipient_role="CITIZEN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/citizen/complaints/{c.complaint_number}",
            action_label="View report & rate",
            requires_action=True,
        )
        notify_event(
            db,
            title=f"Feedback requested for {c.complaint_number}",
            message=f"Tell us whether your issue '{c.title}' was satisfactorily resolved.",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=c.user_id,
            recipient_role="CITIZEN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/citizen/complaints/{c.complaint_number}",
            action_label="Submit feedback",
            requires_action=True,
        )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="RESOLUTION_REPORT_SUBMITTED",
        entity_type="resolution_report",
        entity_id=str(report.id),
        actor=current_user,
        new_value="RESOLVED" if should_resolve else None,
        description=f"Submitted ATR #{report.id} for {c.complaint_number}",
    )
    return _format_report(report)


@router.get("/complaints/{complaint_id}/resolution-report", response_model=ResolutionReportOut)
def get_latest_resolution_report(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _ensure_complaint_access(c, current_user)
    rep = (
        db.query(ResolutionReport)
        .filter(ResolutionReport.complaint_id == c.id)
        .order_by(ResolutionReport.created_at.desc())
        .first()
    )
    if not rep:
        raise HTTPException(status_code=404, detail="No resolution report has been filed for this complaint yet.")
    return _format_report(rep)


@router.get("/complaints/{complaint_id}/resolution-reports", response_model=List[ResolutionReportOut])
def list_complaint_resolution_reports(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _ensure_complaint_access(c, current_user)
    rows = (
        db.query(ResolutionReport)
        .filter(ResolutionReport.complaint_id == c.id)
        .order_by(ResolutionReport.created_at.desc())
        .all()
    )
    return [_format_report(r) for r in rows]


# ------------------------------------------------------------------ #
#  FEATURES 4 & 5: APPEAL SYSTEM & APPEAL TRACKING                    #
# ------------------------------------------------------------------ #

def _generate_appeal_number() -> str:
    year = datetime.datetime.now().year
    return f"APL-{year}-{random.randint(100000, 999999)}"


@router.post("/complaints/{complaint_id}/appeals", response_model=AppealOut, status_code=201)
def file_appeal(
    complaint_id: str,
    reason: str = Form(...),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role != UserRole.CITIZEN or c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the complainant citizen can file an appeal.")

    cur_status = c.status.value if hasattr(c.status, "value") else str(c.status)
    if cur_status not in ("RESOLVED", "CLOSED", "REJECTED"):
        raise HTTPException(status_code=400, detail="Appeals can only be filed for resolved, closed, or rejected complaints.")
    if not reason.strip() or len(reason.strip()) < 10:
        raise HTTPException(status_code=422, detail="Please explain why you disagree with the resolution (min 10 characters).")

    doc_path = None
    doc_name = None
    if file and file.filename:
        _, doc_path = save_uploaded_file(file, subfolder="appeals", use_mongo_url=True)
        doc_name = file.filename

    latest_report = (
        db.query(ResolutionReport)
        .filter(ResolutionReport.complaint_id == c.id)
        .order_by(ResolutionReport.created_at.desc())
        .first()
    )

    appeal_num = _generate_appeal_number()
    appeal = Appeal(
        appeal_number=appeal_num,
        complaint_id=c.id,
        citizen_id=current_user.id,
        resolution_report_id=latest_report.id if latest_report else None,
        department_id=c.department_id,
        reason=reason.strip(),
        supporting_doc_path=doc_path,
        supporting_doc_name=doc_name,
        status=AppealStatus.SUBMITTED.value,
    )
    db.add(appeal)
    db.commit()
    db.refresh(appeal)

    db.add(
        AppealStatusHistory(
            appeal_id=appeal.id,
            old_status=None,
            new_status=AppealStatus.SUBMITTED.value,
            changed_by_id=current_user.id,
            changed_by_name=current_user.name,
            remarks=f"Appeal filed against {c.complaint_number}: {reason.strip()[:200]}",
        )
    )
    db.commit()
    db.refresh(appeal)

    notify_event(
        db,
        title=f"New Appeal Submitted — {appeal.appeal_number}",
        message=f"{current_user.name} filed an appeal for {c.complaint_number} ({c.title}).",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.WARNING.value,
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url="/admin/appeals",
        action_label="Review appeal",
        requires_action=True,
    )
    notify_event(
        db,
        title=f"Appeal {appeal.appeal_number} submitted",
        message=f"Your appeal regarding {c.complaint_number} has been logged for appellate review.",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=current_user.id,
        recipient_role="CITIZEN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url="/citizen/appeals",
        action_label="Track appeal",
    )

    # Directly alert an eligible non-conflicted Appellate Authority for this department (or Apex authority)
    conflict_ids = _get_appeal_conflict_user_ids(db, c.id)
    appellate_candidates = (
        db.query(AppellateAuthority)
        .options(joinedload(AppellateAuthority.officer))
        .filter(AppellateAuthority.is_active.is_(True))
        .order_by(AppellateAuthority.authority_level.asc())
        .all()
    )
    notified_appellate = False
    for auth in appellate_candidates:
        if auth.department_id is not None and auth.department_id != c.department_id:
            continue
        off = auth.officer
        if off and off.is_active and off.user_id and off.user_id not in conflict_ids:
            notify_event(
                db,
                title=f"Appellate Case {appeal.appeal_number} Ready for Review",
                message=f"Conflict-checked appeal against {c.complaint_number} assigned for L{auth.authority_level} appellate scrutiny.",
                category=NotificationCategory.COMPLAINT.value,
                severity=NotificationSeverity.WARNING.value,
                recipient_id=off.user_id,
                recipient_role="APPELLATE_OFFICER",
                related_complaint_id=c.id,
                related_complaint_number=c.complaint_number,
                action_url="/admin/appeals",
                action_label="Open Appeals Desk",
                requires_action=True,
            )
            notified_appellate = True
            break
    if not notified_appellate:
        for auth in appellate_candidates:
            off = auth.officer
            if off and off.is_active and off.user_id and off.user_id not in conflict_ids:
                notify_event(
                    db,
                    title=f"Appellate Case {appeal.appeal_number} Ready for Review",
                    message=f"Conflict-checked appeal against {c.complaint_number} requires appellate scrutiny.",
                    category=NotificationCategory.COMPLAINT.value,
                    severity=NotificationSeverity.WARNING.value,
                    recipient_id=off.user_id,
                    recipient_role="APPELLATE_OFFICER",
                    related_complaint_id=c.id,
                    related_complaint_number=c.complaint_number,
                    action_url="/admin/appeals",
                    action_label="Open Appeals Desk",
                    requires_action=True,
                )
                break
    record_audit_event(
        db,
        event_type="USER_ACTION",
        action="APPEAL_SUBMITTED",
        entity_type="appeal",
        entity_id=appeal.appeal_number,
        actor=current_user,
        new_value=AppealStatus.SUBMITTED.value,
        description=f"Appeal {appeal.appeal_number} filed for {c.complaint_number}",
    )
    return _format_appeal(appeal)


@router.get("/appeals/my", response_model=List[AppealOut])
def list_my_appeals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(Appeal)
        .options(joinedload(Appeal.history), joinedload(Appeal.resolution_report))
        .filter(Appeal.citizen_id == current_user.id)
        .order_by(Appeal.created_at.desc())
        .all()
    )
    return [_format_appeal(a) for a in rows]


def _find_appeal(db: Session, appeal_id: str) -> Appeal:
    q = db.query(Appeal).options(joinedload(Appeal.history), joinedload(Appeal.resolution_report))
    a = q.filter(Appeal.id == int(appeal_id)).first() if str(appeal_id).isdigit() else None
    if not a:
        a = q.filter(Appeal.appeal_number.ilike(str(appeal_id))).first()
    if not a:
        raise HTTPException(status_code=404, detail="Appeal not found.")
    return a


@router.get("/appeals/{appeal_id}", response_model=AppealOut)
def get_appeal_detail(
    appeal_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    a = _find_appeal(db, appeal_id)
    if current_user.role == UserRole.CITIZEN and a.citizen_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to this appeal.")
    return _format_appeal(a)


@router.post("/appeals/{appeal_id}/respond", response_model=AppealOut)
def citizen_respond_to_appeal_info_request(
    appeal_id: str,
    response_text: str = Form(...),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    a = _find_appeal(db, appeal_id)
    if current_user.role != UserRole.CITIZEN or a.citizen_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the appealing citizen can respond.")
    if not response_text.strip():
        raise HTTPException(status_code=422, detail="Response text is required.")

    if file and file.filename:
        _, doc_path = save_uploaded_file(file, subfolder="appeals", use_mongo_url=True)
        a.supporting_doc_path = doc_path
        a.supporting_doc_name = file.filename

    old_st = a.status
    a.status = AppealStatus.UNDER_REVIEW.value
    a.updated_at = datetime.datetime.utcnow()
    db.add(
        AppealStatusHistory(
            appeal_id=a.id,
            old_status=old_st,
            new_status=AppealStatus.UNDER_REVIEW.value,
            changed_by_id=current_user.id,
            changed_by_name=current_user.name,
            remarks=f"Citizen submitted additional appeal information: {response_text.strip()}",
        )
    )
    db.commit()
    db.refresh(a)

    notify_event(
        db,
        title=f"Citizen updated Appeal {a.appeal_number}",
        message=f"{current_user.name} provided requested additional appeal details.",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=a.assigned_officer_id,
        recipient_role="ADMIN",
        related_complaint_id=a.complaint_id,
        related_complaint_number=a.complaint.complaint_number if a.complaint else None,
        action_url="/admin/appeals",
        action_label="Review appeal",
        requires_action=True,
    )
    return _format_appeal(a)


@router.get("/admin/appeals/officers")
def list_eligible_appellate_officers(
    complaint_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_appellate(current_user, db)
    conflict_ids = _get_appeal_conflict_user_ids(db, complaint_id) if complaint_id else set()

    results = []
    seen_user_ids = set()

    # 1. Designated active Appellate Authorities first
    auths = (
        db.query(AppellateAuthority)
        .options(joinedload(AppellateAuthority.officer))
        .filter(AppellateAuthority.is_active.is_(True))
        .order_by(AppellateAuthority.authority_level.asc())
        .all()
    )
    for auth in auths:
        off = auth.officer
        if not off or not off.is_active or not off.user_id:
            continue
        if off.user_id in seen_user_ids:
            continue
        seen_user_ids.add(off.user_id)
        results.append(
            {
                "id": off.user_id,
                "officer_id": off.id,
                "name": off.name,
                "email": off.email,
                "role": f"L{auth.authority_level} Appellate Authority",
                "has_conflict": off.user_id in conflict_ids,
            }
        )

    # 2. Appellate / Admin users not yet listed
    for u in db.query(User).filter(User.role.in_([UserRole.APPELLATE_OFFICER, UserRole.ADMIN])).all():
        if u.id in seen_user_ids:
            continue
        seen_user_ids.add(u.id)
        results.append(
            {
                "id": u.id,
                "officer_id": None,
                "name": u.name,
                "email": u.email,
                "role": u.role.value,
                "has_conflict": u.id in conflict_ids,
            }
        )
    return results


@router.get("/admin/appeals", response_model=List[AppealOut])
def list_admin_appeals(
    status: Optional[str] = Query(None),
    department_id: Optional[int] = Query(None),
    assigned_officer_id: Optional[int] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_appellate(current_user, db)
    q = db.query(Appeal).options(joinedload(Appeal.history), joinedload(Appeal.resolution_report))

    if current_user.role == UserRole.APPELLATE_OFFICER:
        # Appellate officers see appeals assigned to them OR unassigned intake queue
        q = q.filter((Appeal.assigned_officer_id == current_user.id) | (Appeal.assigned_officer_id.is_(None)))

    if status and status.upper() != "ALL":
        q = q.filter(Appeal.status == status.upper())
    if department_id is not None:
        q = q.filter(Appeal.department_id == department_id)
    if assigned_officer_id is not None:
        q = q.filter(Appeal.assigned_officer_id == assigned_officer_id)
    if date_from:
        q = q.filter(Appeal.created_at >= datetime.datetime.fromisoformat(date_from.replace("Z", "")))
    if date_to:
        q = q.filter(Appeal.created_at <= datetime.datetime.fromisoformat(date_to.replace("Z", "")))

    rows = q.order_by(Appeal.created_at.desc()).all()
    if search:
        s = search.lower().strip()
        rows = [
            a
            for a in rows
            if s in a.appeal_number.lower()
            or s in (a.reason or "").lower()
            or (a.complaint and s in a.complaint.complaint_number.lower())
        ]
    return [_format_appeal(a) for a in rows]


@router.get("/admin/appeals/{appeal_id}", response_model=AppealOut)
def get_admin_appeal_detail(
    appeal_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_appellate(current_user, db)
    return _format_appeal(_find_appeal(db, appeal_id))


@router.patch("/admin/appeals/{appeal_id}/assign", response_model=AppealOut)
def assign_appeal_officer(
    appeal_id: str,
    payload: AppealAssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF):
        raise HTTPException(status_code=403, detail="Only Admin or Staff can assign appellate officers.")
    a = _find_appeal(db, appeal_id)
    officer = db.query(User).filter(User.id == payload.assigned_officer_id).first()
    if not officer:
        raise HTTPException(status_code=404, detail="Assigned appellate officer user not found.")

    linked_off = _get_designated_appellate_officer(db, officer)
    if officer.role not in (UserRole.APPELLATE_OFFICER, UserRole.ADMIN) and linked_off is None:
        raise HTTPException(status_code=400, detail="Assigned user must be an Appellate Officer, designated Appellate Authority, or Admin.")

    conflict_ids = _get_appeal_conflict_user_ids(db, a.complaint_id)
    if officer.id in conflict_ids:
        raise HTTPException(
            status_code=403,
            detail="Conflict of interest: the original complaint handler or Resolution Report author cannot review an appeal on their own decision.",
        )

    old_st = a.status
    a.assigned_officer_id = officer.id
    if a.status == AppealStatus.SUBMITTED.value:
        a.status = AppealStatus.UNDER_REVIEW.value
    a.updated_at = datetime.datetime.utcnow()
    db.add(
        AppealStatusHistory(
            appeal_id=a.id,
            old_status=old_st,
            new_status=a.status,
            changed_by_id=current_user.id,
            changed_by_name=f"{current_user.name} ({current_user.role.value})",
            remarks=payload.remarks or f"Assigned to appellate officer {officer.name}.",
        )
    )
    db.commit()
    db.refresh(a)

    cnum = a.complaint.complaint_number if a.complaint else ""
    notify_event(
        db,
        title=f"Appeal {a.appeal_number} assigned for review",
        message=f"Assigned to {officer.name} for {cnum}.",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=a.citizen_id,
        recipient_role="CITIZEN",
        related_complaint_id=a.complaint_id,
        related_complaint_number=cnum,
        action_url="/citizen/appeals",
        action_label="Track appeal",
    )
    notify_event(
        db,
        title=f"Appeal {a.appeal_number} assigned to you",
        message=f"Please review citizen appeal regarding {cnum}.",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.WARNING.value,
        recipient_id=officer.id,
        recipient_role="ADMIN",
        related_complaint_id=a.complaint_id,
        related_complaint_number=cnum,
        action_url="/admin/appeals",
        action_label="Review appeal",
        requires_action=True,
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="APPEAL_ASSIGNED",
        entity_type="appeal",
        entity_id=a.appeal_number,
        actor=current_user,
        new_value=officer.email,
        description=f"Assigned {a.appeal_number} to {officer.name}",
    )
    return _format_appeal(a)


@router.patch("/admin/appeals/{appeal_id}/status", response_model=AppealOut)
def update_appeal_status(
    appeal_id: str,
    payload: AppealStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    linked_reviewer_off = _get_designated_appellate_officer(db, current_user)
    if current_user.role not in (UserRole.ADMIN, UserRole.APPELLATE_OFFICER) and linked_reviewer_off is None:
        raise HTTPException(status_code=403, detail="Only designated Appellate Authority, Appellate Officer, or Admin can issue appeal decisions.")

    a = _find_appeal(db, appeal_id)
    conflict_ids = _get_appeal_conflict_user_ids(db, a.complaint_id)
    if current_user.id in conflict_ids:
        raise HTTPException(
            status_code=403,
            detail="Conflict of interest: the original complaint handler or Resolution Report author cannot decide an appeal on their own complaint resolution.",
        )

    new_st = payload.status.strip().upper()
    if new_st not in AppealStatus.__members__:
        raise HTTPException(status_code=422, detail=f"Invalid appeal status '{payload.status}'.")

    if not payload.decision_reason.strip() or len(payload.decision_reason.strip()) < 5:
        raise HTTPException(status_code=422, detail="A decision/status reason is required.")

    old_st = a.status
    a.status = new_st
    a.decision_reason = payload.decision_reason.strip()
    a.additional_info_request = payload.additional_info_request
    a.updated_at = datetime.datetime.utcnow()

    if new_st in (AppealStatus.APPROVED.value, AppealStatus.REJECTED.value):
        a.decided_by_id = current_user.id
        a.decided_at = datetime.datetime.utcnow()

    if new_st == AppealStatus.APPROVED.value and a.complaint is not None:
        comp = a.complaint
        comp_old_st = comp.status.value if hasattr(comp.status, "value") else str(comp.status)
        if comp_old_st != ComplaintStatus.UNDER_REVIEW.value:
            comp.status = ComplaintStatus.UNDER_REVIEW
            comp.updated_at = datetime.datetime.utcnow()
            db.add(
                ComplaintStatusHistory(
                    complaint_id=comp.id,
                    old_status=comp_old_st,
                    new_status=ComplaintStatus.UNDER_REVIEW.value,
                    changed_by=f"{current_user.name} ({current_user.role.value})",
                    remarks=f"Reopened following Approved Appeal {a.appeal_number}: {payload.decision_reason.strip()[:200]}",
                )
            )

    db.add(
        AppealStatusHistory(
            appeal_id=a.id,
            old_status=old_st,
            new_status=new_st,
            changed_by_id=current_user.id,
            changed_by_name=f"{current_user.name} ({current_user.role.value})",
            remarks=payload.decision_reason.strip(),
        )
    )
    db.add(
        AppealReview(
            appeal_id=a.id,
            reviewer_user_id=current_user.id,
            reviewer_officer_id=linked_reviewer_off.id if linked_reviewer_off else None,
            decision=new_st,
            explanation=payload.decision_reason.strip(),
            conflict_checked=True,
            conflict_override=False,
        )
    )
    db.commit()
    db.refresh(a)
    if new_st == AppealStatus.APPROVED.value and a.complaint is not None:
        _sync_complaint_snapshot(a.complaint)

    cnum = a.complaint.complaint_number if a.complaint else ""
    is_final = new_st in (AppealStatus.APPROVED.value, AppealStatus.REJECTED.value)
    notify_event(
        db,
        title=f"Appeal {a.appeal_number} decision issued ({new_st})" if is_final else f"Appeal {a.appeal_number} status updated",
        message=f"Appellate update on {cnum}: {payload.decision_reason.strip()}",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.INFO.value if is_final else NotificationSeverity.WARNING.value,
        recipient_id=a.citizen_id,
        recipient_role="CITIZEN",
        related_complaint_id=a.complaint_id,
        related_complaint_number=cnum,
        action_url="/citizen/appeals",
        action_label="View decision" if is_final else "Respond",
        requires_action=(new_st == AppealStatus.AWAITING_CITIZEN_RESPONSE.value),
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="APPEAL_DECISION" if is_final else "APPEAL_STATUS_UPDATED",
        entity_type="appeal",
        entity_id=a.appeal_number,
        actor=current_user,
        old_value=old_st,
        new_value=new_st,
        description=f"Appeal {a.appeal_number} -> {new_st}: {payload.decision_reason.strip()}",
    )
    return _format_appeal(a)


# ------------------------------------------------------------------ #
#  FEATURE 7: INTERIM UPDATES, TRANSFERS & CONFIGURABLE SLA POLICIES  #
# ------------------------------------------------------------------ #

@router.post("/admin/complaints/{complaint_id}/interim-updates", response_model=InterimUpdateOut, status_code=201)
def add_interim_update(
    complaint_id: str,
    payload: InterimUpdateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _require_staff_or_official(current_user, c)

    prior_count = db.query(InterimUpdate).filter(InterimUpdate.complaint_id == c.id).count()
    now = datetime.datetime.utcnow()
    is_repeated_delay = prior_count >= 1 or bool(c.expected_resolution_date and c.expected_resolution_date < now)

    iu = InterimUpdate(
        complaint_id=c.id,
        updated_by_id=current_user.id,
        officer_name=current_user.name,
        update_note=payload.update_note.strip(),
        delay_reason=payload.delay_reason.strip(),
        revised_expected_date=payload.revised_expected_date,
        is_delay_alert=is_repeated_delay,
    )
    if payload.revised_expected_date:
        c.expected_resolution_date = payload.revised_expected_date
    c.updated_at = now

    db.add(iu)
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=c.status.value if hasattr(c.status, "value") else str(c.status),
            new_status=c.status.value if hasattr(c.status, "value") else str(c.status),
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=f"Interim Update: {payload.update_note.strip()} (Delay Reason: {payload.delay_reason.strip()})",
        )
    )
    db.commit()
    db.refresh(iu)
    db.refresh(c)
    _sync_complaint_snapshot(c)

    notify_event(
        db,
        title=f"Interim update for {c.complaint_number}",
        message=f"Officer {current_user.name}: {iu.update_note} | Delay reason: {iu.delay_reason}",
        category=NotificationCategory.DEPARTMENT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=c.user_id,
        recipient_role="CITIZEN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/citizen/complaints/{c.complaint_number}",
        action_label="View interim update",
    )

    if is_repeated_delay:
        notify_event(
            db,
            title="Repeated grievance delay alert",
            message=f"{c.complaint_number} recorded repeated interim delay ({prior_count + 1} updates): {iu.delay_reason}",
            category=NotificationCategory.DEADLINE_ESCALATION.value,
            severity=NotificationSeverity.CRITICAL.value,
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/track?id={c.complaint_number}",
            action_label="Review escalation",
            requires_action=True,
            group_key=f"repeated_delay:{c.complaint_number}",
        )

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="INTERIM_UPDATE",
        entity_type="interim_update",
        entity_id=str(iu.id),
        actor=current_user,
        description=f"Added interim update for {c.complaint_number}",
    )
    return InterimUpdateOut(
        id=iu.id,
        complaint_id=iu.complaint_id,
        complaint_number=c.complaint_number,
        updated_by_id=iu.updated_by_id,
        officer_name=iu.officer_name,
        update_note=iu.update_note,
        delay_reason=iu.delay_reason,
        revised_expected_date=iu.revised_expected_date,
        is_delay_alert=iu.is_delay_alert,
        created_at=iu.created_at,
    )


@router.get("/complaints/{complaint_id}/interim-updates", response_model=List[InterimUpdateOut])
def list_interim_updates(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _ensure_complaint_access(c, current_user)
    rows = (
        db.query(InterimUpdate)
        .filter(InterimUpdate.complaint_id == c.id)
        .order_by(InterimUpdate.created_at.desc())
        .all()
    )
    return [
        InterimUpdateOut(
            id=iu.id,
            complaint_id=iu.complaint_id,
            complaint_number=c.complaint_number,
            updated_by_id=iu.updated_by_id,
            officer_name=iu.officer_name,
            update_note=iu.update_note,
            delay_reason=iu.delay_reason,
            revised_expected_date=iu.revised_expected_date,
            is_delay_alert=iu.is_delay_alert,
            created_at=iu.created_at,
        )
        for iu in rows
    ]


@router.post("/admin/complaints/{complaint_id}/transfer", response_model=ComplaintOut)
def transfer_complaint(
    complaint_id: str,
    payload: ComplaintTransferRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    _require_staff_or_official(current_user, c)
    target_dept = db.query(Department).filter(Department.id == payload.target_department_id).first()
    if not target_dept:
        raise HTTPException(status_code=404, detail="Target department not found.")

    old_dept_id = c.department_id
    old_dept_name = c.department.name if c.department else "Unassigned"
    old_officer_id = c.assigned_officer_id

    target_nodal = (
        db.query(Officer)
        .filter(
            Officer.department_id == target_dept.id,
            Officer.is_active.is_(True),
            Officer.is_nodal_officer.is_(True),
        )
        .first()
    )
    now = datetime.datetime.utcnow()
    if old_officer_id is not None:
        for prev in (
            db.query(OfficerAssignment)
            .filter(OfficerAssignment.complaint_id == c.id, OfficerAssignment.is_active.is_(True))
            .all()
        ):
            prev.is_active = False
            prev.unassigned_at = now

    c.department_id = target_dept.id
    c.assigned_officer_id = target_nodal.id if target_nodal else None
    old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
    if old_st == ComplaintStatus.SUBMITTED.value:
        c.status = ComplaintStatus.ASSIGNED
    c.updated_at = now

    db.add(
        ComplaintTransfer(
            complaint_id=c.id,
            from_department_id=old_dept_id,
            to_department_id=target_dept.id,
            from_officer_id=old_officer_id,
            to_officer_id=target_nodal.id if target_nodal else None,
            transferred_by_id=current_user.id,
            reason=payload.reason.strip(),
            transferred_at=now,
        )
    )
    if target_nodal:
        db.add(
            OfficerAssignment(
                complaint_id=c.id,
                officer_id=target_nodal.id,
                assigned_by_id=current_user.id,
                assignment_reason=f"Auto-assigned Nodal Officer after transfer to {target_dept.name}: {payload.reason.strip()}",
                is_active=True,
                assigned_at=now,
            )
        )
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=c.status.value if hasattr(c.status, "value") else str(c.status),
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=f"Transferred from {old_dept_name} to {target_dept.name}. Reason: {payload.reason.strip()}",
        )
    )
    db.commit()
    db.refresh(c)
    _sync_complaint_snapshot(c)

    if target_nodal and target_nodal.user_id:
        notify_event(
            db,
            title=f"Transferred complaint {c.complaint_number} assigned to your department",
            message=f"From {old_dept_name} to {target_dept.name}. Reason: {payload.reason.strip()}",
            category=NotificationCategory.DEPARTMENT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=target_nodal.user_id,
            recipient_role="ADMIN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/admin/complaints/{c.id}",
            action_label="Review transferred complaint",
            requires_action=True,
        )

    notify_event(
        db,
        title=f"Complaint {c.complaint_number} transferred",
        message=f"Transferred to {target_dept.name}. Reason: {payload.reason.strip()}",
        category=NotificationCategory.DEPARTMENT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=c.user_id,
        recipient_role="CITIZEN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/citizen/complaints/{c.complaint_number}",
        action_label="Track complaint",
    )
    notify_event(
        db,
        title=f"Complaint transferred: {c.complaint_number}",
        message=f"Moved from {old_dept_name} to {target_dept.name} by {current_user.name}. Reason: {payload.reason.strip()}",
        category=NotificationCategory.DEPARTMENT.value,
        severity=NotificationSeverity.INFO.value,
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/track?id={c.complaint_number}",
        action_label="View complaint",
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="COMPLAINT_TRANSFERRED",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor=current_user,
        old_value=old_dept_name,
        new_value=target_dept.name,
        description=payload.reason.strip(),
    )
    return _build_complaint_out(c)


@router.get("/admin/sla-policies", response_model=List[SLAPolicyOut])
def list_sla_policies(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in STAFF_ROLES and current_user.role != UserRole.RESEARCHER:
        raise HTTPException(status_code=403, detail="Authorized role required.")
    return db.query(SLAPolicy).order_by(SLAPolicy.category.asc()).all()


@router.put("/admin/sla-policies", response_model=SLAPolicyOut)
def upsert_sla_policy(
    payload: SLAPolicyUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can modify SLA policies.")
    row = db.query(SLAPolicy).filter(SLAPolicy.category.ilike(payload.category.strip())).first()
    if not row:
        row = SLAPolicy(category=payload.category.strip())
        db.add(row)
    row.sla_hours = payload.sla_hours
    row.reminder_cooldown_hours = payload.reminder_cooldown_hours
    row.max_reminders = payload.max_reminders
    row.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(row)
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="SLA_POLICY_UPDATED",
        entity_type="sla_policy",
        entity_id=row.category,
        actor=current_user,
        description=f"SLA={row.sla_hours}h, cooldown={row.reminder_cooldown_hours}h, max_reminders={row.max_reminders}",
    )
    return row


# ------------------------------------------------------------------ #
#  FEATURE 8: USER NOTIFICATIONS & DELIVERY LOGS                      #
# ------------------------------------------------------------------ #

@router.get("/notifications", response_model=List[NotificationOut])
def get_user_notifications(
    unread_only: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    items = list_user_notifications(db, current_user.id)
    items = [n for n in items if n.get("dismissed_at") is None]
    if unread_only:
        items = [n for n in items if not n.get("is_read")]
    return [NotificationOut(**n) for n in items]


@router.get("/notifications/unread-count", response_model=UnreadCountOut)
def get_user_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    items = list_user_notifications(db, current_user.id)
    return UnreadCountOut(**compute_unread_summary(items))


@router.patch("/notifications/{notif_id}/read", response_model=NotificationOut)
def mark_user_notification_read(
    notif_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = db.query(Notification).filter(Notification.id == notif_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Notification not found.")
    if row.recipient_id is not None and row.recipient_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Cannot modify another user's notification.")
    row.is_read = True
    row.read_at = datetime.datetime.utcnow()
    row.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(row)
    return NotificationOut(
        id=row.id,
        title=row.title,
        message=row.message,
        category=row.category,
        severity=row.severity,
        recipient_id=row.recipient_id,
        recipient_role=row.recipient_role,
        related_complaint_id=row.related_complaint_id,
        related_complaint_number=row.related_complaint_number,
        group_key=row.group_key,
        occurrence_count=row.occurrence_count or 1,
        action_url=row.action_url,
        action_label=row.action_label,
        is_read=row.is_read,
        requires_action=row.requires_action,
        acknowledged_at=row.acknowledged_at,
        acknowledged_by=row.acknowledged_by,
        created_at=row.created_at,
        updated_at=row.updated_at,
        read_at=row.read_at,
        dismissed_at=row.dismissed_at,
    )


@router.patch("/notifications/mark-all-read")
def mark_all_user_notifications_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = datetime.datetime.utcnow()
    rows = (
        db.query(Notification)
        .filter(Notification.recipient_id == current_user.id, Notification.is_read.is_(False))
        .all()
    )
    for r in rows:
        r.is_read = True
        r.read_at = now
        r.updated_at = now
    db.commit()
    return {"marked_read": len(rows)}


@router.get("/admin/notifications/delivery-logs", response_model=List[DeliveryLogOut])
def list_notification_delivery_logs(
    status: Optional[str] = Query(None),
    channel: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.RESEARCHER):
        raise HTTPException(status_code=403, detail="Admin role required.")
    q = db.query(NotificationDeliveryLog)
    if status:
        q = q.filter(NotificationDeliveryLog.status == status.upper())
    if channel:
        q = q.filter(NotificationDeliveryLog.channel == channel.upper())
    return q.order_by(NotificationDeliveryLog.created_at.desc()).limit(100).all()


@router.post("/admin/notifications/delivery-logs/{log_id}/retry", response_model=DeliveryLogOut)
def retry_notification_delivery(
    log_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Admin role required.")
    log_row = db.query(NotificationDeliveryLog).filter(NotificationDeliveryLog.id == log_id).first()
    if not log_row:
        raise HTTPException(status_code=404, detail="Delivery log not found.")
    notif = db.query(Notification).filter(Notification.id == log_row.notification_id).first()
    subject = notif.title if notif else "Village Grievance Alert"
    body = notif.message if notif else "Notification delivery retry"
    return retry_delivery_log(db, log_row, subject, body)
