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
from app.models.complaint import Complaint, ComplaintStatus, ComplaintPriority, ComplaintStatusHistory
from app.models.governance import Officer
from app.models.grievance_lifecycle import ResolutionReport
from app.schemas.complaint import ComplaintOut, ComplaintUpdate, ComplaintStatusHistoryOut
from app.services.notification_service import notify_event, get_category_sla_hours
from app.services.screening_service import screen_complaint_submission
from app.models.notification import NotificationCategory, NotificationSeverity
from app.utils.file_upload import save_uploaded_file

router = APIRouter(prefix="/complaints", tags=["Complaints"])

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
    c = None
    if complaint_id.isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(complaint_id)).first()
    if c:
        return db.query(ComplaintStatusHistory).filter(ComplaintStatusHistory.complaint_id == c.id).order_by(ComplaintStatusHistory.timestamp.asc()).all()

    if mongodb_service.connected:
        doc = mongodb_service.get_complaint(complaint_id)
        if doc:
            return _mongo_doc_to_complaint_out(doc).history

    raise HTTPException(status_code=404, detail="Complaint not found")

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
