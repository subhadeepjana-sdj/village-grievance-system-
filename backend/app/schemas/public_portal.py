"""Phase 4 schemas for FAQs, Public Contacts, Eligibility Guides, and Password Recovery."""

import datetime
from typing import Optional
from pydantic import BaseModel, Field


class FAQBase(BaseModel):
    category: str = Field("General", max_length=80)
    question_en: str = Field(..., min_length=3, max_length=300)
    question_hi: Optional[str] = Field(None, max_length=300)
    question_or: Optional[str] = Field(None, max_length=300)
    answer_en: str = Field(..., min_length=5, max_length=4000)
    answer_hi: Optional[str] = Field(None, max_length=4000)
    answer_or: Optional[str] = Field(None, max_length=4000)
    sort_order: int = 0
    is_active: bool = True


class FAQCreate(FAQBase):
    pass


class FAQUpdate(BaseModel):
    category: Optional[str] = Field(None, max_length=80)
    question_en: Optional[str] = Field(None, min_length=3, max_length=300)
    question_hi: Optional[str] = Field(None, max_length=300)
    question_or: Optional[str] = Field(None, max_length=300)
    answer_en: Optional[str] = Field(None, min_length=5, max_length=4000)
    answer_hi: Optional[str] = Field(None, max_length=4000)
    answer_or: Optional[str] = Field(None, max_length=4000)
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None


class FAQOut(FAQBase):
    id: int
    question: str
    answer: str
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True


class PublicContactBase(BaseModel):
    office_name: str = Field(..., min_length=2, max_length=160)
    role_title: str = Field(..., min_length=2, max_length=140)
    department_id: Optional[int] = None
    phone: Optional[str] = Field(None, max_length=50)
    email: Optional[str] = Field(None, max_length=160)
    office_hours: Optional[str] = Field(None, max_length=120)
    address: Optional[str] = Field(None, max_length=260)
    escalation_level: Optional[int] = None
    is_active: bool = True


class PublicContactCreate(PublicContactBase):
    pass


class PublicContactUpdate(BaseModel):
    office_name: Optional[str] = Field(None, min_length=2, max_length=160)
    role_title: Optional[str] = Field(None, min_length=2, max_length=140)
    department_id: Optional[int] = None
    phone: Optional[str] = Field(None, max_length=50)
    email: Optional[str] = Field(None, max_length=160)
    office_hours: Optional[str] = Field(None, max_length=120)
    address: Optional[str] = Field(None, max_length=260)
    escalation_level: Optional[int] = None
    is_active: Optional[bool] = None


class PublicContactOut(PublicContactBase):
    id: int
    department_name: Optional[str] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True


class EligibilityRuleBase(BaseModel):
    is_eligible: bool = True
    title_en: str = Field(..., min_length=3, max_length=220)
    title_hi: Optional[str] = Field(None, max_length=220)
    title_or: Optional[str] = Field(None, max_length=220)
    description_en: str = Field(..., min_length=5, max_length=3000)
    description_hi: Optional[str] = Field(None, max_length=3000)
    description_or: Optional[str] = Field(None, max_length=3000)
    reference_note: Optional[str] = Field(None, max_length=255)
    sort_order: int = 0
    is_active: bool = True


class EligibilityRuleCreate(EligibilityRuleBase):
    pass


class EligibilityRuleUpdate(BaseModel):
    is_eligible: Optional[bool] = None
    title_en: Optional[str] = Field(None, min_length=3, max_length=220)
    title_hi: Optional[str] = Field(None, max_length=220)
    title_or: Optional[str] = Field(None, max_length=220)
    description_en: Optional[str] = Field(None, min_length=5, max_length=3000)
    description_hi: Optional[str] = Field(None, max_length=3000)
    description_or: Optional[str] = Field(None, max_length=3000)
    reference_note: Optional[str] = Field(None, max_length=255)
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None


class EligibilityRuleOut(EligibilityRuleBase):
    id: int
    title: str
    description: str
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)


class ForgotPasswordResponse(BaseModel):
    message: str
    email_dispatched: bool = False


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=12, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)
