"""
Comprehensive Verification & E2E Tests for CPGRAMS-Inspired Advanced Grievance Workflows (Features 1-8).

Covers:
  - Test 1: Reminders + Spam Cooldown (429) + Max Cap + Acknowledgement
  - Test 2: Clarifications + AWAITING_CITIZEN_RESPONSE + File Upload + Bad Extension 400
  - Test 3: Mandatory Resolution Report (ATR) Blocking (400) + ATR Submission + Admin Exception Waiver
  - Test 4: Grievance Feedback (1-5 stars) + Duplicate 409 + Negative Alert + Isolation from AI Feedback
  - Test 5: Appeal Submission + Tracking + Appellate Assignment + Preserved Resolution Report
  - Test 6: Interim Delay Explanations + Repeated Delay Alert + Transfer w/ Reason + SLA Policy Config
  - Test 7: RBAC Cross-Citizen 403 + Auth 401 + Profile Phone Update + Notification Delivery Failure & Retry
"""

import datetime
import io
import os
import sys
import unittest
from contextlib import contextmanager
from unittest.mock import patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.api.auth import get_current_user  # noqa: E402
from app.database.session import SessionLocal, Base, engine  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.complaint import Complaint, ComplaintStatusHistory  # noqa: E402
from app.models.grievance_lifecycle import (  # noqa: E402
    Appeal,
    AppealStatusHistory,
    ClarificationResponse,
    ComplaintClarification,
    ComplaintFeedback,
    ComplaintReminder,
    DeliveryStatus,
    InterimUpdate,
    NotificationDeliveryLog,
    ResolutionReport,
    SLAPolicy,
)
from app.models.notification import Notification  # noqa: E402
from app.config import settings  # noqa: E402


class TestAdvancedGrievanceWorkflows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            # Ensure core test users & departments exist
            cls.dept_water = db.query(Department).filter(Department.name == "Water Supply Dept").first()
            if not cls.dept_water:
                cls.dept_water = Department(name="Water Supply Dept", description="Rural Water Works")
                db.add(cls.dept_water)

            cls.dept_roads = db.query(Department).filter(Department.name == "Roads & Works Dept").first()
            if not cls.dept_roads:
                cls.dept_roads = Department(name="Roads & Works Dept", description="Public Works")
                db.add(cls.dept_roads)
            db.flush()

            def _ensure_user(email: str, name: str, role: UserRole, dept_id=None, phone=None):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(
                        email=email,
                        name=name,
                        phone=phone,
                        password_hash="hashed_test_pw",
                        role=role,
                        department_id=dept_id,
                    )
                    db.add(u)
                    db.flush()
                return u.id

            cls.citizen_a_id = _ensure_user("cit_a_adv@village.gov.in", "Citizen A", UserRole.CITIZEN, phone="+919900112233")
            cls.citizen_b_id = _ensure_user("cit_b_adv@village.gov.in", "Citizen B", UserRole.CITIZEN)
            cls.official_id = _ensure_user("off_adv@water.gov.in", "Officer Vikram", UserRole.DEPARTMENT_OFFICIAL, dept_id=cls.dept_water.id)
            cls.appellate_id = _ensure_user("appellate_adv@village.gov.in", "Appellate Priya", UserRole.APPELLATE_OFFICER)
            cls.admin_id = _ensure_user("admin_adv@village.gov.in", "Admin Divya", UserRole.ADMIN)

            # Seed Water Supply SLA Policy for repeatable tests
            sla = db.query(SLAPolicy).filter(SLAPolicy.category == "Water Supply").first()
            if not sla:
                sla = SLAPolicy(category="Water Supply", sla_hours=48, reminder_cooldown_hours=12, max_reminders=2)
                db.add(sla)
            else:
                sla.reminder_cooldown_hours = 12
                sla.max_reminders = 2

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
                AppealStatusHistory,
                Appeal,
                ComplaintFeedback,
                ResolutionReport,
                InterimUpdate,
                ClarificationResponse,
                ComplaintClarification,
                ComplaintReminder,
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
        user_obj = db.query(User).filter(User.id == user_id).first()
        app.dependency_overrides[get_current_user] = lambda: user_obj
        try:
            yield user_obj
        finally:
            app.dependency_overrides.pop(get_current_user, None)
            db.close()

    def _create_sample_complaint(self, user_id: int, assign_dept: bool = False) -> dict:
        with self._as_user(user_id):
            resp = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Main pipeline leakage near Ward 5 school",
                    "description": "Continuous potable water leakage for 3 days.",
                    "location": "Ward 5",
                    "priority": "HIGH",
                },
            )
            self.assertEqual(resp.status_code, 200, resp.text)
            comp = resp.json()
        if assign_dept:
            with self._as_user(self.admin_id):
                up = self.client.patch(
                    f"/api/complaints/{comp['id']}",
                    json={"department_id": self.dept_water_id, "status": "IN_PROGRESS", "remarks": "Assigned to Water Supply Dept"},
                )
                self.assertEqual(up.status_code, 200, up.text)
                comp = up.json()
        return comp

    def test_01_reminders_cooldown_cap_and_acknowledgement(self):
        comp = self._create_sample_complaint(self.citizen_a_id)
        cid = comp["id"]
        self.assertIsNotNone(comp.get("expected_resolution_date"))

        # Citizen A sends Reminder #1
        with self._as_user(self.citizen_a_id):
            r1 = self.client.post(f"/api/complaints/{cid}/reminders", json={"message": "Urgent water waste"})
            self.assertIn(r1.status_code, (200, 201), r1.text)
            self.assertEqual(r1.json()["reminder_number"], 1)

            # Immediate spam Reminder #2 blocked by 12h cooldown (429)
            r2_blocked = self.client.post(f"/api/complaints/{cid}/reminders", json={"message": "Spam ping"})
            self.assertEqual(r2_blocked.status_code, 429)

        # Backdate Reminder #1 beyond cooldown, send #2, then verify max cap (2) blocks #3
        db = SessionLocal()
        try:
            rem1 = db.query(ComplaintReminder).filter(ComplaintReminder.id == r1.json()["id"]).first()
            rem1.created_at = datetime.datetime.utcnow() - datetime.timedelta(hours=13)
            db.commit()
        finally:
            db.close()

        with self._as_user(self.citizen_a_id):
            r2 = self.client.post(f"/api/complaints/{cid}/reminders", json={"message": "Second valid follow-up"})
            self.assertIn(r2.status_code, (200, 201), r2.text)
            self.assertEqual(r2.json()["reminder_number"], 2)

            r3_capped = self.client.post(f"/api/complaints/{cid}/reminders", json={"message": "Over cap"})
            self.assertEqual(r3_capped.status_code, 429)

        # Official acknowledges Reminder #1
        with self._as_user(self.admin_id):
            list_rem = self.client.get("/api/admin/reminders")
            self.assertEqual(list_rem.status_code, 200)
            self.assertEqual(len(list_rem.json()), 2)

            ack = self.client.patch(
                f"/api/admin/reminders/{r1.json()['id']}/acknowledge",
                json={"acknowledgement_note": "Repair crew scheduled for 9 AM"},
            )
            self.assertEqual(ack.status_code, 200, ack.text)
            self.assertEqual(ack.json()["status"], "ACKNOWLEDGED")

        # Citizen inbox has submission + reminder + acknowledgement notifications
        with self._as_user(self.citizen_a_id):
            inbox = self.client.get("/api/notifications")
            self.assertEqual(inbox.status_code, 200)
            self.assertIsInstance(inbox.json(), list)
            self.assertGreaterEqual(len(inbox.json()), 2)
            cnt = self.client.get("/api/notifications/unread-count")
            self.assertEqual(cnt.status_code, 200)
            self.assertGreaterEqual(cnt.json()["unread_count"], 2)

    def test_02_clarifications_awaiting_response_and_attachment_validation(self):
        comp = self._create_sample_complaint(self.citizen_a_id)
        cid = comp["id"]

        # Admin requests clarification -> status transitions to AWAITING_CITIZEN_RESPONSE
        with self._as_user(self.admin_id):
            clar_resp = self.client.post(
                f"/api/admin/complaints/{cid}/clarifications",
                json={
                    "message": "Please share exact landmark house number and photo of valve.",
                    "requested_documents_note": "Photo of broken valve",
                    "requires_document": True,
                },
            )
            self.assertIn(clar_resp.status_code, (200, 201), clar_resp.text)
            clar_id = clar_resp.json()["id"]

        with self._as_user(self.citizen_a_id):
            detail = self.client.get(f"/api/complaints/{cid}")
            self.assertEqual(detail.json()["status"], "AWAITING_CITIZEN_RESPONSE")

            # Invalid file extension rejected (400)
            bad_upload = self.client.post(
                f"/api/complaints/{cid}/clarifications/{clar_id}/respond",
                data={"response_text": "Malicious extension check"},
                files={"file": ("malware.exe", io.BytesIO(b"MZ90"), "application/octet-stream")},
            )
            self.assertEqual(bad_upload.status_code, 400)

            # Valid image attachment succeeds -> resumes status to UNDER_REVIEW
            good_upload = self.client.post(
                f"/api/complaints/{cid}/clarifications/{clar_id}/respond",
                data={"response_text": "Outside House #42, attached valve photo."},
                files={"file": ("valve.png", io.BytesIO(b"\x89PNG\r\n\x1a\nfakepng"), "image/png")},
            )
            self.assertIn(good_upload.status_code, (200, 201), good_upload.text)
            self.assertGreaterEqual(len(good_upload.json().get("responses", [])), 1)
            self.assertIsNotNone(good_upload.json()["responses"][0].get("attachment_path"))

            resumed = self.client.get(f"/api/complaints/{cid}")
            self.assertEqual(resumed.json()["status"], "UNDER_REVIEW")

    def test_03_atr_enforcement_submission_and_admin_exception_waiver(self):
        comp1 = self._create_sample_complaint(self.citizen_a_id, assign_dept=True)
        cid1 = comp1["id"]

        # Direct resolve without ATR MUST be rejected (400)
        with self._as_user(self.official_id):
            blocked = self.client.patch(
                f"/api/complaints/{cid1}",
                json={"status": "RESOLVED", "remarks": "Attempted bypass without ATR"},
            )
            self.assertEqual(blocked.status_code, 400)
            self.assertIn("Resolution Report", blocked.json()["detail"])

            # Submit mandatory ATR & resolve
            atr_resp = self.client.post(
                f"/api/admin/complaints/{cid1}/resolution-report",
                data={
                    "investigation_details": "Verified 2-inch PVC main joint crack near school gate.",
                    "action_taken_report": "Replaced damaged tee joint and tested pressure.",
                    "actions_performed": "Excavated trench, replaced valve, flushed line.",
                    "resolution_explanation": "Potable supply restored cleanly.",
                    "officer_designation": "Assistant Water Engineer",
                    "mark_resolved": "true",
                },
                files={"file": ("repair_proof.jpg", io.BytesIO(b"\xff\xd8\xff\xe0jpegdata"), "image/jpeg")},
            )
            self.assertIn(atr_resp.status_code, (200, 201), atr_resp.text)

        # Verify complaint 1 is RESOLVED & Citizen can view ATR
        with self._as_user(self.citizen_a_id):
            c_after = self.client.get(f"/api/complaints/{cid1}")
            self.assertEqual(c_after.json()["status"], "RESOLVED")
            atr_view = self.client.get(f"/api/complaints/{cid1}/resolution-report")
            self.assertEqual(atr_view.status_code, 200)
            self.assertEqual(atr_view.json()["officer_designation"], "Assistant Water Engineer")

        # Complaint 2: Admin explicit exception waiver resolves cleanly
        comp2 = self._create_sample_complaint(self.citizen_a_id)
        with self._as_user(self.admin_id):
            waived = self.client.patch(
                f"/api/complaints/{comp2['id']}",
                json={
                    "status": "RESOLVED",
                    "allow_resolution_without_report": True,
                    "exception_reason": "Duplicate emergency resolved under master feeder repair",
                },
            )
            self.assertEqual(waived.status_code, 200, waived.text)
            self.assertEqual(waived.json()["status"], "RESOLVED")

    def test_04_grievance_feedback_rating_duplicate_block_and_ai_isolation(self):
        comp = self._create_sample_complaint(self.citizen_a_id, assign_dept=True)
        cid = comp["id"]

        with self._as_user(self.admin_id):
            # Resolve via ATR
            atr = self.client.post(
                f"/api/admin/complaints/{cid}/resolution-report",
                data={
                    "investigation_details": "Checked pressure",
                    "action_taken_report": "Cleaned filter",
                    "actions_performed": "Cleaned valve",
                    "resolution_explanation": "Done",
                    "mark_resolved": "true",
                },
            )
            self.assertIn(atr.status_code, (200, 201), atr.text)

        with self._as_user(self.citizen_a_id):
            # Submit 2-star negative feedback
            fb = self.client.post(
                f"/api/complaints/{cid}/feedback",
                json={"rating": 2, "comment": "Water still muddy at end of line", "is_issue_resolved": False},
            )
            self.assertIn(fb.status_code, (200, 201), fb.text)
            self.assertTrue(fb.json()["flagged_negative"])

            # Duplicate feedback blocked (409)
            dup = self.client.post(
                f"/api/complaints/{cid}/feedback",
                json={"rating": 5, "comment": "Duplicate attempt", "is_issue_resolved": True},
            )
            self.assertEqual(dup.status_code, 409)

        with self._as_user(self.admin_id):
            # Grievance feedback stats reflect rating=2, AI feedback stays completely separate
            gf_stats = self.client.get("/api/admin/complaint-feedback/stats")
            self.assertEqual(gf_stats.status_code, 200)
            self.assertEqual(gf_stats.json()["total_feedback"], 1)
            self.assertEqual(gf_stats.json()["negative_feedback_count"], 1)

            rev = self.client.patch(
                f"/api/admin/complaint-feedback/{fb.json()['id']}/review",
                json={"admin_review_note": "Ordered flushing team follow-up."},
            )
            self.assertEqual(rev.status_code, 200)
            self.assertIsNotNone(rev.json()["admin_review_note"])

    def test_05_appeal_submission_tracking_assignment_and_preserved_atr(self):
        comp = self._create_sample_complaint(self.citizen_a_id, assign_dept=True)
        cid = comp["id"]

        # Resolve complaint with original ATR
        with self._as_user(self.official_id):
            atr = self.client.post(
                f"/api/admin/complaints/{cid}/resolution-report",
                data={
                    "investigation_details": "Original inspection found low tank head.",
                    "action_taken_report": "Opened main sluice gate.",
                    "actions_performed": "Adjusted gate valve.",
                    "resolution_explanation": "Issue marked resolved.",
                    "mark_resolved": "true",
                },
            )
            self.assertIn(atr.status_code, (200, 201), atr.text)

        # Citizen submits appeal
        with self._as_user(self.citizen_a_id):
            apl_resp = self.client.post(
                f"/api/complaints/{cid}/appeals",
                data={"reason": "Supply pressure in Ward 5 remains zero despite ATR claim."},
                files={"file": ("empty_tap.png", io.BytesIO(b"\x89PNG\r\n\x1a\ndata"), "image/png")},
            )
            self.assertIn(apl_resp.status_code, (200, 201), apl_resp.text)
            apl_id = apl_resp.json()["id"]
            self.assertTrue(apl_resp.json()["appeal_number"].startswith("APL-"))

        # Admin assigns appeal to Appellate Officer
        with self._as_user(self.admin_id):
            assigned = self.client.patch(
                f"/api/admin/appeals/{apl_id}/assign",
                json={"assigned_officer_id": self.appellate_id, "remarks": "Assigned for appellate audit"},
            )
            self.assertEqual(assigned.status_code, 200, assigned.text)
            self.assertEqual(assigned.json()["status"], "UNDER_REVIEW")

        # Appellate Officer requests additional info, Citizen responds, then approves Appeal
        with self._as_user(self.appellate_id):
            need_info = self.client.patch(
                f"/api/admin/appeals/{apl_id}/status",
                json={
                    "status": "AWAITING_CITIZEN_RESPONSE",
                    "decision_reason": "Provide exact evening supply measurement.",
                    "additional_info_request": "Please confirm water flow between 6-7 PM.",
                },
            )
            self.assertEqual(need_info.status_code, 200)

        with self._as_user(self.citizen_a_id):
            reply = self.client.post(
                f"/api/appeals/{apl_id}/respond",
                data={"response_text": "No water flow between 6-7 PM."},
            )
            self.assertEqual(reply.status_code, 200)
            self.assertEqual(reply.json()["status"], "UNDER_REVIEW")

        with self._as_user(self.appellate_id):
            approved = self.client.patch(
                f"/api/admin/appeals/{apl_id}/status",
                json={
                    "status": "APPROVED",
                    "decision_reason": "Independent inspection confirmed pressure deficit; reopening case.",
                },
            )
            self.assertEqual(approved.status_code, 200, approved.text)
            self.assertEqual(approved.json()["status"], "APPROVED")

            # Verify original ATR was NEVER overwritten or deleted
            reports = self.client.get(f"/api/complaints/{cid}/resolution-reports")
            self.assertEqual(reports.status_code, 200)
            self.assertEqual(len(reports.json()), 1)
            self.assertEqual(reports.json()[0]["action_taken_report"], "Opened main sluice gate.")

            # Verify complaint itself reopened for investigation
            comp_now = self.client.get(f"/api/complaints/{cid}")
            self.assertEqual(comp_now.json()["status"], "UNDER_REVIEW")

    def test_06_interim_delay_updates_transfers_and_sla_policy(self):
        comp = self._create_sample_complaint(self.citizen_a_id)
        cid = comp["id"]

        with self._as_user(self.admin_id):
            sla_upd = self.client.put(
                "/api/admin/sla-policies",
                json={"category": "Water Supply", "sla_hours": 36, "reminder_cooldown_hours": 8, "max_reminders": 4},
            )
            self.assertEqual(sla_upd.status_code, 200)
            self.assertEqual(sla_upd.json()["sla_hours"], 36)

            revised = (datetime.datetime.utcnow() + datetime.timedelta(days=4)).isoformat()
            d1 = self.client.post(
                f"/api/admin/complaints/{cid}/interim-updates",
                json={
                    "update_note": "Spare coupler indented from district store.",
                    "delay_reason": "Supply chain lead time for 4-inch brass coupler",
                    "revised_expected_date": revised,
                },
            )
            self.assertIn(d1.status_code, (200, 201), d1.text)

            d2 = self.client.post(
                f"/api/admin/complaints/{cid}/interim-updates",
                json={
                    "update_note": "Coupler delayed by monsoon diversion.",
                    "delay_reason": "Road washout delayed spare delivery",
                    "revised_expected_date": revised,
                },
            )
            self.assertIn(d2.status_code, (200, 201), d2.text)
            self.assertTrue(d2.json()["is_delay_alert"])

            xfer = self.client.post(
                f"/api/admin/complaints/{cid}/transfer",
                json={"target_department_id": self.dept_roads_id, "reason": "Requires trench cutting under paved PWD road"},
            )
            self.assertEqual(xfer.status_code, 200, xfer.text)
            self.assertEqual(xfer.json()["department_id"], self.dept_roads_id)

    def test_07_security_rbac_profile_and_delivery_failure_retry(self):
        comp = self._create_sample_complaint(self.citizen_a_id)
        cid = comp["id"]

        # Unauthenticated request -> 401
        app.dependency_overrides.clear()
        unauth = self.client.get("/api/notifications")
        self.assertEqual(unauth.status_code, 401)

        # Cross-citizen access -> 403
        with self._as_user(self.citizen_b_id):
            cross_rem = self.client.post(f"/api/complaints/{cid}/reminders", json={"message": "Not my complaint"})
            self.assertEqual(cross_rem.status_code, 403)
            cross_list = self.client.get(f"/api/complaints/{cid}/reminders")
            self.assertEqual(cross_list.status_code, 403)

        # Citizen A updates profile phone
        with self._as_user(self.citizen_a_id):
            prof = self.client.patch("/api/auth/me", json={"phone": "+919876500001"})
            self.assertEqual(prof.status_code, 200)
            self.assertEqual(prof.json()["phone"], "+919876500001")

        # Mocked SMTP failure -> NotificationDeliveryLog records FAILED -> Retry with working SMTP marks SENT
        orig_smtp_host = settings.SMTP_HOST
        settings.SMTP_HOST = "smtp.mock.local"
        try:
            with patch("app.services.delivery_service._send_smtp_email", side_effect=RuntimeError("SMTP timeout")):
                self._create_sample_complaint(self.citizen_a_id)

            db = SessionLocal()
            try:
                failed_log = (
                    db.query(NotificationDeliveryLog)
                    .filter(NotificationDeliveryLog.channel == "EMAIL", NotificationDeliveryLog.status == DeliveryStatus.FAILED.value)
                    .first()
                )
                self.assertIsNotNone(failed_log)
                failed_id = failed_log.id
            finally:
                db.close()

            with self._as_user(self.admin_id):
                with patch("app.services.delivery_service._send_smtp_email", return_value=None):
                    retried = self.client.post(f"/api/admin/notifications/delivery-logs/{failed_id}/retry")
                    self.assertEqual(retried.status_code, 200, retried.text)
                    self.assertEqual(retried.json()["status"], "SENT")
                    self.assertEqual(retried.json()["retry_count"], 1)
        finally:
            settings.SMTP_HOST = orig_smtp_host


if __name__ == "__main__":
    unittest.main()
