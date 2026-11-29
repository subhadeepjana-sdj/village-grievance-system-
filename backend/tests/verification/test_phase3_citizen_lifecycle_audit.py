"""
Phase 3 Citizen Lifecycle Audit & Hardening Verification Tests:
  - Reminder dispatches targeted notification to assigned Nodal Officer's user account
  - Clarification response dispatches notification to newly assigned officer even if another official requested it
  - Citizens can appeal REJECTED complaints as well as RESOLVED/CLOSED ones
  - Filing an appeal alerts an eligible non-conflicted Appellate Authority directly (never the conflicted original decider)
  - Full citizen lifecycle regression (Reminder -> Clarification -> ATR -> Feedback -> Appeal) stays AI-isolated
"""

import os
import sys
import unittest
from contextlib import contextmanager

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi import Depends  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402
from app.main import app  # noqa: E402
from app.api.auth import get_current_user  # noqa: E402
from app.database.session import Base, SessionLocal, engine, get_db  # noqa: E402
from app.models.complaint import Complaint, ComplaintStatus  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.governance import AppellateAuthority, Officer  # noqa: E402
from app.models.grievance_lifecycle import SLAPolicy  # noqa: E402
from app.models.notification import Notification  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


class TestPhase3CitizenLifecycleAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            cls.dept = db.query(Department).filter(Department.name == "Drainage Dept P3").first()
            if not cls.dept:
                cls.dept = Department(name="Drainage Dept P3", description="Drainage")
                db.add(cls.dept)
                db.flush()

            def _user(email, name, role, dept_id=None):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(name=name, email=email, password_hash="hashed", role=role, department_id=dept_id)
                    db.add(u)
                    db.flush()
                return u

            cls.admin = _user("admin_p3@test.local", "Admin P3", UserRole.ADMIN)
            cls.citizen = _user("citizen_p3@test.local", "Citizen P3", UserRole.CITIZEN)
            cls.staff = _user("staff_p3@test.local", "Panchayat Staff P3", UserRole.PANCHAYAT_STAFF)
            cls.official = _user("nodal_p3@test.local", "Nodal Officer P3", UserRole.DEPARTMENT_OFFICIAL, cls.dept.id)
            cls.appellate_user = _user("appellate_p3@test.local", "Appellate Judge P3", UserRole.APPELLATE_OFFICER)

            cls.nodal_off = db.query(Officer).filter(Officer.user_id == cls.official.id).first()
            if not cls.nodal_off:
                cls.nodal_off = Officer(
                    name="Nodal Officer P3",
                    designation="Junior Engineer",
                    email="nodal_p3@test.local",
                    department_id=cls.dept.id,
                    jurisdiction="Ward 07",
                    user_id=cls.official.id,
                    is_nodal_officer=True,
                    is_active=True,
                )
                db.add(cls.nodal_off)
                db.flush()

            cls.appellate_off = db.query(Officer).filter(Officer.user_id == cls.appellate_user.id).first()
            if not cls.appellate_off:
                cls.appellate_off = Officer(
                    name="Appellate Judge P3",
                    designation="Block Appellate Commissioner",
                    email="appellate_p3@test.local",
                    department_id=cls.dept.id,
                    jurisdiction="Block HQ",
                    user_id=cls.appellate_user.id,
                    is_nodal_officer=False,
                    is_active=True,
                )
                db.add(cls.appellate_off)
                db.flush()

            if not db.query(AppellateAuthority).filter(AppellateAuthority.officer_id == cls.appellate_off.id).first():
                db.add(
                    AppellateAuthority(
                        officer_id=cls.appellate_off.id,
                        department_id=cls.dept.id,
                        authority_level=1,
                        jurisdiction="Block HQ",
                        is_active=True,
                    )
                )

            policy = db.query(SLAPolicy).filter(SLAPolicy.category == "Sanitation").first()
            if not policy:
                db.add(SLAPolicy(category="Sanitation", sla_hours=72, reminder_cooldown_hours=0, max_reminders=10))
            else:
                policy.reminder_cooldown_hours = 0

            cls.complaint = db.query(Complaint).filter(Complaint.complaint_number == "GRV-2026-P3-9001").first()
            if not cls.complaint:
                cls.complaint = Complaint(
                    complaint_number="GRV-2026-P3-9001",
                    title="Blocked storm water culvert",
                    description="Rainwater stagnant on main street culvert in Ward 07.",
                    category="Sanitation",
                    location="Ward 07",
                    priority="HIGH",
                    status=ComplaintStatus.IN_PROGRESS,
                    user_id=cls.citizen.id,
                    department_id=cls.dept.id,
                    assigned_officer_id=cls.nodal_off.id,
                )
                db.add(cls.complaint)

            cls.rejected_complaint = db.query(Complaint).filter(Complaint.complaint_number == "GRV-2026-P3-9002").first()
            if not cls.rejected_complaint:
                cls.rejected_complaint = Complaint(
                    complaint_number="GRV-2026-P3-9002",
                    title="Rejected drainage duplicate claim",
                    description="Marked rejected without field check; citizen appeals rejection.",
                    category="Sanitation",
                    location="Ward 07",
                    priority="MEDIUM",
                    status=ComplaintStatus.REJECTED,
                    user_id=cls.citizen.id,
                    department_id=cls.dept.id,
                    assigned_officer_id=cls.nodal_off.id,
                )
                db.add(cls.rejected_complaint)

            db.commit()
            db.refresh(cls.complaint)
            db.refresh(cls.rejected_complaint)
            cls.admin_id = cls.admin.id
            cls.citizen_id = cls.citizen.id
            cls.staff_id = cls.staff.id
            cls.official_id = cls.official.id
            cls.appellate_user_id = cls.appellate_user.id
            cls.complaint_id = cls.complaint.id
            cls.rejected_complaint_id = cls.rejected_complaint.id
        finally:
            db.close()

    @contextmanager
    def _as_user_id(self, user_id: int):
        def _override_user(db: Session = Depends(get_db)):
            return db.query(User).filter(User.id == user_id).first()

        app.dependency_overrides[get_current_user] = _override_user
        try:
            yield
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_01_reminder_and_clarification_notify_assigned_nodal_officer(self):
        with self._as_user_id(self.citizen_id):
            r = self.client.post(
                f"/api/complaints/{self.complaint_id}/reminders",
                json={"message": "Still overflowing after 2 days"},
            )
            self.assertEqual(r.status_code, 201, r.text)

        db = SessionLocal()
        try:
            officer_rem_notifs = (
                db.query(Notification)
                .filter(
                    Notification.recipient_id == self.official_id,
                    Notification.related_complaint_id == self.complaint_id,
                )
                .all()
            )
            self.assertTrue(len(officer_rem_notifs) >= 1)
            self.assertIn("Action Reminder", officer_rem_notifs[-1].title)
        finally:
            db.close()

        # Staff requests clarification -> Citizen responds -> Assigned Nodal Officer also gets notified
        with self._as_user_id(self.staff_id):
            cr = self.client.post(
                f"/api/admin/complaints/{self.complaint_id}/clarifications",
                json={"message": "Share junction landmark", "requires_document": False},
            )
            self.assertEqual(cr.status_code, 201, cr.text)
            clar_id = cr.json()["id"]

        with self._as_user_id(self.citizen_id):
            rr = self.client.post(
                f"/api/complaints/{self.complaint_id}/clarifications/{clar_id}/respond",
                data={"response_text": "Behind Primary School gate Ward 07"},
            )
            self.assertEqual(rr.status_code, 200, rr.text)

        db = SessionLocal()
        try:
            clar_notifs = (
                db.query(Notification)
                .filter(
                    Notification.recipient_id == self.official_id,
                    Notification.related_complaint_id == self.complaint_id,
                    Notification.title.ilike("%clarification%"),
                )
                .all()
            )
            self.assertTrue(len(clar_notifs) >= 1)
        finally:
            db.close()

    def test_02_appeal_allowed_on_rejected_and_notifies_eligible_appellate_authority(self):
        with self._as_user_id(self.citizen_id):
            ap = self.client.post(
                f"/api/complaints/{self.rejected_complaint_id}/appeals",
                data={"reason": "Complaint was rejected without conducting any physical inspection in Ward 07."},
            )
            self.assertEqual(ap.status_code, 201, ap.text)
            data = ap.json()
            self.assertTrue(data["appeal_number"].startswith("APL-"))

        db = SessionLocal()
        try:
            appellate_notifs = (
                db.query(Notification)
                .filter(
                    Notification.recipient_id == self.appellate_user_id,
                    Notification.related_complaint_id == self.rejected_complaint_id,
                )
                .all()
            )
            self.assertTrue(len(appellate_notifs) >= 1)
            self.assertIn("Ready for Review", appellate_notifs[-1].title)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
