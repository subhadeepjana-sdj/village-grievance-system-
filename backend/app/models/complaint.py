import enum
import datetime
# pyrefly: ignore [missing-import]
from sqlalchemy import Boolean, Column, Integer, Float, String, Text, DateTime, Enum, ForeignKey
# pyrefly: ignore [missing-import]
from sqlalchemy.orm import relationship
from app.database.session import Base

class ComplaintStatus(str, enum.Enum):
    SUBMITTED = "SUBMITTED"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    ASSIGNED = "ASSIGNED"
    UNDER_REVIEW = "UNDER_REVIEW"
    IN_PROGRESS = "IN_PROGRESS"
    AWAITING_CITIZEN_RESPONSE = "AWAITING_CITIZEN_RESPONSE"
    RESOLVED = "RESOLVED"
    REJECTED = "REJECTED"
    REOPENED = "REOPENED"
    ESCALATED = "ESCALATED"
    APPEALED = "APPEALED"
    CLOSED = "CLOSED"

class ComplaintPriority(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    URGENT = "URGENT"

class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, index=True)
    complaint_number = Column(String(50), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    village_id = Column(Integer, ForeignKey("villages.id", ondelete="SET NULL"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    assigned_officer_id = Column(Integer, ForeignKey("officers.id", ondelete="SET NULL"), nullable=True, index=True)
    category = Column(String(100), nullable=False)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    location = Column(String(200), nullable=True)
    status = Column(Enum(ComplaintStatus), default=ComplaintStatus.SUBMITTED, nullable=False)
    priority = Column(Enum(ComplaintPriority), default=ComplaintPriority.MEDIUM, nullable=False)
    expected_resolution_date = Column(DateTime, nullable=True)  # Confirmed resolution date (or NULL if pending)
    file_path = Column(String(255), nullable=True)
    submission_channel = Column(String(40), nullable=False, default="WEB_PORTAL", index=True)
    channel_reference_id = Column(String(120), nullable=True)
    source_language = Column(String(10), nullable=True, default="en")
    duplicate_score = Column(Float, nullable=True)
    potential_duplicate_of_id = Column(Integer, nullable=True)
    is_flagged_spam = Column(Boolean, nullable=False, default=False, index=True)
    spam_score = Column(Float, nullable=True)
    spam_reason = Column(Text, nullable=True)
    review_status = Column(String(30), nullable=False, default="CLEAR", index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    citizen = relationship("User", back_populates="complaints", foreign_keys=[user_id])
    village = relationship("Village", back_populates="complaints")
    department = relationship("Department", back_populates="complaints")
    assigned_officer = relationship("Officer", foreign_keys=[assigned_officer_id])
    officer_assignments = relationship("OfficerAssignment", back_populates="complaint", cascade="all, delete-orphan")
    history = relationship("ComplaintStatusHistory", back_populates="complaint", cascade="all, delete-orphan")
    reminders = relationship("ComplaintReminder", back_populates="complaint", cascade="all, delete-orphan")
    clarifications = relationship("ComplaintClarification", back_populates="complaint", cascade="all, delete-orphan")
    feedback = relationship("ComplaintFeedback", back_populates="complaint", uselist=False, cascade="all, delete-orphan")
    appeals = relationship("Appeal", back_populates="complaint", cascade="all, delete-orphan")
    resolution_reports = relationship("ResolutionReport", back_populates="complaint", cascade="all, delete-orphan")
    interim_updates = relationship("InterimUpdate", back_populates="complaint", cascade="all, delete-orphan")
    remarks_entries = relationship("ComplaintRemark", back_populates="complaint", cascade="all, delete-orphan")

class ComplaintStatusHistory(Base):
    __tablename__ = "complaint_status_history"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False)
    old_status = Column(String(50), nullable=True)
    new_status = Column(String(50), nullable=False)
    changed_by = Column(String(100), nullable=False)
    remarks = Column(Text, nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

    complaint = relationship("Complaint", back_populates="history")


class ComplaintRemark(Base):
    """Structured internal admin notes vs citizen-visible public responses on a complaint."""

    __tablename__ = "complaint_remarks"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    author_name = Column(String(120), nullable=False)
    author_role = Column(String(40), nullable=False)
    remark_type = Column(String(30), nullable=False, default="PUBLIC_RESPONSE", index=True)
    is_internal = Column(Boolean, nullable=False, default=False, index=True)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)

    complaint = relationship("Complaint", back_populates="remarks_entries")
    created_by = relationship("User", foreign_keys=[created_by_id])
