import datetime
import hashlib
import logging
import secrets
import time
from collections import defaultdict
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.config import settings
from app.database.session import get_db
from app.database.mongodb import mongodb_service
from app.models.public_portal import PasswordResetToken
from app.models.user import User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest, Token
from app.schemas.public_portal import ForgotPasswordRequest, ForgotPasswordResponse, ResetPasswordRequest
from app.schemas.user import UserOut
from app.services.delivery_service import _send_smtp_email
from app.services.notification_service import record_audit_event, record_failed_login, clear_failed_logins, notify_event
from app.models.notification import NotificationCategory, NotificationSeverity
from app.utils.security import verify_password, get_password_hash, create_access_token, decode_access_token
from fastapi.security import OAuth2PasswordBearer

logger = logging.getLogger("uvicorn.error")
_RESET_RATE_BUCKETS: Dict[str, List[float]] = defaultdict(list)
_RESET_RATE_MAX_REQUESTS = 5
_RESET_RATE_WINDOW_SECONDS = 600


def _clear_reset_rate_limits() -> None:
    _RESET_RATE_BUCKETS.clear()


def _check_reset_rate_limit(key: str) -> None:
    now = time.time()
    cutoff = now - _RESET_RATE_WINDOW_SECONDS
    recent = [ts for ts in _RESET_RATE_BUCKETS[key] if ts >= cutoff]
    if len(recent) >= _RESET_RATE_MAX_REQUESTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset requests. Please try again later.",
        )
    recent.append(now)
    _RESET_RATE_BUCKETS[key] = recent

router = APIRouter(prefix="/auth", tags=["Authentication"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def _sync_user_from_mongo(email: str, db: Session) -> Optional[User]:
    """Hydrate a registered user from MongoDB into local SQLite when running across serverless containers."""
    if not email or not mongodb_service.connected:
        return None
    doc = mongodb_service.get_user_by_email(email)
    if not doc:
        return None
    role_val = str(doc.get("role") or "CITIZEN").upper()
    role_enum = UserRole[role_val] if role_val in UserRole.__members__ else UserRole.CITIZEN
    user = User(
        name=doc.get("name") or email.split("@")[0],
        phone=doc.get("phone"),
        email=doc["email"],
        password_hash=doc.get("password_hash") or "",
        role=role_enum,
        village_id=doc.get("village_id"),
        department_id=doc.get("department_id"),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _mirror_user_to_mongo(user: User) -> None:
    mongodb_service.upsert_user({
        "user_id": user.id,
        "name": user.name,
        "phone": user.phone,
        "email": user.email,
        "password_hash": user.password_hash,
        "role": user.role.value if hasattr(user.role, "value") else str(user.role),
        "village_id": user.village_id,
        "department_id": user.department_id,
    })


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception
    email: str = payload.get("email")
    if email is None:
        raise credentials_exception
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        user = _sync_user_from_mongo(email, db)
    if user is None:
        raise credentials_exception
    return user

def get_optional_current_user(token: Optional[str] = Depends(oauth2_scheme_optional), db: Session = Depends(get_db)) -> Optional[User]:
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    email: str = payload.get("email")
    if not email:
        return None
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        user = _sync_user_from_mongo(email, db)
    return user

@router.post("/register", response_model=UserOut)
def register(user_in: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == user_in.email).first()
    if not existing:
        existing = _sync_user_from_mongo(user_in.email, db)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User with this email already exists."
        )

    user = User(
        name=user_in.name,
        phone=user_in.phone,
        email=user_in.email,
        password_hash=get_password_hash(user_in.password),
        role=user_in.role or UserRole.CITIZEN,
        village_id=user_in.village_id,
        department_id=user_in.department_id
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    _mirror_user_to_mongo(user)
    if user.role != UserRole.CITIZEN:
        notify_event(
            db,
            title="Privileged role account created",
            message=f"New account '{user.email}' registered with role {user.role.value}.",
            category=NotificationCategory.SECURITY.value,
            severity=NotificationSeverity.INFO.value,
            action_url="/admin/ai-monitoring",
            action_label="Review security event",
            requires_action=False,
            group_key=f"security:role_created:{user.email}",
        )
    return user

@router.post("/login", response_model=Token)
def login(login_in: LoginRequest, db: Session = Depends(get_db)):
    ident = login_in.email.strip()
    user = db.query(User).filter(User.email.ilike(ident)).first()
    if not user:
        norm_digits = "".join(ch for ch in ident if ch.isdigit())
        if len(norm_digits) >= 7:
            candidates = db.query(User).filter(User.phone.isnot(None)).all()
            for cand in candidates:
                cand_digits = "".join(ch for ch in (cand.phone or "") if ch.isdigit())
                if cand_digits and (cand_digits == norm_digits or cand_digits.endswith(norm_digits)):
                    user = cand
                    break
    if not user:
        user = _sync_user_from_mongo(ident, db)
    if not user or not verify_password(login_in.password, user.password_hash):
        record_failed_login(db, login_in.email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password."
        )

    clear_failed_logins(login_in.email)
    _mirror_user_to_mongo(user)
    access_token = create_access_token(
        data={"sub": str(user.id), "email": user.email, "role": user.role.value, "user_id": user.id}
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role.value,
        "user_id": user.id,
        "name": user.name,
        "email": user.email
    }


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    phone: Optional[str] = Field(None, max_length=32)


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: ProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_row = db.query(User).filter(User.id == current_user.id).first()
    if not user_row:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.name is not None:
        user_row.name = payload.name.strip()
    if payload.phone is not None:
        user_row.phone = payload.phone.strip() or None
    db.commit()
    db.refresh(user_row)
    _mirror_user_to_mongo(user_row)
    return user_row


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    client_ip = request.client.host if request.client else "unknown"
    _check_reset_rate_limit(f"email:{email_norm}")
    _check_reset_rate_limit(f"ip:{client_ip}")

    user = db.query(User).filter(User.email.ilike(email_norm)).first()
    if not user:
        user = _sync_user_from_mongo(email_norm, db)

    email_dispatched = False
    if user:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        now = datetime.datetime.utcnow()

        # Invalidate prior unused reset tokens for cleanliness
        (
            db.query(PasswordResetToken)
            .filter(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
            .update({"used_at": now})
        )
        reset_row = PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=now + datetime.timedelta(minutes=30),
            requested_ip=client_ip[:64],
        )
        db.add(reset_row)
        db.commit()

        reset_link = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/reset-password?token={raw_token}"
        if settings.SMTP_HOST and (settings.SMTP_FROM_EMAIL or settings.SMTP_USER):
            try:
                _send_smtp_email(
                    user.email,
                    "Password Reset — Gram Panchayat Grievance Portal",
                    (
                        f"Hello {user.name},\n\n"
                        f"A password reset was requested for your account ({user.email}).\n"
                        f"Open the link below within 30 minutes to set a new password:\n\n"
                        f"{reset_link}\n\n"
                        "If you did not request this, you can safely ignore this message."
                    ),
                )
                email_dispatched = True
            except Exception as exc:
                logger.warning(f"Password reset email dispatch failed for user {user.id}: {exc}")

        record_audit_event(
            db,
            event_type="SECURITY",
            action="PASSWORD_RESET_REQUESTED",
            entity_type="user",
            entity_id=str(user.id),
            actor=user,
            description=f"Password reset token issued (email_dispatched={email_dispatched})",
        )

    return ForgotPasswordResponse(
        message="If an account matches that email, password reset instructions have been processed.",
        email_dispatched=email_dispatched,
    )


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    new_pwd = (payload.new_password or "").strip()
    if len(new_pwd) < 8:
        raise HTTPException(status_code=422, detail="New password must be at least 8 characters long.")

    token_hash = hashlib.sha256(payload.token.strip().encode("utf-8")).hexdigest()
    now = datetime.datetime.utcnow()

    token_row = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash)
        .first()
    )
    if not token_row or token_row.used_at is not None or token_row.expires_at < now:
        raise HTTPException(status_code=400, detail="Invalid, expired, or already used password reset token.")

    user = db.query(User).filter(User.id == token_row.user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid password reset account.")

    user.password_hash = get_password_hash(new_pwd)
    token_row.used_at = now
    (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.id != token_row.id,
            PasswordResetToken.used_at.is_(None),
        )
        .update({"used_at": now})
    )
    db.commit()
    db.refresh(user)
    _mirror_user_to_mongo(user)

    clear_failed_logins(user.email)
    record_audit_event(
        db,
        event_type="SECURITY",
        action="PASSWORD_RESET_COMPLETED",
        entity_type="user",
        entity_id=str(user.id),
        actor=user,
        description=f"Password updated via single-use reset token for {user.email}",
    )
    return {"message": "Password updated successfully. You may now log in with your new password."}
