"""
Phase 5 Analytics & Public Statistics API:
  Public (zero auth, strictly aggregate zero-PII counts/rates):
    GET /api/public/statistics

  Admin & Governance Analytics (RBAC-protected):
    GET /api/admin/analytics/pending-age
    GET /api/admin/analytics/officer-performance
"""

import csv
import datetime
import io
from collections import defaultdict
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user
from app.database.session import get_db
from app.models.ai_records import AIQuery, AIResponse, ResearchMetric, VerificationResult
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.governance import ComplaintEscalation, Officer
from app.models.grievance_lifecycle import Appeal, AppealStatus, ComplaintFeedback, ResolutionReport
from app.models.user import User, UserRole
from app.models.village import Village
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


# ------------------------------------------------------------------ #
#  4. REPORTS & BI ANALYTICS ENDPOINTS (PART 4 SECTION 5 & PART 5)   #
# ------------------------------------------------------------------ #

def _filtered_report_rows(
    db: Session,
    current_user: User,
    date_from: Optional[str],
    date_to: Optional[str],
    department_id: Optional[int],
    village_id: Optional[int],
    category: Optional[str],
) -> List[Complaint]:
    _require_analytics_access(current_user)
    dt_from = _parse_iso_date(date_from, end_of_day=False)
    dt_to = _parse_iso_date(date_to, end_of_day=True)

    q = db.query(Complaint).options(
        joinedload(Complaint.department),
        joinedload(Complaint.village),
        joinedload(Complaint.feedback),
    )
    eff_dept = current_user.department_id if (current_user.role == UserRole.DEPARTMENT_OFFICIAL and current_user.department_id) else department_id
    if eff_dept is not None:
        q = q.filter(Complaint.department_id == eff_dept)
    if village_id is not None:
        q = q.filter(Complaint.village_id == village_id)
    if category and category != "ALL":
        q = q.filter(Complaint.category.ilike(f"%{category}%"))
    if dt_from:
        q = q.filter(Complaint.created_at >= dt_from)
    if dt_to:
        q = q.filter(Complaint.created_at <= dt_to)
    return q.order_by(Complaint.created_at.desc()).all()


@router.get("/admin/reports/summary")
def get_admin_reports_summary(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    department_id: Optional[int] = Query(None),
    village_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = _filtered_report_rows(db, current_user, date_from, date_to, department_id, village_id, category)
    now = datetime.datetime.utcnow()

    reports = db.query(ResolutionReport).order_by(ResolutionReport.created_at.desc()).all()
    reports_map: Dict[int, List[ResolutionReport]] = defaultdict(list)
    for rep in reports:
        reports_map[rep.complaint_id].append(rep)

    total = len(rows)
    resolved = sum(1 for c in rows if _status_str(c.status) in DISPOSED_STATUSES)
    pending = sum(1 for c in rows if _status_str(c.status) not in TERMINAL_STATUSES)
    overdue = sum(1 for c in rows if c.expected_resolution_date and _status_str(c.status) not in TERMINAL_STATUSES and c.expected_resolution_date < now)
    res_rate = round((resolved / total) * 100.0, 1) if total > 0 else 0.0

    durations = [h for h in (_resolution_hours(c, reports_map) for c in rows) if h is not None]
    avg_res_hours = round(sum(durations) / len(durations), 2) if durations else None

    # Citizen satisfaction analytics strictly across matching records
    fb_items = [c.feedback for c in rows if getattr(c, "feedback", None) is not None]
    fb_count = len(fb_items)
    avg_sat = round(sum(f.rating for f in fb_items) / fb_count, 2) if fb_count > 0 else None
    pos_count = sum(1 for f in fb_items if f.rating >= 4 and f.is_issue_resolved)
    neg_count = sum(1 for f in fb_items if f.rating <= 2 or not f.is_issue_resolved)

    sat_by_dept_map: Dict[str, List[int]] = defaultdict(list)
    sat_trend_map: Dict[str, List[int]] = defaultdict(list)
    for c in rows:
        fb = getattr(c, "feedback", None)
        if not fb:
            continue
        d_name = c.department.name if c.department else "Unassigned"
        sat_by_dept_map[d_name].append(fb.rating)
        m_key = (fb.created_at or c.created_at or now).strftime("%b %Y")
        sat_trend_map[m_key].append(fb.rating)

    # AI Performance & Verification Analytics (never fakes unverified answers as verified)
    total_ai_queries = db.query(AIQuery).count()
    ai_responses = db.query(AIResponse).options(joinedload(AIResponse.verification_results)).all()
    verif_rows = db.query(VerificationResult).all()
    latest_metric = (
        db.query(ResearchMetric)
        .filter(ResearchMetric.config_type == "RAG_VERIFICATION")
        .order_by(ResearchMetric.timestamp.desc())
        .first()
    )

    verified_responses = sum(
        1 for r in ai_responses
        if (r.decision or "").upper() in ("SHOW", "SUPPORTED")
        and ((r.configuration or "").lower() in ("rag_verification", "nli") or bool(r.verification_results))
    )
    contradicted_claims = sum(
        1 for v in verif_rows
        if (v.verification_result or "").upper() == "CONTRADICTED"
    )
    neutral_claims = sum(
        1 for v in verif_rows
        if (v.verification_result or "").upper() == "INSUFFICIENT_EVIDENCE"
    )
    avg_ai_lat = round(sum(r.processing_time for r in ai_responses) / len(ai_responses), 2) if ai_responses else None

    def _norm_pct_metric(val: Optional[float]) -> Optional[float]:
        if val is None:
            return None
        return round(val * 100.0, 1) if val <= 1.0 else round(val, 1)

    return {
        "overview": {
            "total_complaints": total,
            "resolved_complaints": resolved,
            "resolution_rate_pct": res_rate,
            "avg_resolution_hours": avg_res_hours,
            "pending_complaints": pending,
            "overdue_complaints": overdue,
            "citizen_satisfaction_score": avg_sat,
        },
        "citizen_satisfaction": {
            "total_responses": fb_count,
            "avg_rating": avg_sat,
            "positive_pct": round((pos_count / fb_count) * 100.0, 1) if fb_count > 0 else None,
            "negative_pct": round((neg_count / fb_count) * 100.0, 1) if fb_count > 0 else None,
            "by_department": [
                {"department_name": k, "avg_rating": round(sum(vals) / len(vals), 2), "count": len(vals)}
                for k, vals in sorted(sat_by_dept_map.items())
            ],
            "trend": [
                {"period": k, "avg_rating": round(sum(vals) / len(vals), 2), "count": len(vals)}
                for k, vals in sat_trend_map.items()
            ],
        },
        "ai_performance": {
            "has_evaluation_data": bool(ai_responses or latest_metric),
            "total_queries": total_ai_queries,
            "verified_responses": verified_responses,
            "contradicted_claims": contradicted_claims,
            "neutral_insufficient_claims": neutral_claims,
            "precision": _norm_pct_metric(latest_metric.precision) if latest_metric else None,
            "recall": _norm_pct_metric(latest_metric.recall) if latest_metric else None,
            "f1_score": _norm_pct_metric(latest_metric.f1_score) if latest_metric else None,
            "faithfulness": _norm_pct_metric(latest_metric.faithfulness) if latest_metric else None,
            "abstention_accuracy": _norm_pct_metric(latest_metric.abstention_accuracy) if latest_metric else None,
            "avg_response_time_sec": avg_ai_lat,
        },
        "generated_at": now.isoformat(),
    }


@router.get("/admin/reports/departments")
def get_admin_reports_departments(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    department_id: Optional[int] = Query(None),
    village_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = _filtered_report_rows(db, current_user, date_from, date_to, department_id, village_id, category)
    now = datetime.datetime.utcnow()
    reports = db.query(ResolutionReport).order_by(ResolutionReport.created_at.desc()).all()
    reports_map: Dict[int, List[ResolutionReport]] = defaultdict(list)
    for rep in reports:
        reports_map[rep.complaint_id].append(rep)

    dept_buckets: Dict[str, Dict[str, Any]] = {}
    for c in rows:
        d_name = c.department.name if c.department else "Unassigned"
        if d_name not in dept_buckets:
            dept_buckets[d_name] = {
                "department_id": c.department_id,
                "department_name": d_name,
                "received": 0,
                "resolved": 0,
                "pending": 0,
                "overdue": 0,
                "_durations": [],
            }
        b = dept_buckets[d_name]
        b["received"] += 1
        st = _status_str(c.status)
        if st in DISPOSED_STATUSES:
            b["resolved"] += 1
            dur = _resolution_hours(c, reports_map)
            if dur is not None:
                b["_durations"].append(dur)
        elif st not in TERMINAL_STATUSES:
            b["pending"] += 1
            if c.expected_resolution_date and c.expected_resolution_date < now:
                b["overdue"] += 1

    out = []
    for item in dept_buckets.values():
        durs = item.pop("_durations")
        item["avg_resolution_hours"] = round(sum(durs) / len(durs), 2) if durs else None
        item["resolution_rate_pct"] = round((item["resolved"] / item["received"]) * 100.0, 1) if item["received"] > 0 else 0.0
        out.append(item)
    out.sort(key=lambda x: x["received"], reverse=True)
    return {"departments": out, "generated_at": now.isoformat()}


@router.get("/admin/reports/trends")
def get_admin_reports_trends(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    department_id: Optional[int] = Query(None),
    village_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = _filtered_report_rows(db, current_user, date_from, date_to, department_id, village_id, category)
    now = datetime.datetime.utcnow()

    daily: Dict[str, Dict[str, Any]] = {}
    weekly: Dict[str, Dict[str, Any]] = {}
    monthly: Dict[str, Dict[str, Any]] = {}
    yearly: Dict[str, Dict[str, Any]] = {}

    village_map: Dict[str, Dict[str, Any]] = {}
    age_buckets: Dict[str, List[Dict[str, Any]]] = {
        "0_30": [],
        "31_60": [],
        "61_90": [],
        "gt_90": [],
    }

    for c in sorted(rows, key=lambda x: x.created_at or now):
        dt = c.created_at or now
        st = _status_str(c.status)
        is_res = st in DISPOSED_STATUSES

        for store, key, label in [
            (daily, dt.strftime("%Y-%m-%d"), dt.strftime("%b %d")),
            (weekly, f"{dt.isocalendar().year}-W{dt.isocalendar().week:02d}", f"W{dt.isocalendar().week:02d} {dt.year}"),
            (monthly, dt.strftime("%Y-%m"), dt.strftime("%b %Y")),
            (yearly, dt.strftime("%Y"), dt.strftime("%Y")),
        ]:
            if key not in store:
                store[key] = {"key": key, "label": label, "received": 0, "resolved": 0, "pending": 0}
            store[key]["received"] += 1
            if is_res:
                store[key]["resolved"] += 1
            else:
                store[key]["pending"] += 1

        v_name = c.village.name if c.village else (c.location.split(",")[0].strip() if c.location and c.location != "Not specified" else "Gram Panchayat")
        if v_name not in village_map:
            village_map[v_name] = {
                "village": v_name,
                "total": 0,
                "resolved": 0,
                "pending": 0,
                "categories": defaultdict(int),
            }
        vm = village_map[v_name]
        vm["total"] += 1
        vm["categories"][c.category or "General"] += 1
        if is_res:
            vm["resolved"] += 1
        elif st not in TERMINAL_STATUSES:
            vm["pending"] += 1

        if st not in TERMINAL_STATUSES:
            age_days = max(0, int((now - dt).total_seconds() // 86400))
            item = {
                "id": c.id,
                "complaint_number": c.complaint_number,
                "title": c.title,
                "category": c.category,
                "department_name": c.department.name if c.department else "Unassigned",
                "status": st,
                "age_days": age_days,
                "is_overdue": bool(c.expected_resolution_date and c.expected_resolution_date < now),
            }
            if age_days <= 30:
                age_buckets["0_30"].append(item)
            elif age_days <= 60:
                age_buckets["31_60"].append(item)
            elif age_days <= 90:
                age_buckets["61_90"].append(item)
            else:
                age_buckets["gt_90"].append(item)

    villages_out = []
    for vm in sorted(village_map.values(), key=lambda x: x["total"], reverse=True):
        villages_out.append({
            "village": vm["village"],
            "total": vm["total"],
            "resolved": vm["resolved"],
            "pending": vm["pending"],
            "resolution_rate_pct": round((vm["resolved"] / vm["total"]) * 100.0, 1) if vm["total"] else 0.0,
            "categories": [{"category": k, "count": v} for k, v in sorted(vm["categories"].items(), key=lambda x: x[1], reverse=True)],
        })

    return {
        "daily": list(daily.values()),
        "weekly": list(weekly.values()),
        "monthly": list(monthly.values()),
        "yearly": list(yearly.values()),
        "villages": villages_out,
        "pending_age_drilldown": {
            "summary": {
                "bucket_0_30_days": len(age_buckets["0_30"]),
                "bucket_31_60_days": len(age_buckets["31_60"]),
                "bucket_61_90_days": len(age_buckets["61_90"]),
                "bucket_gt_90_days": len(age_buckets["gt_90"]),
            },
            "buckets": age_buckets,
        },
        "generated_at": now.isoformat(),
    }


@router.get("/admin/reports/export")
def export_admin_reports(
    format: str = Query("csv", description="csv | json"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    department_id: Optional[int] = Query(None),
    village_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = _filtered_report_rows(db, current_user, date_from, date_to, department_id, village_id, category)
    records = [
        {
            "complaint_number": c.complaint_number,
            "title": c.title,
            "category": c.category,
            "village": c.village.name if c.village else "Gram Panchayat",
            "location": c.location or "",
            "department": c.department.name if c.department else "Unassigned",
            "status": _status_str(c.status),
            "priority": _status_str(c.priority),
            "created_at": c.created_at.isoformat() if c.created_at else "",
            "expected_resolution_date": c.expected_resolution_date.isoformat() if c.expected_resolution_date else "",
        }
        for c in rows
    ]
    if format.lower() == "json":
        return {"count": len(records), "rows": records}

    buf = io.StringIO()
    fieldnames = ["complaint_number", "title", "category", "village", "location", "department", "status", "priority", "created_at", "expected_resolution_date"]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for r in records:
        writer.writerow(r)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="grievance-analytics-report.csv"'},
    )
