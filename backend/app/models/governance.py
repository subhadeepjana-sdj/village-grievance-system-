"""
Phase 1 Governance Models: Nodal Officers, Officer Directory, Assignment History,
Appellate Authorities, and Independent Appeal Reviews.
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


class Officer(Base):
    """Designated Grievance Officer / Nodal Officer profile in the Officer Directory."""

    __tablename__ = "officers"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, unique=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    village_id = Column(Integer, ForeignKey("villages.id", ondelete="SET NULL"), nullable=True, index=True)

    name = Column(String(120), nullable=False)
    designation = Column(String(120), nullable=False)
    responsibilities = Column(Text, nullable=True)
    jurisdiction = Column(String(200), nullable=True)
    phone = Column(String(30), nullable=True)
    email = Column(String(120), unique=True, nullable=False, index=True)

    is_nodal_officer = Column(Boolean, nullable=False, default=False, index=True)
    is_active = Column(Boolean, nullable=False, default=True, index=True)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])
    department = relationship("Department", foreign_keys=[department_id])
    village = relationship("Village", foreign_keys=[village_id])
    assignments = relationship("OfficerAssignment", back_populates="officer", foreign_keys="OfficerAssignment.officer_id")
    appellate_roles = relationship("AppellateAuthority", back_populates="officer", cascade="all, delete-orphan")


class OfficerAssignment(Base):
    """Append-only complaint-to-officer assignment log preserving full historical audit."""

    __tablename__ = "officer_assignments"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True)
    officer_id = Column(Integer, ForeignKey("officers.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    assignment_reason = Column(Text, nullable=False)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    assigned_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)
    unassigned_at = Column(DateTime, nullable=True)

    complaint = relationship("Complaint", back_populates="officer_assignments")
    officer = relationship("Officer", back_populates="assignments", foreign_keys=[officer_id])
    assigned_by = relationship("User", foreign_keys=[assigned_by_id])


class AppellateAuthority(Base):
    """Designated independent appellate authority linked to an officer and department/jurisdiction."""

    __tablename__ = "appellate_authorities"

    id = Column(Integer, primary_key=True, index=True)
    officer_id = Column(Integer, ForeignKey("officers.id", ondelete="CASCADE"), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    authority_level = Column(Integer, nullable=False, default=1)  # 1=First Appellate, 2=Senior/Block, 3=Apex Panchayat
    jurisdiction = Column(String(200), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    designated_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    officer = relationship("Officer", back_populates="appellate_roles", foreign_keys=[officer_id])
    department = relationship("Department", foreign_keys=[department_id])
    designated_by = relationship("User", foreign_keys=[designated_by_id])


class AppealReview(Base):
    """Structured appellate review & conflict-check record preserved alongside appeal history."""

    __tablename__ = "appeal_reviews"

    id = Column(Integer, primary_key=True, index=True)
    appeal_id = Column(Integer, ForeignKey("appeals.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewer_officer_id = Column(Integer, ForeignKey("officers.id", ondelete="SET NULL"), nullable=True)

    decision = Column(String(40), nullable=False)  # UNDER_REVIEW | AWAITING_CITIZEN_RESPONSE | APPROVED | REJECTED
    explanation = Column(Text, nullable=False)
    conflict_checked = Column(Boolean, nullable=False, default=True)
    conflict_override = Column(Boolean, nullable=False, default=False)
    conflict_override_reason = Column(Text, nullable=True)
    reviewed_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)

    appeal = relationship("Appeal", foreign_keys=[appeal_id])
    reviewer_user = relationship("User", foreign_keys=[reviewer_user_id])
    reviewer_officer = relationship("Officer", foreign_keys=[reviewer_officer_id])
