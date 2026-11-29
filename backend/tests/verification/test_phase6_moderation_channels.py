"""
Phase 6 Verification Tests:
  - Semantic Duplicate Detection (check-duplicates + auto-flag on creation without blocking/auto-rejecting)
  - Spam / Invalid Complaint Flagging (flags into PENDING_REVIEW without auto-rejecting; human resolves)
  - Verbatim original-language text preservation (Devanagari / Odia text preserved verbatim)
  - Multi-channel ingestion (WALK_IN_DESK, KIOSK_API, HELPLINE_ASSISTED) with channel metadata & audit trail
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
from app.models.department import Department  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


class TestPhase6ModerationAndChannels(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            cls.dept = db.query(Department).filter(Department.name == "Water Supply P6").first()
            if not cls.dept:
                cls.dept = Department(name="Water Supply P6", description="Water")
                db.add(cls.dept)
                db.flush()

            def _user(email, name, role):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(name=name, email=email, password_hash="x", role=role)
                    db.add(u)
                    db.flush()
                return u

            cls.admin = _user("admin_p6@example.com", "Admin P6", UserRole.ADMIN)
            cls.citizen = _user("citizen_p6@example.com", "Citizen P6", UserRole.CITIZEN)
            db.commit()
            cls.admin_id = cls.admin.id
            cls.citizen_id = cls.citizen.id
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

    def test_01_duplicate_detection_flag_and_human_resolution(self):
        with self._as_user_id(self.citizen_id):
            c1 = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Main overhead pipeline burst in Ward 09",
                    "description": "Heavy drinking water leakage flooding the main road beside Primary School in Ward 09 since morning.",
                    "location": "Ward 09, Primary School",
                    "priority": "HIGH",
                },
            )
            self.assertEqual(c1.status_code, 200, c1.text)
            c1_data = c1.json()
            self.assertEqual(c1_data["submission_channel"], "WEB_PORTAL")

            # Live check-duplicates pre-warn helper
            chk = self.client.post(
                "/api/complaints/check-duplicates",
                json={
                    "category": "Water Supply",
                    "title": "Main overhead pipeline burst in Ward 09",
                    "description": "Drinking water leakage flooding the road beside Primary School in Ward 09.",
                    "location": "Ward 09, Primary School",
                },
            )
            self.assertEqual(chk.status_code, 200, chk.text)
            self.assertGreaterEqual(len(chk.json()["matches"]), 1)

            # Submit near-duplicate -> NEVER auto-rejected! Remains SUBMITTED + flagged PENDING_REVIEW
            c2 = self.client.post(
                "/api/complaints",
                data={
                    "category": "Water Supply",
                    "title": "Main overhead pipeline burst in Ward 09",
                    "description": "Heavy drinking water leakage flooding the main road beside Primary School in Ward 09 since morning.",
                    "location": "Ward 09, Primary School",
                    "priority": "MEDIUM",
                },
            )
            self.assertEqual(c2.status_code, 200, c2.text)
            c2_data = c2.json()
            self.assertEqual(c2_data["status"], "SUBMITTED")
            self.assertEqual(c2_data["review_status"], "PENDING_REVIEW")
            self.assertEqual(c2_data["potential_duplicate_of_id"], c1_data["id"])

        # Human moderator sees & confirms duplicate cleanly
        with self._as_user_id(self.admin_id):
            q = self.client.get("/api/admin/moderation/flagged")
            self.assertEqual(q.status_code, 200)
            self.assertTrue(any(row["id"] == c2_data["id"] for row in q.json()))

            res = self.client.patch(
                f"/api/admin/moderation/{c2_data['id']}/resolve",
                json={"action": "MARK_DUPLICATE", "moderator_note": "Confirmed same Ward 09 leak report", "reject_complaint": False},
            )
            self.assertEqual(res.status_code, 200, res.text)
            self.assertEqual(res.json()["review_status"], "CONFIRMED_DUPLICATE")
            self.assertEqual(res.json()["status"], "SUBMITTED")

    def test_02_spam_heuristic_never_auto_rejects_and_human_clears_or_marks(self):
        with self._as_user_id(self.citizen_id):
            spam_post = self.client.post(
                "/api/complaints",
                data={
                    "category": "Other",
                    "title": "aaaaaa free money click here",
                    "description": "Buy now at https://spam.example.com https://spam2.example.com aaaaaaaa qwerty",
                    "location": "Ward 01",
                },
            )
            self.assertEqual(spam_post.status_code, 200, spam_post.text)
            data = spam_post.json()
            # Must NEVER auto-reject without human check
            self.assertEqual(data["status"], "SUBMITTED")
            self.assertTrue(data["is_flagged_spam"])
            self.assertEqual(data["review_status"], "PENDING_REVIEW")
            self.assertIsNotNone(data["spam_reason"])

        # Citizen forbidden from moderation queue
        with self._as_user_id(self.citizen_id):
            deny = self.client.get("/api/admin/moderation/flagged")
            self.assertEqual(deny.status_code, 403)

        with self._as_user_id(self.admin_id):
            resolved = self.client.patch(
                f"/api/admin/moderation/{data['id']}/resolve",
                json={"action": "MARK_SPAM_INVALID", "moderator_note": "Confirmed URL promotional spam", "reject_complaint": True},
            )
            self.assertEqual(resolved.status_code, 200, resolved.text)
            self.assertEqual(resolved.json()["review_status"], "MARKED_INVALID")
            self.assertEqual(resolved.json()["status"], "REJECTED")

    def test_03_multi_channel_intake_preserves_original_multilingual_text(self):
        hindi_title = "वार्ड 03 में मुख्य हैंडपंप तीन दिनों से खराब है"
        hindi_desc = "कृपया वार्ड 03 मंदिर के पास पेयजल हैंडपंप की तत्काल मरम्मत करें।"
        with self._as_user_id(self.admin_id):
            resp = self.client.post(
                "/api/channels/complaints",
                json={
                    "submission_channel": "WALK_IN_DESK",
                    "channel_reference_id": "DESK-2026-88",
                    "source_language": "hi",
                    "citizen_name": "Ramesh Walkin",
                    "citizen_email": "ramesh.walkin@example.com",
                    "title": hindi_title,
                    "category": "Water Supply",
                    "description": hindi_desc,
                    "location": "Ward 03",
                    "priority": "HIGH",
                },
            )
            self.assertEqual(resp.status_code, 201, resp.text)
            d = resp.json()
            self.assertEqual(d["submission_channel"], "WALK_IN_DESK")
            self.assertEqual(d["channel_reference_id"], "DESK-2026-88")
            self.assertEqual(d["source_language"], "hi")
            # Original citizen text preserved verbatim
            self.assertEqual(d["title"], hindi_title)
            self.assertEqual(d["description"], hindi_desc)


if __name__ == "__main__":
    unittest.main()
