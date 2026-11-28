from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ReminderCreate(BaseModel):
    message: Optional[str] = Field(None, max_length=1000)


class ReminderAckRequest(BaseModel):
    acknowledgement_note: Optional[str] = Field(None, max_length=1000)


class ReminderOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    citizen_id: int
    citizen_name: Optional[str] = None
    department_name: Optional[str] = None
    officer_name: Optional[str] = None
    message: Optional[str] = None
    reminder_number: int
    status: str
    acknowledged_by_id: Optional[int] = None
    acknowledged_at: Optional[datetime] = None
    acknowledgement_note: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class ClarificationCreate(BaseModel):
    message: str = Field(..., min_length=5, max_length=2000)
    requested_documents_note: Optional[str] = Field(None, max_length=1000)
    requires_document: bool = False
    due_date: Optional[datetime] = None


class ClarificationResponseOut(BaseModel):
    id: int
    clarification_id: int
    citizen_id: int
    citizen_name: Optional[str] = None
    response_text: str
    attachment_path: Optional[str] = None
    attachment_name: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class ClarificationOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    requested_by_id: Optional[int] = None
    requested_by_name: Optional[str] = None
    message: str
    requested_documents_note: Optional[str] = None
    requires_document: bool = False
    due_date: Optional[datetime] = None
    status: str
    created_at: datetime
    resolved_at: Optional[datetime] = None
    responses: List[ClarificationResponseOut] = []

    class Config:
        from_attributes = True


class ComplaintFeedbackCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(None, max_length=2000)
    is_issue_resolved: bool = True


class ComplaintFeedbackReviewUpdate(BaseModel):
    admin_review_note: str = Field(..., min_length=3, max_length=1500)


class ComplaintFeedbackOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    complaint_title: Optional[str] = None
    citizen_id: int
    citizen_name: Optional[str] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    rating: int
    comment: Optional[str] = None
    is_issue_resolved: bool
    flagged_negative: bool
    reviewed_by_id: Optional[int] = None
    admin_review_note: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True


class DepartmentSatisfactionStat(BaseModel):
    department_id: Optional[int] = None
    department_name: str
    total_ratings: int
    average_rating: float
    resolved_yes_percentage: float
    negative_count: int


class ComplaintFeedbackStatsOut(BaseModel):
    total_feedback: int
    average_rating: float
    resolved_yes_count: int
    negative_feedback_count: int
    by_department: List[DepartmentSatisfactionStat] = []


class ResolutionReportOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    submitted_by_id: Optional[int] = None
    officer_name: str
    officer_designation: str
    investigation_details: str
    action_taken_report: str
    actions_performed: str
    resolution_explanation: str
    supporting_doc_path: Optional[str] = None
    supporting_doc_name: Optional[str] = None
    resolution_date: datetime
    is_exception_waiver: bool = False
    exception_reason: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AppealStatusHistoryOut(BaseModel):
    id: int
    appeal_id: int
    old_status: Optional[str] = None
    new_status: str
    changed_by_name: str
    remarks: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AppealOut(BaseModel):
    id: int
    appeal_number: str
    complaint_id: int
    complaint_number: Optional[str] = None
    complaint_title: Optional[str] = None
    complaint_status: Optional[str] = None
    citizen_id: int
    citizen_name: Optional[str] = None
    resolution_report_id: Optional[int] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    assigned_officer_id: Optional[int] = None
    assigned_officer_name: Optional[str] = None
    reason: str
    supporting_doc_path: Optional[str] = None
    supporting_doc_name: Optional[str] = None
    status: str
    additional_info_request: Optional[str] = None
    decision_reason: Optional[str] = None
    decided_by_id: Optional[int] = None
    decided_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    history: List[AppealStatusHistoryOut] = []
    resolution_report: Optional[ResolutionReportOut] = None

    class Config:
        from_attributes = True


class AppealAssignRequest(BaseModel):
    assigned_officer_id: int
    remarks: Optional[str] = Field(None, max_length=1000)


class AppealStatusUpdateRequest(BaseModel):
    status: str  # UNDER_REVIEW | AWAITING_CITIZEN_RESPONSE | APPROVED | REJECTED
    decision_reason: str = Field(..., min_length=5, max_length=2000)
    additional_info_request: Optional[str] = Field(None, max_length=1500)


class InterimUpdateCreate(BaseModel):
    update_note: str = Field(..., min_length=5, max_length=2000)
    delay_reason: str = Field(..., min_length=5, max_length=1500)
    revised_expected_date: Optional[datetime] = None


class InterimUpdateOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    updated_by_id: Optional[int] = None
    officer_name: str
    update_note: str
    delay_reason: str
    revised_expected_date: Optional[datetime] = None
    is_delay_alert: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class ComplaintTransferRequest(BaseModel):
    target_department_id: int
    reason: str = Field(..., min_length=5, max_length=1500)


class SLAPolicyUpdate(BaseModel):
    category: str
    sla_hours: int = Field(..., ge=1, le=720)
    reminder_cooldown_hours: int = Field(12, ge=1, le=168)
    max_reminders: int = Field(5, ge=1, le=50)


class SLAPolicyOut(BaseModel):
    id: int
    category: str
    sla_hours: int
    reminder_cooldown_hours: int
    max_reminders: int
    updated_at: datetime

    class Config:
        from_attributes = True


class DeliveryLogOut(BaseModel):
    id: int
    notification_id: str
    channel: str
    recipient_address: Optional[str] = None
    provider: Optional[str] = None
    status: str
    retry_count: int = 0
    error_message: Optional[str] = None
    last_attempt_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True
