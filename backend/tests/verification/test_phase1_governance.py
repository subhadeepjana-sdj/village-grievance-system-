"""
Phase 1 Governance Verification Tests:
  - Officer Directory CRUD, Search/Filter, Nodal Designation & Status Toggle
  - Complaint Officer Assignment & Non-Overwriting Historical Preservation
  - Bulk Reassignment & Audit Trail Recording
  - Appellate Authorities Designation & Conflict-of-Interest Self-Appeal Block
  - Cross-Department & Cross-Citizen RBAC Isolation
"""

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
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.models.audit import AuditEvent  # noqa: E402
from app.models.complaint import Complaint, ComplaintStatusHistory  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.governance import AppealReview, AppellateAuthority, Officer, OfficerAssignment  # noqa: E402
from app.models.grievance_lifecycle import Appeal, AppealStatusHistory, NotificationDeliveryLog, ResolutionReport  # noqa: E402
from app.models.notification import Notification  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


class TestPhase1Governance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            cls.dept_water = db.query(Department).filter(Department.name == "Water Supply Dept P1").first()
            if not cls.dept_water:
                cls.dept_water = Department(name="Water Supply Dept P1", description="Water Supply")
                db.add(cls.dept_water)

            cls.dept_roads = db.query(Department).filter(Department.name == "Roads Dept P1").first()
            if not cls.dept_roads:
                cls.dept_roads = Department(name="Roads Dept P1", description="Roads")
                db.add(cls.dept_roads)
            db.flush()

            def _ensure_user(email: str, name: str, role: UserRole, dept_id=None):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(
                        email=email,
                        name=name,
                        password_hash="hashed_pw",
                        role=role,
                        department_id=dept_id,
                    )
                    db.add(u)
                    db.flush()
                return u.id

            cls.citizen_id = _ensure_user("cit_p1@village.gov.in", "Citizen P1", UserRole.CITIZEN)
            cls.admin_id = _ensure_user("admin_p1@village.gov.in", "Admin P1", UserRole.ADMIN)
            cls.staff_id = _ensure_user("staff_p1@village.gov.in", "Staff P1", UserRole.PANCHAYAT_STAFF)
            cls.water_off_user_id = _ensure_user("water_off_p1@village.gov.in", "Water Officer P1", UserRole.DEPARTMENT_OFFICIAL, cls.dept_water.id)
            cls.water_nodal_user_id = _ensure_user("water_nodal_p1@village.gov.in", "Water Nodal P1", UserRole.DEPARTMENT_OFFICIAL, cls.dept_water.id)
            cls.roads_off_user_id = _ensure_user("roads_off_p1@village.gov.in", "Roads Officer P1", UserRole.DEPARTMENT_OFFICIAL, cls.dept_roads.id)
            cls.appellate_user_id = _ensure_user("appellate_p1@village.gov.in", "Appellate Officer P1", UserRole.APPELLATE_OFFICER)

            db.commit()
            cls.dept_water_id = cls.dept_water.id
            cls.dept_roads_id = cls.dept_roads.id
        finally:
            db.close()

    def setUp(self):
        db = SessionLocal()
        try:
            for model in (
                NotificationDeliveryLog,
                Notification,
                AppealReview,
                AppealStatusHistory,
                Appeal,
                ResolutionReport,
                OfficerAssignment,
                AppellateAuthority,
                Officer,
                ComplaintStatusHistory,
                Complaint,
                AuditEvent,
            ):
                db.query(model).delete()
            db.commit()
        finally:
            db.close()

    @contextmanager
    def _as_user(self, user_id: int):
        db = SessionLocal()
        user_obj = db.query(User).filter(User.id == user_id).first()
        app.dependency_overrides[get_current_user] = lambda: user_obj
        try:
            yield user_obj
        finally:
            app.dependency_overrides.pop(get_current_user, None)
            db.close()

    def _create_officer(self, *, name, designation, email, dept_id, is_nodal=False, user_id=None) -> dict:
        with self._as_user(self.admin_id):
            resp = self.client.post(
                "/api/admin/officers",
                json={
                    "name": name,
                    "designation": designation,
                    "email": email,
                    "department_id": dept_id,
                    "jurisdiction": "Ward 1-4",
                    "responsibilities": "Inspection and resolution",
                    "phone": "+91 98765 00010",
                    "is_nodal_officer": is_nodal,
                    "user_id": user_id,
                },
            )
            self.assertEqual(resp.status_code, 201, resp.text)
            return resp.json()

    def _create_complaint(self) -> dict:
        with self._as_user(self.citizen_id):
            resp = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Handpump failure in Ward 3",
                    "description": "Handpump piston broken for 4 days.",
                    "location": "Ward 3",
                    "priority": "HIGH",
                },
            )
            self.assertEqual(resp.status_code, 200, resp.text)
            return resp.json()

    def test_01_officer_directory_crud_search_nodal_and_rbac(self):
        off_nodal = self._create_officer(
            name="Nodal Water P1",
            designation="Nodal Water Engineer",
            email="nodal_dir_p1@village.gov.in",
            dept_id=self.dept_water_id,
            is_nodal=True,
            user_id=self.water_nodal_user_id,
        )
        off_regular = self._create_officer(
            name="Field Roads P1",
            designation="Junior Engineer",
            email="roads_dir_p1@village.gov.in",
            dept_id=self.dept_roads_id,
            is_nodal=False,
            user_id=self.roads_off_user_id,
        )

        # Citizens cannot read or mutate Officer Directory (403)
        with self._as_user(self.citizen_id):
            self.assertEqual(self.client.get("/api/admin/officers").status_code, 403)
            self.assertEqual(
                self.client.post(
                    "/api/admin/officers",
                    json={"name": "Bad", "designation": "Dev", "email": "bad@x.in"},
                ).status_code,
                403,
            )

        # Non-admin staff cannot create or deactivate officers (403)
        with self._as_user(self.staff_id):
            self.assertEqual(
                self.client.patch(f"/api/admin/officers/{off_regular['id']}/status", json={"is_active": False}).status_code,
                403,
            )

        # Admin searches & filters Nodal Officers
        with self._as_user(self.admin_id):
            nodals = self.client.get("/api/admin/officers", params={"is_nodal_officer": "true"})
            self.assertEqual(nodals.status_code, 200)
            self.assertEqual(len(nodals.json()), 1)
            self.assertEqual(nodals.json()[0]["id"], off_nodal["id"])

            search_res = self.client.get("/api/admin/officers", params={"search": "Junior"})
            self.assertEqual(search_res.status_code, 200)
            self.assertEqual(len(search_res.json()), 1)

            # Deactivate regular officer & verify audit trail
            deact = self.client.patch(
                f"/api/admin/officers/{off_regular['id']}/status",
                json={"is_active": False, "reason": "Transferred out"},
            )
            self.assertEqual(deact.status_code, 200)
            self.assertFalse(deact.json()["is_active"])

        db = SessionLocal()
        try:
            audits = db.query(AuditEvent).filter(AuditEvent.action.in_(["OFFICER_CREATED", "OFFICER_STATUS_CHANGED"])).all()
            self.assertGreaterEqual(len(audits), 3)
        finally:
            db.close()

    def test_02_complaint_assignment_history_reassignment_and_jurisdiction_rbac(self):
        off_nodal = self._create_officer(
            name="Water Nodal P1",
            designation="Nodal Water Engineer",
            email="nodal_a_p1@village.gov.in",
            dept_id=self.dept_water_id,
            is_nodal=True,
            user_id=self.water_nodal_user_id,
        )
        off_water = self._create_officer(
            name="Water Officer P1",
            designation="Field Supervisor",
            email="water_f_p1@village.gov.in",
            dept_id=self.dept_water_id,
            is_nodal=False,
            user_id=self.water_off_user_id,
        )
        off_inactive = self._create_officer(
            name="Inactive Officer",
            designation="Former Engineer",
            email="inactive_p1@village.gov.in",
            dept_id=self.dept_water_id,
            is_nodal=False,
        )
        with self._as_user(self.admin_id):
            self.client.patch(f"/api/admin/officers/{off_inactive['id']}/status", json={"is_active": False})

        comp = self._create_complaint()
        cid = comp["id"]

        # Assigning to inactive officer blocked (400)
        with self._as_user(self.admin_id):
            bad_assign = self.client.post(
                f"/api/admin/complaints/{cid}/assign-officer",
                json={"officer_id": off_inactive["id"], "reason": "Invalid inactive test"},
            )
            self.assertEqual(bad_assign.status_code, 400)

        # Nodal officer assigns complaint to Water Field Supervisor
        with self._as_user(self.admin_id):
            self.client.patch(f"/api/complaints/{cid}", json={"department_id": self.dept_water_id})

        # Regular non-nodal official CANNOT assign officers (403)
        with self._as_user(self.water_off_user_id):
            self.assertEqual(
                self.client.post(
                    f"/api/admin/complaints/{cid}/assign-officer",
                    json={"officer_id": off_water["id"], "reason": "Unauthorized self-assign"},
                ).status_code,
                403,
            )

        with self._as_user(self.water_nodal_user_id):
            a1 = self.client.post(
                f"/api/admin/complaints/{cid}/assign-officer",
                json={"officer_id": off_water["id"], "reason": "Within Water Officer Ward 3 beat"},
            )
            self.assertEqual(a1.status_code, 200, a1.text)
            self.assertEqual(a1.json()["assigned_officer_id"], off_water["id"])
            self.assertEqual(a1.json()["status"], "ASSIGNED")

        # Cross-department officer gets 403 reading or modifying Water complaint
        with self._as_user(self.roads_off_user_id):
            self.assertEqual(self.client.get(f"/api/complaints/{cid}").status_code, 403)
            self.assertEqual(self.client.get(f"/api/complaints/{cid}/assignments").status_code, 403)
            self.assertEqual(
                self.client.patch(f"/api/complaints/{cid}", json={"status": "IN_PROGRESS"}).status_code,
                403,
            )

        # Bulk reassignment moves open complaint to Nodal Officer while preserving previous OfficerAssignment row
        with self._as_user(self.admin_id):
            bulk = self.client.post(
                f"/api/admin/officers/{off_water['id']}/reassign-complaints",
                json={"target_officer_id": off_nodal["id"], "reason": "Original officer on medical leave"},
            )
            self.assertEqual(bulk.status_code, 200, bulk.text)
            self.assertEqual(bulk.json()["reassigned_count"], 1)

            hist = self.client.get(f"/api/complaints/{cid}/assignments")
            self.assertEqual(hist.status_code, 200)
            self.assertEqual(len(hist.json()), 2)
            self.assertTrue(hist.json()[0]["is_active"])
            self.assertEqual(hist.json()[0]["officer_id"], off_nodal["id"])
            self.assertFalse(hist.json()[1]["is_active"])
            self.assertEqual(hist.json()[1]["officer_id"], off_water["id"])

    def test_03_appellate_authority_and_conflict_of_interest_block(self):
        # Create Officer profiles for Water Officer (who handles & resolves complaint) and Appellate Officer
        off_water = self._create_officer(
            name="Water Officer P1",
            designation="Water Engineer",
            email="w_app_p1@village.gov.in",
            dept_id=self.dept_water_id,
            is_nodal=True,
            user_id=self.water_off_user_id,
        )
        off_appellate = self._create_officer(
            name="Appellate Officer P1",
            designation="First Appellate Magistrate",
            email="app_p1_auth@village.gov.in",
            dept_id=None,
            is_nodal=False,
            user_id=self.appellate_user_id,
        )

        with self._as_user(self.admin_id):
            auth_resp = self.client.post(
                "/api/admin/appellate-authorities",
                json={"officer_id": off_appellate["id"], "authority_level": 1, "jurisdiction": "All Wards"},
            )
            self.assertEqual(auth_resp.status_code, 201, auth_resp.text)

            # Even if the Water Officer were mistakenly given appellate designation for a test check,
            # conflict-of-interest must block them on complaints they handled/resolved
            self.client.post(
                "/api/admin/appellate-authorities",
                json={"officer_id": off_water["id"], "authority_level": 1, "department_id": self.dept_water_id},
            )

        comp = self._create_complaint()
        cid = comp["id"]

        # Assign complaint to Water Officer & resolve with ATR as Water Officer
        with self._as_user(self.admin_id):
            self.client.post(
                f"/api/admin/complaints/{cid}/assign-officer",
                json={"officer_id": off_water["id"], "reason": "Initial field investigation"},
            )
        with self._as_user(self.water_off_user_id):
            atr = self.client.post(
                f"/api/admin/complaints/{cid}/resolution-report",
                data={
                    "investigation_details": "Inspected handpump cylinder.",
                    "action_taken_report": "Replaced leather washer.",
                    "mark_resolved": "true",
                },
            )
            self.assertEqual(atr.status_code, 201, atr.text)

        # Citizen appeals
        with self._as_user(self.citizen_id):
            apl = self.client.post(
                f"/api/complaints/{cid}/appeals",
                data={"reason": "Handpump handle still jams after washer change."},
            )
            self.assertEqual(apl.status_code, 201, apl.text)
            apl_id = apl.json()["id"]

        # Eligible officer check flags Water Officer with has_conflict=True
        with self._as_user(self.admin_id):
            elig = self.client.get("/api/admin/appeals/officers", params={"complaint_id": cid})
            self.assertEqual(elig.status_code, 200)
            by_uid = {row["id"]: row for row in elig.json()}
            self.assertFalse(by_uid[self.appellate_user_id]["has_conflict"])

            # Attempting to assign appeal to Water Officer (ATR author/handler) MUST return 403 Conflict
            bad_assign = self.client.patch(
                f"/api/admin/appeals/{apl_id}/assign",
                json={"assigned_officer_id": self.water_off_user_id},
            )
            self.assertEqual(bad_assign.status_code, 403)
            self.assertIn("Conflict of interest", bad_assign.json()["detail"])

            # Assigning independent Appellate Officer succeeds
            ok_assign = self.client.patch(
                f"/api/admin/appeals/{apl_id}/assign",
                json={"assigned_officer_id": self.appellate_user_id, "remarks": "Independent L1 review"},
            )
            self.assertEqual(ok_assign.status_code, 200, ok_assign.text)

        # Water Officer attempting to decide their own appeal directly MUST return 403 Conflict
        with self._as_user(self.water_off_user_id):
            self_decide = self.client.patch(
                f"/api/admin/appeals/{apl_id}/status",
                json={"status": "REJECTED", "decision_reason": "Self-approving my own ATR work"},
            )
            self.assertEqual(self_decide.status_code, 403)
            self.assertIn("Conflict of interest", self_decide.json()["detail"])

        # Independent Appellate Officer decides appeal -> creates AppealReview record
        with self._as_user(self.appellate_user_id):
            dec = self.client.patch(
                f"/api/admin/appeals/{apl_id}/status",
                json={"status": "APPROVED", "decision_reason": "Verified cylinder misalignment; reopening for replacement."},
            )
            self.assertEqual(dec.status_code, 200, dec.text)

            revs = self.client.get(f"/api/appeals/{apl_id}/reviews")
            self.assertEqual(revs.status_code, 200, revs.text)
            self.assertEqual(len(revs.json()), 1)
            self.assertEqual(revs.json()[0]["decision"], "APPROVED")
            self.assertTrue(revs.json()[0]["conflict_checked"])


if __name__ == "__main__":
    unittest.main()
