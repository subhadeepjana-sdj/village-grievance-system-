from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.database.session import get_db
from app.models.user import User, UserRole
from app.schemas.user import UserOut
from app.services.notification_service import record_audit_event

router = APIRouter(prefix="/users", tags=["Users"])


class UserRoleUpdateRequest(BaseModel):
    role: UserRole
    department_id: Optional[int] = None


@router.get("/me", response_model=UserOut)
def read_current_user(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("", response_model=List[UserOut])
def list_users(
    role: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF):
        raise HTTPException(status_code=403, detail="Admin or Panchayat Staff role required.")
    q = db.query(User)
    if role and role.upper() in UserRole.__members__:
        q = q.filter(User.role == UserRole[role.upper()])
    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            (User.name.ilike(like)) | (User.email.ilike(like)) | (User.phone.ilike(like))
        )
    return q.order_by(User.created_at.desc()).all()


@router.patch("/{user_id}/role", response_model=UserOut)
def update_user_role(
    user_id: int,
    payload: UserRoleUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can change user roles.")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == current_user.id and payload.role != UserRole.ADMIN:
        admin_count = db.query(User).filter(User.role == UserRole.ADMIN).count()
        if admin_count <= 1:
            raise HTTPException(status_code=400, detail="Cannot demote the last active system administrator.")
    old_role = target.role.value
    target.role = payload.role
    if payload.department_id is not None:
        target.department_id = payload.department_id
    db.commit()
    db.refresh(target)

    record_audit_event(
        db,
        event_type="ADMIN_ACTION",
        action="UPDATE_ROLE",
        entity_type="user",
        entity_id=str(target.id),
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        old_value=old_role,
        new_value=target.role.value,
        description=f"User {target.email} role changed from {old_role} to {target.role.value}.",
    )
    db.commit()
    return target
