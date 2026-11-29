"""
Phase 4 Verification Tests:
  - Public FAQs, Contacts, Eligibility Guides & Process Guide (no auth, localized EN/HI/OR, zero citizen PII)
  - Admin CMS CRUD for FAQs, Contacts, Eligibility + RBAC protection
  - Password Recovery (/api/auth/forgot-password + /api/auth/reset-password):
      * Non-enumerating uniform response for unknown emails
      * Raw token stored ONLY as SHA-256 hash in DB (never returned in API JSON)
      * Expired token rejected with 400
      * Single-use token replay rejected with 400
      * Successful password reset updates hash and lets user log in cleanly
      * Rate limit triggers 429 on excessive burst requests
"""

import datetime
import hashlib
import os
import secrets
import sys
import unittest
from contextlib import contextmanager
from unittest.mock import patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi import Depends  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402
from app.main import app  # noqa: E402
from app.api.auth import _clear_reset_rate_limits, get_current_user  # noqa: E402
from app.database.seed_data import seed_database  # noqa: E402
from app.database.session import Base, SessionLocal, engine, get_db  # noqa: E402
from app.models.public_portal import PasswordResetToken  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


class TestPhase4PublicAndRecovery(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=engine)
        seed_database(include_demo_data=False)
        cls.client = TestClient(app)

        db = SessionLocal()
        try:
            def _user(email, name, role):
                u = db.query(User).filter(User.email == email).first()
                if not u:
                    u = User(name=name, email=email, password_hash="initial", role=role)
                    db.add(u)
                    db.flush()
                return u

            cls.admin = _user("admin_p4@example.com", "Admin P4", UserRole.ADMIN)
            cls.citizen = _user("citizen_p4@example.com", "Citizen P4", UserRole.CITIZEN)
            db.commit()
            cls.admin_id = cls.admin.id
            cls.citizen_id = cls.citizen.id
        finally:
            db.close()

    def setUp(self):
        _clear_reset_rate_limits()

    @contextmanager
    def _as_user_id(self, user_id: int):
        def _override(db: Session = Depends(get_db)):
            return db.query(User).filter(User.id == user_id).first()

        app.dependency_overrides[get_current_user] = _override
        try:
            yield
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_01_public_faqs_contacts_eligibility_and_admin_cms(self):
        # Unauthenticated public reads work and localize cleanly in Hindi / Odia / English
        r_en = self.client.get("/api/public/faqs?lang=en")
        self.assertEqual(r_en.status_code, 200)
        self.assertGreaterEqual(len(r_en.json()), 3)

        r_hi = self.client.get("/api/public/faqs?lang=hi")
        self.assertEqual(r_hi.status_code, 200)
        self.assertTrue(any("शिकायत" in item["question"] for item in r_hi.json()))

        r_or = self.client.get("/api/public/faqs?lang=or")
        self.assertEqual(r_or.status_code, 200)
        self.assertTrue(any("ଅଭିଯୋଗ" in item["question"] for item in r_or.json()))

        r_contacts = self.client.get("/api/public/contacts")
        self.assertEqual(r_contacts.status_code, 200)
        self.assertGreaterEqual(len(r_contacts.json()), 2)

        r_elig = self.client.get("/api/public/eligibility?lang=en")
        self.assertEqual(r_elig.status_code, 200)
        self.assertTrue(any(e["is_eligible"] is False for e in r_elig.json()))

        r_guide = self.client.get("/api/public/process-guide?lang=hi")
        self.assertEqual(r_guide.status_code, 200)
        self.assertEqual(len(r_guide.json()), 5)

        # Citizen blocked from Admin CMS write
        with self._as_user_id(self.citizen_id):
            deny = self.client.post(
                "/api/admin/faqs",
                json={"category": "Test", "question_en": "Test Q", "answer_en": "Test Answer Body"},
            )
            self.assertEqual(deny.status_code, 403)

        # Admin can create & search new FAQ
        with self._as_user_id(self.admin_id):
            created = self.client.post(
                "/api/admin/faqs",
                json={
                    "category": "Water Supply",
                    "question_en": "What is the solar borewell repair helpline?",
                    "answer_en": "Use the Village Water helpline listed under Public Contacts.",
                },
            )
            self.assertEqual(created.status_code, 201, created.text)
            faq_id = created.json()["id"]

        searched = self.client.get("/api/public/faqs?search=solar+borewell")
        self.assertEqual(searched.status_code, 200)
        self.assertEqual(len(searched.json()), 1)

        with self._as_user_id(self.admin_id):
            self.client.delete(f"/api/admin/faqs/{faq_id}")

    def test_02_password_recovery_security_single_use_expiry_and_rate_limit(self):
        # 1. Unknown email returns uniform 200 without enumeration
        r_unknown = self.client.post("/api/auth/forgot-password", json={"email": "nonexistent_nobody@example.com"})
        self.assertEqual(r_unknown.status_code, 200)
        self.assertEqual(r_unknown.json()["email_dispatched"], False)
        self.assertNotIn("token", str(r_unknown.json()).lower())

        # 2. Known user with mocked SMTP captures link cleanly & hashes token in DB
        captured = {}

        def _fake_smtp(to_email, subject, body):
            captured["to"] = to_email
            captured["body"] = body

        with patch("app.api.auth.settings") as mock_settings, patch("app.api.auth._send_smtp_email", side_effect=_fake_smtp):
            mock_settings.SMTP_HOST = "smtp.local"
            mock_settings.SMTP_FROM_EMAIL = "noreply@village.gov.in"
            mock_settings.SMTP_USER = "noreply@village.gov.in"
            mock_settings.FRONTEND_BASE_URL = "http://localhost:5173"

            r_known = self.client.post("/api/auth/forgot-password", json={"email": "citizen_p4@example.com"})
            self.assertEqual(r_known.status_code, 200)
            self.assertTrue(r_known.json()["email_dispatched"])

        self.assertEqual(captured["to"], "citizen_p4@example.com")
        self.assertIn("/reset-password?token=", captured["body"])
        raw_token = captured["body"].split("token=")[1].splitlines()[0].strip()

        # Verify raw token is NOT stored plaintext in DB
        db = SessionLocal()
        try:
            row = db.query(PasswordResetToken).filter(PasswordResetToken.user_id == self.citizen_id, PasswordResetToken.used_at.is_(None)).first()
            self.assertIsNotNone(row)
            self.assertNotEqual(row.token_hash, raw_token)
            self.assertEqual(row.token_hash, hashlib.sha256(raw_token.encode()).hexdigest())
        finally:
            db.close()

        # 3. Reset password succeeds once & allows login with new password
        res_ok = self.client.post("/api/auth/reset-password", json={"token": raw_token, "new_password": "NewStrongPass99!"})
        self.assertEqual(res_ok.status_code, 200, res_ok.text)

        login_ok = self.client.post("/api/auth/login", json={"email": "citizen_p4@example.com", "password": "NewStrongPass99!"})
        self.assertEqual(login_ok.status_code, 200, login_ok.text)

        # 4. Single-use token replay MUST fail with 400
        replay = self.client.post("/api/auth/reset-password", json={"token": raw_token, "new_password": "AnotherPass99!"})
        self.assertEqual(replay.status_code, 400)

        # 5. Expired token MUST fail with 400
        expired_raw = secrets.token_urlsafe(32)
        db = SessionLocal()
        try:
            db.add(
                PasswordResetToken(
                    user_id=self.citizen_id,
                    token_hash=hashlib.sha256(expired_raw.encode()).hexdigest(),
                    expires_at=datetime.datetime.utcnow() - datetime.timedelta(minutes=5),
                )
            )
            db.commit()
        finally:
            db.close()
        expired_resp = self.client.post("/api/auth/reset-password", json={"token": expired_raw, "new_password": "ExpiredTry99!"})
        self.assertEqual(expired_resp.status_code, 400)

        # 6. Burst rate limiting triggers 429
        _clear_reset_rate_limits()
        for _ in range(5):
            r = self.client.post("/api/auth/forgot-password", json={"email": "burst_p4@example.com"})
            self.assertEqual(r.status_code, 200)
        r_429 = self.client.post("/api/auth/forgot-password", json={"email": "burst_p4@example.com"})
        self.assertEqual(r_429.status_code, 429)


if __name__ == "__main__":
    unittest.main()
