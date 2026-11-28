"""
CPGRAMS-Inspired Grievance Lifecycle Models (Features 1–8):
  1. SLAPolicy            — Configurable category deadlines & reminder spam caps
  2. ComplaintReminder    — Citizen reminders on pending complaints + officer ack
  3. ComplaintClarification & ClarificationResponse — Bi-directional clarification workflow
  4. ComplaintFeedback    — Citizen star rating (1–5) & resolution satisfaction (separate from AI Feedback)
  5. Appeal & AppealStatusHistory — Independent appellate review preserving original complaint
  6. ResolutionReport     — Mandatory Action Taken Report (ATR) when resolving grievances
  7. InterimUpdate        — Interim status updates with delay reason & revised SLA date
  8. NotificationDeliveryLog — Multi-channel delivery telemetry & retry tracking
"""

import enum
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


class AppealStatus(str, enum.Enum):
    SUBMITTED = "SUBMITTED"
    UNDER_REVIEW = "UNDER_REVIEW"
    AWAITING_CITIZEN_RESPONSE = "AWAITING_CITIZEN_RESPONSE"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class DeliveryChannel(str, enum.Enum):
    IN_APP = "IN_APP"
    EMAIL = "EMAIL"
    SMS = "SMS"


class DeliveryStatus(str, enum.Enum):
    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"
    SKIPPED_UNCONFIGURED = "SKIPPED_UNCONFIGURED"


class SLAPolicy(Base):
    __tablename__ = "sla_policies"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(100), unique=True, nullable=False, index=True)
    sla_hours = Column(Integer, nullable=False, default=48)
    reminder_cooldown_hours = Column(Integer, nullable=False, default=12)
    max_reminders = Column(Integer, nullable=False, default=5)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class ComplaintReminder(Base):
    __tablename__ = "complaint_reminders"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    message = Column(Text, nullable=True)
    reminder_number = Column(Integer, nullable=False, default=1)
    status = Column(String(30), nullable=False, default="SENT", index=True)
    acknowledged_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    acknowledged_at = Column(DateTime, nullable=True)
    acknowledgement_note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)

    complaint = relationship("Complaint", back_populates="reminders")
    citizen = relationship("User", foreign_keys=[citizen_id])
    acknowledged_by = relationship("User", foreign_keys=[acknowledged_by_id])


class ComplaintClarification(Base):
    __tablename__ = "complaint_clarifications"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    requested_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    message = Column(Text, nullable=False)
    requested_documents_note = Column(Text, nullable=True)
    requires_document = Column(Boolean, nullable=False, default=False)
    due_date = Column(DateTime, nullable=True)
    status = Column(String(30), nullable=False, default="OPEN", index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)
    resolved_at = Column(DateTime, nullable=True)

    complaint = relationship("Complaint", back_populates="clarifications")
    requested_by = relationship("User", foreign_keys=[requested_by_id])
    responses = relationship("ClarificationResponse", back_populates="clarification", cascade="all, delete-orphan")


class ClarificationResponse(Base):
    __tablename__ = "clarification_responses"

    id = Column(Integer, primary_key=True, index=True)
    clarification_id = Column(Integer, ForeignKey("complaint_clarifications.id", ondelete="CASCADE"), nullable=False, index=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    response_text = Column(Text, nullable=False)
    attachment_path = Column(String(255), nullable=True)
    attachment_name = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)

    clarification = relationship("ComplaintClarification", back_populates="responses")
    citizen = relationship("User", foreign_keys=[citizen_id])


class ComplaintFeedback(Base):
    """Citizen grievance resolution rating & feedback (strictly separate from ai_feedback)."""

    __tablename__ = "complaint_feedback"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    rating = Column(Integer, nullable=False)  # 1..5
    comment = Column(Text, nullable=True)
    is_issue_resolved = Column(Boolean, nullable=False, default=True)
    flagged_negative = Column(Boolean, nullable=False, default=False, index=True)
    reviewed_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    admin_review_note = Column(Text, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)

    complaint = relationship("Complaint", back_populates="feedback")
    citizen = relationship("User", foreign_keys=[citizen_id])
    department = relationship("Department", foreign_keys=[department_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])


class ResolutionReport(Base):
    """Official Investigation & Action Taken Report (ATR) required upon complaint resolution."""

    __tablename__ = "resolution_reports"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    submitted_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    officer_name = Column(String(120), nullable=False)
    officer_designation = Column(String(120), nullable=False)
    investigation_details = Column(Text, nullable=False)
    action_taken_report = Column(Text, nullable=False)
    actions_performed = Column(Text, nullable=False)
    resolution_explanation = Column(Text, nullable=False)
    supporting_doc_path = Column(String(255), nullable=True)
    supporting_doc_name = Column(String(255), nullable=True)
    resolution_date = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    is_exception_waiver = Column(Boolean, nullable=False, default=False)
    exception_reason = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)

    complaint = relationship("Complaint", back_populates="resolution_reports")
    department = relationship("Department", foreign_keys=[department_id])
    submitted_by = relationship("User", foreign_keys=[submitted_by_id])


class Appeal(Base):
    """Citizen Appeal against a resolved or closed grievance resolution."""

    __tablename__ = "appeals"

    id = Column(Integer, primary_key=True, index=True)
    appeal_number = Column(String(50), unique=True, index=True, nullable=False)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    citizen_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resolution_report_id = Column(Integer, ForeignKey("resolution_reports.id", ondelete="SET NULL"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    assigned_officer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    reason = Column(Text, nullable=False)
    supporting_doc_path = Column(String(255), nullable=True)
    supporting_doc_name = Column(String(255), nullable=True)

    status = Column(String(40), nullable=False, default=AppealStatus.SUBMITTED.value, index=True)
    additional_info_request = Column(Text, nullable=True)
    decision_reason = Column(Text, nullable=True)
    decided_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decided_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    complaint = relationship("Complaint", back_populates="appeals")
    citizen = relationship("User", foreign_keys=[citizen_id])
    resolution_report = relationship("ResolutionReport", foreign_keys=[resolution_report_id])
    department = relationship("Department", foreign_keys=[department_id])
    assigned_officer = relationship("User", foreign_keys=[assigned_officer_id])
    decided_by = relationship("User", foreign_keys=[decided_by_id])
    history = relationship("AppealStatusHistory", back_populates="appeal", cascade="all, delete-orphan")


class AppealStatusHistory(Base):
    __tablename__ = "appeal_status_history"

    id = Column(Integer, primary_key=True, index=True)
    appeal_id = Column(Integer, ForeignKey("appeals.id", ondelete="CASCADE"), nullable=False, index=True)
    old_status = Column(String(40), nullable=True)
    new_status = Column(String(40), nullable=False)
    changed_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    changed_by_name = Column(String(120), nullable=False)
    remarks = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)

    appeal = relationship("Appeal", back_populates="history")


class InterimUpdate(Base):
    """Interim grievance updates explaining delays and setting revised expected resolution dates."""

    __tablename__ = "interim_updates"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    updated_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    officer_name = Column(String(120), nullable=False)
    update_note = Column(Text, nullable=False)
    delay_reason = Column(Text, nullable=False)
    revised_expected_date = Column(DateTime, nullable=True)
    is_delay_alert = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)

    complaint = relationship("Complaint", back_populates="interim_updates")
    updated_by = relationship("User", foreign_keys=[updated_by_id])


class NotificationDeliveryLog(Base):
    """Tracks delivery status & retries across IN_APP, EMAIL, and SMS channels."""

    __tablename__ = "notification_delivery_logs"

    id = Column(Integer, primary_key=True, index=True)
    notification_id = Column(String(36), ForeignKey("notifications.id", ondelete="CASCADE"), nullable=False, index=True)
    channel = Column(String(20), nullable=False, index=True)
    recipient_address = Column(String(160), nullable=True)
    provider = Column(String(60), nullable=True)
    status = Column(String(30), nullable=False, default=DeliveryStatus.PENDING.value, index=True)
    retry_count = Column(Integer, nullable=False, default=0)
    error_message = Column(Text, nullable=True)
    last_attempt_at = Column(DateTime, nullable=True)
    delivered_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
