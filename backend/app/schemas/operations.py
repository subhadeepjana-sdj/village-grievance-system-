from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class RoutingRuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    category: Optional[str] = Field(None, max_length=100)
    keywords: List[str] = Field(default_factory=list)
    location_pattern: Optional[str] = Field(None, max_length=200)
    target_department_id: int
    target_officer_id: Optional[int] = None
    priority_weight: int = Field(10, ge=1, le=1000)
    is_active: bool = True


class RoutingRuleUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    category: Optional[str] = Field(None, max_length=100)
    keywords: Optional[List[str]] = None
    location_pattern: Optional[str] = Field(None, max_length=200)
    target_department_id: Optional[int] = None
    target_officer_id: Optional[int] = None
    priority_weight: Optional[int] = Field(None, ge=1, le=1000)
    is_active: Optional[bool] = None


class RoutingRuleOut(BaseModel):
    id: int
    name: str
    category: Optional[str] = None
    keywords: List[str] = []
    location_pattern: Optional[str] = None
    target_department_id: int
    target_department_name: Optional[str] = None
    target_officer_id: Optional[int] = None
    target_officer_name: Optional[str] = None
    priority_weight: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class RoutingRecommendationOut(BaseModel):
    department_id: int
    department_name: str
    officer_id: Optional[int] = None
    officer_name: Optional[str] = None
    rule_id: Optional[int] = None
    rule_name: Optional[str] = None
    confidence_score: float
    reasons: List[str] = []


class ApplyRoutingRequest(BaseModel):
    department_id: int
    officer_id: Optional[int] = None
    is_override: bool = False
    reason: str = Field(..., min_length=5, max_length=1500)


class ComplaintTransferOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    from_department_id: Optional[int] = None
    from_department_name: Optional[str] = None
    to_department_id: int
    to_department_name: Optional[str] = None
    from_officer_id: Optional[int] = None
    from_officer_name: Optional[str] = None
    to_officer_id: Optional[int] = None
    to_officer_name: Optional[str] = None
    transferred_by_id: Optional[int] = None
    transferred_by_name: Optional[str] = None
    reason: str
    transferred_at: datetime


class EscalationRuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    category: str = Field("Default", max_length=100)
    level: int = Field(1, ge=1, le=5)
    trigger_after_hours: int = Field(12, ge=1, le=720)
    target_role: str = Field("ADMIN", max_length=40)
    target_officer_id: Optional[int] = None
    notify_citizen: bool = False
    is_active: bool = True


class EscalationRuleUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    category: Optional[str] = Field(None, max_length=100)
    level: Optional[int] = Field(None, ge=1, le=5)
    trigger_after_hours: Optional[int] = Field(None, ge=1, le=720)
    target_role: Optional[str] = Field(None, max_length=40)
    target_officer_id: Optional[int] = None
    notify_citizen: Optional[bool] = None
    is_active: Optional[bool] = None


class EscalationRuleOut(BaseModel):
    id: int
    name: str
    category: str
    level: int
    trigger_after_hours: int
    target_role: str
    target_officer_id: Optional[int] = None
    target_officer_name: Optional[str] = None
    notify_citizen: bool
    is_active: bool
    created_at: datetime


class ComplaintEscalationOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    complaint_title: Optional[str] = None
    rule_id: Optional[int] = None
    rule_name: Optional[str] = None
    level: int
    escalated_from_id: Optional[int] = None
    escalated_from_name: Optional[str] = None
    escalated_to_id: Optional[int] = None
    escalated_to_name: Optional[str] = None
    reason: str
    is_auto: bool
    resolved_at: Optional[datetime] = None
    created_at: datetime


class ManualEscalateRequest(BaseModel):
    level: int = Field(1, ge=1, le=5)
    escalate_to_officer_id: Optional[int] = None
    reason: str = Field(..., min_length=5, max_length=1500)


class BackgroundJobRunOut(BaseModel):
    id: int
    job_name: str
    run_key: Optional[str] = None
    status: str
    processed_count: int
    details_json: Optional[str] = None
    started_at: datetime
    completed_at: Optional[datetime] = None
    error_message: Optional[str] = None
