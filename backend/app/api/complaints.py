import random
import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from sqlalchemy.orm import Session
from app.config import settings
from app.database.session import get_db
from app.database.mongodb import mongodb_service
from app.api.auth import get_current_user
from app.models.user import User, UserRole
from app.models.department import Department
from app.models.complaint import Complaint, ComplaintStatus, ComplaintPriority, ComplaintStatusHistory, ComplaintRemark
from app.models.governance import Officer, OfficerAssignment, ComplaintTransfer, ComplaintEscalation
from app.models.grievance_lifecycle import (
    Appeal,
    ComplaintClarification,
    InterimUpdate,
    ResolutionReport,
)
from app.schemas.complaint import (
    ComplaintOut,
    ComplaintRemarkOut,
    ComplaintUpdate,
    ComplaintStatusHistoryOut,
)
from app.services.notification_service import notify_event, get_category_sla_hours, record_audit_event
from app.services.screening_service import screen_complaint_submission
from app.models.notification import NotificationCategory, NotificationSeverity
from app.utils.file_upload import save_uploaded_file

router = APIRouter(prefix="/complaints", tags=["Complaints"])

ALLOWED_STATUS_TRANSITIONS: Dict[str, set] = {
    "SUBMITTED": {"SUBMITTED", "ACKNOWLEDGED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED", "ESCALATED"},
    "ACKNOWLEDGED": {"ACKNOWLEDGED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED", "ESCALATED"},
    "UNDER_REVIEW": {"UNDER_REVIEW", "ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED", "ESCALATED"},
    "ASSIGNED": {"ASSIGNED", "UNDER_REVIEW", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED", "ESCALATED"},
    "IN_PROGRESS": {"IN_PROGRESS", "UNDER_REVIEW", "ASSIGNED", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED", "ESCALATED"},
    "AWAITING_CITIZEN_RESPONSE": {"AWAITING_CITIZEN_RESPONSE", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "REJECTED", "ESCALATED"},
    "ESCALATED": {"ESCALATED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED"},
    "REOPENED": {"REOPENED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "RESOLVED", "REJECTED", "ESCALATED"},
    "APPEALED": {"APPEALED", "REOPENED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "REJECTED"},
    "RESOLVED": {"RESOLVED", "CLOSED", "REOPENED", "APPEALED"},
    "CLOSED": {"CLOSED", "REOPENED", "APPEALED"},
    "REJECTED": {"REJECTED", "REOPENED", "APPEALED"},
}


def validate_status_transition(old_status: str, new_status: str) -> None:
    """Block invalid workflow jumps while permitting legal lifecycle transitions."""
    old_key = (old_status or "SUBMITTED").upper()
    new_key = (new_status or "").upper()
    allowed = ALLOWED_STATUS_TRANSITIONS.get(old_key)
    if allowed is not None and new_key not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status transition from {old_key} to {new_key}. Reopen closed/resolved grievances before re-processing.",
        )


def resolve_complaint_for_user(db: Session, complaint_id: str, current_user: User) -> Optional[Complaint]:
    c = None
    if str(complaint_id).isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(str(complaint_id))).first()
    if not c:
        return None
    if current_user.role == UserRole.CITIZEN and c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to this complaint.")
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL:
        my_off = db.query(Officer).filter(Officer.user_id == current_user.id).first()
        same_dept = current_user.department_id and c.department_id == current_user.department_id
        assigned_to_me = my_off and c.assigned_officer_id == my_off.id
        if not (same_dept or assigned_to_me):
            raise HTTPException(status_code=403, detail="Complaint belongs to a different department or officer.")
    return c

def generate_complaint_number() -> str:
    year = datetime.datetime.now().year
    seq = random.randint(100000, 999999)
    return f"GRV-{year}-{seq}"

@router.post("", response_model=ComplaintOut)
def create_complaint(
    category: str = Form(...),
    title: str = Form(...),
    description: str = Form(...),
    location: Optional[str] = Form(None),
    village_id: Optional[int] = Form(None),
    priority: Optional[str] = Form("MEDIUM"),
    submission_channel: Optional[str] = Form("WEB_PORTAL"),
    source_language: Optional[str] = Form("en"),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    file_rel_path = None
    if file and file.filename:
        _, file_rel_path = save_uploaded_file(file, subfolder="complaints", use_mongo_url=True)

    c_num = generate_complaint_number()
    p_enum = ComplaintPriority[priority.upper()] if priority and priority.upper() in ComplaintPriority.__members__ else ComplaintPriority.MEDIUM
    sla_policy = get_category_sla_hours(db, category)
    sla_hours = int(sla_policy.sla_hours or 48)
    expected_deadline = datetime.datetime.utcnow() + datetime.timedelta(hours=sla_hours)

    screening = screen_complaint_submission(
        db,
        title=title,
        description=description,
        category=category,
        location=location,
    )
    clean_channel = (submission_channel or "WEB_PORTAL").strip().upper()
    if clean_channel not in ("WEB_PORTAL", "WALK_IN_DESK", "KIOSK_API", "HELPLINE_ASSISTED"):
        clean_channel = "WEB_PORTAL"

    complaint = Complaint(
        complaint_number=c_num,
        user_id=current_user.id,
        village_id=village_id or current_user.village_id,
        category=category,
        title=title,
        description=description,
        location=location,
        status=ComplaintStatus.SUBMITTED,
        priority=p_enum,
        file_path=file_rel_path,
        expected_resolution_date=expected_deadline,
        submission_channel=clean_channel,
        source_language=(source_language or "en").strip()[:10],
        duplicate_score=screening["duplicate_score"],
        potential_duplicate_of_id=screening["potential_duplicate_of_id"],
        is_flagged_spam=screening["is_flagged_spam"],
        spam_score=screening["spam_score"],
        spam_reason=screening["spam_reason"],
        review_status=screening["review_status"],
    )
    db.add(complaint)
    db.commit()
    db.refresh(complaint)

    # Initial status history record
    history = ComplaintStatusHistory(
        complaint_id=complaint.id,
        old_status=None,
        new_status=ComplaintStatus.SUBMITTED.value,
        changed_by=current_user.name,
        remarks="Complaint submitted by citizen."
    )
    db.add(history)
    db.commit()

    # Mirror full complaint snapshot & audit event to MongoDB (no-op if disabled)
    out = _build_complaint_out(complaint)
    _mirror_complaint_to_mongo(out, citizen_email=current_user.email)
    mongodb_service.log_audit_event({
        "event_type": "USER_ACTION",
        "action": "CREATE",
        "entity_type": "complaint",
        "entity_id": complaint.complaint_number,
        "actor_id": current_user.id,
        "actor_role": current_user.role.value,
        "description": f"Complaint {complaint.complaint_number} created",
    })

    # Emit Admin Notification (Complaint Received / High-Priority / Potential Duplicate)
    is_urgent = p_enum in (ComplaintPriority.HIGH, ComplaintPriority.URGENT)
    attachment_note = " Supporting evidence attached." if file_rel_path else ""
    notify_event(
        db,
        title="High-priority complaint received" if is_urgent else "New complaint received",
        message=f"{complaint.complaint_number} — {complaint.title} ({complaint.location or 'Village'}).{attachment_note}",
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.CRITICAL.value if is_urgent else NotificationSeverity.INFO.value,
        related_complaint_id=complaint.id,
        related_complaint_number=complaint.complaint_number,
        action_url=f"/track?id={complaint.complaint_number}",
        action_label="View complaint",
        requires_action=True,
        group_key=f"complaint_new:{complaint.complaint_number}",
        metadata={"priority": p_enum.value, "category": complaint.category},
    )

    recent_cutoff = datetime.datetime.utcnow() - datetime.timedelta(hours=24)
    recent_similar = (
        db.query(Complaint)
        .filter(
            Complaint.id != complaint.id,
            Complaint.user_id == current_user.id,
            Complaint.category == complaint.category,
            Complaint.created_at >= recent_cutoff,
        )
        .first()
    )
    if recent_similar:
        notify_event(
            db,
            title="Potential duplicate complaint detected",
            message=(
                f"{complaint.complaint_number} matches recent {complaint.category} grievance "
                f"{recent_similar.complaint_number} from the same citizen within 24 hours."
            ),
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.WARNING.value,
            related_complaint_id=complaint.id,
            related_complaint_number=complaint.complaint_number,
            action_url="/panchayat/dashboard",
            action_label="Review duplicate",
            requires_action=True,
            group_key=f"duplicate_complaint:{complaint.complaint_number}",
        )

    if screening["review_status"] == "PENDING_REVIEW":
        notify_event(
            db,
            title="Flagged complaint requires human review",
            message=(
                f"{complaint.complaint_number}: {screening['spam_reason'] or 'High semantic duplicate match'} "
                f"(auto-rejection disabled; staff review required)."
            ),
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.WARNING.value,
            related_complaint_id=complaint.id,
            related_complaint_number=complaint.complaint_number,
            action_url="/panchayat/dashboard",
            action_label="Open Moderation Queue",
            requires_action=True,
            group_key=f"moderation:{complaint.complaint_number}",
        )

    # Emit Citizen submission confirmation (Trigger 1)
    notify_event(
        db,
        title="Complaint submitted successfully",
        message=(
            f"Your grievance {complaint.complaint_number} ({complaint.title}) has been registered. "
            f"Target resolution window: {sla_hours} hours."
        ),
        category=NotificationCategory.COMPLAINT.value,
        severity=NotificationSeverity.INFO.value,
        recipient_id=current_user.id,
        recipient_role="CITIZEN",
        related_complaint_id=complaint.id,
        related_complaint_number=complaint.complaint_number,
        action_url=f"/citizen/complaints/{complaint.id}",
        action_label="Track grievance",
        requires_action=False,
        group_key=f"citizen_submit:{complaint.complaint_number}",
    )

    # Prepare response data
    return out

@router.get("", response_model=List[ComplaintOut])
def get_complaints(
    status_filter: Optional[str] = None,
    category_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Complaint)

    # Role-based Authorization Scoping
    if current_user.role == UserRole.CITIZEN:
        query = query.filter(Complaint.user_id == current_user.id)
    elif current_user.role == UserRole.DEPARTMENT_OFFICIAL:
        my_off = db.query(Officer).filter(Officer.user_id == current_user.id).first()
        if current_user.department_id and my_off:
            query = query.filter(
                (Complaint.department_id == current_user.department_id) | (Complaint.assigned_officer_id == my_off.id)
            )
        elif current_user.department_id:
            query = query.filter(Complaint.department_id == current_user.department_id)
        elif my_off:
            query = query.filter(Complaint.assigned_officer_id == my_off.id)
    # PANCHAYAT_STAFF, ADMIN, RESEARCHER, APPELLATE_OFFICER see all village complaints

    if status_filter:
        query = query.filter(Complaint.status == status_filter.upper())
    if category_filter:
        query = query.filter(Complaint.category.ilike(f"%{category_filter}%"))

    sql_complaints = query.order_by(Complaint.created_at.desc()).all()
    merged: Dict[str, ComplaintOut] = {}
    for c in sql_complaints:
        built = _build_complaint_out(c)
        merged[built.complaint_number] = built

    if mongodb_service.connected:
        mongo_docs = mongodb_service.list_complaints(
            role=current_user.role.value,
            user_id=current_user.id,
            user_email=current_user.email,
            department_id=current_user.department_id,
            status_filter=status_filter,
            category_filter=category_filter,
        )
        for doc in mongo_docs:
            cnum = doc.get("complaint_number")
            if not cnum:
                continue
            mongo_out = _mongo_doc_to_complaint_out(doc)
            existing = merged.get(cnum)
            if existing is None or str(mongo_out.updated_at) >= str(existing.updated_at):
                merged[cnum] = mongo_out

    results = list(merged.values())
    results.sort(key=lambda item: item.created_at, reverse=True)
    return results

@router.get("/{complaint_id}", response_model=ComplaintOut)
def get_complaint_by_id(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    c = None
    if complaint_id.isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(complaint_id)).first()

    if c:
        if current_user.role == UserRole.CITIZEN and c.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="Unauthorized access to this complaint.")
        if current_user.role == UserRole.DEPARTMENT_OFFICIAL:
            my_off = db.query(Officer).filter(Officer.user_id == current_user.id).first()
            same_dept = current_user.department_id and c.department_id == current_user.department_id
            assigned_to_me = my_off and c.assigned_officer_id == my_off.id
            if not (same_dept or assigned_to_me):
                raise HTTPException(status_code=403, detail="Complaint belongs to a different department or officer.")
        return _build_complaint_out(c)

    if mongodb_service.connected:
        doc = mongodb_service.get_complaint(complaint_id)
        if doc:
            if current_user.role == UserRole.CITIZEN:
                if doc.get("user_id") != current_user.id and doc.get("citizen_email") != current_user.email:
                    raise HTTPException(status_code=403, detail="Unauthorized access to this complaint.")
            return _mongo_doc_to_complaint_out(doc)

    raise HTTPException(status_code=404, detail="Complaint not found")

@router.patch("/{complaint_id}", response_model=ComplaintOut)
def update_complaint(
    complaint_id: str,
    update_data: ComplaintUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Enforce role permission
    if current_user.role == UserRole.CITIZEN:
        raise HTTPException(status_code=403, detail="Citizens cannot directly modify complaint status or department assignment.")

    c = None
    if complaint_id.isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(complaint_id)).first()

    if c:
        if current_user.role == UserRole.DEPARTMENT_OFFICIAL:
            my_off = db.query(Officer).filter(Officer.user_id == current_user.id).first()
            same_dept = current_user.department_id and c.department_id == current_user.department_id
            assigned_to_me = my_off and c.assigned_officer_id == my_off.id
            if not (same_dept or assigned_to_me):
                raise HTTPException(status_code=403, detail="Complaint belongs to a different department or officer.")

        old_st = c.status.value if hasattr(c.status, 'value') else c.status

        if update_data.status:
            target_st = ComplaintStatus[update_data.status.upper()]
            validate_status_transition(old_st, target_st.value)
            if target_st in (ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED) and old_st not in ("RESOLVED", "CLOSED"):
                existing_report = (
                    db.query(ResolutionReport)
                    .filter(ResolutionReport.complaint_id == c.id)
                    .order_by(ResolutionReport.created_at.desc())
                    .first()
                )
                if not existing_report:
                    can_waive = (
                        current_user.role == UserRole.ADMIN
                        and bool(update_data.allow_resolution_without_report)
                        and (settings.ALLOW_RESOLUTION_WITHOUT_REPORT or bool((update_data.exception_reason or "").strip()))
                    )
                    if not can_waive:
                        raise HTTPException(
                            status_code=400,
                            detail="A Resolution Report (Action Taken Report) must be submitted before marking a complaint as resolved.",
                        )
                    waiver = ResolutionReport(
                        complaint_id=c.id,
                        submitted_by_id=current_user.id,
                        officer_name=current_user.name,
                        officer_designation=current_user.role.value,
                        investigation_details=update_data.exception_reason or "Admin exception waiver granted.",
                        action_taken_report=update_data.remarks or "Resolved via authorized Admin exception waiver.",
                        actions_performed=update_data.remarks or "Resolved via authorized Admin exception waiver.",
                        resolution_explanation=update_data.exception_reason or "Admin exception waiver granted.",
                        is_exception_waiver=True,
                        exception_reason=update_data.exception_reason or "Authorized Admin exception",
                    )
                    db.add(waiver)
                    db.flush()
            c.status = target_st
        if update_data.department_id is not None:
            c.department_id = update_data.department_id
        if getattr(update_data, "assigned_officer_id", None) is not None:
            off = db.query(Officer).filter(Officer.id == update_data.assigned_officer_id, Officer.is_active == True).first()
            if not off:
                raise HTTPException(status_code=404, detail="Assigned officer not found or inactive.")
            c.assigned_officer_id = off.id
            if off.department_id and update_data.department_id is None:
                c.department_id = off.department_id
        if update_data.priority:
            c.priority = ComplaintPriority[update_data.priority.upper()]
        if update_data.expected_resolution_date is not None:
            c.expected_resolution_date = update_data.expected_resolution_date

        c.updated_at = datetime.datetime.utcnow()
        db.commit()
        db.refresh(c)

        new_st = c.status.value if hasattr(c.status, 'value') else c.status

        # Record status history audit
        history = ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=new_st,
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=update_data.remarks or f"Status updated to {new_st}"
        )
        db.add(history)
        db.commit()

        built = _build_complaint_out(c)
        citizen_email = c.citizen.email if c.citizen else None
        _mirror_complaint_to_mongo(built, citizen_email=citizen_email)
        mongodb_service.log_audit_event({
            "event_type": "ADMIN_ACTION",
            "action": "UPDATE",
            "entity_type": "complaint",
            "entity_id": c.complaint_number,
            "actor_id": current_user.id,
            "actor_role": current_user.role.value,
            "old_value": old_st,
            "new_value": new_st,
            "description": update_data.remarks or f"Status updated to {new_st}",
        })
        reopened = old_st in ("RESOLVED", "CLOSED") and new_st not in ("RESOLVED", "CLOSED")
        if reopened:
            notify_event(
                db,
                title="Resolved complaint reopened",
                message=f"{c.complaint_number} was reopened from {old_st} to {new_st} by {current_user.name}.",
                category=NotificationCategory.DEADLINE_ESCALATION.value,
                severity=NotificationSeverity.WARNING.value,
                related_complaint_id=c.id,
                related_complaint_number=c.complaint_number,
                action_url=f"/track?id={c.complaint_number}",
                action_label="Review escalation",
                requires_action=True,
                group_key=f"reopened:{c.complaint_number}",
            )
        else:
            notif_title = (
                "Department marked complaint resolved"
                if new_st in ("RESOLVED", "CLOSED")
                else "Complaint assigned to department"
                if update_data.department_id is not None and not update_data.status
                else "Department submitted complaint update"
            )
            notify_event(
                db,
                title=notif_title,
                message=f"{c.complaint_number} updated ({old_st} → {new_st}) by {current_user.name}.",
                category=NotificationCategory.DEPARTMENT.value,
                severity=NotificationSeverity.INFO.value,
                related_complaint_id=c.id,
                related_complaint_number=c.complaint_number,
                action_url=f"/track?id={c.complaint_number}",
                action_label="View complaint",
                requires_action=False,
                group_key=f"dept_update:{c.complaint_number}",
            )

        # Citizen status/assignment notification
        if c.user_id and (new_st != old_st or update_data.department_id is not None):
            citizen_title = (
                "Complaint resolved — Feedback & Appeal available"
                if new_st in ("RESOLVED", "CLOSED")
                else "Complaint assigned to department"
                if update_data.department_id is not None and new_st == old_st
                else f"Complaint status updated to {new_st}"
            )
            notify_event(
                db,
                title=citizen_title,
                message=f"Your grievance {c.complaint_number} status is now {new_st}. {update_data.remarks or ''}".strip(),
                category=NotificationCategory.COMPLAINT.value,
                severity=NotificationSeverity.INFO.value,
                recipient_id=c.user_id,
                recipient_role="CITIZEN",
                related_complaint_id=c.id,
                related_complaint_number=c.complaint_number,
                action_url=f"/citizen/complaints/{c.id}",
                action_label="View details",
                requires_action=new_st in ("RESOLVED", "AWAITING_CITIZEN_RESPONSE"),
                group_key=f"citizen_status:{c.complaint_number}:{new_st}",
            )
        return built

    # Cross-container fallback: update directly in MongoDB when complaint lives in MongoDB
    if mongodb_service.connected:
        doc = mongodb_service.get_complaint(complaint_id)
        if doc:
            old_st = str(doc.get("status") or "SUBMITTED")
            now = datetime.datetime.now(datetime.UTC)
            fields_to_set: Dict[str, Any] = {"updated_at": now}
            if update_data.status:
                target_val = ComplaintStatus[update_data.status.upper()].value
                if target_val in ("RESOLVED", "CLOSED") and old_st not in ("RESOLVED", "CLOSED"):
                    if not (
                        current_user.role == UserRole.ADMIN
                        and bool(update_data.allow_resolution_without_report)
                        and (settings.ALLOW_RESOLUTION_WITHOUT_REPORT or bool((update_data.exception_reason or "").strip()))
                    ):
                        raise HTTPException(
                            status_code=400,
                            detail="A Resolution Report (Action Taken Report) must be submitted before marking a complaint as resolved.",
                        )
                fields_to_set["status"] = target_val
            if update_data.department_id is not None:
                fields_to_set["department_id"] = update_data.department_id
                dept = db.query(Department).filter(Department.id == update_data.department_id).first()
                if dept:
                    fields_to_set["department_name"] = dept.name
            if update_data.priority:
                fields_to_set["priority"] = ComplaintPriority[update_data.priority.upper()].value

            new_st = fields_to_set.get("status", old_st)
            history_entry = {
                "old_status": old_st,
                "new_status": new_st,
                "changed_by": f"{current_user.name} ({current_user.role.value})",
                "remarks": update_data.remarks or f"Status updated to {new_st}",
                "timestamp": now,
            }
            updated_doc = mongodb_service.update_complaint_doc(complaint_id, fields_to_set, history_entry)
            if updated_doc:
                mongodb_service.log_audit_event({
                    "event_type": "ADMIN_ACTION",
                    "action": "UPDATE",
                    "entity_type": "complaint",
                    "entity_id": updated_doc.get("complaint_number", complaint_id),
                    "actor_id": current_user.id,
                    "actor_role": current_user.role.value,
                    "old_value": old_st,
                    "new_value": new_st,
                    "description": update_data.remarks or f"Status updated to {new_st}",
                })
                notify_event(
                    db,
                    title="Department marked complaint resolved" if new_st in ("RESOLVED", "CLOSED") else "Department submitted complaint update",
                    message=f"{updated_doc.get('complaint_number', complaint_id)} updated ({old_st} → {new_st}) by {current_user.name}.",
                    category=NotificationCategory.DEPARTMENT.value,
                    severity=NotificationSeverity.INFO.value,
                    related_complaint_number=updated_doc.get("complaint_number", complaint_id),
                    action_url=f"/track?id={updated_doc.get('complaint_number', complaint_id)}",
                    action_label="View complaint",
                    requires_action=False,
                    group_key=f"dept_update:{updated_doc.get('complaint_number', complaint_id)}",
                )
                return _mongo_doc_to_complaint_out(updated_doc)

    raise HTTPException(status_code=404, detail="Complaint not found")

@router.get("/{complaint_id}/history", response_model=List[ComplaintStatusHistoryOut])
def get_complaint_history(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if c:
        return db.query(ComplaintStatusHistory).filter(ComplaintStatusHistory.complaint_id == c.id).order_by(ComplaintStatusHistory.timestamp.asc()).all()

    if mongodb_service.connected:
        doc = mongodb_service.get_complaint(complaint_id)
        if doc:
            return _mongo_doc_to_complaint_out(doc).history

    raise HTTPException(status_code=404, detail="Complaint not found")


@router.get("/{complaint_id}/remarks", response_model=List[ComplaintRemarkOut])
def get_complaint_remarks(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found")
    q = db.query(ComplaintRemark).filter(ComplaintRemark.complaint_id == c.id)
    if current_user.role == UserRole.CITIZEN:
        q = q.filter(ComplaintRemark.is_internal == False)
    return q.order_by(ComplaintRemark.created_at.desc()).all()


@router.get("/{complaint_id}/tracking")
def get_complaint_tracking(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Authoritative single-complaint tracking payload for citizens and admins."""
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if not c:
        raise HTTPException(status_code=404, detail="Complaint record not found.")

    out = _build_complaint_out(c)
    now = datetime.datetime.utcnow()
    cur_status = out.status.value if hasattr(out.status, "value") else str(out.status)
    is_terminal = cur_status in ("RESOLVED", "CLOSED", "REJECTED")
    is_overdue = bool(c.expected_resolution_date and not is_terminal and c.expected_resolution_date < now)

    history_rows = (
        db.query(ComplaintStatusHistory)
        .filter(ComplaintStatusHistory.complaint_id == c.id)
        .order_by(ComplaintStatusHistory.timestamp.asc())
        .all()
    )

    remarks_q = db.query(ComplaintRemark).filter(ComplaintRemark.complaint_id == c.id)
    if current_user.role == UserRole.CITIZEN:
        remarks_q = remarks_q.filter(ComplaintRemark.is_internal == False)
    remark_rows = remarks_q.order_by(ComplaintRemark.created_at.asc()).all()

    clar_rows = (
        db.query(ComplaintClarification)
        .filter(ComplaintClarification.complaint_id == c.id)
        .order_by(ComplaintClarification.created_at.asc())
        .all()
    )
    interim_rows = (
        db.query(InterimUpdate)
        .filter(InterimUpdate.complaint_id == c.id)
        .order_by(InterimUpdate.created_at.asc())
        .all()
    )
    atr_row = (
        db.query(ResolutionReport)
        .filter(ResolutionReport.complaint_id == c.id)
        .order_by(ResolutionReport.created_at.desc())
        .first()
    )
    appeal_rows = (
        db.query(Appeal)
        .filter(Appeal.complaint_id == c.id)
        .order_by(Appeal.created_at.asc())
        .all()
    )

    supporting_docs = []
    if c.file_path:
        supporting_docs.append({
            "source": "Citizen Submission",
            "title": "Primary Evidence Attachment",
            "file_path": c.file_path,
            "timestamp": c.created_at.isoformat() if c.created_at else None,
        })
    for cl in clar_rows:
        for resp in cl.responses:
            if resp.attachment_path:
                supporting_docs.append({
                    "source": "Citizen Clarification Reply",
                    "title": resp.attachment_name or "Clarification Document",
                    "file_path": resp.attachment_path,
                    "timestamp": resp.created_at.isoformat() if resp.created_at else None,
                })
    if atr_row and atr_row.supporting_doc_path:
        supporting_docs.append({
            "source": "Action Taken Report",
            "title": atr_row.supporting_doc_name or "Resolution Supporting Document",
            "file_path": atr_row.supporting_doc_path,
            "timestamp": atr_row.created_at.isoformat() if atr_row.created_at else None,
        })

    delay_explanation = None
    if interim_rows:
        latest_delay = interim_rows[-1]
        delay_explanation = latest_delay.delay_reason
    elif is_overdue:
        hours_over = max(1, int((now - c.expected_resolution_date).total_seconds() // 3600))
        delay_explanation = f"Exceeded target SLA deadline by {hours_over}h; awaiting department action update."

    # Hide citizen name for cross-department roles unless admin/panchayat/owner
    can_view_citizen_pii = current_user.role in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF) or c.user_id == current_user.id

    timeline = []
    for h in history_rows:
        timeline.append({
            "id": f"hist-{h.id}",
            "stage": h.new_status,
            "title": h.new_status.replace("_", " ").title(),
            "remarks": h.remarks or f"Status transitioned to {h.new_status}.",
            "actor": h.changed_by,
            "timestamp": h.timestamp.isoformat() if h.timestamp else None,
            "kind": "STATUS",
        })
    for rem in remark_rows:
        timeline.append({
            "id": f"rem-{rem.id}",
            "stage": rem.remark_type,
            "title": "Internal Admin Note" if rem.is_internal else "Department Public Response",
            "remarks": rem.content,
            "actor": f"{rem.author_name} ({rem.author_role})",
            "timestamp": rem.created_at.isoformat() if rem.created_at else None,
            "kind": "INTERNAL_REMARK" if rem.is_internal else "PUBLIC_RESPONSE",
        })
    for cl in clar_rows:
        timeline.append({
            "id": f"clar-{cl.id}",
            "stage": "AWAITING_CITIZEN_RESPONSE",
            "title": "Clarification Requested by Department",
            "remarks": cl.message,
            "actor": "Department / Secretariat",
            "timestamp": cl.created_at.isoformat() if cl.created_at else None,
            "kind": "CLARIFICATION",
        })
        for cr in cl.responses:
            timeline.append({
                "id": f"clar-resp-{cr.id}",
                "stage": "CITIZEN_RESPONDED",
                "title": "Citizen Submitted Clarification",
                "remarks": cr.response_text,
                "actor": out.citizen_name if can_view_citizen_pii else "Citizen",
                "timestamp": cr.created_at.isoformat() if cr.created_at else None,
                "kind": "CLARIFICATION_RESPONSE",
            })
    for upd in interim_rows:
        timeline.append({
            "id": f"interim-{upd.id}",
            "stage": "INTERIM_UPDATE",
            "title": "Interim Update & Delay Notice",
            "remarks": f"{upd.update_note} (Delay reason: {upd.delay_reason})",
            "actor": upd.officer_name,
            "timestamp": upd.created_at.isoformat() if upd.created_at else None,
            "kind": "INTERIM_UPDATE",
        })
    if atr_row:
        timeline.append({
            "id": f"atr-{atr_row.id}",
            "stage": "RESOLVED",
            "title": "Resolution Submitted (Action Taken Report)",
            "remarks": atr_row.resolution_explanation,
            "actor": f"{atr_row.officer_name} ({atr_row.officer_designation})",
            "timestamp": (atr_row.resolution_date or atr_row.created_at).isoformat() if (atr_row.resolution_date or atr_row.created_at) else None,
            "kind": "RESOLUTION",
        })
    for ap in appeal_rows:
        timeline.append({
            "id": f"appeal-{ap.id}",
            "stage": "APPEALED",
            "title": f"Appeal {ap.appeal_number} ({ap.status})",
            "remarks": ap.decision_reason or ap.reason,
            "actor": "Appellate Authority" if ap.decided_at else "Citizen",
            "timestamp": (ap.decided_at or ap.created_at).isoformat() if (ap.decided_at or ap.created_at) else None,
            "kind": "APPEAL",
        })

    timeline.sort(key=lambda item: item["timestamp"] or "")

    return {
        "complaint": {
            "id": out.id,
            "complaint_number": out.complaint_number,
            "title": out.title,
            "description": out.description,
            "category": out.category,
            "location": out.location,
            "village_id": out.village_id,
            "village_name": out.village_name,
            "department_id": out.department_id,
            "department_name": out.department_name,
            "assigned_officer_id": out.assigned_officer_id,
            "assigned_officer_name": out.assigned_officer_name,
            "assigned_officer_designation": out.assigned_officer_designation,
            "citizen_name": out.citizen_name if can_view_citizen_pii else "Restricted Citizen Record",
            "status": cur_status,
            "priority": out.priority.value if hasattr(out.priority, "value") else str(out.priority),
            "expected_resolution_date": c.expected_resolution_date.isoformat() if c.expected_resolution_date else None,
            "is_overdue": is_overdue,
            "delay_explanation": delay_explanation,
            "file_path": c.file_path,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "updated_at": c.updated_at.isoformat() if c.updated_at else None,
        },
        "timeline": timeline,
        "status_history": [
            {
                "id": h.id,
                "old_status": h.old_status,
                "new_status": h.new_status,
                "changed_by": h.changed_by,
                "remarks": h.remarks,
                "timestamp": h.timestamp.isoformat() if h.timestamp else None,
            }
            for h in history_rows
        ],
        "remarks": [
            {
                "id": r.id,
                "author_name": r.author_name,
                "author_role": r.author_role,
                "remark_type": r.remark_type,
                "is_internal": bool(r.is_internal),
                "content": r.content,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in remark_rows
        ],
        "clarifications": [
            {
                "id": cl.id,
                "message": cl.message,
                "status": cl.status,
                "requested_documents_note": cl.requested_documents_note,
                "created_at": cl.created_at.isoformat() if cl.created_at else None,
                "responses": [
                    {
                        "id": cr.id,
                        "response_text": cr.response_text,
                        "attachment_path": cr.attachment_path,
                        "attachment_name": cr.attachment_name,
                        "created_at": cr.created_at.isoformat() if cr.created_at else None,
                    }
                    for cr in cl.responses
                ],
            }
            for cl in clar_rows
        ],
        "resolution_report": (
            {
                "id": atr_row.id,
                "officer_name": atr_row.officer_name,
                "officer_designation": atr_row.officer_designation,
                "investigation_details": atr_row.investigation_details,
                "action_taken_report": atr_row.action_taken_report,
                "actions_performed": atr_row.actions_performed,
                "resolution_explanation": atr_row.resolution_explanation,
                "supporting_doc_path": atr_row.supporting_doc_path,
                "supporting_doc_name": atr_row.supporting_doc_name,
                "resolution_date": atr_row.resolution_date.isoformat() if atr_row.resolution_date else None,
            }
            if atr_row
            else None
        ),
        "appeals": [
            {
                "id": ap.id,
                "appeal_number": ap.appeal_number,
                "status": ap.status,
                "reason": ap.reason,
                "decision_reason": ap.decision_reason,
                "created_at": ap.created_at.isoformat() if ap.created_at else None,
                "decided_at": ap.decided_at.isoformat() if ap.decided_at else None,
            }
            for ap in appeal_rows
        ],
        "supporting_documents": supporting_docs,
    }

def _mirror_complaint_to_mongo(out: ComplaintOut, citizen_email: Optional[str] = None) -> None:
    payload = out.model_dump()
    payload["status"] = out.status.value if hasattr(out.status, "value") else str(out.status)
    payload["priority"] = out.priority.value if hasattr(out.priority, "value") else str(out.priority)
    if citizen_email:
        payload["citizen_email"] = citizen_email
    mongodb_service.upsert_complaint(payload)

def _mongo_doc_to_complaint_out(doc: Dict[str, Any]) -> ComplaintOut:
    raw_st = str(doc.get("status") or "SUBMITTED").upper()
    st_enum = ComplaintStatus[raw_st] if raw_st in ComplaintStatus.__members__ else ComplaintStatus.SUBMITTED
    raw_pr = str(doc.get("priority") or "MEDIUM").upper()
    pr_enum = ComplaintPriority[raw_pr] if raw_pr in ComplaintPriority.__members__ else ComplaintPriority.MEDIUM

    now = datetime.datetime.now(datetime.UTC)
    created_at = doc.get("created_at") or now
    updated_at = doc.get("updated_at") or created_at

    history_items = []
    for idx, h in enumerate(doc.get("history") or [], start=1):
        history_items.append(
            ComplaintStatusHistoryOut(
                id=int(h.get("id") or idx),
                old_status=h.get("old_status"),
                new_status=str(h.get("new_status") or st_enum.value),
                changed_by=str(h.get("changed_by") or "System"),
                remarks=h.get("remarks"),
                timestamp=h.get("timestamp") or created_at,
            )
        )

    return ComplaintOut(
        id=int(doc.get("id") or 0),
        complaint_number=str(doc.get("complaint_number") or ""),
        user_id=int(doc.get("user_id") or 0),
        village_id=doc.get("village_id"),
        department_id=doc.get("department_id"),
        assigned_officer_id=doc.get("assigned_officer_id"),
        category=str(doc.get("category") or "Other"),
        title=str(doc.get("title") or ""),
        description=str(doc.get("description") or ""),
        location=doc.get("location"),
        status=st_enum,
        priority=pr_enum,
        file_path=doc.get("file_path"),
        expected_resolution_date=doc.get("expected_resolution_date"),
        submission_channel=doc.get("submission_channel") or "WEB_PORTAL",
        channel_reference_id=doc.get("channel_reference_id"),
        source_language=doc.get("source_language") or "en",
        duplicate_score=doc.get("duplicate_score"),
        potential_duplicate_of_id=doc.get("potential_duplicate_of_id"),
        is_flagged_spam=bool(doc.get("is_flagged_spam", False)),
        spam_score=doc.get("spam_score"),
        spam_reason=doc.get("spam_reason"),
        review_status=doc.get("review_status") or "CLEAR",
        created_at=created_at,
        updated_at=updated_at,
        citizen_name=doc.get("citizen_name") or "Citizen",
        department_name=doc.get("department_name") or "Unassigned",
        assigned_officer_name=doc.get("assigned_officer_name"),
        assigned_officer_designation=doc.get("assigned_officer_designation"),
        village_name=doc.get("village_name") or "Gram Panchayat",
        history=history_items,
    )

def _build_complaint_out(c: Complaint) -> ComplaintOut:
    return ComplaintOut(
        id=c.id,
        complaint_number=c.complaint_number,
        user_id=c.user_id,
        village_id=c.village_id,
        department_id=c.department_id,
        assigned_officer_id=c.assigned_officer_id,
        category=c.category,
        title=c.title,
        description=c.description,
        location=c.location,
        status=c.status,
        priority=c.priority,
        file_path=c.file_path,
        expected_resolution_date=c.expected_resolution_date,
        submission_channel=c.submission_channel or "WEB_PORTAL",
        channel_reference_id=c.channel_reference_id,
        source_language=c.source_language or "en",
        duplicate_score=c.duplicate_score,
        potential_duplicate_of_id=c.potential_duplicate_of_id,
        is_flagged_spam=bool(c.is_flagged_spam),
        spam_score=c.spam_score,
        spam_reason=c.spam_reason,
        review_status=c.review_status or "CLEAR",
        created_at=c.created_at,
        updated_at=c.updated_at,
        citizen_name=c.citizen.name if c.citizen else "Citizen",
        department_name=c.department.name if c.department else "Unassigned",
        assigned_officer_name=c.assigned_officer.name if c.assigned_officer else None,
        assigned_officer_designation=c.assigned_officer.designation if c.assigned_officer else None,
        village_name=c.village.name if c.village else "Gram Panchayat",
        history=[
            ComplaintStatusHistoryOut(
                id=h.id,
                old_status=h.old_status,
                new_status=h.new_status,
                changed_by=h.changed_by,
                remarks=h.remarks,
                timestamp=h.timestamp
            )
            for h in c.history
        ]
    )
