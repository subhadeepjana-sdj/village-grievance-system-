"""Phase 5 Analytics, Public Statistics, Pending Age Analysis & Officer Performance Schemas."""

import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel


class DepartmentPublicStat(BaseModel):
    department_name: str
    received: int
    pending: int
    disposed: int
    rejected: int
    disposal_rate_pct: float


class CategoryPublicStat(BaseModel):
    category: str
    total: int
    pending: int
    disposed: int


class PublicStatisticsOut(BaseModel):
    total_received: int
    resolved_count: int
    closed_count: int
    rejected_count: int
    pending_count: int
    disposal_rate_pct: float
    avg_resolution_hours: Optional[float] = None
    appeal_total: int
    appeal_resolved: int
    appeal_open: int
    feedback_count: int
    avg_satisfaction_rating: Optional[float] = None
    department_breakdown: List[DepartmentPublicStat]
    category_breakdown: List[CategoryPublicStat]
    formula_notes: Dict[str, str]
    generated_at: datetime.datetime


class PendingAgeBucketSummary(BaseModel):
    bucket_0_30_days: int
    bucket_31_60_days: int
    bucket_gt_60_days: int
    total_open: int
    overdue_sla_count: int


class DepartmentPendingAgeItem(BaseModel):
    department_id: Optional[int] = None
    department_name: str
    bucket_0_30_days: int
    bucket_31_60_days: int
    bucket_gt_60_days: int
    total_open: int
    overdue_sla_count: int


class OldestOpenComplaintItem(BaseModel):
    complaint_id: int
    complaint_number: str
    category: str
    department_name: str
    status: str
    age_days: int
    is_overdue: bool


class PendingAgeAnalysisOut(BaseModel):
    summary: PendingAgeBucketSummary
    by_department: List[DepartmentPendingAgeItem]
    oldest_open: List[OldestOpenComplaintItem]
    formula_notes: Dict[str, str]


class OfficerPerformanceItem(BaseModel):
    officer_id: int
    officer_name: str
    designation: str
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    jurisdiction: Optional[str] = None
    is_nodal_officer: bool
    is_active: bool
    assigned_count: int
    resolved_count: int
    pending_count: int
    overdue_count: int
    resolution_rate_pct: float
    avg_resolution_hours: Optional[float] = None
    feedback_count: int
    avg_citizen_rating: Optional[float] = None
    escalations_against: int


class OfficerPerformanceReportOut(BaseModel):
    officers: List[OfficerPerformanceItem]
    formula_notes: Dict[str, str]
    generated_at: datetime.datetime
