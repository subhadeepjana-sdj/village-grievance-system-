"""
Phase 1 Governance REST API:
  - Nodal Grievance Officers & Officer Directory (CRUD, search/filter, activation, bulk reassignment)
  - Complaint Officer Assignment with historical preservation (`officer_assignments`)
  - Appellate Authorities Management & Independent Appeal Review Trail (`appeal_reviews`)
"""

import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user, _mirror_user_to_mongo
from app.api.complaints import _build_complaint_out, _mirror_complaint_to_mongo
from app.database.session import get_db
from app.models.complaint import Complaint, ComplaintStatus, ComplaintStatusHistory
from app.models.department import Department
from app.models.governance import AppealReview, AppellateAuthority, Officer, OfficerAssignment
from app.models.grievance_lifecycle import Appeal
from app.models.notification import NotificationCategory, NotificationSeverity
from app.models.user import User, UserRole
from app.models.village import Village
from app.schemas.complaint import ComplaintOut
from app.schemas.governance import (
    AppealReviewOut,
    AppellateAuthorityCreate,
    AppellateAuthorityOut,
    AppellateAuthorityUpdate,
    ComplaintAssignOfficerRequest,
    OfficerAssignmentOut,
    OfficerCreate,
    OfficerOut,
    OfficerReassignRequest,
    OfficerStatusUpdate,
    OfficerUpdate,
)
from app.services.notification_service import notify_event, record_audit_event
from app.utils.security import get_password_hash

router = APIRouter(tags=["Governance & Officers"])

DIRECTORY_READ_ROLES = (
    UserRole.ADMIN,
    UserRole.PANCHAYAT_STAFF,
    UserRole.DEPARTMENT_OFFICIAL,
    UserRole.APPELLATE_OFFICER,
    UserRole.RESEARCHER,
)


def _require_directory_access(user: User) -> None:
    if user.role not in DIRECTORY_READ_ROLES:
        raise HTTPException(status_code=403, detail="Staff, Official, Appellate, or Admin role required.")


def _require_admin(user: User) -> None:
    if user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Administrator role required.")


def _find_complaint(db: Session, complaint_id: str) -> Complaint:
    c = None
    if complaint_id.isdigit():
        c = db.query(Complaint).filter(Complaint.id == int(complaint_id)).first()
    if not c:
        c = db.query(Complaint).filter(Complaint.complaint_number.ilike(complaint_id)).first()
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    return c


def _format_officer(db: Session, off: Officer) -> OfficerOut:
    active_count = (
        db.query(Complaint)
        .filter(
            Complaint.assigned_officer_id == off.id,
            ~Complaint.status.in_([ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED, ComplaintStatus.REJECTED]),
        )
        .count()
    )
    resolved_count = (
        db.query(Complaint)
        .filter(
            Complaint.assigned_officer_id == off.id,
            Complaint.status.in_([ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED]),
        )
        .count()
    )
    is_appellate = (
        db.query(AppellateAuthority)
        .filter(AppellateAuthority.officer_id == off.id, AppellateAuthority.is_active.is_(True))
        .first()
        is not None
    )
    return OfficerOut(
        id=off.id,
        user_id=off.user_id,
        department_id=off.department_id,
        department_name=off.department.name if off.department else None,
        village_id=off.village_id,
        village_name=off.village.name if off.village else None,
        name=off.name,
        designation=off.designation,
        responsibilities=off.responsibilities,
        jurisdiction=off.jurisdiction,
        phone=off.phone,
        email=off.email,
        is_nodal_officer=bool(off.is_nodal_officer),
        is_active=bool(off.is_active),
        active_complaint_count=active_count,
        resolved_complaint_count=resolved_count,
        is_appellate_authority=is_appellate,
        created_at=off.created_at,
        updated_at=off.updated_at or off.created_at,
    )


def _format_assignment(a: OfficerAssignment) -> OfficerAssignmentOut:
    return OfficerAssignmentOut(
        id=a.id,
        complaint_id=a.complaint_id,
        complaint_number=a.complaint.complaint_number if a.complaint else None,
        officer_id=a.officer_id,
        officer_name=a.officer.name if a.officer else None,
        officer_designation=a.officer.designation if a.officer else None,
        department_name=a.officer.department.name if a.officer and a.officer.department else None,
        assigned_by_id=a.assigned_by_id,
        assigned_by_name=a.assigned_by.name if a.assigned_by else None,
        assignment_reason=a.assignment_reason,
        is_active=bool(a.is_active),
        assigned_at=a.assigned_at,
        unassigned_at=a.unassigned_at,
    )


def _format_appellate(auth: AppellateAuthority) -> AppellateAuthorityOut:
    return AppellateAuthorityOut(
        id=auth.id,
        officer_id=auth.officer_id,
        user_id=auth.officer.user_id if auth.officer else None,
        officer_name=auth.officer.name if auth.officer else None,
        officer_designation=auth.officer.designation if auth.officer else None,
        officer_email=auth.officer.email if auth.officer else None,
        officer_phone=auth.officer.phone if auth.officer else None,
        department_id=auth.department_id,
        department_name=auth.department.name if auth.department else "All Departments (Apex)",
        authority_level=auth.authority_level,
        jurisdiction=auth.jurisdiction or (auth.officer.jurisdiction if auth.officer else None),
        is_active=bool(auth.is_active),
        designated_by_id=auth.designated_by_id,
        created_at=auth.created_at,
        updated_at=auth.updated_at or auth.created_at,
    )


# ------------------------------------------------------------------ #
#  1. OFFICER DIRECTORY & NODAL OFFICERS                              #
# ------------------------------------------------------------------ #

@router.get("/admin/officers", response_model=List[OfficerOut])
def list_officers(
    search: Optional[str] = Query(None),
    department_id: Optional[int] = Query(None),
    is_nodal_officer: Optional[bool] = Query(None),
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_directory_access(current_user)
    q = db.query(Officer).options(joinedload(Officer.department), joinedload(Officer.village))

    if department_id is not None:
        q = q.filter(Officer.department_id == department_id)
    if is_nodal_officer is not None:
        q = q.filter(Officer.is_nodal_officer.is_(is_nodal_officer))
    if is_active is not None:
        q = q.filter(Officer.is_active.is_(is_active))

    rows = q.order_by(Officer.is_nodal_officer.desc(), Officer.name.asc()).all()
    if search and search.strip():
        s = search.strip().lower()
        rows = [
            o
            for o in rows
            if s in o.name.lower()
            or s in o.designation.lower()
            or s in o.email.lower()
            or s in (o.jurisdiction or "").lower()
            or s in (o.responsibilities or "").lower()
            or (o.department and s in o.department.name.lower())
        ]
    return [_format_officer(db, o) for o in rows]


@router.get("/admin/officers/{officer_id}", response_model=OfficerOut)
def get_officer_detail(
    officer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_directory_access(current_user)
    off = (
        db.query(Officer)
        .options(joinedload(Officer.department), joinedload(Officer.village))
        .filter(Officer.id == officer_id)
        .first()
    )
    if not off:
        raise HTTPException(status_code=404, detail="Officer not found.")
    return _format_officer(db, off)


@router.post("/admin/officers", response_model=OfficerOut, status_code=201)
def create_officer(
    payload: OfficerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)

    norm_email = payload.email.strip().lower()
    if db.query(Officer).filter(Officer.email == norm_email).first():
        raise HTTPException(status_code=409, detail="An officer with this email already exists.")

    if payload.department_id is not None:
        if not db.query(Department).filter(Department.id == payload.department_id).first():
            raise HTTPException(status_code=404, detail="Selected department does not exist.")
    if payload.village_id is not None:
        if not db.query(Village).filter(Village.id == payload.village_id).first():
            raise HTTPException(status_code=404, detail="Selected village does not exist.")

    linked_user_id = payload.user_id
    if linked_user_id is None:
        existing_user = db.query(User).filter(User.email == norm_email).first()
        if existing_user:
            linked_user_id = existing_user.id
        elif payload.create_user_account:
            role_key = payload.user_role.strip().upper()
            if role_key not in (
                UserRole.DEPARTMENT_OFFICIAL.value,
                UserRole.APPELLATE_OFFICER.value,
                UserRole.PANCHAYAT_STAFF.value,
            ):
                raise HTTPException(status_code=422, detail="Invalid role for officer user account.")
            raw_pw = (payload.initial_password or "").strip()
            if len(raw_pw) < 8:
                raise HTTPException(status_code=422, detail="Initial password (min 8 chars) is required to create an officer login account.")
            new_user = User(
                name=payload.name.strip(),
                email=norm_email,
                phone=payload.phone.strip() if payload.phone else None,
                password_hash=get_password_hash(raw_pw),
                role=UserRole[role_key],
                department_id=payload.department_id,
                village_id=payload.village_id,
            )
            db.add(new_user)
            db.flush()
            _mirror_user_to_mongo(new_user)
            linked_user_id = new_user.id

    if linked_user_id is not None:
        already_linked = db.query(Officer).filter(Officer.user_id == linked_user_id).first()
        if already_linked:
            raise HTTPException(status_code=409, detail="That user account is already linked to another officer.")

    off = Officer(
        user_id=linked_user_id,
        department_id=payload.department_id,
        village_id=payload.village_id,
        name=payload.name.strip(),
        designation=payload.designation.strip(),
        responsibilities=payload.responsibilities.strip() if payload.responsibilities else None,
        jurisdiction=payload.jurisdiction.strip() if payload.jurisdiction else None,
        phone=payload.phone.strip() if payload.phone else None,
        email=norm_email,
        is_nodal_officer=bool(payload.is_nodal_officer),
        is_active=bool(payload.is_active),
    )
    db.add(off)
    db.commit()
    db.refresh(off)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="OFFICER_CREATED",
        entity_type="officer",
        entity_id=str(off.id),
        actor=current_user,
        new_value=off.email,
        description=f"Added officer '{off.name}' ({off.designation}, nodal={off.is_nodal_officer})",
    )
    return _format_officer(db, off)


@router.patch("/admin/officers/{officer_id}", response_model=OfficerOut)
def update_officer(
    officer_id: int,
    payload: OfficerUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)
    off = db.query(Officer).filter(Officer.id == officer_id).first()
    if not off:
        raise HTTPException(status_code=404, detail="Officer not found.")

    if payload.department_id is not None:
        if not db.query(Department).filter(Department.id == payload.department_id).first():
            raise HTTPException(status_code=404, detail="Selected department does not exist.")
        off.department_id = payload.department_id
        if off.user_id:
            u = db.query(User).filter(User.id == off.user_id).first()
            if u:
                u.department_id = payload.department_id
    if payload.village_id is not None:
        if not db.query(Village).filter(Village.id == payload.village_id).first():
            raise HTTPException(status_code=404, detail="Selected village does not exist.")
        off.village_id = payload.village_id
    if payload.name is not None:
        off.name = payload.name.strip()
    if payload.designation is not None:
        off.designation = payload.designation.strip()
    if payload.responsibilities is not None:
        off.responsibilities = payload.responsibilities.strip() or None
    if payload.jurisdiction is not None:
        off.jurisdiction = payload.jurisdiction.strip() or None
    if payload.phone is not None:
        off.phone = payload.phone.strip() or None
    if payload.is_nodal_officer is not None:
        off.is_nodal_officer = bool(payload.is_nodal_officer)
    if payload.is_active is not None:
        off.is_active = bool(payload.is_active)

    off.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(off)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="OFFICER_UPDATED",
        entity_type="officer",
        entity_id=str(off.id),
        actor=current_user,
        description=f"Updated officer '{off.name}' (nodal={off.is_nodal_officer}, active={off.is_active})",
    )
    return _format_officer(db, off)


@router.patch("/admin/officers/{officer_id}/status", response_model=OfficerOut)
def set_officer_active_status(
    officer_id: int,
    payload: OfficerStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)
    off = db.query(Officer).filter(Officer.id == officer_id).first()
    if not off:
        raise HTTPException(status_code=404, detail="Officer not found.")

    old_val = str(off.is_active)
    off.is_active = bool(payload.is_active)
    off.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(off)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="OFFICER_STATUS_CHANGED",
        entity_type="officer",
        entity_id=str(off.id),
        actor=current_user,
        old_value=old_val,
        new_value=str(off.is_active),
        description=payload.reason or f"Officer '{off.name}' set active={off.is_active}",
    )
    return _format_officer(db, off)


@router.post("/admin/officers/{officer_id}/reassign-complaints")
def bulk_reassign_officer_complaints(
    officer_id: int,
    payload: OfficerReassignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)
    source = db.query(Officer).filter(Officer.id == officer_id).first()
    target = db.query(Officer).filter(Officer.id == payload.target_officer_id).first()
    if not source or not target:
        raise HTTPException(status_code=404, detail="Source or target officer not found.")
    if source.id == target.id:
        raise HTTPException(status_code=400, detail="Source and target officers must be different.")
    if not target.is_active:
        raise HTTPException(status_code=400, detail="Target officer must be active.")

    open_complaints = (
        db.query(Complaint)
        .filter(
            Complaint.assigned_officer_id == source.id,
            ~Complaint.status.in_([ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED, ComplaintStatus.REJECTED]),
        )
        .all()
    )
    now = datetime.datetime.utcnow()
    reassigned_count = 0
    for c in open_complaints:
        prev_rows = (
            db.query(OfficerAssignment)
            .filter(OfficerAssignment.complaint_id == c.id, OfficerAssignment.is_active.is_(True))
            .all()
        )
        for pr in prev_rows:
            pr.is_active = False
            pr.unassigned_at = now

        c.assigned_officer_id = target.id
        if target.department_id:
            c.department_id = target.department_id
        c.updated_at = now

        db.add(
            OfficerAssignment(
                complaint_id=c.id,
                officer_id=target.id,
                assigned_by_id=current_user.id,
                assignment_reason=f"Bulk reassignment from {source.name}: {payload.reason.strip()}",
                is_active=True,
                assigned_at=now,
            )
        )
        db.add(
            ComplaintStatusHistory(
                complaint_id=c.id,
                old_status=c.status.value if hasattr(c.status, "value") else str(c.status),
                new_status=c.status.value if hasattr(c.status, "value") else str(c.status),
                changed_by=f"{current_user.name} ({current_user.role.value})",
                remarks=f"Reassigned from {source.name} to {target.name}: {payload.reason.strip()}",
            )
        )
        reassigned_count += 1

    db.commit()
    for c in open_complaints:
        db.refresh(c)
        _mirror_complaint_to_mongo(_build_complaint_out(c), citizen_email=c.citizen.email if c.citizen else None)
        if target.user_id:
            notify_event(
                db,
                title=f"Complaint {c.complaint_number} assigned to you",
                message=f"Reassigned from {source.name}: {payload.reason.strip()}",
                category=NotificationCategory.DEPARTMENT.value,
                severity=NotificationSeverity.INFO.value,
                recipient_id=target.user_id,
                recipient_role="ADMIN",
                related_complaint_id=c.id,
                related_complaint_number=c.complaint_number,
                action_url=f"/admin/complaints/{c.id}",
                action_label="Open case",
            )

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="OFFICER_COMPLAINTS_REASSIGNED",
        entity_type="officer",
        entity_id=str(source.id),
        actor=current_user,
        old_value=source.email,
        new_value=target.email,
        description=f"Reassigned {reassigned_count} open complaint(s) from {source.name} to {target.name}: {payload.reason.strip()}",
    )
    return {"reassigned_count": reassigned_count, "from_officer_id": source.id, "to_officer_id": target.id}


# ------------------------------------------------------------------ #
#  2. COMPLAINT OFFICER ASSIGNMENT & HISTORY                          #
# ------------------------------------------------------------------ #

@router.post("/admin/complaints/{complaint_id}/assign-officer", response_model=ComplaintOut)
def assign_officer_to_complaint(
    complaint_id: str,
    payload: ComplaintAssignOfficerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)

    # Allow ADMIN, PANCHAYAT_STAFF, or an active designated Nodal Officer for the complaint's dept
    allowed = current_user.role in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF)
    if not allowed and current_user.role == UserRole.DEPARTMENT_OFFICIAL:
        acting_officer = (
            db.query(Officer)
            .filter(Officer.user_id == current_user.id, Officer.is_active.is_(True), Officer.is_nodal_officer.is_(True))
            .first()
        )
        if acting_officer and (c.department_id is None or acting_officer.department_id == c.department_id):
            allowed = True

    if not allowed:
        raise HTTPException(
            status_code=403,
            detail="Only Admin, Panchayat Staff, or the Department Nodal Officer can assign complaint officers.",
        )

    officer = db.query(Officer).filter(Officer.id == payload.officer_id).first()
    if not officer:
        raise HTTPException(status_code=404, detail="Officer not found.")
    if not officer.is_active:
        raise HTTPException(status_code=400, detail="Cannot assign complaint to an inactive officer.")

    now = datetime.datetime.utcnow()
    prev_rows = (
        db.query(OfficerAssignment)
        .filter(OfficerAssignment.complaint_id == c.id, OfficerAssignment.is_active.is_(True))
        .all()
    )
    for pr in prev_rows:
        pr.is_active = False
        pr.unassigned_at = now

    old_st = c.status.value if hasattr(c.status, "value") else str(c.status)
    old_officer_id = c.assigned_officer_id

    c.assigned_officer_id = officer.id
    if officer.department_id is not None:
        c.department_id = officer.department_id
    if c.status in (ComplaintStatus.SUBMITTED, ComplaintStatus.ACKNOWLEDGED):
        c.status = ComplaintStatus.ASSIGNED
    c.updated_at = now

    new_st = c.status.value if hasattr(c.status, "value") else str(c.status)

    db.add(
        OfficerAssignment(
            complaint_id=c.id,
            officer_id=officer.id,
            assigned_by_id=current_user.id,
            assignment_reason=payload.reason.strip(),
            is_active=True,
            assigned_at=now,
        )
    )
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=new_st,
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=f"Assigned to officer {officer.name} ({officer.designation}): {payload.reason.strip()}",
        )
    )
    db.commit()
    db.refresh(c)

    out = _build_complaint_out(c)
    _mirror_complaint_to_mongo(out, citizen_email=c.citizen.email if c.citizen else None)

    if c.user_id:
        notify_event(
            db,
            title=f"Officer assigned to {c.complaint_number}",
            message=f"{officer.name} ({officer.designation}) has been assigned to investigate your grievance.",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=c.user_id,
            recipient_role="CITIZEN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/citizen/complaints/{c.id}",
            action_label="Track grievance",
        )
    if officer.user_id:
        notify_event(
            db,
            title=f"Grievance {c.complaint_number} assigned to you",
            message=f"Reason: {payload.reason.strip()}",
            category=NotificationCategory.DEPARTMENT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=officer.user_id,
            recipient_role="ADMIN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/admin/complaints/{c.id}",
            action_label="Open case",
            requires_action=True,
        )

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="COMPLAINT_OFFICER_ASSIGNED",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor=current_user,
        old_value=str(old_officer_id) if old_officer_id else None,
        new_value=officer.email,
        description=f"Assigned {c.complaint_number} to {officer.name}: {payload.reason.strip()}",
    )
    return out


@router.get("/complaints/{complaint_id}/assignments", response_model=List[OfficerAssignmentOut])
def get_complaint_assignment_history(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    c = _find_complaint(db, complaint_id)
    if current_user.role == UserRole.CITIZEN and c.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to this complaint.")
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL:
        my_officer = db.query(Officer).filter(Officer.user_id == current_user.id).first()
        same_dept = current_user.department_id and c.department_id == current_user.department_id
        assigned_to_me = my_officer and c.assigned_officer_id == my_officer.id
        if not (same_dept or assigned_to_me):
            raise HTTPException(status_code=403, detail="Complaint belongs to a different department or officer.")

    rows = (
        db.query(OfficerAssignment)
        .options(
            joinedload(OfficerAssignment.officer).joinedload(Officer.department),
            joinedload(OfficerAssignment.assigned_by),
            joinedload(OfficerAssignment.complaint),
        )
        .filter(OfficerAssignment.complaint_id == c.id)
        .order_by(OfficerAssignment.assigned_at.desc())
        .all()
    )
    return [_format_assignment(r) for r in rows]


# ------------------------------------------------------------------ #
#  3. APPELLATE AUTHORITIES & STRUCTURED REVIEWS                      #
# ------------------------------------------------------------------ #

@router.get("/admin/appellate-authorities", response_model=List[AppellateAuthorityOut])
def list_appellate_authorities(
    department_id: Optional[int] = Query(None),
    authority_level: Optional[int] = Query(None),
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_directory_access(current_user)
    q = db.query(AppellateAuthority).options(
        joinedload(AppellateAuthority.officer),
        joinedload(AppellateAuthority.department),
    )
    if department_id is not None:
        q = q.filter(AppellateAuthority.department_id == department_id)
    if authority_level is not None:
        q = q.filter(AppellateAuthority.authority_level == authority_level)
    if is_active is not None:
        q = q.filter(AppellateAuthority.is_active.is_(is_active))
    rows = q.order_by(AppellateAuthority.authority_level.asc(), AppellateAuthority.id.asc()).all()
    return [_format_appellate(r) for r in rows]


@router.post("/admin/appellate-authorities", response_model=AppellateAuthorityOut, status_code=201)
def create_appellate_authority(
    payload: AppellateAuthorityCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)
    officer = db.query(Officer).filter(Officer.id == payload.officer_id).first()
    if not officer:
        raise HTTPException(status_code=404, detail="Officer not found.")
    if not officer.is_active:
        raise HTTPException(status_code=400, detail="Only active officers can be designated as Appellate Authorities.")

    if payload.department_id is not None:
        if not db.query(Department).filter(Department.id == payload.department_id).first():
            raise HTTPException(status_code=404, detail="Department not found.")

    dup = (
        db.query(AppellateAuthority)
        .filter(
            AppellateAuthority.officer_id == officer.id,
            AppellateAuthority.department_id == payload.department_id,
            AppellateAuthority.authority_level == payload.authority_level,
            AppellateAuthority.is_active.is_(True),
        )
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail="This officer already holds this active Appellate Authority designation.")

    auth = AppellateAuthority(
        officer_id=officer.id,
        department_id=payload.department_id,
        authority_level=payload.authority_level,
        jurisdiction=payload.jurisdiction.strip() if payload.jurisdiction else officer.jurisdiction,
        is_active=bool(payload.is_active),
        designated_by_id=current_user.id,
    )
    db.add(auth)
    db.commit()
    db.refresh(auth)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="APPELLATE_AUTHORITY_DESIGNATED",
        entity_type="appellate_authority",
        entity_id=str(auth.id),
        actor=current_user,
        new_value=officer.email,
        description=f"Designated {officer.name} as Level {auth.authority_level} Appellate Authority",
    )
    return _format_appellate(auth)


@router.patch("/admin/appellate-authorities/{authority_id}", response_model=AppellateAuthorityOut)
def update_appellate_authority(
    authority_id: int,
    payload: AppellateAuthorityUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)
    auth = db.query(AppellateAuthority).filter(AppellateAuthority.id == authority_id).first()
    if not auth:
        raise HTTPException(status_code=404, detail="Appellate Authority designation not found.")

    if payload.department_id is not None:
        auth.department_id = payload.department_id
    if payload.authority_level is not None:
        auth.authority_level = payload.authority_level
    if payload.jurisdiction is not None:
        auth.jurisdiction = payload.jurisdiction.strip() or None
    if payload.is_active is not None:
        auth.is_active = bool(payload.is_active)

    auth.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(auth)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="APPELLATE_AUTHORITY_UPDATED",
        entity_type="appellate_authority",
        entity_id=str(auth.id),
        actor=current_user,
        description=f"Updated Appellate Authority #{auth.id} (level={auth.authority_level}, active={auth.is_active})",
    )
    return _format_appellate(auth)


@router.get("/appeals/{appeal_id}/reviews", response_model=List[AppealReviewOut])
def list_appeal_reviews(
    appeal_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    a = None
    if appeal_id.isdigit():
        a = db.query(Appeal).filter(Appeal.id == int(appeal_id)).first()
    if not a:
        a = db.query(Appeal).filter(Appeal.appeal_number.ilike(appeal_id)).first()
    if not a:
        raise HTTPException(status_code=404, detail="Appeal not found.")

    if current_user.role == UserRole.CITIZEN and a.citizen_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to this appeal's review history.")

    rows = (
        db.query(AppealReview)
        .options(joinedload(AppealReview.reviewer_user), joinedload(AppealReview.reviewer_officer))
        .filter(AppealReview.appeal_id == a.id)
        .order_by(AppealReview.reviewed_at.desc())
        .all()
    )
    return [
        AppealReviewOut(
            id=r.id,
            appeal_id=r.appeal_id,
            reviewer_user_id=r.reviewer_user_id,
            reviewer_officer_id=r.reviewer_officer_id,
            reviewer_name=(r.reviewer_officer.name if r.reviewer_officer else (r.reviewer_user.name if r.reviewer_user else "Appellate Authority")),
            reviewer_designation=(r.reviewer_officer.designation if r.reviewer_officer else (r.reviewer_user.role.value if r.reviewer_user else None)),
            decision=r.decision,
            explanation=r.explanation,
            conflict_checked=bool(r.conflict_checked),
            conflict_override=bool(r.conflict_override),
            conflict_override_reason=r.conflict_override_reason,
            reviewed_at=r.reviewed_at,
        )
        for r in rows
    ]
