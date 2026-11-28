from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field


class OfficerCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    designation: str = Field(..., min_length=2, max_length=120)
    department_id: Optional[int] = None
    village_id: Optional[int] = None
    responsibilities: Optional[str] = Field(None, max_length=2000)
    jurisdiction: Optional[str] = Field(None, max_length=200)
    phone: Optional[str] = Field(None, max_length=30)
    email: EmailStr
    is_nodal_officer: bool = False
    is_active: bool = True
    user_id: Optional[int] = None
    create_user_account: bool = False
    user_role: str = "DEPARTMENT_OFFICIAL"  # DEPARTMENT_OFFICIAL | APPELLATE_OFFICER | PANCHAYAT_STAFF
    initial_password: Optional[str] = Field(None, min_length=8, max_length=128)


class OfficerUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    designation: Optional[str] = Field(None, min_length=2, max_length=120)
    department_id: Optional[int] = None
    village_id: Optional[int] = None
    responsibilities: Optional[str] = Field(None, max_length=2000)
    jurisdiction: Optional[str] = Field(None, max_length=200)
    phone: Optional[str] = Field(None, max_length=30)
    is_nodal_officer: Optional[bool] = None
    is_active: Optional[bool] = None


class OfficerStatusUpdate(BaseModel):
    is_active: bool
    reason: Optional[str] = Field(None, max_length=500)


class OfficerReassignRequest(BaseModel):
    target_officer_id: int
    reason: str = Field(..., min_length=5, max_length=1500)


class OfficerOut(BaseModel):
    id: int
    user_id: Optional[int] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    village_id: Optional[int] = None
    village_name: Optional[str] = None
    name: str
    designation: str
    responsibilities: Optional[str] = None
    jurisdiction: Optional[str] = None
    phone: Optional[str] = None
    email: str
    is_nodal_officer: bool
    is_active: bool
    active_complaint_count: int = 0
    resolved_complaint_count: int = 0
    is_appellate_authority: bool = False
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class ComplaintAssignOfficerRequest(BaseModel):
    officer_id: int
    reason: str = Field(..., min_length=5, max_length=1500)


class OfficerAssignmentOut(BaseModel):
    id: int
    complaint_id: int
    complaint_number: Optional[str] = None
    officer_id: int
    officer_name: Optional[str] = None
    officer_designation: Optional[str] = None
    department_name: Optional[str] = None
    assigned_by_id: Optional[int] = None
    assigned_by_name: Optional[str] = None
    assignment_reason: str
    is_active: bool
    assigned_at: datetime
    unassigned_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AppellateAuthorityCreate(BaseModel):
    officer_id: int
    department_id: Optional[int] = None
    authority_level: int = Field(1, ge=1, le=3)
    jurisdiction: Optional[str] = Field(None, max_length=200)
    is_active: bool = True


class AppellateAuthorityUpdate(BaseModel):
    department_id: Optional[int] = None
    authority_level: Optional[int] = Field(None, ge=1, le=3)
    jurisdiction: Optional[str] = Field(None, max_length=200)
    is_active: Optional[bool] = None


class AppellateAuthorityOut(BaseModel):
    id: int
    officer_id: int
    user_id: Optional[int] = None
    officer_name: Optional[str] = None
    officer_designation: Optional[str] = None
    officer_email: Optional[str] = None
    officer_phone: Optional[str] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    authority_level: int
    jurisdiction: Optional[str] = None
    is_active: bool
    designated_by_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class AppealReviewOut(BaseModel):
    id: int
    appeal_id: int
    reviewer_user_id: Optional[int] = None
    reviewer_officer_id: Optional[int] = None
    reviewer_name: Optional[str] = None
    reviewer_designation: Optional[str] = None
    decision: str
    explanation: str
    conflict_checked: bool
    conflict_override: bool = False
    conflict_override_reason: Optional[str] = None
    reviewed_at: datetime

    class Config:
        from_attributes = True
