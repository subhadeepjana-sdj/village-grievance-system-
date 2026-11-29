"""
Phase 5 Verification Tests:
  - Public Statistics (/api/public/statistics) works without auth and exposes ZERO PII or raw complaint records
  - Pending Age Analysis (0-30, 31-60, >60 days buckets) accurate with department/date filters & RBAC block for citizens
  - Officer Performance Monitoring accurately calculates assigned/resolved/pending/overdue, avg resolution hours & citizen rating
"""

import datetime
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
from app.models.governance import Officer  # noqa: E402
from app.models.grievance_lifecycle import ComplaintFeedback, ResolutionReport  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


class TestPhase5AnalyticsAndPrivacy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            cls.dept_a = db.query(Department).filter(Department.name == "Water Supply P5").first()
            if not cls.dept_a:
                cls.dept_a = Department(name="Water Supply P5", description="Water")
                db.add(cls.dept_a)
            cls.dept_b = db.query(Department).filter(Department.name == "Roads Dept P5").first()
            if not cls.dept_b:
                cls.dept_b = Department(name="Roads Dept P5", description="Roads")
                db.add(cls.dept_b)
            db.flush()

            def _user(email, name, role, dept_id=None):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(name=name, email=email, password_hash="x", role=role, department_id=dept_id)
                    db.add(u)
                    db.flush()
                return u

            cls.admin = _user("admin_p5@example.com", "Admin P5", UserRole.ADMIN)
            cls.citizen = _user("citizen_p5@example.com", "SecretCitizenNameP5", UserRole.CITIZEN)
            cls.off_user = _user("officer_p5@example.com", "Inspector Arjun P5", UserRole.DEPARTMENT_OFFICIAL, cls.dept_a.id)

            cls.officer = db.query(Officer).filter(Officer.email == "officer_p5@example.com").first()
            if not cls.officer:
                cls.officer = Officer(
                    name="Inspector Arjun P5",
                    designation="Executive Engineer",
                    email="officer_p5@example.com",
                    department_id=cls.dept_a.id,
                    jurisdiction="Ward 1-5",
                    user_id=cls.off_user.id,
                    is_nodal_officer=True,
                    is_active=True,
                )
                db.add(cls.officer)
                db.flush()

            now = datetime.datetime.utcnow()

            # 1) Recent open (10 days) - Water
            c1 = Complaint(
                complaint_number="GRV-P5-1001",
                title="SecretPrivateDescriptionWaterP5",
                description="Citizen private address #77",
                category="Water Supply",
                location="Ward 01",
                status=ComplaintStatus.IN_PROGRESS,
                user_id=cls.citizen.id,
                department_id=cls.dept_a.id,
                assigned_officer_id=cls.officer.id,
                created_at=now - datetime.timedelta(days=10),
                expected_resolution_date=now + datetime.timedelta(days=2),
            )
            # 2) Mid open (45 days, overdue) - Water
            c2 = Complaint(
                complaint_number="GRV-P5-1002",
                title="Mid-aged overdue pipe break",
                description="Pipeline issue",
                category="Water Supply",
                location="Ward 02",
                status=ComplaintStatus.UNDER_REVIEW,
                user_id=cls.citizen.id,
                department_id=cls.dept_a.id,
                assigned_officer_id=cls.officer.id,
                created_at=now - datetime.timedelta(days=45),
                expected_resolution_date=now - datetime.timedelta(days=15),
            )
            # 3) Very old open (75 days, overdue) - Roads
            c3 = Complaint(
                complaint_number="GRV-P5-1003",
                title="Old culvert damage",
                description="Roads damaged",
                category="Roads",
                location="Ward 03",
                status=ComplaintStatus.SUBMITTED,
                user_id=cls.citizen.id,
                department_id=cls.dept_b.id,
                created_at=now - datetime.timedelta(days=75),
                expected_resolution_date=now - datetime.timedelta(days=30),
            )
            # 4) Resolved complaint in 24h with 5-star citizen rating - Water
            c4 = Complaint(
                complaint_number="GRV-P5-1004",
                title="Resolved borewell complaint",
                description="Repaired borewell motor",
                category="Water Supply",
                location="Ward 01",
                status=ComplaintStatus.RESOLVED,
                user_id=cls.citizen.id,
                department_id=cls.dept_a.id,
                assigned_officer_id=cls.officer.id,
                created_at=now - datetime.timedelta(hours=48),
                updated_at=now - datetime.timedelta(hours=24),
            )
            db.add_all([c1, c2, c3, c4])
            db.flush()

            db.add(
                ResolutionReport(
                    complaint_id=c4.id,
                    department_id=cls.dept_a.id,
                    submitted_by_id=cls.off_user.id,
                    officer_name="Inspector Arjun P5",
                    officer_designation="Executive Engineer",
                    investigation_details="Motor winding inspected.",
                    action_taken_report="Replaced capacitor and restored water.",
                    actions_performed="Replaced capacitor.",
                    resolution_explanation="Pump functional.",
                    resolution_date=now - datetime.timedelta(hours=24),
                )
            )
            db.add(
                ComplaintFeedback(
                    complaint_id=c4.id,
                    citizen_id=cls.citizen.id,
                    department_id=cls.dept_a.id,
                    rating=5,
                    comment="Fast repair",
                    is_issue_resolved=True,
                )
            )
            db.commit()

            cls.admin_id = cls.admin.id
            cls.citizen_id = cls.citizen.id
            cls.dept_a_id = cls.dept_a.id
            cls.officer_id = cls.officer.id
        finally:
            db.close()

    @contextmanager
    def _as_user_id(self, user_id: int):
        def _override(db: Session = Depends(get_db)):
            return db.query(User).filter(User.id == user_id).first()

        app.dependency_overrides[get_current_user] = _override
        try:
            yield
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_01_public_statistics_aggregate_only_and_zero_pii(self):
        res = self.client.get("/api/public/statistics")
        self.assertEqual(res.status_code, 200, res.text)
        body_str = res.text
        # Zero PII or confidential complaint titles/citizen names
        self.assertNotIn("SecretCitizenNameP5", body_str)
        self.assertNotIn("SecretPrivateDescriptionWaterP5", body_str)
        self.assertNotIn("GRV-P5-1001", body_str)
        self.assertNotIn("citizen_p5@example.com", body_str)

        data = res.json()
        self.assertGreaterEqual(data["total_received"], 4)
        self.assertGreaterEqual(data["resolved_count"], 1)
        self.assertGreaterEqual(data["pending_count"], 3)
        self.assertIsNotNone(data["avg_resolution_hours"])

    def test_02_pending_age_buckets_and_rbac(self):
        # Citizen cannot inspect internal admin age analysis
        with self._as_user_id(self.citizen_id):
            deny = self.client.get("/api/admin/analytics/pending-age")
            self.assertEqual(deny.status_code, 403)

        with self._as_user_id(self.admin_id):
            # Filtered for Water Supply P5: c1 (10d) -> 0_30, c2 (45d) -> 31_60
            res_w = self.client.get(f"/api/admin/analytics/pending-age?department_id={self.dept_a_id}")
            self.assertEqual(res_w.status_code, 200, res_w.text)
            sum_w = res_w.json()["summary"]
            self.assertEqual(sum_w["bucket_0_30_days"], 1)
            self.assertEqual(sum_w["bucket_31_60_days"], 1)
            self.assertEqual(sum_w["bucket_gt_60_days"], 0)
            self.assertEqual(sum_w["overdue_sla_count"], 1)

            # Unfiltered includes c3 (75d) in >60 bucket
            res_all = self.client.get("/api/admin/analytics/pending-age")
            self.assertEqual(res_all.status_code, 200)
            self.assertGreaterEqual(res_all.json()["summary"]["bucket_gt_60_days"], 1)

    def test_03_officer_performance_metrics(self):
        with self._as_user_id(self.admin_id):
            res = self.client.get(f"/api/admin/analytics/officer-performance?department_id={self.dept_a_id}")
            self.assertEqual(res.status_code, 200, res.text)
            rows = res.json()["officers"]
            target = next((o for o in rows if o["officer_id"] == self.officer_id), None)
            self.assertIsNotNone(target)
            self.assertEqual(target["assigned_count"], 3)  # c1, c2, c4
            self.assertEqual(target["resolved_count"], 1)  # c4
            self.assertEqual(target["pending_count"], 2)   # c1, c2
            self.assertEqual(target["overdue_count"], 1)   # c2
            self.assertEqual(target["avg_citizen_rating"], 5.0)
            self.assertGreaterEqual(target["avg_resolution_hours"], 23.0)


if __name__ == "__main__":
    unittest.main()
