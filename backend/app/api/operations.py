"""
Phase 2 Operations REST API:
  - Configurable Routing Rules & Department/Officer Recommendation + Override
  - Structured Complaint Transfer History (`GET /api/complaints/{id}/transfers`)
  - Escalation Rules, Complaint Escalation History, Manual Escalate & Idempotent Sweep/Cron
"""

import datetime
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user, get_optional_current_user
from app.api.complaints import _build_complaint_out, _mirror_complaint_to_mongo
from app.config import settings
from app.database.session import get_db
from app.models.complaint import Complaint, ComplaintStatus, ComplaintStatusHistory
from app.models.department import Department
from app.models.governance import (
    BackgroundJobRun,
    ComplaintEscalation,
    ComplaintTransfer,
    EscalationRule,
    Officer,
    OfficerAssignment,
    RoutingRule,
)
from app.models.notification import NotificationCategory, NotificationSeverity
from app.models.user import User, UserRole
from app.schemas.complaint import ComplaintOut
from app.schemas.operations import (
    ApplyRoutingRequest,
    BackgroundJobRunOut,
    ComplaintEscalationOut,
    ComplaintTransferOut,
    EscalationRuleCreate,
    EscalationRuleOut,
    EscalationRuleUpdate,
    ManualEscalateRequest,
    RoutingRecommendationOut,
    RoutingRuleCreate,
    RoutingRuleOut,
    RoutingRuleUpdate,
)
from app.services.notification_service import notify_event, record_audit_event
from app.services.routing_service import _parse_keywords, recommend_routing
from app.services.scheduler_service import run_escalation_and_sla_sweep

router = APIRouter(tags=["Routing, Transfers & Escalations"])

STAFF_ROLES = (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.DEPARTMENT_OFFICIAL)


def _require_admin_or_staff(user: User) -> None:
    if user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF):
        raise HTTPException(status_code=403, detail="Admin or Panchayat Staff role required.")


def _find_complaint(db: Session, complaint_id: str) -> Complaint:
    c = None
    if str(complaint_id).isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(str(complaint_id))).first()
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    return c


def _format_routing_rule(r: RoutingRule) -> RoutingRuleOut:
    return RoutingRuleOut(
        id=r.id,
        name=r.name,
        category=r.category,
        keywords=_parse_keywords(r.keywords_json),
        location_pattern=r.location_pattern,
        target_department_id=r.target_department_id,
        target_department_name=r.target_department.name if r.target_department else None,
        target_officer_id=r.target_officer_id,
        target_officer_name=r.target_officer.name if r.target_officer else None,
        priority_weight=r.priority_weight,
        is_active=bool(r.is_active),
        created_at=r.created_at,
        updated_at=r.updated_at or r.created_at,
    )


def _format_escalation_rule(r: EscalationRule) -> EscalationRuleOut:
    return EscalationRuleOut(
        id=r.id,
        name=r.name,
        category=r.category,
        level=r.level,
        trigger_after_hours=r.trigger_after_hours,
        target_role=r.target_role,
        target_officer_id=r.target_officer_id,
        target_officer_name=r.target_officer.name if r.target_officer else None,
        notify_citizen=bool(r.notify_citizen),
        is_active=bool(r.is_active),
        created_at=r.created_at,
    )


def _format_escalation(e: ComplaintEscalation) -> ComplaintEscalationOut:
    return ComplaintEscalationOut(
        id=e.id,
        complaint_id=e.complaint_id,
        complaint_number=e.complaint.complaint_number if e.complaint else None,
        complaint_title=e.complaint.title if e.complaint else None,
        rule_id=e.rule_id,
        rule_name=e.rule.name if e.rule else None,
        level=e.level,
        escalated_from_id=e.escalated_from_id,
        escalated_from_name=e.escalated_from.name if e.escalated_from else None,
        escalated_to_id=e.escalated_to_id,
        escalated_to_name=e.escalated_to.name if e.escalated_to else None,
        reason=e.reason,
        is_auto=bool(e.is_auto),
        resolved_at=e.resolved_at,
        created_at=e.created_at,
    )


# ------------------------------------------------------------------ #
#  1. AUTOMATIC DEPARTMENT ROUTING & OVERRIDES                        #
# ------------------------------------------------------------------ #

@router.get("/admin/routing-rules", response_model=List[RoutingRuleOut])
def list_routing_rules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (*STAFF_ROLES, UserRole.RESEARCHER):
        raise HTTPException(status_code=403, detail="Unauthorized to view routing rules.")
    rows = (
        db.query(RoutingRule)
        .options(joinedload(RoutingRule.target_department), joinedload(RoutingRule.target_officer))
        .order_by(RoutingRule.priority_weight.desc(), RoutingRule.id.asc())
        .all()
    )
    return [_format_routing_rule(r) for r in rows]


@router.post("/admin/routing-rules", response_model=RoutingRuleOut, status_code=201)
def create_routing_rule(
    payload: RoutingRuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can create routing rules.")
    if not db.query(Department).filter(Department.id == payload.target_department_id).first():
        raise HTTPException(status_code=404, detail="Target department not found.")
    if payload.target_officer_id is not None:
        if not db.query(Officer).filter(Officer.id == payload.target_officer_id, Officer.is_active.is_(True)).first():
            raise HTTPException(status_code=404, detail="Target officer not found or inactive.")

    rule = RoutingRule(
        name=payload.name.strip(),
        category=payload.category.strip() if payload.category else None,
        keywords_json=json.dumps([k.strip().lower() for k in payload.keywords if k.strip()]),
        location_pattern=payload.location_pattern.strip() if payload.location_pattern else None,
        target_department_id=payload.target_department_id,
        target_officer_id=payload.target_officer_id,
        priority_weight=payload.priority_weight,
        is_active=payload.is_active,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="ROUTING_RULE_CREATED",
        entity_type="routing_rule",
        entity_id=str(rule.id),
        actor=current_user,
        description=f"Created routing rule '{rule.name}' -> dept_id={rule.target_department_id}",
    )
    return _format_routing_rule(rule)


@router.patch("/admin/routing-rules/{rule_id}", response_model=RoutingRuleOut)
def update_routing_rule(
    rule_id: int,
    payload: RoutingRuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can modify routing rules.")
    rule = db.query(RoutingRule).filter(RoutingRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Routing rule not found.")

    if payload.name is not None:
        rule.name = payload.name.strip()
    if payload.category is not None:
        rule.category = payload.category.strip() or None
    if payload.keywords is not None:
        rule.keywords_json = json.dumps([k.strip().lower() for k in payload.keywords if k.strip()])
    if payload.location_pattern is not None:
        rule.location_pattern = payload.location_pattern.strip() or None
    if payload.target_department_id is not None:
        if not db.query(Department).filter(Department.id == payload.target_department_id).first():
            raise HTTPException(status_code=404, detail="Department not found.")
        rule.target_department_id = payload.target_department_id
    if payload.target_officer_id is not None:
        rule.target_officer_id = payload.target_officer_id
    if payload.priority_weight is not None:
        rule.priority_weight = payload.priority_weight
    if payload.is_active is not None:
        rule.is_active = payload.is_active

    rule.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(rule)
    return _format_routing_rule(rule)


@router.get("/admin/complaints/{complaint_id}/recommend-routing", response_model=List[RoutingRecommendationOut])
def get_routing_recommendation(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_staff(current_user)
    c = _find_complaint(db, complaint_id)
    recs = recommend_routing(
        db,
        category=c.category,
        title=c.title,
        description=c.description,
        location=c.location,
    )
    return [RoutingRecommendationOut(**r) for r in recs]


@router.post("/admin/complaints/{complaint_id}/apply-routing", response_model=ComplaintOut)
def apply_or_override_routing(
    complaint_id: str,
    payload: ApplyRoutingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_staff(current_user)
    c = _find_complaint(db, complaint_id)
    dept = db.query(Department).filter(Department.id == payload.department_id).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Selected department not found.")

    officer = None
    if payload.officer_id is not None:
        officer = db.query(Officer).filter(Officer.id == payload.officer_id).first()
        if not officer or not officer.is_active:
            raise HTTPException(status_code=400, detail="Selected officer is inactive or does not exist.")

    now = datetime.datetime.utcnow()
    old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
    old_dept_name = c.department.name if c.department else "Unassigned"

    c.department_id = dept.id
    if officer:
        for prev in db.query(OfficerAssignment).filter(OfficerAssignment.complaint_id == c.id, OfficerAssignment.is_active.is_(True)).all():
            prev.is_active = False
            prev.unassigned_at = now
        c.assigned_officer_id = officer.id
        db.add(
            OfficerAssignment(
                complaint_id=c.id,
                officer_id=officer.id,
                assigned_by_id=current_user.id,
                assignment_reason=("Routing Override: " if payload.is_override else "Auto Routing: ") + payload.reason.strip(),
                is_active=True,
                assigned_at=now,
            )
        )

    if c.status in (ComplaintStatus.SUBMITTED, ComplaintStatus.ACKNOWLEDGED):
        c.status = ComplaintStatus.ASSIGNED
    c.updated_at = now
    new_st = c.status.value if hasattr(c.status, "value") else str(c.status)

    action_label = "Routing Overridden" if payload.is_override else "Auto Routing Applied"
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=new_st,
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=f"{action_label}: {old_dept_name} -> {dept.name}" + (f" (Officer: {officer.name})" if officer else "") + f". Reason: {payload.reason.strip()}",
        )
    )
    db.commit()
    db.refresh(c)

    out = _build_complaint_out(c)
    _mirror_complaint_to_mongo(out, citizen_email=c.citizen.email if c.citizen else None)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="ROUTING_OVERRIDDEN" if payload.is_override else "ROUTING_APPLIED",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor=current_user,
        old_value=old_dept_name,
        new_value=dept.name,
        description=f"{action_label} for {c.complaint_number}: {payload.reason.strip()}",
    )
    return out


# ------------------------------------------------------------------ #
#  2. TRANSFER HISTORY                                                #
# ------------------------------------------------------------------ #

@router.get("/complaints/{complaint_id}/transfers", response_model=List[ComplaintTransferOut])
def list_complaint_transfers(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role == UserRole.CITIZEN and c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to this complaint's transfer history.")

    rows = (
        db.query(ComplaintTransfer)
        .options(
            joinedload(ComplaintTransfer.from_department),
            joinedload(ComplaintTransfer.to_department),
            joinedload(ComplaintTransfer.from_officer),
            joinedload(ComplaintTransfer.to_officer),
            joinedload(ComplaintTransfer.transferred_by),
        )
        .filter(ComplaintTransfer.complaint_id == c.id)
        .order_by(ComplaintTransfer.transferred_at.desc())
        .all()
    )
    return [
        ComplaintTransferOut(
            id=r.id,
            complaint_id=r.complaint_id,
            complaint_number=c.complaint_number,
            from_department_id=r.from_department_id,
            from_department_name=r.from_department.name if r.from_department else "Unassigned",
            to_department_id=r.to_department_id,
            to_department_name=r.to_department.name if r.to_department else None,
            from_officer_id=r.from_officer_id,
            from_officer_name=r.from_officer.name if r.from_officer else None,
            to_officer_id=r.to_officer_id,
            to_officer_name=r.to_officer.name if r.to_officer else None,
            transferred_by_id=r.transferred_by_id,
            transferred_by_name=r.transferred_by.name if r.transferred_by else None,
            reason=r.reason,
            transferred_at=r.transferred_at,
        )
        for r in rows
    ]


# ------------------------------------------------------------------ #
#  3. ESCALATION RULES, ESCALATIONS & CRON/SWEEP ENDPOINTS            #
# ------------------------------------------------------------------ #

@router.get("/admin/escalation-rules", response_model=List[EscalationRuleOut])
def list_escalation_rules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (*STAFF_ROLES, UserRole.RESEARCHER):
        raise HTTPException(status_code=403, detail="Unauthorized to view escalation rules.")
    rows = (
        db.query(EscalationRule)
        .options(joinedload(EscalationRule.target_officer))
        .order_by(EscalationRule.category.asc(), EscalationRule.level.asc())
        .all()
    )
    return [_format_escalation_rule(r) for r in rows]


@router.post("/admin/escalation-rules", response_model=EscalationRuleOut, status_code=201)
def create_escalation_rule(
    payload: EscalationRuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can configure escalation rules.")
    if payload.target_officer_id is not None:
        if not db.query(Officer).filter(Officer.id == payload.target_officer_id, Officer.is_active.is_(True)).first():
            raise HTTPException(status_code=404, detail="Target officer not found or inactive.")

    rule = EscalationRule(
        name=payload.name.strip(),
        category=payload.category.strip() or "Default",
        level=payload.level,
        trigger_after_hours=payload.trigger_after_hours,
        target_role=payload.target_role.strip().upper(),
        target_officer_id=payload.target_officer_id,
        notify_citizen=payload.notify_citizen,
        is_active=payload.is_active,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="ESCALATION_RULE_CREATED",
        entity_type="escalation_rule",
        entity_id=str(rule.id),
        actor=current_user,
        description=f"Escalation Rule L{rule.level} '{rule.name}' ({rule.category}, +{rule.trigger_after_hours}h)",
    )
    return _format_escalation_rule(rule)


@router.patch("/admin/escalation-rules/{rule_id}", response_model=EscalationRuleOut)
def update_escalation_rule(
    rule_id: int,
    payload: EscalationRuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can modify escalation rules.")
    rule = db.query(EscalationRule).filter(EscalationRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Escalation rule not found.")

    if payload.name is not None:
        rule.name = payload.name.strip()
    if payload.category is not None:
        rule.category = payload.category.strip()
    if payload.level is not None:
        rule.level = payload.level
    if payload.trigger_after_hours is not None:
        rule.trigger_after_hours = payload.trigger_after_hours
    if payload.target_role is not None:
        rule.target_role = payload.target_role.strip().upper()
    if payload.target_officer_id is not None:
        rule.target_officer_id = payload.target_officer_id
    if payload.notify_citizen is not None:
        rule.notify_citizen = payload.notify_citizen
    if payload.is_active is not None:
        rule.is_active = payload.is_active

    db.commit()
    db.refresh(rule)
    return _format_escalation_rule(rule)


@router.get("/admin/escalations", response_model=List[ComplaintEscalationOut])
def list_all_escalations(
    level: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (*STAFF_ROLES, UserRole.APPELLATE_OFFICER):
        raise HTTPException(status_code=403, detail="Unauthorized to view escalations.")
    q = db.query(ComplaintEscalation).options(
        joinedload(ComplaintEscalation.complaint),
        joinedload(ComplaintEscalation.rule),
        joinedload(ComplaintEscalation.escalated_from),
        joinedload(ComplaintEscalation.escalated_to),
    )
    if level is not None:
        q = q.filter(ComplaintEscalation.level == level)
    rows = q.order_by(ComplaintEscalation.created_at.desc()).all()
    return [_format_escalation(r) for r in rows]


@router.get("/complaints/{complaint_id}/escalations", response_model=List[ComplaintEscalationOut])
def list_complaint_escalations(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role == UserRole.CITIZEN and c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access.")
    rows = (
        db.query(ComplaintEscalation)
        .options(
            joinedload(ComplaintEscalation.complaint),
            joinedload(ComplaintEscalation.rule),
            joinedload(ComplaintEscalation.escalated_from),
            joinedload(ComplaintEscalation.escalated_to),
        )
        .filter(ComplaintEscalation.complaint_id == c.id)
        .order_by(ComplaintEscalation.level.asc(), ComplaintEscalation.created_at.desc())
        .all()
    )
    return [_format_escalation(r) for r in rows]


@router.post("/admin/complaints/{complaint_id}/escalate", response_model=ComplaintEscalationOut, status_code=201)
def manually_escalate_complaint(
    complaint_id: str,
    payload: ManualEscalateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Staff, Official, or Admin role required.")
    c = _find_complaint(db, complaint_id)

    if db.query(ComplaintEscalation).filter(
        ComplaintEscalation.complaint_id == c.id,
        ComplaintEscalation.level == payload.level,
    ).first():
        raise HTTPException(status_code=409, detail=f"Level {payload.level} escalation already exists for {c.complaint_number}.")

    target_off = None
    if payload.escalate_to_officer_id is not None:
        target_off = db.query(Officer).filter(
            Officer.id == payload.escalate_to_officer_id, Officer.is_active.is_(True)
        ).first()
        if not target_off:
            raise HTTPException(status_code=404, detail="Target escalation officer not found or inactive.")

    esc = ComplaintEscalation(
        complaint_id=c.id,
        level=payload.level,
        escalated_from_id=c.assigned_officer_id,
        escalated_to_id=target_off.id if target_off else None,
        reason=payload.reason.strip(),
        is_auto=False,
    )
    db.add(esc)
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=c.status.value if hasattr(c.status, "value") else str(c.status),
            new_status=c.status.value if hasattr(c.status, "value") else str(c.status),
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=f"Manual Escalation Level {payload.level}: {payload.reason.strip()}",
        )
    )
    db.commit()
    db.refresh(esc)

    notify_event(
        db,
        title=f"Manual Escalation Level {payload.level}: {c.complaint_number}",
        message=payload.reason.strip(),
        category=NotificationCategory.DEADLINE_ESCALATION.value,
        severity=NotificationSeverity.CRITICAL.value,
        recipient_id=(target_off.user_id if target_off and target_off.user_id else None),
        recipient_role="ADMIN",
        related_complaint_id=c.id,
        related_complaint_number=c.complaint_number,
        action_url=f"/admin/complaints/{c.id}",
        action_label="Review escalation",
        requires_action=True,
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="COMPLAINT_MANUAL_ESCALATED",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor=current_user,
        new_value=f"Level {payload.level}",
        description=payload.reason.strip(),
    )
    return _format_escalation(esc)


@router.post("/admin/escalations/run-sweep")
def trigger_manual_escalation_sweep(
    run_key: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_staff(current_user)
    return run_escalation_and_sla_sweep(db, trigger_source="admin_sweep", run_key=run_key, actor_user=current_user)


@router.post("/system/cron/run-jobs")
def run_scheduled_cron_jobs(
    run_key: Optional[str] = Query(None),
    x_cron_secret: Optional[str] = Header(None, alias="X-Cron-Secret"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    """Idempotent cron endpoint callable via Vercel/OS Cron (`X-Cron-Secret`) or Admin JWT."""
    authorized = False
    if current_user and current_user.role == UserRole.ADMIN:
        authorized = True
    elif settings.CRON_SECRET and x_cron_secret and x_cron_secret == settings.CRON_SECRET:
        authorized = True

    if not authorized:
        raise HTTPException(status_code=403, detail="Valid Admin JWT or configured X-Cron-Secret required.")

    return run_escalation_and_sla_sweep(db, trigger_source="cron", run_key=run_key, actor_user=current_user)


@router.get("/admin/system/job-runs", response_model=List[BackgroundJobRunOut])
def list_background_job_runs(
    limit: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_staff(current_user)
    return (
        db.query(BackgroundJobRun)
        .order_by(BackgroundJobRun.started_at.desc())
        .limit(limit)
        .all()
    )
