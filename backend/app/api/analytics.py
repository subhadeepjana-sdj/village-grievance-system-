"""
Phase 5 Analytics & Public Statistics API:
  Public (zero auth, strictly aggregate zero-PII counts/rates):
    GET /api/public/statistics

  Admin & Governance Analytics (RBAC-protected):
    GET /api/admin/analytics/pending-age
    GET /api/admin/analytics/officer-performance
"""

import datetime
from collections import defaultdict
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user
from app.database.session import get_db
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.governance import ComplaintEscalation, Officer
from app.models.grievance_lifecycle import Appeal, AppealStatus, ComplaintFeedback, ResolutionReport
from app.models.user import User, UserRole
from app.schemas.analytics import (
    CategoryPublicStat,
    DepartmentPendingAgeItem,
    DepartmentPublicStat,
    OfficerPerformanceItem,
    OfficerPerformanceReportOut,
    OldestOpenComplaintItem,
    PendingAgeAnalysisOut,
    PendingAgeBucketSummary,
    PublicStatisticsOut,
)

router = APIRouter(tags=["Analytics & Public Statistics"])

DISPOSED_STATUSES = {"RESOLVED", "CLOSED"}
TERMINAL_STATUSES = {"RESOLVED", "CLOSED", "REJECTED"}


def _status_str(status_val) -> str:
    return status_val.value if hasattr(status_val, "value") else str(status_val)


def _parse_iso_date(val: Optional[str], end_of_day: bool = False) -> Optional[datetime.datetime]:
    if not val or not val.strip():
        return None
    raw = val.strip().replace("Z", "")
    try:
        dt = datetime.datetime.fromisoformat(raw)
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Invalid date format '{val}'. Use YYYY-MM-DD or ISO-8601.")
    if end_of_day and len(raw) == 10:
        dt = dt + datetime.timedelta(days=1) - datetime.timedelta(seconds=1)
    return dt


def _resolution_hours(c: Complaint, reports_by_complaint: Dict[int, List[ResolutionReport]]) -> Optional[float]:
    if _status_str(c.status) not in DISPOSED_STATUSES:
        return None
    reps = reports_by_complaint.get(c.id) or []
    end_dt = reps[0].resolution_date if reps and reps[0].resolution_date else (c.updated_at or c.created_at)
    if not c.created_at or not end_dt:
        return None
    hours = max(0.0, (end_dt - c.created_at).total_seconds() / 3600.0)
    return round(hours, 2)


# ------------------------------------------------------------------ #
#  1. PRIVACY-SAFE PUBLIC STATISTICS DASHBOARD                       #
# ------------------------------------------------------------------ #

@router.get("/public/statistics", response_model=PublicStatisticsOut)
def get_public_statistics(db: Session = Depends(get_db)):
    """Aggregate, zero-PII disposal & service quality metrics computed directly from live database tables."""
    complaints = (
        db.query(Complaint)
        .options(joinedload(Complaint.department))
        .all()
    )
    reports = db.query(ResolutionReport).order_by(ResolutionReport.created_at.desc()).all()
    reports_map: Dict[int, List[ResolutionReport]] = defaultdict(list)
    for rep in reports:
        reports_map[rep.complaint_id].append(rep)

    total_received = len(complaints)
    resolved_count = sum(1 for c in complaints if _status_str(c.status) == "RESOLVED")
    closed_count = sum(1 for c in complaints if _status_str(c.status) == "CLOSED")
    rejected_count = sum(1 for c in complaints if _status_str(c.status) == "REJECTED")
    pending_count = sum(1 for c in complaints if _status_str(c.status) not in TERMINAL_STATUSES)

    disposed_total = resolved_count + closed_count
    disposal_rate = round((disposed_total / total_received) * 100.0, 1) if total_received > 0 else 0.0

    durations = [h for h in (_resolution_hours(c, reports_map) for c in complaints) if h is not None]
    avg_res_hours = round(sum(durations) / len(durations), 2) if durations else None

    dept_buckets: Dict[str, Dict[str, int]] = defaultdict(lambda: {"received": 0, "pending": 0, "disposed": 0, "rejected": 0})
    cat_buckets: Dict[str, Dict[str, int]] = defaultdict(lambda: {"total": 0, "pending": 0, "disposed": 0})

    for c in complaints:
        st = _status_str(c.status)
        dept_name = c.department.name if c.department else "Unassigned"
        cat_name = c.category or "General"

        dept_buckets[dept_name]["received"] += 1
        cat_buckets[cat_name]["total"] += 1
        if st in DISPOSED_STATUSES:
            dept_buckets[dept_name]["disposed"] += 1
            cat_buckets[cat_name]["disposed"] += 1
        elif st == "REJECTED":
            dept_buckets[dept_name]["rejected"] += 1
        else:
            dept_buckets[dept_name]["pending"] += 1
            cat_buckets[cat_name]["pending"] += 1

    dept_list = [
        DepartmentPublicStat(
            department_name=name,
            received=vals["received"],
            pending=vals["pending"],
            disposed=vals["disposed"],
            rejected=vals["rejected"],
            disposal_rate_pct=round((vals["disposed"] / vals["received"]) * 100.0, 1) if vals["received"] else 0.0,
        )
        for name, vals in sorted(dept_buckets.items(), key=lambda x: x[1]["received"], reverse=True)
    ]
    cat_list = [
        CategoryPublicStat(category=name, **vals)
        for name, vals in sorted(cat_buckets.items(), key=lambda x: x[1]["total"], reverse=True)
    ]

    appeals = db.query(Appeal).all()
    appeal_total = len(appeals)
    appeal_resolved = sum(1 for a in appeals if _status_str(a.status) in (AppealStatus.APPROVED.value, AppealStatus.REJECTED.value))
    appeal_open = appeal_total - appeal_resolved

    ratings = [f.rating for f in db.query(ComplaintFeedback).all() if f.rating is not None]
    avg_rating = round(sum(ratings) / len(ratings), 2) if ratings else None

    return PublicStatisticsOut(
        total_received=total_received,
        resolved_count=resolved_count,
        closed_count=closed_count,
        rejected_count=rejected_count,
        pending_count=pending_count,
        disposal_rate_pct=disposal_rate,
        avg_resolution_hours=avg_res_hours,
        appeal_total=appeal_total,
        appeal_resolved=appeal_resolved,
        appeal_open=appeal_open,
        feedback_count=len(ratings),
        avg_satisfaction_rating=avg_rating,
        department_breakdown=dept_list,
        category_breakdown=cat_list,
        formula_notes={
            "disposal_rate_pct": "(RESOLVED + CLOSED) / total_received * 100",
            "avg_resolution_hours": "Mean of (ATR.resolution_date or updated_at - created_at) in hours across RESOLVED/CLOSED grievances",
            "privacy_guarantee": "Aggregate counts and rates only; zero citizen PII, descriptions, or tracking IDs exposed",
        },
        generated_at=datetime.datetime.utcnow(),
    )


# ------------------------------------------------------------------ #
#  2. PENDING GRIEVANCE AGE ANALYSIS                                 #
# ------------------------------------------------------------------ #

def _require_analytics_access(user: User):
    if user.role not in (
        UserRole.ADMIN,
        UserRole.PANCHAYAT_STAFF,
        UserRole.DEPARTMENT_OFFICIAL,
        UserRole.APPELLATE_OFFICER,
        UserRole.RESEARCHER,
    ):
        raise HTTPException(status_code=403, detail="Unauthorized to view internal operations analytics.")


@router.get("/admin/analytics/pending-age", response_model=PendingAgeAnalysisOut)
def get_pending_age_analysis(
    department_id: Optional[int] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_analytics_access(current_user)
    dt_from = _parse_iso_date(date_from, end_of_day=False)
    dt_to = _parse_iso_date(date_to, end_of_day=True)

    q = db.query(Complaint).options(joinedload(Complaint.department))
    effective_dept_id = department_id
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL and current_user.department_id:
        effective_dept_id = current_user.department_id
    if effective_dept_id is not None:
        q = q.filter(Complaint.department_id == effective_dept_id)
    if dt_from:
        q = q.filter(Complaint.created_at >= dt_from)
    if dt_to:
        q = q.filter(Complaint.created_at <= dt_to)

    now = datetime.datetime.utcnow()
    rows = [c for c in q.all() if _status_str(c.status) not in TERMINAL_STATUSES]

    b_0_30 = 0
    b_31_60 = 0
    b_gt_60 = 0
    total_overdue = 0

    dept_map: Dict[Optional[int], Dict] = {}
    oldest_items: List[OldestOpenComplaintItem] = []

    for c in rows:
        age_days = max(0, int((now - (c.created_at or now)).total_seconds() // 86400))
        is_overdue = bool(c.expected_resolution_date and c.expected_resolution_date < now)
        if is_overdue:
            total_overdue += 1

        if age_days <= 30:
            b_0_30 += 1
        elif age_days <= 60:
            b_31_60 += 1
        else:
            b_gt_60 += 1

        d_id = c.department_id
        d_name = c.department.name if c.department else "Unassigned"
        if d_id not in dept_map:
            dept_map[d_id] = {
                "department_id": d_id,
                "department_name": d_name,
                "bucket_0_30_days": 0,
                "bucket_31_60_days": 0,
                "bucket_gt_60_days": 0,
                "total_open": 0,
                "overdue_sla_count": 0,
            }
        entry = dept_map[d_id]
        entry["total_open"] += 1
        if is_overdue:
            entry["overdue_sla_count"] += 1
        if age_days <= 30:
            entry["bucket_0_30_days"] += 1
        elif age_days <= 60:
            entry["bucket_31_60_days"] += 1
        else:
            entry["bucket_gt_60_days"] += 1

        oldest_items.append(
            OldestOpenComplaintItem(
                complaint_id=c.id,
                complaint_number=c.complaint_number,
                category=c.category or "General",
                department_name=d_name,
                status=_status_str(c.status),
                age_days=age_days,
                is_overdue=is_overdue,
            )
        )

    oldest_items.sort(key=lambda x: x.age_days, reverse=True)
    dept_items = [
        DepartmentPendingAgeItem(**v)
        for v in sorted(dept_map.values(), key=lambda x: (x["bucket_gt_60_days"], x["total_open"]), reverse=True)
    ]

    return PendingAgeAnalysisOut(
        summary=PendingAgeBucketSummary(
            bucket_0_30_days=b_0_30,
            bucket_31_60_days=b_31_60,
            bucket_gt_60_days=b_gt_60,
            total_open=len(rows),
            overdue_sla_count=total_overdue,
        ),
        by_department=dept_items,
        oldest_open=oldest_items[:15],
        formula_notes={
            "open_status_filter": "Excludes RESOLVED, CLOSED, and REJECTED complaints",
            "age_days": "floor((UTC now - complaint.created_at) / 86400s)",
            "buckets": "0–30 days | 31–60 days | >60 days",
        },
    )


# ------------------------------------------------------------------ #
#  3. OFFICER PERFORMANCE MONITORING                                 #
# ------------------------------------------------------------------ #

@router.get("/admin/analytics/officer-performance", response_model=OfficerPerformanceReportOut)
def get_officer_performance(
    department_id: Optional[int] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_analytics_access(current_user)
    dt_from = _parse_iso_date(date_from, end_of_day=False)
    dt_to = _parse_iso_date(date_to, end_of_day=True)

    effective_dept_id = department_id
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL and current_user.department_id:
        effective_dept_id = current_user.department_id

    off_q = db.query(Officer).options(joinedload(Officer.department))
    if effective_dept_id is not None:
        off_q = off_q.filter(Officer.department_id == effective_dept_id)
    officers = off_q.order_by(Officer.is_active.desc(), Officer.name.asc()).all()

    comp_q = db.query(Complaint).options(joinedload(Complaint.feedback))
    if effective_dept_id is not None:
        comp_q = comp_q.filter(Complaint.department_id == effective_dept_id)
    if dt_from:
        comp_q = comp_q.filter(Complaint.created_at >= dt_from)
    if dt_to:
        comp_q = comp_q.filter(Complaint.created_at <= dt_to)
    complaints = comp_q.all()

    reports = db.query(ResolutionReport).order_by(ResolutionReport.created_at.desc()).all()
    reports_map: Dict[int, List[ResolutionReport]] = defaultdict(list)
    for r in reports:
        reports_map[r.complaint_id].append(r)

    esc_counts: Dict[int, int] = defaultdict(int)
    for esc in db.query(ComplaintEscalation).all():
        if esc.escalated_from_id:
            esc_counts[esc.escalated_from_id] += 1

    now = datetime.datetime.utcnow()
    items: List[OfficerPerformanceItem] = []

    for off in officers:
        assigned = [c for c in complaints if c.assigned_officer_id == off.id]
        resolved = [c for c in assigned if _status_str(c.status) in DISPOSED_STATUSES]
        pending = [c for c in assigned if _status_str(c.status) not in TERMINAL_STATUSES]
        overdue = [c for c in pending if c.expected_resolution_date and c.expected_resolution_date < now]

        durations = [h for h in (_resolution_hours(c, reports_map) for c in resolved) if h is not None]
        avg_hours = round(sum(durations) / len(durations), 2) if durations else None

        ratings = [c.feedback.rating for c in assigned if getattr(c, "feedback", None) and c.feedback.rating is not None]
        avg_rating = round(sum(ratings) / len(ratings), 2) if ratings else None

        res_rate = round((len(resolved) / len(assigned)) * 100.0, 1) if assigned else 0.0

        items.append(
            OfficerPerformanceItem(
                officer_id=off.id,
                officer_name=off.name,
                designation=off.designation,
                department_id=off.department_id,
                department_name=off.department.name if off.department else None,
                jurisdiction=off.jurisdiction,
                is_nodal_officer=bool(off.is_nodal_officer),
                is_active=bool(off.is_active),
                assigned_count=len(assigned),
                resolved_count=len(resolved),
                pending_count=len(pending),
                overdue_count=len(overdue),
                resolution_rate_pct=res_rate,
                avg_resolution_hours=avg_hours,
                feedback_count=len(ratings),
                avg_citizen_rating=avg_rating,
                escalations_against=esc_counts.get(off.id, 0),
            )
        )

    items.sort(key=lambda x: (x.assigned_count, x.resolved_count), reverse=True)

    return OfficerPerformanceReportOut(
        officers=items,
        formula_notes={
            "assigned_count": "Count of grievances currently assigned to the officer within filter window",
            "resolution_rate_pct": "resolved_count / assigned_count * 100 (0.0 when unassigned)",
            "avg_resolution_hours": "Mean of (ATR.resolution_date or updated_at - created_at) for officer's RESOLVED/CLOSED cases",
            "avg_citizen_rating": "Mean ComplaintFeedback.rating across officer's assigned cases (null when 0 ratings)",
            "escalations_against": "Count of escalations triggered away from this officer",
        },
        generated_at=now,
    )
