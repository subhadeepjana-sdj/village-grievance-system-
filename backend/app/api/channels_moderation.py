"""
Phase 6 Multi-Channel Grievance Intake & Moderation Queue API:
  - POST  /api/complaints/check-duplicates         (Pre-submission duplicate helper)
  - POST  /api/channels/complaints                 (Walk-in Desk / Kiosk / Helpline multi-channel intake)
  - GET   /api/admin/moderation/flagged            (Human review queue for duplicate/spam flags)
  - PATCH /api/admin/moderation/{id}/resolve       (Human moderation resolution — never auto-rejects)
"""

import datetime
import random
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user
from app.api.complaints import _build_complaint_out, _mirror_complaint_to_mongo
from app.database.session import get_db
from app.models.complaint import Complaint, ComplaintPriority, ComplaintStatus, ComplaintStatusHistory
from app.models.department import Department
from app.models.notification import NotificationCategory, NotificationSeverity
from app.models.user import User, UserRole
from app.schemas.complaint import ComplaintOut
from app.services.notification_service import get_category_sla_hours, notify_event, record_audit_event
from app.services.routing_service import recommend_routing
from app.services.screening_service import find_duplicate_candidates, screen_complaint_submission
from app.utils.security import get_password_hash

router = APIRouter(tags=["Multi-Channel Intake & Moderation"])

ALLOWED_CHANNELS = {"WEB_PORTAL", "WALK_IN_DESK", "KIOSK_API", "HELPLINE_ASSISTED"}


class DuplicateCheckRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5, max_length=4000)
    category: Optional[str] = Field(None, max_length=100)
    location: Optional[str] = Field(None, max_length=200)


class ChannelComplaintCreate(BaseModel):
    submission_channel: str = Field("WALK_IN_DESK", max_length=40)
    channel_reference_id: Optional[str] = Field(None, max_length=120)
    source_language: str = Field("en", max_length=10)
    citizen_email: Optional[str] = Field(None, max_length=160)
    citizen_name: Optional[str] = Field(None, max_length=120)
    citizen_phone: Optional[str] = Field(None, max_length=32)
    title: str = Field(..., min_length=3, max_length=200)
    category: str = Field(..., min_length=2, max_length=100)
    description: str = Field(..., min_length=5, max_length=4000)
    location: Optional[str] = Field(None, max_length=200)
    priority: str = Field("MEDIUM", max_length=20)
    department_id: Optional[int] = None


class ModerationResolutionRequest(BaseModel):
    action: str = Field(..., description="APPROVE_VALID | MARK_DUPLICATE | MARK_SPAM_INVALID")
    moderator_note: str = Field(..., min_length=3, max_length=1000)
    reject_complaint: bool = False


def _require_staff_moderator(user: User):
    if user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.DEPARTMENT_OFFICIAL):
        raise HTTPException(status_code=403, detail="Unauthorized for moderation or multi-channel intake.")


def _gen_complaint_number() -> str:
    return f"GRV-{datetime.datetime.now().year}-{random.randint(100000, 999999)}"


@router.post("/complaints/check-duplicates")
def check_potential_duplicates(
    payload: DuplicateCheckRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    matches = find_duplicate_candidates(
        db,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        location=payload.location,
        limit=3,
    )
    return {"matches": matches}


@router.post("/channels/complaints", response_model=ComplaintOut, status_code=201)
def ingest_channel_complaint(
    payload: ChannelComplaintCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ingest walk-in desk, assisted helpline, or kiosk complaints preserving verbatim original text."""
    _require_staff_moderator(current_user)
    channel = (payload.submission_channel or "WALK_IN_DESK").strip().upper()
    if channel not in ALLOWED_CHANNELS:
        raise HTTPException(status_code=422, detail=f"Unsupported submission_channel. Allowed: {sorted(ALLOWED_CHANNELS)}")

    # Resolve or register complainant user record cleanly
    target_user = None
    if payload.citizen_email:
        target_user = db.query(User).filter(User.email.ilike(payload.citizen_email.strip())).first()
    if not target_user and payload.citizen_phone:
        target_user = db.query(User).filter(User.phone == payload.citizen_phone.strip()).first()
    if not target_user:
        # Bind to walk-in synthetic or current operator if no email supplied
        if payload.citizen_email:
            target_user = User(
                name=(payload.citizen_name or "Walk-In Citizen").strip(),
                email=payload.citizen_email.strip().lower(),
                phone=payload.citizen_phone.strip() if payload.citizen_phone else None,
                password_hash=get_password_hash("WalkInTemp!2026"),
                role=UserRole.CITIZEN,
            )
            db.add(target_user)
            db.flush()
        else:
            target_user = current_user

    resolved_dept_id = payload.department_id
    assigned_officer_id = None
    if not resolved_dept_id:
        recs = recommend_routing(
            db,
            category=payload.category,
            title=payload.title,
            description=payload.description,
            location=payload.location,
            limit=1,
        )
        if recs:
            resolved_dept_id = recs[0]["department_id"]
            assigned_officer_id = recs[0].get("officer_id")
        else:
            dept = db.query(Department).first()
            resolved_dept_id = dept.id if dept else None

    try:
        p_enum = ComplaintPriority(payload.priority.upper())
    except ValueError:
        p_enum = ComplaintPriority.MEDIUM

    sla_policy = get_category_sla_hours(db, payload.category)
    sla_hours = getattr(sla_policy, "sla_hours", 48) or 48
    expected_deadline = datetime.datetime.utcnow() + datetime.timedelta(hours=sla_hours)

    screening = screen_complaint_submission(
        db,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        location=payload.location,
    )

    c = Complaint(
        complaint_number=_gen_complaint_number(),
        user_id=target_user.id,
        department_id=resolved_dept_id,
        assigned_officer_id=assigned_officer_id,
        category=payload.category.strip(),
        title=payload.title.strip(),
        description=payload.description.strip(),  # Preserved verbatim without machine overwrite
        location=payload.location.strip() if payload.location else None,
        status=ComplaintStatus.SUBMITTED,
        priority=p_enum,
        expected_resolution_date=expected_deadline,
        submission_channel=channel,
        channel_reference_id=payload.channel_reference_id.strip() if payload.channel_reference_id else None,
        source_language=(payload.source_language or "en")[:10],
        duplicate_score=screening["duplicate_score"],
        potential_duplicate_of_id=screening["potential_duplicate_of_id"],
        is_flagged_spam=screening["is_flagged_spam"],
        spam_score=screening["spam_score"],
        spam_reason=screening["spam_reason"],
        review_status=screening["review_status"],
    )
    db.add(c)
    db.flush()

    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=None,
            new_status=ComplaintStatus.SUBMITTED.value,
            changed_by=current_user.name,
            remarks=f"Logged via {channel} (ref: {c.channel_reference_id or 'N/A'}).",
        )
    )
    db.commit()
    db.refresh(c)

    out = _build_complaint_out(c)
    _mirror_complaint_to_mongo(out, citizen_email=target_user.email)

    if screening["review_status"] == "PENDING_REVIEW":
        notify_event(
            db,
            title=f"Moderation Alert on {c.complaint_number} ({channel})",
            message=f"Flagged for human check: {screening['spam_reason'] or 'High semantic similarity to prior complaint'}",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.WARNING.value,
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url="/panchayat/dashboard",
            action_label="Review Flagged Item",
            requires_action=True,
        )

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="CHANNEL_COMPLAINT_CREATED",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor=current_user,
        description=f"Ingested complaint {c.complaint_number} via {channel}",
    )
    return out


@router.get("/admin/moderation/flagged", response_model=List[ComplaintOut])
def list_flagged_complaints(
    review_status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_staff_moderator(current_user)
    q = (
        db.query(Complaint)
        .options(
            joinedload(Complaint.citizen),
            joinedload(Complaint.department),
            joinedload(Complaint.assigned_officer),
        )
        .filter(
            (Complaint.review_status != "CLEAR")
            | (Complaint.is_flagged_spam.is_(True))
            | (Complaint.potential_duplicate_of_id.isnot(None))
        )
    )
    if review_status and review_status.upper() != "ALL":
        q = q.filter(Complaint.review_status == review_status.upper())
    rows = q.order_by(Complaint.created_at.desc()).limit(100).all()
    return [_build_complaint_out(c) for c in rows]


@router.patch("/admin/moderation/{complaint_id}/resolve", response_model=ComplaintOut)
def resolve_moderation_flag(
    complaint_id: str,
    payload: ModerationResolutionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF):
        raise HTTPException(status_code=403, detail="Only Admin or Panchayat Staff can finalize moderation reviews.")

    c = None
    if str(complaint_id).isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(str(complaint_id))).first()
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    action = payload.action.strip().upper()
    mapping = {
        "APPROVE_VALID": "CONFIRMED_VALID",
        "MARK_DUPLICATE": "CONFIRMED_DUPLICATE",
        "MARK_SPAM_INVALID": "MARKED_INVALID",
    }
    if action not in mapping:
        raise HTTPException(status_code=422, detail=f"Invalid action. Must be one of {list(mapping.keys())}.")

    c.review_status = mapping[action]
    if action == "APPROVE_VALID":
        c.is_flagged_spam = False

    old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
    if payload.reject_complaint and action in ("MARK_DUPLICATE", "MARK_SPAM_INVALID"):
        c.status = ComplaintStatus.REJECTED

    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=c.status.value if hasattr(c.status, "value") else str(c.status),
            changed_by=current_user.name,
            remarks=f"Moderation ({c.review_status}): {payload.moderator_note.strip()}",
        )
    )
    db.commit()
    db.refresh(c)

    out = _build_complaint_out(c)
    _mirror_complaint_to_mongo(out, citizen_email=c.citizen.email if c.citizen else None)
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="MODERATION_DECISION",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor=current_user,
        new_value=c.review_status,
        description=f"Moderator {current_user.name} set {c.complaint_number} review_status={c.review_status}: {payload.moderator_note.strip()}",
    )
    return out
