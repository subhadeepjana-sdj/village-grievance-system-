"""
Phase 2 Tests: Automatic Department Routing, Complaint Transfers, SLA & Escalation Management,
Idempotent Cron Job Execution & Security.
"""

import datetime
import os
import sys
import unittest
from contextlib import contextmanager

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.api.auth import get_current_user  # noqa: E402
from app.config import settings  # noqa: E402
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.models.complaint import Complaint, ComplaintStatusHistory  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.governance import (  # noqa: E402
    BackgroundJobRun,
    ComplaintEscalation,
    ComplaintTransfer,
    EscalationRule,
    Officer,
    OfficerAssignment,
    RoutingRule,
)
from app.models.notification import Notification  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


class TestPhase2RoutingEscalations(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            cls.dept_water = db.query(Department).filter(Department.name == "Water Dept P2").first()
            if not cls.dept_water:
                cls.dept_water = Department(name="Water Dept P2", description="Drinking Water & Pipelines")
                db.add(cls.dept_water)

            cls.dept_roads = db.query(Department).filter(Department.name == "Roads Dept P2").first()
            if not cls.dept_roads:
                cls.dept_roads = Department(name="Roads Dept P2", description="Roads & Drainage")
                db.add(cls.dept_roads)
            db.flush()

            def _ensure_user(email: str, name: str, role: UserRole, dept_id=None):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(email=email, name=name, password_hash="hashed_pw", role=role, department_id=dept_id)
                    db.add(u)
                    db.flush()
                return u.id

            cls.citizen_id = _ensure_user("cit_p2@village.gov.in", "Citizen P2", UserRole.CITIZEN)
            cls.admin_id = _ensure_user("admin_p2@village.gov.in", "Admin P2", UserRole.ADMIN)
            cls.water_user_id = _ensure_user("water_p2@village.gov.in", "Water Nodal P2", UserRole.DEPARTMENT_OFFICIAL, cls.dept_water.id)
            cls.roads_user_id = _ensure_user("roads_p2@village.gov.in", "Roads Nodal P2", UserRole.DEPARTMENT_OFFICIAL, cls.dept_roads.id)
            db.commit()
            cls.dept_water_id = cls.dept_water.id
            cls.dept_roads_id = cls.dept_roads.id
        finally:
            db.close()

    def setUp(self):
        db = SessionLocal()
        try:
            for model in (
                Notification,
                BackgroundJobRun,
                ComplaintEscalation,
                EscalationRule,
                ComplaintTransfer,
                OfficerAssignment,
                RoutingRule,
                Officer,
                ComplaintStatusHistory,
                Complaint,
            ):
                db.query(model).delete()
            db.commit()
        finally:
            db.close()

    @contextmanager
    def _as_user(self, user_id: int):
        db = SessionLocal()
        u = db.query(User).filter(User.id == user_id).first()
        app.dependency_overrides[get_current_user] = lambda: u
        try:
            yield u
        finally:
            app.dependency_overrides.pop(get_current_user, None)
            db.close()

    def test_01_auto_routing_recommendation_and_admin_override(self):
        with self._as_user(self.admin_id):
            off_water = self.client.post(
                "/api/admin/officers",
                json={
                    "name": "Nodal Water P2",
                    "designation": "Water Nodal Engineer",
                    "email": "water_nodal_p2@village.gov.in",
                    "department_id": self.dept_water_id,
                    "is_nodal_officer": True,
                    "user_id": self.water_user_id,
                },
            ).json()

            rule = self.client.post(
                "/api/admin/routing-rules",
                json={
                    "name": "Water Keyword Rule",
                    "category": "Water Supply",
                    "keywords": ["handpump", "pipeline", "drinking"],
                    "location_pattern": "Ward 4",
                    "target_department_id": self.dept_water_id,
                    "target_officer_id": off_water["id"],
                    "priority_weight": 50,
                },
            )
            self.assertEqual(rule.status_code, 201, rule.text)

        with self._as_user(self.citizen_id):
            comp = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Handpump pipeline broken in Ward 4",
                    "description": "No drinking water available from main handpump.",
                    "location": "Ward 4 Market",
                    "priority": "HIGH",
                },
            ).json()
            cid = comp["id"]

        with self._as_user(self.admin_id):
            recs = self.client.get(f"/api/admin/complaints/{cid}/recommend-routing")
            self.assertEqual(recs.status_code, 200)
            self.assertGreaterEqual(len(recs.json()), 1)
            self.assertEqual(recs.json()[0]["department_id"], self.dept_water_id)
            self.assertEqual(recs.json()[0]["officer_id"], off_water["id"])

            # Admin overrides recommendation to Roads Dept with recorded reason
            overridden = self.client.post(
                f"/api/admin/complaints/{cid}/apply-routing",
                json={
                    "department_id": self.dept_roads_id,
                    "is_override": True,
                    "reason": "Road digging crew needed under main crossing first",
                },
            )
            self.assertEqual(overridden.status_code, 200, overridden.text)
            self.assertEqual(overridden.json()["department_id"], self.dept_roads_id)

    def test_02_structured_complaint_transfer_history_and_notifications(self):
        with self._as_user(self.admin_id):
            off_roads = self.client.post(
                "/api/admin/officers",
                json={
                    "name": "Nodal Roads P2",
                    "designation": "Roads Nodal Officer",
                    "email": "roads_nodal_p2@village.gov.in",
                    "department_id": self.dept_roads_id,
                    "is_nodal_officer": True,
                    "user_id": self.roads_user_id,
                },
            ).json()

        with self._as_user(self.citizen_id):
            comp = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Drainage crossing water pipe collapse",
                    "description": "Culvert collapsed onto road pipe.",
                    "location": "Ward 2",
                    "priority": "MEDIUM",
                },
            ).json()
            cid = comp["id"]

        with self._as_user(self.admin_id):
            self.client.patch(f"/api/complaints/{cid}", json={"department_id": self.dept_water_id})

            xfer = self.client.post(
                f"/api/admin/complaints/{cid}/transfer",
                json={"target_department_id": self.dept_roads_id, "reason": "Requires PWD culvert masonry work"},
            )
            self.assertEqual(xfer.status_code, 200, xfer.text)
            self.assertEqual(xfer.json()["department_id"], self.dept_roads_id)
            self.assertEqual(xfer.json()["assigned_officer_id"], off_roads["id"])

            history = self.client.get(f"/api/complaints/{cid}/transfers")
            self.assertEqual(history.status_code, 200)
            self.assertEqual(len(history.json()), 1)
            self.assertEqual(history.json()[0]["from_department_id"], self.dept_water_id)
            self.assertEqual(history.json()[0]["to_department_id"], self.dept_roads_id)

    def test_03_multi_tier_escalations_idempotent_cron_and_security(self):
        with self._as_user(self.admin_id):
            self.client.post(
                "/api/admin/escalation-rules",
                json={"name": "Tier 1 SLA Breach", "category": "Default", "level": 1, "trigger_after_hours": 10, "target_role": "ADMIN"},
            )
            self.client.post(
                "/api/admin/escalation-rules",
                json={"name": "Tier 2 Critical Breach", "category": "Default", "level": 2, "trigger_after_hours": 30, "target_role": "ADMIN", "notify_citizen": True},
            )

        with self._as_user(self.citizen_id):
            comp = self.client.post(
                "/api/complaints",
                data={
                    "category": "Sanitation",
                    "title": "Blocked drain near school",
                    "description": "Stagnant water overflowing since last week.",
                    "location": "Ward 1",
                    "priority": "HIGH",
                },
            ).json()
            cid = comp["id"]

        # Backdate SLA deadline by 40 hours to trigger BOTH Level 1 & Level 2
        db = SessionLocal()
        try:
            row = db.query(Complaint).filter(Complaint.id == cid).first()
            row.expected_resolution_date = datetime.datetime.utcnow() - datetime.timedelta(hours=40)
            db.commit()
        finally:
            db.close()

        # Unauthorized cron call blocked (403)
        app.dependency_overrides.clear()
        orig_secret = settings.CRON_SECRET
        settings.CRON_SECRET = "test-cron-secret-2026"
        try:
            self.assertEqual(self.client.post("/api/system/cron/run-jobs").status_code, 403)
            self.assertEqual(
                self.client.post("/api/system/cron/run-jobs", headers={"X-Cron-Secret": "wrong"}).status_code,
                403,
            )

            # Authorized cron sweep #1 creates L1 + L2
            r1 = self.client.post(
                "/api/system/cron/run-jobs?run_key=nightly-2026-11-28",
                headers={"X-Cron-Secret": "test-cron-secret-2026"},
            )
            self.assertEqual(r1.status_code, 200, r1.text)
            self.assertEqual(r1.json()["escalations_created"], 2)
            self.assertFalse(r1.json()["idempotent_replay"])

            # Repeated replay with same run_key does NOT duplicate escalations
            r2 = self.client.post(
                "/api/system/cron/run-jobs?run_key=nightly-2026-11-28",
                headers={"X-Cron-Secret": "test-cron-secret-2026"},
            )
            self.assertEqual(r2.status_code, 200)
            self.assertTrue(r2.json()["idempotent_replay"])

            # Even without run_key, DB constraint/check prevents duplicate L1/L2 escalations
            r3 = self.client.post(
                "/api/system/cron/run-jobs",
                headers={"X-Cron-Secret": "test-cron-secret-2026"},
            )
            self.assertEqual(r3.status_code, 200)
            self.assertEqual(r3.json()["escalations_created"], 0)
        finally:
            settings.CRON_SECRET = orig_secret

        with self._as_user(self.admin_id):
            escs = self.client.get(f"/api/complaints/{cid}/escalations")
            self.assertEqual(escs.status_code, 200)
            self.assertEqual(len(escs.json()), 2)


if __name__ == "__main__":
    unittest.main()
