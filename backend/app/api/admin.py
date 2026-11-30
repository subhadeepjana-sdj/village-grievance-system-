import asyncio
import datetime
import hashlib
import math
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user
from app.api.complaints import (
    _build_complaint_out,
    _mirror_complaint_to_mongo,
    get_complaint_tracking,
    resolve_complaint_for_user,
    validate_status_transition,
)
from app.config import settings
from app.database.mongodb import mongodb_service
from app.database.session import SessionLocal, get_db
from app.models.ai_records import AIQuery, AIResponse
from app.models.complaint import (
    Complaint,
    ComplaintPriority,
    ComplaintRemark,
    ComplaintStatus,
    ComplaintStatusHistory,
)
from app.models.department import Department
from app.models.document import Document
from app.models.governance import Officer, OfficerAssignment
from app.models.grievance_lifecycle import (
    Appeal,
    AppealStatus,
    ComplaintClarification,
    ComplaintFeedback,
    ResolutionReport,
)
from app.models.knowledge_base import DocumentProcessingJob, DocumentVersion, VersionStatus
from app.models.notification import NotificationCategory, NotificationSeverity
from app.models.user import User, UserRole
from app.models.village import Village
from app.schemas.complaint import (
    AdminAssignRequest,
    ComplaintOut,
    ComplaintRemarkCreate,
    ComplaintRemarkOut,
    ComplaintUpdate,
)
from app.services.notification_service import notify_event, record_audit_event

router = APIRouter(prefix="/admin", tags=["Admin Statistics & Operations"])

TERMINAL_STATUSES = {"RESOLVED", "CLOSED", "REJECTED"}
PENDING_STATUSES = {"SUBMITTED", "ACKNOWLEDGED", "ASSIGNED", "REOPENED", "APPEALED"}
ACTIVE_PROGRESS_STATUSES = {"UNDER_REVIEW", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "ESCALATED"}

# Real ward anchor coordinates within Gram Panchayat Chandanpur (South 24 Parganas, WB 743368)
WARD_ANCHORS: List[Tuple[str, float, float]] = [
    ("ward 1", 22.1742, 88.2418),
    ("ward 2", 22.1765, 88.2462),
    ("ward 3", 22.1718, 88.2495),
    ("ward 4", 22.1695, 88.2435),
    ("ward 5", 22.1780, 88.2392),
    ("ward 6", 22.1730, 88.2375),
    ("north", 22.1795, 88.2448),
    ("south", 22.1672, 88.2450),
    ("east", 22.1735, 88.2518),
    ("west", 22.1732, 88.2358),
    ("school", 22.1751, 88.2442),
    ("market", 22.1724, 88.2468),
    ("health", 22.1708, 88.2410),
    ("chandanpur", 22.1738, 88.2445),
]


def _require_admin_ops(user: User, allow_researcher: bool = False) -> None:
    allowed = {UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.DEPARTMENT_OFFICIAL, UserRole.APPELLATE_OFFICER}
    if allow_researcher:
        allowed.add(UserRole.RESEARCHER)
    if user.role not in allowed:
        raise HTTPException(status_code=403, detail="Admin, Staff, or Officer authorization required.")


def _status_val(raw: Any) -> str:
    return raw.value if hasattr(raw, "value") else str(raw or "SUBMITTED")


def _parse_iso(val: Optional[str], end_of_day: bool = False) -> Optional[datetime.datetime]:
    if not val or not val.strip():
        return None
    raw = val.strip().replace("Z", "")
    try:
        dt = datetime.datetime.fromisoformat(raw)
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Invalid ISO date '{val}'.")
    if end_of_day and len(raw) == 10:
        dt = dt + datetime.timedelta(days=1) - datetime.timedelta(seconds=1)
    return dt


def _resolve_date_window(
    range_key: str,
    date_from: Optional[str],
    date_to: Optional[str],
) -> Tuple[Optional[datetime.datetime], Optional[datetime.datetime], Optional[datetime.datetime], Optional[datetime.datetime]]:
    now = datetime.datetime.utcnow()
    key = (range_key or "30d").lower()
    if key == "custom":
        dt_from = _parse_iso(date_from, end_of_day=False)
        dt_to = _parse_iso(date_to, end_of_day=True) or now
        if dt_from and dt_to and dt_to > dt_from:
            span = dt_to - dt_from
            return dt_from, dt_to, dt_from - span, dt_from
        return dt_from, dt_to, None, None

    days_map = {"7d": 7, "30d": 30, "90d": 90, "12m": 365}
    if key == "all":
        return None, None, None, None
    days = days_map.get(key, 30)
    dt_start = now - datetime.timedelta(days=days)
    prev_start = dt_start - datetime.timedelta(days=days)
    return dt_start, now, prev_start, dt_start


def _resolve_coordinates(
    location: Optional[str],
    village_name: Optional[str],
    seed_key: str,
) -> Optional[Tuple[float, float]]:
    loc_text = (location or "").strip()
    vil_text = (village_name or "").strip()
    if not loc_text or loc_text.lower() in ("not specified", "unknown", "n/a", "-"):
        return None

    combined = f"{loc_text} {vil_text}".lower()
    base_lat, base_lng = 22.1738, 88.2445
    matched = False
    for token, lat, lng in WARD_ANCHORS:
        if token in combined:
            base_lat, base_lng = lat, lng
            matched = True
            break
    if not matched and not vil_text:
        return None

    # Deterministic slight spread per complaint ID so co-located markers remain clickable
    digest = hashlib.sha256(seed_key.encode("utf-8")).digest()
    dlat = ((digest[0] / 255.0) - 0.5) * 0.0022
    dlng = ((digest[1] / 255.0) - 0.5) * 0.0026
    return round(base_lat + dlat, 6), round(base_lng + dlng, 6)


def _compute_pct_delta(current: int, previous: int) -> Optional[float]:
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)


def _scoped_complaints_query(db: Session, current_user: User):
    q = db.query(Complaint).options(
        joinedload(Complaint.citizen),
        joinedload(Complaint.department),
        joinedload(Complaint.assigned_officer),
        joinedload(Complaint.village),
        joinedload(Complaint.history),
    )
    if current_user.role == UserRole.DEPARTMENT_OFFICIAL:
        my_off = db.query(Officer).filter(Officer.user_id == current_user.id).first()
        if current_user.department_id and my_off:
            q = q.filter((Complaint.department_id == current_user.department_id) | (Complaint.assigned_officer_id == my_off.id))
        elif current_user.department_id:
            q = q.filter(Complaint.department_id == current_user.department_id)
        elif my_off:
            q = q.filter(Complaint.assigned_officer_id == my_off.id)
    return q


def _serialize_admin_complaint(c: Complaint, now: datetime.datetime) -> Dict[str, Any]:
    st = _status_val(c.status).upper()
    pr = _status_val(c.priority).upper()
    is_overdue = bool(c.expected_resolution_date and st not in TERMINAL_STATUSES and c.expected_resolution_date < now)
    return {
        "id": c.id,
        "complaint_number": c.complaint_number,
        "user_id": c.user_id,
        "citizen_name": c.citizen.name if c.citizen else "Citizen",
        "title": c.title,
        "description": c.description,
        "category": c.category,
        "location": c.location or "Not specified",
        "village_id": c.village_id,
        "village_name": c.village.name if c.village else "Gram Panchayat",
        "department_id": c.department_id,
        "department_name": c.department.name if c.department else "Unassigned",
        "assigned_officer_id": c.assigned_officer_id,
        "assigned_officer_name": c.assigned_officer.name if c.assigned_officer else None,
        "assigned_officer_designation": c.assigned_officer.designation if c.assigned_officer else None,
        "status": st,
        "priority": pr,
        "is_overdue": is_overdue,
        "expected_resolution_date": c.expected_resolution_date.isoformat() if c.expected_resolution_date else None,
        "submission_channel": c.submission_channel or "WEB_PORTAL",
        "file_path": c.file_path,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


# ------------------------------------------------------------------ #
#  EXISTING /api/admin/statistics (preserved intact)                 #
# ------------------------------------------------------------------ #

@router.get("/statistics")
def get_admin_statistics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in [UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.RESEARCHER]:
        raise HTTPException(status_code=403, detail="Admin or Staff authorization required.")

    total_users = db.query(User).count()
    sql_complaints = db.query(Complaint).all()

    merged_complaints = {}
    for c in sql_complaints:
        merged_complaints[c.complaint_number] = _status_val(c.status).upper()

    if mongodb_service.connected:
        for doc in mongodb_service.list_complaints(role="ADMIN"):
            cnum = doc.get("complaint_number")
            if cnum:
                merged_complaints[cnum] = str(doc.get("status") or "SUBMITTED").upper()

    statuses = list(merged_complaints.values())
    total_complaints = len(statuses)
    pending_complaints = sum(1 for st in statuses if st in ("SUBMITTED", "ACKNOWLEDGED", "ASSIGNED", "REOPENED", "APPEALED"))
    in_progress_complaints = sum(1 for st in statuses if st in ("UNDER_REVIEW", "IN_PROGRESS", "AWAITING_CITIZEN_RESPONSE", "ESCALATED"))
    resolved_complaints = sum(1 for st in statuses if st in ("RESOLVED", "CLOSED"))
    total_documents = db.query(Document).count()

    if mongodb_service.connected:
        mongo_users = len(mongodb_service._iter_collection("users"))
        if mongo_users > total_users:
            total_users = mongo_users
        mongo_docs = len(mongodb_service._iter_collection("kb_documents"))
        if mongo_docs > total_documents:
            total_documents = mongo_docs

    total_ai_queries = db.query(AIQuery).count()
    ai_responses = db.query(AIResponse).all()

    if ai_responses:
        total_resp_count = len(ai_responses)
        supported_count = sum(1 for r in ai_responses if r.decision in ["SHOW", "SUPPORTED"])
        contradiction_count = sum(1 for r in ai_responses if r.decision in ["CORRECT", "CONTRADICTED"])
        abstain_count = sum(1 for r in ai_responses if r.decision in ["ABSTAIN", "INSUFFICIENT_EVIDENCE"])
        avg_conf = sum(r.confidence for r in ai_responses) / total_resp_count
        avg_lat = sum(r.processing_time for r in ai_responses) / total_resp_count
    elif mongodb_service.connected:
        traces = mongodb_service.list_ai_traces(limit=500)
        total_resp_count = len(traces)
        total_ai_queries = max(total_ai_queries, total_resp_count)
        supported_count = sum(1 for t in traces if t.get("decision") in ["SHOW", "SUPPORTED"])
        contradiction_count = sum(1 for t in traces if t.get("decision") in ["CORRECT", "CONTRADICTED"])
        abstain_count = sum(1 for t in traces if t.get("decision") in ["ABSTAIN", "INSUFFICIENT_EVIDENCE"])
        avg_conf = (sum(float(t.get("confidence", 0.0)) for t in traces) / total_resp_count) if total_resp_count else 0.0
        avg_lat = (sum(float(t.get("processing_time", 0.0)) for t in traces) / total_resp_count) if total_resp_count else 0.0
    else:
        total_resp_count = 0
        supported_count = 0
        contradiction_count = 0
        abstain_count = 0
        avg_conf = 0.0
        avg_lat = 0.0

    denom = total_resp_count if total_resp_count > 0 else 1

    feedback_rows = db.query(ComplaintFeedback).all()
    total_gf = len(feedback_rows)
    avg_gf_rating = round(sum(f.rating for f in feedback_rows) / total_gf, 2) if total_gf else 0.0
    neg_gf_count = sum(1 for f in feedback_rows if f.rating <= 2 or not f.issue_actually_resolved)
    open_appeals = db.query(Appeal).filter(
        Appeal.status.in_([
            AppealStatus.SUBMITTED.value,
            AppealStatus.UNDER_REVIEW.value,
            AppealStatus.AWAITING_CITIZEN_RESPONSE.value,
        ])
    ).count()

    return {
        "summary": {
            "total_users": total_users,
            "total_complaints": total_complaints,
            "pending_complaints": pending_complaints,
            "in_progress_complaints": in_progress_complaints,
            "resolved_complaints": resolved_complaints,
            "total_documents": total_documents,
            "open_appeals": open_appeals,
        },
        "ai_statistics": {
            "total_ai_questions": total_ai_queries,
            "supported_percentage": round((supported_count / denom) * 100.0, 1) if total_resp_count > 0 else 0.0,
            "contradicted_percentage": round((contradiction_count / denom) * 100.0, 1) if total_resp_count > 0 else 0.0,
            "abstain_percentage": round((abstain_count / denom) * 100.0, 1) if total_resp_count > 0 else 0.0,
            "average_confidence": round(avg_conf, 1) if total_resp_count > 0 else 0.0,
            "average_response_time": round(avg_lat, 2) if total_resp_count > 0 else 0.0,
        },
        "grievance_satisfaction": {
            "total_feedback": total_gf,
            "average_rating": avg_gf_rating,
            "negative_feedback_count": neg_gf_count,
        },
    }


@router.get("/villages")
def list_villages(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    villages = db.query(Village).order_by(Village.name.asc()).all()
    return [
        {
            "id": v.id,
            "name": v.name,
            "district": v.district,
            "state": v.state,
            "pincode": v.pincode,
        }
        for v in villages
    ]


# ------------------------------------------------------------------ #
#  SECTION 1: EXECUTIVE DASHBOARD TELEMETRY                          #
# ------------------------------------------------------------------ #

@router.get("/dashboard/summary")
def get_dashboard_summary(
    range: str = Query("30d", description="7d | 30d | 90d | 12m | custom | all"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    now = datetime.datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    yesterday_start = today_start - datetime.timedelta(days=1)

    dt_start, dt_end, prev_start, prev_end = _resolve_date_window(range, date_from, date_to)
    all_rows = _scoped_complaints_query(db, current_user).all()

    if dt_start or dt_end:
        current_rows = [
            c for c in all_rows
            if (not dt_start or (c.created_at and c.created_at >= dt_start))
            and (not dt_end or (c.created_at and c.created_at <= dt_end))
        ]
    else:
        current_rows = all_rows

    prev_rows = []
    if prev_start and prev_end:
        prev_rows = [
            c for c in all_rows
            if c.created_at and prev_start <= c.created_at < prev_end
        ]

    def _counts(rows: List[Complaint]) -> Dict[str, int]:
        total = len(rows)
        resolved = sum(1 for c in rows if _status_val(c.status).upper() in ("RESOLVED", "CLOSED"))
        pending = sum(1 for c in rows if _status_val(c.status).upper() in PENDING_STATUSES)
        in_prog = sum(1 for c in rows if _status_val(c.status).upper() in ACTIVE_PROGRESS_STATUSES)
        overdue = sum(
            1 for c in rows
            if c.expected_resolution_date
            and _status_val(c.status).upper() not in TERMINAL_STATUSES
            and c.expected_resolution_date < now
        )
        return {
            "total": total,
            "resolved": resolved,
            "pending": pending,
            "in_progress": in_prog,
            "overdue": overdue,
        }

    cur_cnt = _counts(current_rows)
    prev_cnt = _counts(prev_rows) if prev_rows else None
    new_today = sum(1 for c in all_rows if c.created_at and c.created_at >= today_start)
    new_yesterday = sum(1 for c in all_rows if c.created_at and yesterday_start <= c.created_at < today_start)

    return {
        "range": range,
        "window_start": dt_start.isoformat() if dt_start else None,
        "window_end": dt_end.isoformat() if dt_end else None,
        "kpis": {
            "total_complaints": {
                "value": cur_cnt["total"],
                "delta_pct": _compute_pct_delta(cur_cnt["total"], prev_cnt["total"]) if prev_cnt else None,
            },
            "resolved_complaints": {
                "value": cur_cnt["resolved"],
                "delta_pct": _compute_pct_delta(cur_cnt["resolved"], prev_cnt["resolved"]) if prev_cnt else None,
            },
            "pending_complaints": {
                "value": cur_cnt["pending"],
                "delta_pct": _compute_pct_delta(cur_cnt["pending"], prev_cnt["pending"]) if prev_cnt else None,
            },
            "in_progress_complaints": {
                "value": cur_cnt["in_progress"],
                "delta_pct": _compute_pct_delta(cur_cnt["in_progress"], prev_cnt["in_progress"]) if prev_cnt else None,
            },
            "overdue_complaints": {
                "value": cur_cnt["overdue"],
                "delta_pct": _compute_pct_delta(cur_cnt["overdue"], prev_cnt["overdue"]) if prev_cnt else None,
            },
            "new_complaints_today": {
                "value": new_today,
                "delta_pct": _compute_pct_delta(new_today, new_yesterday) if new_yesterday > 0 else None,
            },
        },
        "generated_at": now.isoformat(),
    }


@router.get("/dashboard/trends")
def get_dashboard_trends(
    range: str = Query("30d"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    dt_start, dt_end, _, _ = _resolve_date_window(range, date_from, date_to)
    rows = _scoped_complaints_query(db, current_user).all()
    if dt_start or dt_end:
        rows = [
            c for c in rows
            if (not dt_start or (c.created_at and c.created_at >= dt_start))
            and (not dt_end or (c.created_at and c.created_at <= dt_end))
        ]

    daily_map: Dict[str, Dict[str, Any]] = {}
    monthly_map: Dict[str, Dict[str, Any]] = {}

    for c in sorted(rows, key=lambda x: x.created_at or datetime.datetime.utcnow()):
        dt = c.created_at or datetime.datetime.utcnow()
        d_key = dt.strftime("%Y-%m-%d")
        d_label = dt.strftime("%b %d")
        m_key = dt.strftime("%Y-%m")
        m_label = dt.strftime("%b %Y")
        st = _status_val(c.status).upper()

        if d_key not in daily_map:
            daily_map[d_key] = {"key": d_key, "date": d_label, "submitted": 0, "resolved": 0, "pending": 0}
        if m_key not in monthly_map:
            monthly_map[m_key] = {"key": m_key, "month": m_label, "submitted": 0, "resolved": 0, "rate_pct": 0.0}

        daily_map[d_key]["submitted"] += 1
        monthly_map[m_key]["submitted"] += 1
        if st in ("RESOLVED", "CLOSED"):
            daily_map[d_key]["resolved"] += 1
            monthly_map[m_key]["resolved"] += 1
        else:
            daily_map[d_key]["pending"] += 1

    monthly_series = []
    for key in sorted(monthly_map.keys()):
        item = monthly_map[key]
        sub = item["submitted"]
        item["rate_pct"] = round((item["resolved"] / sub) * 100.0, 1) if sub > 0 else 0.0
        monthly_series.append(item)

    return {
        "trends_over_time": [daily_map[k] for k in sorted(daily_map.keys())],
        "monthly_resolution_trends": monthly_series,
    }


@router.get("/dashboard/departments")
def get_dashboard_distributions(
    range: str = Query("30d"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    dt_start, dt_end, _, _ = _resolve_date_window(range, date_from, date_to)
    rows = _scoped_complaints_query(db, current_user).all()
    if dt_start or dt_end:
        rows = [
            c for c in rows
            if (not dt_start or (c.created_at and c.created_at >= dt_start))
            and (not dt_end or (c.created_at and c.created_at <= dt_end))
        ]

    dept_map: Dict[str, Dict[str, Any]] = {}
    status_map: Dict[str, int] = defaultdict(int)
    village_map: Dict[str, Dict[str, Any]] = {}

    for c in rows:
        st = _status_val(c.status).upper()
        d_name = c.department.name if c.department else "Unassigned"
        v_name = c.village.name if c.village else (c.location.split(",")[0].strip() if c.location and c.location != "Not specified" else "Unmapped Ward")

        if d_name not in dept_map:
            dept_map[d_name] = {"name": d_name, "short_name": d_name[:18] + ("…" if len(d_name) > 18 else ""), "total": 0, "open": 0, "resolved": 0}
        dept_map[d_name]["total"] += 1
        if st in ("RESOLVED", "CLOSED"):
            dept_map[d_name]["resolved"] += 1
        else:
            dept_map[d_name]["open"] += 1

        status_map[st] += 1

        if v_name not in village_map:
            village_map[v_name] = {"village": v_name, "total": 0, "resolved": 0, "pending": 0}
        village_map[v_name]["total"] += 1
        if st in ("RESOLVED", "CLOSED"):
            village_map[v_name]["resolved"] += 1
        else:
            village_map[v_name]["pending"] += 1

    return {
        "department_distribution": sorted(dept_map.values(), key=lambda x: x["total"], reverse=True),
        "status_distribution": [{"status": k, "label": k.replace("_", " ").title(), "count": v} for k, v in sorted(status_map.items(), key=lambda x: x[1], reverse=True)],
        "village_statistics": sorted(village_map.values(), key=lambda x: x["total"], reverse=True),
    }


@router.get("/activities")
def get_admin_activities(
    limit: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Unified chronological activity stream from real grievance, appeal, AI, and KB tables."""
    _require_admin_ops(current_user, allow_researcher=True)
    events: List[Dict[str, Any]] = []

    hist_rows = (
        db.query(ComplaintStatusHistory)
        .options(joinedload(ComplaintStatusHistory.complaint).joinedload(Complaint.department))
        .order_by(ComplaintStatusHistory.timestamp.desc())
        .limit(limit)
        .all()
    )
    for h in hist_rows:
        comp = h.complaint
        dept = comp.department.name if comp and comp.department else "Panchayat Secretariat"
        cnum = comp.complaint_number if comp else f"#{h.complaint_id}"
        new_st = (h.new_status or "").upper()
        if h.old_status is None:
            ev_type = "COMPLAINT_SUBMITTED"
            label = "New complaint submitted"
        elif new_st in ("RESOLVED", "CLOSED"):
            ev_type = "COMPLAINT_RESOLVED"
            label = "Complaint resolved"
        elif new_st == "ASSIGNED":
            ev_type = "COMPLAINT_ASSIGNED"
            label = "Complaint assigned to department"
        elif new_st == "AWAITING_CITIZEN_RESPONSE":
            ev_type = "CLARIFICATION_REQUESTED"
            label = "Department requested clarification"
        else:
            ev_type = "STATUS_UPDATED"
            label = f"Status updated to {new_st.replace('_', ' ').title()}"

        events.append({
            "id": f"hist-{h.id}",
            "event_type": ev_type,
            "title": label,
            "complaint_id": comp.id if comp else h.complaint_id,
            "complaint_number": cnum,
            "department": dept,
            "status": new_st,
            "actor": h.changed_by,
            "details": h.remarks,
            "timestamp": h.timestamp.isoformat() if h.timestamp else None,
        })

    clars = (
        db.query(ComplaintClarification)
        .options(joinedload(ComplaintClarification.complaint).joinedload(Complaint.department), joinedload(ComplaintClarification.responses))
        .order_by(ComplaintClarification.created_at.desc())
        .limit(15)
        .all()
    )
    for cl in clars:
        for resp in cl.responses:
            events.append({
                "id": f"clar-resp-{resp.id}",
                "event_type": "CITIZEN_CLARIFICATION",
                "title": "Citizen submitted additional information",
                "complaint_id": cl.complaint_id,
                "complaint_number": cl.complaint.complaint_number if cl.complaint else f"#{cl.complaint_id}",
                "department": cl.complaint.department.name if cl.complaint and cl.complaint.department else "General",
                "status": _status_val(cl.complaint.status) if cl.complaint else "UNDER_REVIEW",
                "actor": "Citizen",
                "details": resp.response_text[:140],
                "timestamp": resp.created_at.isoformat() if resp.created_at else None,
            })

    appeals = (
        db.query(Appeal)
        .options(joinedload(Appeal.complaint), joinedload(Appeal.department))
        .order_by(Appeal.created_at.desc())
        .limit(10)
        .all()
    )
    for ap in appeals:
        events.append({
            "id": f"appeal-{ap.id}",
            "event_type": "APPEAL_SUBMITTED",
            "title": f"Appeal {ap.appeal_number} submitted",
            "complaint_id": ap.complaint_id,
            "complaint_number": ap.complaint.complaint_number if ap.complaint else f"#{ap.complaint_id}",
            "department": ap.department.name if ap.department else "Appellate Desk",
            "status": ap.status,
            "actor": "Citizen",
            "details": ap.reason[:140],
            "timestamp": ap.created_at.isoformat() if ap.created_at else None,
        })

    ai_rows = (
        db.query(AIResponse)
        .options(joinedload(AIResponse.query))
        .order_by(AIResponse.created_at.desc())
        .limit(10)
        .all()
    )
    for r in ai_rows:
        events.append({
            "id": f"ai-{r.id}",
            "event_type": "AI_VERIFICATION",
            "title": f"AI verification completed ({r.decision})",
            "complaint_id": None,
            "complaint_number": None,
            "department": "AI Verification Center",
            "status": r.decision,
            "actor": "Cross-Encoder Verifier",
            "details": (r.query.question[:120] if r.query else "") or "Claim verification trace",
            "timestamp": r.created_at.isoformat() if r.created_at else None,
        })

    docs = db.query(Document).order_by(Document.created_at.desc()).limit(8).all()
    for d in docs:
        events.append({
            "id": f"doc-{d.id}",
            "event_type": "KB_UPLOAD",
            "title": "New knowledge-base document uploaded",
            "complaint_id": None,
            "complaint_number": None,
            "department": d.source or "Knowledge Base",
            "status": (d.status or "PENDING").upper(),
            "actor": d.uploaded_by or "Administrator",
            "details": d.title,
            "timestamp": d.created_at.isoformat() if d.created_at else None,
        })

    events.sort(key=lambda x: x.get("timestamp") or "", reverse=True)
    return {"items": events[:limit]}


# ------------------------------------------------------------------ #
#  SECTION 2: LIVE MONITORING + GEOSPATIAL + SYSTEM HEALTH           #
# ------------------------------------------------------------------ #

def _build_live_monitoring_payload(db: Session, current_user: User) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    last_24h = now - datetime.timedelta(hours=24)

    all_rows = _scoped_complaints_query(db, current_user).order_by(Complaint.updated_at.desc()).all()
    new_today = sum(1 for c in all_rows if c.created_at and c.created_at >= today_start)
    in_progress = sum(1 for c in all_rows if _status_val(c.status).upper() in ACTIVE_PROGRESS_STATUSES)
    overdue = sum(
        1 for c in all_rows
        if c.expected_resolution_date and _status_val(c.status).upper() not in TERMINAL_STATUSES and c.expected_resolution_date < now
    )

    resolved_reports_today = (
        db.query(ResolutionReport)
        .filter(ResolutionReport.created_at >= today_start)
        .count()
    )
    resolved_status_today = sum(
        1 for c in all_rows
        if _status_val(c.status).upper() in ("RESOLVED", "CLOSED") and c.updated_at and c.updated_at >= today_start
    )
    resolved_today = max(resolved_reports_today, resolved_status_today)

    active_dept_ids = {
        c.department_id for c in all_rows
        if c.department_id is not None and _status_val(c.status).upper() not in TERMINAL_STATUSES
    }
    recent_status_changes = db.query(ComplaintStatusHistory).filter(ComplaintStatusHistory.timestamp >= last_24h).count()

    # Map markers for complaints with permitted available location metadata
    map_markers = []
    unmapped_count = 0
    for c in all_rows:
        st = _status_val(c.status).upper()
        v_name = c.village.name if c.village else "Gram Panchayat Chandanpur"
        coords = _resolve_coordinates(c.location, v_name, c.complaint_number or str(c.id))
        if not coords:
            unmapped_count += 1
            continue
        is_c_overdue = bool(c.expected_resolution_date and st not in TERMINAL_STATUSES and c.expected_resolution_date < now)
        map_markers.append({
            "id": c.id,
            "complaint_number": c.complaint_number,
            "title": c.title,
            "category": c.category,
            "village_name": v_name,
            "location": c.location,
            "department_name": c.department.name if c.department else "Unassigned",
            "status": st,
            "priority": _status_val(c.priority).upper(),
            "is_overdue": is_c_overdue,
            "lat": coords[0],
            "lng": coords[1],
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })

    # Real System Health diagnostics
    total_docs = db.query(Document).count()
    indexed_docs = db.query(Document).filter(Document.status == "indexed").count()
    pending_jobs = db.query(DocumentProcessingJob).filter(DocumentProcessingJob.indexing_status != "COMPLETED").count()
    latest_doc_job = db.query(DocumentProcessingJob).order_by(DocumentProcessingJob.completed_at.desc()).first()
    latest_complaint = all_rows[0].updated_at if all_rows else None

    try:
        from app.verification.verifier import hybrid_verifier
        nli_loaded = bool(getattr(hybrid_verifier, "use_transformers", False))
        nli_mode = "Neural NLI Cross-Encoder" if (nli_loaded and not settings.OFFLINE_MODE) else "Evidence-Grounded Surrogate Verifier (Offline/Serverless Safe)"
    except Exception:
        nli_mode = "Configured"

    return {
        "cards": {
            "new_complaints_today": new_today,
            "complaints_in_progress": in_progress,
            "resolved_today": resolved_today,
            "overdue_complaints": overdue,
            "active_departments": len(active_dept_ids),
            "recent_status_changes": recent_status_changes,
        },
        "map_markers": map_markers,
        "unmapped_complaints_count": unmapped_count,
        "system_health": {
            "backend_status": "CONNECTED",
            "database_status": "CONNECTED",
            "database_engine": "PostgreSQL" if "postgres" in str(settings.DATABASE_URL).lower() else "SQLite",
            "mongodb_connected": bool(mongodb_service.connected),
            "ai_service_status": "ONLINE",
            "ai_mode": nli_mode,
            "kb_total_documents": total_docs,
            "kb_indexed_documents": indexed_docs,
            "kb_pending_jobs": pending_jobs,
            "last_sync_at": (
                latest_complaint.isoformat()
                if latest_complaint
                else (latest_doc_job.completed_at.isoformat() if latest_doc_job and latest_doc_job.completed_at else now.isoformat())
            ),
        },
        "polled_at": now.isoformat(),
    }


@router.get("/monitoring/live")
def get_live_monitoring(
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    payload = _build_live_monitoring_payload(db, current_user)
    activities = get_admin_activities(limit=limit, db=db, current_user=current_user)
    payload["activity_feed"] = activities["items"]
    return payload


@router.websocket("/monitoring/ws")
async def live_monitoring_websocket(websocket: WebSocket):
    """Lightweight WebSocket push channel with automatic fallback to REST polling."""
    await websocket.accept()
    try:
        while True:
            db = SessionLocal()
            try:
                now = datetime.datetime.utcnow()
                today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
                total = db.query(Complaint).count()
                new_today = db.query(Complaint).filter(Complaint.created_at >= today_start).count()
                recent_changes = db.query(ComplaintStatusHistory).order_by(ComplaintStatusHistory.timestamp.desc()).first()
                await websocket.send_json({
                    "type": "TELEMETRY_PULSE",
                    "total_complaints": total,
                    "new_today": new_today,
                    "latest_event_at": recent_changes.timestamp.isoformat() if recent_changes and recent_changes.timestamp else None,
                    "server_time": now.isoformat(),
                })
            finally:
                db.close()
            await asyncio.sleep(10)
    except WebSocketDisconnect:
        return
    except Exception:
        try:
            await websocket.close()
        except Exception:
            pass


# ------------------------------------------------------------------ #
#  SECTION 3: ADMIN COMPLAINT MANAGEMENT WORKSPACE APIs              #
# ------------------------------------------------------------------ #

@router.get("/complaints")
def list_admin_complaints(
    q: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    village_id: Optional[int] = Query(None),
    department_id: Optional[int] = Query(None),
    priority: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    overdue_only: bool = Query(False),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    sort: str = Query("newest", description="newest | oldest | priority"),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    now = datetime.datetime.utcnow()
    dt_from = _parse_iso(date_from, end_of_day=False)
    dt_to = _parse_iso(date_to, end_of_day=True)

    query = _scoped_complaints_query(db, current_user)
    if category and category != "ALL":
        query = query.filter(Complaint.category.ilike(f"%{category}%"))
    if village_id:
        query = query.filter(Complaint.village_id == village_id)
    if department_id:
        query = query.filter(Complaint.department_id == department_id)
    if priority and priority != "ALL" and priority.upper() in ComplaintPriority.__members__:
        query = query.filter(Complaint.priority == ComplaintPriority[priority.upper()])
    if status and status != "ALL" and status.upper() in ComplaintStatus.__members__:
        query = query.filter(Complaint.status == ComplaintStatus[status.upper()])
    if dt_from:
        query = query.filter(Complaint.created_at >= dt_from)
    if dt_to:
        query = query.filter(Complaint.created_at <= dt_to)

    rows = query.all()

    if q and q.strip():
        kw = q.strip().lower()
        rows = [
            c for c in rows
            if kw in (c.complaint_number or "").lower()
            or kw in (c.title or "").lower()
            or kw in (c.location or "").lower()
            or kw in (c.category or "").lower()
            or (c.citizen and kw in (c.citizen.name or "").lower())
            or (c.department and kw in (c.department.name or "").lower())
            or (c.assigned_officer and kw in (c.assigned_officer.name or "").lower())
        ]

    if overdue_only:
        rows = [
            c for c in rows
            if c.expected_resolution_date and _status_val(c.status).upper() not in TERMINAL_STATUSES and c.expected_resolution_date < now
        ]

    priority_rank = {"URGENT": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    if sort == "oldest":
        rows.sort(key=lambda c: c.created_at or now)
    elif sort == "priority":
        rows.sort(key=lambda c: (priority_rank.get(_status_val(c.priority).upper(), 9), -(c.created_at.timestamp() if c.created_at else 0)))
    else:
        rows.sort(key=lambda c: c.created_at or now, reverse=True)

    total = len(rows)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    sliced = rows[start:start + page_size]

    return {
        "items": [_serialize_admin_complaint(c, now) for c in sliced],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@router.get("/complaints/{complaint_id}")
def get_admin_complaint_detail(
    complaint_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user, allow_researcher=True)
    tracking = get_complaint_tracking(complaint_id=complaint_id, db=db, current_user=current_user)
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if not c:
        return tracking

    # Attach related AI assistance / verification records referencing complaint number or category
    ai_matches = []
    if c.complaint_number:
        queries = (
            db.query(AIQuery)
            .filter(AIQuery.question.ilike(f"%{c.complaint_number}%"))
            .order_by(AIQuery.timestamp.desc())
            .limit(5)
            .all()
        )
        for aq in queries:
            resp = aq.response
            if resp:
                ai_matches.append({
                    "query_id": aq.id,
                    "response_id": resp.id,
                    "question": aq.question,
                    "answer": resp.answer,
                    "decision": resp.decision,
                    "verification_status": resp.decision,
                    "confidence": resp.confidence,
                    "created_at": aq.timestamp.isoformat() if aq.timestamp else None,
                })
    tracking["related_ai_records"] = ai_matches
    return tracking


@router.patch("/complaints/{complaint_id}/status", response_model=ComplaintOut)
def admin_update_complaint_status(
    complaint_id: str,
    update_data: ComplaintUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user)
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")

    old_st = _status_val(c.status).upper()
    if update_data.status:
        target_st = ComplaintStatus[update_data.status.value]
        validate_status_transition(old_st, target_st.value)
        if target_st in (ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED) and old_st not in ("RESOLVED", "CLOSED"):
            existing_report = db.query(ResolutionReport).filter(ResolutionReport.complaint_id == c.id).first()
            if not existing_report:
                can_waive = (
                    current_user.role == UserRole.ADMIN
                    and bool(update_data.allow_resolution_without_report)
                    and bool((update_data.exception_reason or "").strip())
                )
                if not can_waive:
                    raise HTTPException(
                        status_code=400,
                        detail="A Resolution Report (Action Taken Report) must be submitted before marking a complaint as resolved.",
                    )
                db.add(
                    ResolutionReport(
                        complaint_id=c.id,
                        submitted_by_id=current_user.id,
                        officer_name=current_user.name,
                        officer_designation=current_user.role.value,
                        investigation_details=update_data.exception_reason or "Admin exception waiver",
                        action_taken_report=update_data.remarks or "Resolved via authorized Admin waiver",
                        actions_performed=update_data.remarks or "Resolved via authorized Admin waiver",
                        resolution_explanation=update_data.exception_reason or "Admin exception waiver",
                        is_exception_waiver=True,
                        exception_reason=update_data.exception_reason or "Authorized Admin waiver",
                    )
                )
        c.status = target_st
    if update_data.priority:
        c.priority = ComplaintPriority[update_data.priority.value]
    if update_data.department_id is not None:
        c.department_id = update_data.department_id
    if update_data.expected_resolution_date is not None:
        c.expected_resolution_date = update_data.expected_resolution_date

    c.updated_at = datetime.datetime.utcnow()
    new_st = _status_val(c.status).upper()

    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=new_st,
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=update_data.remarks or f"Status updated from {old_st} to {new_st}",
        )
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="STATUS_UPDATE",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        old_value=old_st,
        new_value=new_st,
        description=update_data.remarks or f"Status updated to {new_st}",
    )
    if c.user_id and new_st != old_st:
        notify_event(
            db,
            title=f"Complaint status updated to {new_st}",
            message=f"Your grievance {c.complaint_number} is now {new_st}. {update_data.remarks or ''}".strip(),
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
    db.commit()
    db.refresh(c)
    out = _build_complaint_out(c)
    _mirror_complaint_to_mongo(out, citizen_email=c.citizen.email if c.citizen else None)
    return out


@router.patch("/complaints/{complaint_id}/assign", response_model=ComplaintOut)
def admin_assign_complaint(
    complaint_id: str,
    payload: AdminAssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF):
        raise HTTPException(status_code=403, detail="Only Admin or Panchayat Staff can assign departments or officers.")
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    if payload.department_id is None and payload.officer_id is None:
        raise HTTPException(status_code=400, detail="Provide department_id or officer_id to assign.")

    old_st = _status_val(c.status).upper()
    reason_notes = []

    if payload.department_id is not None:
        dept = db.query(Department).filter(Department.id == payload.department_id).first()
        if not dept:
            raise HTTPException(status_code=404, detail="Department not found.")
        c.department_id = dept.id
        reason_notes.append(f"Department: {dept.name}")

    if payload.officer_id is not None:
        off = db.query(Officer).filter(Officer.id == payload.officer_id, Officer.is_active == True).first()
        if not off:
            raise HTTPException(status_code=404, detail="Active officer not found.")
        db.query(OfficerAssignment).filter(
            OfficerAssignment.complaint_id == c.id,
            OfficerAssignment.is_active == True,
        ).update({"is_active": False, "unassigned_at": datetime.datetime.utcnow()})
        c.assigned_officer_id = off.id
        if off.department_id and payload.department_id is None:
            c.department_id = off.department_id
        db.add(
            OfficerAssignment(
                complaint_id=c.id,
                officer_id=off.id,
                assigned_by_id=current_user.id,
                assignment_reason=(payload.reason or "Assigned via Admin Complaint Workspace").strip(),
                is_active=True,
            )
        )
        reason_notes.append(f"Officer: {off.name} ({off.designation})")

    if old_st in ("SUBMITTED", "ACKNOWLEDGED", "UNDER_REVIEW", "REOPENED"):
        c.status = ComplaintStatus.ASSIGNED
    c.updated_at = datetime.datetime.utcnow()
    new_st = _status_val(c.status).upper()

    summary_note = payload.reason.strip() if payload.reason and payload.reason.strip() else " · ".join(reason_notes)
    db.add(
        ComplaintStatusHistory(
            complaint_id=c.id,
            old_status=old_st,
            new_status=new_st,
            changed_by=f"{current_user.name} ({current_user.role.value})",
            remarks=summary_note,
        )
    )
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="ASSIGN",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        new_value=summary_note,
        description=f"Assigned {c.complaint_number}: {summary_note}",
    )
    if c.user_id:
        notify_event(
            db,
            title="Complaint assigned for action",
            message=f"Grievance {c.complaint_number} assigned ({summary_note}).",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=c.user_id,
            recipient_role="CITIZEN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/citizen/complaints/{c.id}",
            action_label="Track complaint",
            requires_action=False,
            group_key=f"citizen_assign:{c.complaint_number}",
        )
    db.commit()
    db.refresh(c)
    out = _build_complaint_out(c)
    _mirror_complaint_to_mongo(out, citizen_email=c.citizen.email if c.citizen else None)
    return out


@router.post("/complaints/{complaint_id}/remarks", response_model=ComplaintRemarkOut, status_code=201)
def add_admin_complaint_remark(
    complaint_id: str,
    payload: ComplaintRemarkCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_ops(current_user)
    c = resolve_complaint_for_user(db, complaint_id, current_user)
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found.")
    text = (payload.content or "").strip()
    if len(text) < 2:
        raise HTTPException(status_code=400, detail="Remark content cannot be empty.")

    rtype = payload.remark_type or ("INTERNAL_REMARK" if payload.is_internal else "PUBLIC_RESPONSE")
    remark = ComplaintRemark(
        complaint_id=c.id,
        created_by_id=current_user.id,
        author_name=current_user.name,
        author_role=current_user.role.value,
        remark_type=rtype,
        is_internal=bool(payload.is_internal),
        content=text,
    )
    db.add(remark)
    c.updated_at = datetime.datetime.utcnow()
    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="REMARK",
        entity_type="complaint",
        entity_id=c.complaint_number,
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        description=f"Added {rtype} on {c.complaint_number}",
    )
    if not payload.is_internal and c.user_id:
        notify_event(
            db,
            title="New official response on your grievance",
            message=f"{c.complaint_number}: {text[:160]}",
            category=NotificationCategory.COMPLAINT.value,
            severity=NotificationSeverity.INFO.value,
            recipient_id=c.user_id,
            recipient_role="CITIZEN",
            related_complaint_id=c.id,
            related_complaint_number=c.complaint_number,
            action_url=f"/citizen/complaints/{c.id}",
            action_label="Read response",
            requires_action=False,
            group_key=f"public_remark:{c.complaint_number}:{len(text)}",
        )
    db.commit()
    db.refresh(remark)
    return remark
