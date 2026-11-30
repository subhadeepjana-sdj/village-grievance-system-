from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel
from app.models.complaint import ComplaintStatus, ComplaintPriority

class ComplaintCreate(BaseModel):
    category: str
    title: str
    description: str
    location: Optional[str] = None
    village_id: Optional[int] = None
    priority: Optional[ComplaintPriority] = ComplaintPriority.MEDIUM

class ComplaintUpdate(BaseModel):
    status: Optional[ComplaintStatus] = None
    department_id: Optional[int] = None
    assigned_officer_id: Optional[int] = None
    priority: Optional[ComplaintPriority] = None
    remarks: Optional[str] = None
    allow_resolution_without_report: Optional[bool] = False
    exception_reason: Optional[str] = None
    expected_resolution_date: Optional[datetime] = None


class ComplaintRemarkCreate(BaseModel):
    content: str
    is_internal: bool = False
    remark_type: Optional[str] = None


class ComplaintRemarkOut(BaseModel):
    id: int
    complaint_id: int
    author_name: str
    author_role: str
    remark_type: str
    is_internal: bool
    content: str
    created_at: datetime

    class Config:
        from_attributes = True


class AdminAssignRequest(BaseModel):
    department_id: Optional[int] = None
    officer_id: Optional[int] = None
    reason: Optional[str] = None

class ComplaintStatusHistoryOut(BaseModel):
    id: int
    old_status: Optional[str] = None
    new_status: str
    changed_by: str
    remarks: Optional[str] = None
    timestamp: datetime

    class Config:
        from_attributes = True

class ComplaintOut(BaseModel):
    id: int
    complaint_number: str
    user_id: int
    village_id: Optional[int] = None
    department_id: Optional[int] = None
    assigned_officer_id: Optional[int] = None
    category: str
    title: str
    description: str
    location: Optional[str] = None
    status: ComplaintStatus
    priority: ComplaintPriority
    file_path: Optional[str] = None
    expected_resolution_date: Optional[datetime] = None
    submission_channel: str = "WEB_PORTAL"
    channel_reference_id: Optional[str] = None
    source_language: Optional[str] = "en"
    duplicate_score: Optional[float] = None
    potential_duplicate_of_id: Optional[int] = None
    is_flagged_spam: bool = False
    spam_score: Optional[float] = None
    spam_reason: Optional[str] = None
    review_status: str = "CLEAR"
    created_at: datetime
    updated_at: datetime
    
    # Nested relations display
    citizen_name: Optional[str] = None
    department_name: Optional[str] = None
    assigned_officer_name: Optional[str] = None
    assigned_officer_designation: Optional[str] = None
    village_name: Optional[str] = None
    history: List[ComplaintStatusHistoryOut] = []

    class Config:
        from_attributes = True
