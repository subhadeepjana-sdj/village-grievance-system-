"""
Integration Verification Tests for Admin Dashboard Redesign (Master Prompt Part 4 & 5):
  - Executive Dashboard KPI summary + comparison + trends + distributions + activities
  - Live Monitoring cards + geographic map markers + real system health
  - Admin Complaints search/filter/sort/pagination + workflow status transition validation
  - Internal Remarks (staff-only) vs Public Responses (citizen-visible)
  - Track Grievance aggregated lifecycle timeline + privacy enforcement
  - Reports & Analytics BI metrics, pending-age drill-down, CSV/JSON export & RBAC
  - Admin Users & Roles endpoint
"""

import os
import sys
import unittest
from contextlib import contextmanager

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

import app.models  # noqa: F401, E402
from app.api.auth import get_current_user  # noqa: E402
from app.database.session import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.governance import Officer  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.models.village import Village  # noqa: E402
from app.utils.security import get_password_hash  # noqa: E402


class TestAdminDashboardRedesign(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=cls.engine)
        Base.metadata.create_all(bind=cls.engine)

        db = cls.SessionLocal()
        try:
            v = Village(name="Gram Panchayat Chandanpur", district="South 24 Parganas", state="West Bengal", pincode="743368")
            db.add(v)
            db.flush()

            dept = Department(name="Village Water Department", description="Water infrastructure", contact_information="1800-001")
            db.add(dept)
            db.flush()

            pwd = get_password_hash("Password123!")
            cls.admin = User(name="Admin Master", email="adm_redesign@gov.in", password_hash=pwd, role=UserRole.ADMIN, village_id=v.id)
            cls.citizen = User(name="Citizen A", email="cit_a@gov.in", password_hash=pwd, role=UserRole.CITIZEN, village_id=v.id)
            cls.citizen_other = User(name="Citizen B", email="cit_b@gov.in", password_hash=pwd, role=UserRole.CITIZEN, village_id=v.id)
            db.add_all([cls.admin, cls.citizen, cls.citizen_other])
            db.flush()

            off = Officer(
                name="Nodal Water Officer",
                designation="Executive Engineer",
                email="nodal_water@gov.in",
                department_id=dept.id,
                village_id=v.id,
                is_nodal_officer=True,
                is_active=True,
            )
            db.add(off)
            db.commit()

            cls.village_id = v.id
            cls.dept_id = dept.id
            cls.officer_id = off.id
            cls.admin_id = cls.admin.id
            cls.citizen_id = cls.citizen.id
            cls.citizen_other_id = cls.citizen_other.id
        finally:
            db.close()

        cls.client = TestClient(app)

    @contextmanager
    def _as_user(self, user_id: int):
        def _override_db():
            s = self.SessionLocal()
            try:
                yield s
            finally:
                s.close()

        def _override_user():
            s = self.SessionLocal()
            try:
                u = s.query(User).filter(User.id == user_id).first()
                s.expunge(u)
                return u
            finally:
                s.close()

        app.dependency_overrides[get_db] = _override_db
        app.dependency_overrides[get_current_user] = _override_user
        try:
            yield
        finally:
            app.dependency_overrides.pop(get_db, None)
            app.dependency_overrides.pop(get_current_user, None)

    def test_end_to_end_admin_dashboard_monitoring_tracking_and_reports(self):
        # 1. Citizen submits complaint with geocodable location
        with self._as_user(self.citizen_id):
            sub = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Main pipeline leak near Ward 2 Market",
                    "description": "Heavy potable water leakage since morning.",
                    "location": "Ward 2 Main Market",
                    "priority": "HIGH",
                },
            )
            self.assertEqual(sub.status_code, 200, sub.text)
            comp = sub.json()
            cid = comp["id"]
            cnum = comp["complaint_number"]

        # 2. Citizen cannot access Admin Dashboard or Monitoring endpoints (RBAC)
        with self._as_user(self.citizen_id):
            self.assertEqual(self.client.get("/api/admin/dashboard/summary").status_code, 403)
            self.assertEqual(self.client.get("/api/admin/monitoring/live").status_code, 403)
            self.assertEqual(self.client.get("/api/admin/complaints").status_code, 403)
            self.assertEqual(self.client.get("/api/admin/reports/summary").status_code, 403)
            self.assertEqual(self.client.get("/api/users").status_code, 403)

        # 3. Other citizen cannot inspect first citizen's tracking record
        with self._as_user(self.citizen_other_id):
            self.assertEqual(self.client.get(f"/api/complaints/{cnum}/tracking").status_code, 403)

        # 4. Admin Dashboard Summary, Trends, Departments & Activities reflect new complaint
        with self._as_user(self.admin_id):
            sum_res = self.client.get("/api/admin/dashboard/summary?range=30d")
            self.assertEqual(sum_res.status_code, 200, sum_res.text)
            kpis = sum_res.json()["kpis"]
            self.assertGreaterEqual(kpis["total_complaints"]["value"], 1)
            self.assertGreaterEqual(kpis["new_complaints_today"]["value"], 1)

            tr_res = self.client.get("/api/admin/dashboard/trends?range=30d")
            self.assertEqual(tr_res.status_code, 200)
            self.assertTrue(len(tr_res.json()["trends_over_time"]) >= 1)

            dist_res = self.client.get("/api/admin/dashboard/departments?range=30d")
            self.assertEqual(dist_res.status_code, 200)
            self.assertTrue(len(dist_res.json()["status_distribution"]) >= 1)

            act_res = self.client.get("/api/admin/activities")
            self.assertEqual(act_res.status_code, 200)
            self.assertTrue(any(ev.get("complaint_number") == cnum for ev in act_res.json()["items"]))

            # 5. Live Monitoring reflects map marker & real health checks
            live_res = self.client.get("/api/admin/monitoring/live")
            self.assertEqual(live_res.status_code, 200, live_res.text)
            live = live_res.json()
            self.assertEqual(live["system_health"]["backend_status"], "CONNECTED")
            markers = [m for m in live["map_markers"] if m["complaint_number"] == cnum]
            self.assertEqual(len(markers), 1)
            self.assertAlmostEqual(markers[0]["lat"], 22.17, delta=0.05)

            # 6. Admin Complaint table search, filter, sort & pagination
            list_res = self.client.get(f"/api/admin/complaints?q={cnum}&priority=HIGH&sort=priority&page=1&page_size=10")
            self.assertEqual(list_res.status_code, 200)
            self.assertEqual(list_res.json()["total"], 1)
            self.assertEqual(list_res.json()["items"][0]["complaint_number"], cnum)

            # 7. Admin Assigns department & nodal officer
            asg = self.client.patch(
                f"/api/admin/complaints/{cid}/assign",
                json={"department_id": self.dept_id, "officer_id": self.officer_id, "reason": "Ward 2 water emergency"},
            )
            self.assertEqual(asg.status_code, 200, asg.text)
            self.assertEqual(asg.json()["status"], "ASSIGNED")
            self.assertEqual(asg.json()["assigned_officer_id"], self.officer_id)

            # 8. Admin updates status & priority + adds internal & public remarks
            upd = self.client.patch(
                f"/api/admin/complaints/{cid}/status",
                json={"status": "IN_PROGRESS", "priority": "URGENT", "remarks": "Crew dispatched with spare valve"},
            )
            self.assertEqual(upd.status_code, 200, upd.text)
            self.assertEqual(upd.json()["status"], "IN_PROGRESS")
            self.assertEqual(upd.json()["priority"], "URGENT")

            r_int = self.client.post(
                f"/api/admin/complaints/{cid}/remarks",
                json={"content": "Internal contractor cost estimate Rs 4200", "is_internal": True},
            )
            self.assertEqual(r_int.status_code, 201)

            r_pub = self.client.post(
                f"/api/admin/complaints/{cid}/remarks",
                json={"content": "Repair crew reached Ward 2 Market junction.", "is_internal": False},
            )
            self.assertEqual(r_pub.status_code, 201)

            # Resolve via exception waiver, then verify invalid jump RESOLVED -> SUBMITTED is blocked (400), while REOPENED succeeds
            res_ok = self.client.patch(
                f"/api/admin/complaints/{cid}/status",
                json={
                    "status": "RESOLVED",
                    "allow_resolution_without_report": True,
                    "exception_reason": "Emergency field repair verified",
                    "remarks": "Restored normal pressure",
                },
            )
            self.assertEqual(res_ok.status_code, 200, res_ok.text)

            bad_jump = self.client.patch(
                f"/api/admin/complaints/{cid}/status",
                json={"status": "SUBMITTED", "remarks": "Invalid rollback attempt"},
            )
            self.assertEqual(bad_jump.status_code, 400)

            reopen_ok = self.client.patch(
                f"/api/admin/complaints/{cid}/status",
                json={"status": "REOPENED", "remarks": "Secondary joint check requested"},
            )
            self.assertEqual(reopen_ok.status_code, 200, reopen_ok.text)
            self.assertEqual(reopen_ok.json()["status"], "REOPENED")

        # 9. Citizen tracking sees Public Response & status milestones, but NOT Internal Remark
        with self._as_user(self.citizen_id):
            trk = self.client.get(f"/api/complaints/{cnum}/tracking")
            self.assertEqual(trk.status_code, 200, trk.text)
            body = trk.json()
            remark_contents = [r["content"] for r in body["remarks"]]
            self.assertIn("Repair crew reached Ward 2 Market junction.", remark_contents)
            self.assertNotIn("Internal contractor cost estimate Rs 4200", remark_contents)
            self.assertGreaterEqual(len(body["timeline"]), 5)

        # 10. Admin Reports Summary, Departments, Trends, Pending Age Drill-Down & Export
        with self._as_user(self.admin_id):
            rep_sum = self.client.get("/api/admin/reports/summary")
            self.assertEqual(rep_sum.status_code, 200)
            self.assertGreaterEqual(rep_sum.json()["overview"]["total_complaints"], 1)

            rep_dep = self.client.get("/api/admin/reports/departments")
            self.assertEqual(rep_dep.status_code, 200)
            self.assertTrue(len(rep_dep.json()["departments"]) >= 1)

            rep_tr = self.client.get("/api/admin/reports/trends")
            self.assertEqual(rep_tr.status_code, 200)
            self.assertGreaterEqual(rep_tr.json()["pending_age_drilldown"]["summary"]["bucket_0_30_days"], 1)

            csv_res = self.client.get("/api/admin/reports/export?format=csv")
            self.assertEqual(csv_res.status_code, 200)
            self.assertIn(cnum, csv_res.text)

            users_res = self.client.get("/api/users")
            self.assertEqual(users_res.status_code, 200)
            self.assertGreaterEqual(len(users_res.json()), 3)


if __name__ == "__main__":
    unittest.main()
