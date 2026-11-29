"""
Phase 4 Public Information, Eligibility Guides, Multilingual Portal & Password Recovery Models:
  - FAQ: Searchable, categorized multilingual Q&A (EN / HI / OR)
  - PublicContact: Help desk & escalation contact directory (non-PII official desks)
  - EligibilityRule: What is covered vs excluded under Gram Panchayat / CPGRAMS norms
  - PasswordResetToken: SHA-256 hashed single-use expiring password reset tokens
"""

import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from app.database.session import Base


class FAQ(Base):
    __tablename__ = "faqs"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(80), nullable=False, default="General", index=True)
    question_en = Column(String(300), nullable=False)
    question_hi = Column(String(300), nullable=True)
    question_or = Column(String(300), nullable=True)
    answer_en = Column(Text, nullable=False)
    answer_hi = Column(Text, nullable=True)
    answer_or = Column(Text, nullable=True)
    sort_order = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class PublicContact(Base):
    __tablename__ = "public_contacts"

    id = Column(Integer, primary_key=True, index=True)
    office_name = Column(String(160), nullable=False)
    role_title = Column(String(140), nullable=False)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    phone = Column(String(50), nullable=True)
    email = Column(String(160), nullable=True)
    office_hours = Column(String(120), nullable=True)
    address = Column(String(260), nullable=True)
    escalation_level = Column(Integer, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    department = relationship("Department", foreign_keys=[department_id])


class EligibilityRule(Base):
    __tablename__ = "eligibility_rules"

    id = Column(Integer, primary_key=True, index=True)
    is_eligible = Column(Boolean, nullable=False, default=True, index=True)
    title_en = Column(String(220), nullable=False)
    title_hi = Column(String(220), nullable=True)
    title_or = Column(String(220), nullable=True)
    description_en = Column(Text, nullable=False)
    description_hi = Column(Text, nullable=True)
    description_or = Column(Text, nullable=True)
    reference_note = Column(String(255), nullable=True)
    sort_order = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    used_at = Column(DateTime, nullable=True)
    requested_ip = Column(String(64), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])
