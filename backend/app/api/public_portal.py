"""
Phase 4 Public Information & Help Centre API + Admin CMS:
  Public endpoints (zero authentication required, zero citizen PII):
    GET    /api/public/faqs
    GET    /api/public/contacts
    GET    /api/public/eligibility
    GET    /api/public/process-guide

  Admin CMS CRUD endpoints:
    GET    /api/admin/faqs
    POST   /api/admin/faqs
    PATCH  /api/admin/faqs/{faq_id}
    DELETE /api/admin/faqs/{faq_id}
    GET    /api/admin/contacts
    POST   /api/admin/contacts
    PATCH  /api/admin/contacts/{contact_id}
    DELETE /api/admin/contacts/{contact_id}
    GET    /api/admin/eligibility
    POST   /api/admin/eligibility
    PATCH  /api/admin/eligibility/{rule_id}
    DELETE /api/admin/eligibility/{rule_id}
"""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.api.auth import get_current_user
from app.database.session import get_db
from app.models.department import Department
from app.models.public_portal import EligibilityRule, FAQ, PublicContact
from app.models.user import User, UserRole
from app.schemas.public_portal import (
    EligibilityRuleCreate,
    EligibilityRuleOut,
    EligibilityRuleUpdate,
    FAQCreate,
    FAQOut,
    FAQUpdate,
    PublicContactCreate,
    PublicContactOut,
    PublicContactUpdate,
)
from app.services.notification_service import record_audit_event

router = APIRouter(tags=["Public Portal & Help Centre"])


def _normalize_lang(lang: Optional[str]) -> str:
    code = (lang or "en").strip().lower()[:2]
    return code if code in ("en", "hi", "or") else "en"


def _pick_localized(obj, field_prefix: str, lang: str) -> str:
    val = getattr(obj, f"{field_prefix}_{lang}", None)
    if val and str(val).strip():
        return str(val).strip()
    return str(getattr(obj, f"{field_prefix}_en", "") or "").strip()


def _format_faq(row: FAQ, lang: str) -> FAQOut:
    return FAQOut(
        id=row.id,
        category=row.category,
        question_en=row.question_en,
        question_hi=row.question_hi,
        question_or=row.question_or,
        answer_en=row.answer_en,
        answer_hi=row.answer_hi,
        answer_or=row.answer_or,
        question=_pick_localized(row, "question", lang),
        answer=_pick_localized(row, "answer", lang),
        sort_order=row.sort_order,
        is_active=bool(row.is_active),
        created_at=row.created_at,
        updated_at=row.updated_at or row.created_at,
    )


def _format_contact(row: PublicContact) -> PublicContactOut:
    return PublicContactOut(
        id=row.id,
        office_name=row.office_name,
        role_title=row.role_title,
        department_id=row.department_id,
        department_name=row.department.name if row.department else None,
        phone=row.phone,
        email=row.email,
        office_hours=row.office_hours,
        address=row.address,
        escalation_level=row.escalation_level,
        is_active=bool(row.is_active),
        created_at=row.created_at,
        updated_at=row.updated_at or row.created_at,
    )


def _format_eligibility(row: EligibilityRule, lang: str) -> EligibilityRuleOut:
    return EligibilityRuleOut(
        id=row.id,
        is_eligible=bool(row.is_eligible),
        title_en=row.title_en,
        title_hi=row.title_hi,
        title_or=row.title_or,
        description_en=row.description_en,
        description_hi=row.description_hi,
        description_or=row.description_or,
        title=_pick_localized(row, "title", lang),
        description=_pick_localized(row, "description", lang),
        reference_note=row.reference_note,
        sort_order=row.sort_order,
        is_active=bool(row.is_active),
        created_at=row.created_at,
        updated_at=row.updated_at or row.created_at,
    )


def _require_admin(user: User):
    if user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Only Admin can modify public portal content.")


def _require_staff(user: User):
    if user.role not in (UserRole.ADMIN, UserRole.PANCHAYAT_STAFF, UserRole.RESEARCHER):
        raise HTTPException(status_code=403, detail="Unauthorized to view admin content management.")


# ------------------------------------------------------------------ #
#  PUBLIC ENDPOINTS (NO AUTH REQUIRED, ZERO CITIZEN PII)              #
# ------------------------------------------------------------------ #

@router.get("/public/faqs", response_model=List[FAQOut])
def get_public_faqs(
    lang: str = Query("en"),
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    lcode = _normalize_lang(lang)
    q = db.query(FAQ).filter(FAQ.is_active.is_(True))
    if category and category.upper() != "ALL":
        q = q.filter(FAQ.category.ilike(category.strip()))
    rows = q.order_by(FAQ.sort_order.asc(), FAQ.id.asc()).all()
    out = [_format_faq(r, lcode) for r in rows]
    if search and search.strip():
        needle = search.strip().lower()
        out = [
            f
            for f in out
            if needle in f.question.lower() or needle in f.answer.lower() or needle in f.category.lower()
        ]
    return out


@router.get("/public/contacts", response_model=List[PublicContactOut])
def get_public_contacts(db: Session = Depends(get_db)):
    rows = (
        db.query(PublicContact)
        .options(joinedload(PublicContact.department))
        .filter(PublicContact.is_active.is_(True))
        .order_by(PublicContact.escalation_level.asc().nulls_last(), PublicContact.id.asc())
        .all()
    )
    return [_format_contact(r) for r in rows]


@router.get("/public/eligibility", response_model=List[EligibilityRuleOut])
def get_public_eligibility_rules(
    lang: str = Query("en"),
    db: Session = Depends(get_db),
):
    lcode = _normalize_lang(lang)
    rows = (
        db.query(EligibilityRule)
        .filter(EligibilityRule.is_active.is_(True))
        .order_by(EligibilityRule.is_eligible.desc(), EligibilityRule.sort_order.asc(), EligibilityRule.id.asc())
        .all()
    )
    return [_format_eligibility(r, lcode) for r in rows]


@router.get("/public/process-guide")
def get_process_guide(lang: str = Query("en")):
    lcode = _normalize_lang(lang)
    stages = [
        {
            "step": 1,
            "code": "SUBMITTED",
            "title_en": "1. Grievance Submission",
            "title_hi": "1. शिकायत पंजीकरण",
            "title_or": "1. ଅଭିଯୋଗ ଦାଖଲ",
            "summary_en": "Lodge your grievance with ward location and supporting proof; receive a unique GRV tracking number.",
            "summary_hi": "वार्ड स्थान और प्रमाण सहित शिकायत दर्ज करें और अद्वितीय GRV नंबर प्राप्त करें।",
            "summary_or": "ୱାର୍ଡ ସ୍ଥାନ ଏବଂ ପ୍ରମାଣ ସହିତ ଅଭିଯୋଗ ଦାଖଲ କରି GRV ଟ୍ରାକିଂ ନମ୍ବର ପାଆନ୍ତୁ।",
        },
        {
            "step": 2,
            "code": "ROUTED",
            "title_en": "2. Automated Routing & Nodal Officer Assignment",
            "title_hi": "2. स्वचालित विभाग और नोडल अधिकारी आवंटन",
            "title_or": "2. ବିଭାଗ ଏବଂ ନୋଡାଲ ଅଧିକାରୀ ନିଯୁକ୍ତି",
            "summary_en": "Rules match your category and ward to the responsible department and designated Nodal Grievance Officer.",
            "summary_hi": "नियम श्रेणी और वार्ड के आधार पर संबंधित विभाग और नोडल अधिकारी तय करते हैं।",
            "summary_or": "ନିୟମ ଅନୁଯାୟୀ ବର୍ଗ ଓ ୱାର୍ଡ ଆଧାରରେ ବିଭାଗ ଓ ନୋଡାଲ ଅଧିକାରୀ ନିଯୁକ୍ତ ହୁଅନ୍ତି।",
        },
        {
            "step": 3,
            "code": "CLARIFICATION",
            "title_en": "3. Field Inspection, Clarifications & Interim SLA Updates",
            "title_hi": "3. जांच, स्पष्टीकरण और अंतरिम प्रगति सूचना",
            "title_or": "3. କ୍ଷେତ୍ର ତଦନ୍ତ, ସ୍ପଷ୍ଟୀକରଣ ଏବଂ ଅନ୍ତରୀଣ ସୂଚନା",
            "summary_en": "Officers may ask clarifications or issue revised SLA timelines with transparent delay explanations; overdue cases escalate automatically.",
            "summary_hi": "अधिकारी स्पष्टीकरण मांग सकते हैं या विलंब कारण के साथ अद्यतन समय-सीमा दे सकते हैं; देरी होने पर स्वतः एस्केलेशन होता है।",
            "summary_or": "ଅଧିକାରୀ ସ୍ପଷ୍ଟୀକରଣ ମାଗିପାରିବେ ଏବଂ ବିଳମ୍ବ ହେଲେ ସ୍ୱୟଂଚାଳିତ ଭାବେ ଉଚ୍ଚସ୍ତରକୁ ଯାଏ।",
        },
        {
            "step": 4,
            "code": "ATR_RESOLVED",
            "title_en": "4. Mandatory Action Taken Report (ATR) & Disposal",
            "title_hi": "4. अनिवार्य कार्यवाही रिपोर्ट (ATR) एवं निस्तारण",
            "title_or": "4. ବାଧ୍ୟତାମୂଳକ କାର୍ଯ୍ୟାନୁଷ୍ଠାନ ରିପୋର୍ଟ (ATR) ଏବଂ ସମାଧାନ",
            "summary_en": "Complaints resolve only after an official Investigation & Action Taken Report (ATR) is filed and made visible to you.",
            "summary_hi": "आधिकारिक जांच और ATR दर्ज होने के बाद ही शिकायत निस्तारित मानी जाती है।",
            "summary_or": "ସରକାରୀ ତଦନ୍ତ ଓ ATR ଦାଖଲ ପରେ ହିଁ ଅଭିଯୋଗ ସମାଧାନ ହୁଏ।",
        },
        {
            "step": 5,
            "code": "APPEAL",
            "title_en": "5. Citizen Satisfaction Rating & Independent Appeal",
            "title_hi": "5. नागरिक फीडबैक और स्वतंत्र अपील",
            "title_or": "5. ନାଗରିକ ମତାମତ ଏବଂ ସ୍ୱତନ୍ତ୍ର ଅପିଲ୍",
            "summary_en": "Rate the resolution quality (1–5 stars) or file an appeal reviewed by an independent Appellate Authority.",
            "summary_hi": "संतुष्टि रेटिंग दें या यदि समाधान असंतोषजनक है तो स्वतंत्र अपीलीय प्राधिकारी के समक्ष अपील करें।",
            "summary_or": "ସମାଧାନର ମାନ ମୂଲ୍ୟାଙ୍କନ କରନ୍ତୁ କିମ୍ବା ଅସନ୍ତୁଷ୍ଟ ହେଲେ ସ୍ୱତନ୍ତ୍ର ଅପିଲ୍ କର୍ତ୍ତୃପକ୍ଷଙ୍କ ନିକଟରେ ଅପିଲ୍ କରନ୍ତୁ।",
        },
    ]
    return [
        {
            "step": s["step"],
            "code": s["code"],
            "title": s[f"title_{lcode}"] or s["title_en"],
            "summary": s[f"summary_{lcode}"] or s["summary_en"],
        }
        for s in stages
    ]


# ------------------------------------------------------------------ #
#  ADMIN CMS ENDPOINTS (FAQS, CONTACTS, ELIGIBILITY)                  #
# ------------------------------------------------------------------ #

@router.get("/admin/faqs", response_model=List[FAQOut])
def admin_list_faqs(lang: str = Query("en"), db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_staff(current_user)
    lcode = _normalize_lang(lang)
    rows = db.query(FAQ).order_by(FAQ.sort_order.asc(), FAQ.id.asc()).all()
    return [_format_faq(r, lcode) for r in rows]


@router.post("/admin/faqs", response_model=FAQOut, status_code=201)
def admin_create_faq(payload: FAQCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = FAQ(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    record_audit_event(db, event_type="ADMIN_ACTION", action="FAQ_CREATED", entity_type="faq", entity_id=str(row.id), actor=current_user, description=f"Created FAQ: {row.question_en[:80]}")
    return _format_faq(row, "en")


@router.patch("/admin/faqs/{faq_id}", response_model=FAQOut)
def admin_update_faq(faq_id: int, payload: FAQUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = db.query(FAQ).filter(FAQ.id == faq_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="FAQ not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    db.commit()
    db.refresh(row)
    return _format_faq(row, "en")


@router.delete("/admin/faqs/{faq_id}", status_code=204)
def admin_delete_faq(faq_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = db.query(FAQ).filter(FAQ.id == faq_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="FAQ not found.")
    db.delete(row)
    db.commit()
    return None


@router.get("/admin/contacts", response_model=List[PublicContactOut])
def admin_list_contacts(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_staff(current_user)
    rows = db.query(PublicContact).options(joinedload(PublicContact.department)).order_by(PublicContact.id.asc()).all()
    return [_format_contact(r) for r in rows]


@router.post("/admin/contacts", response_model=PublicContactOut, status_code=201)
def admin_create_contact(payload: PublicContactCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    if payload.department_id and not db.query(Department).filter(Department.id == payload.department_id).first():
        raise HTTPException(status_code=404, detail="Department not found.")
    row = PublicContact(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return _format_contact(row)


@router.patch("/admin/contacts/{contact_id}", response_model=PublicContactOut)
def admin_update_contact(contact_id: int, payload: PublicContactUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = db.query(PublicContact).filter(PublicContact.id == contact_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Contact entry not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    db.commit()
    db.refresh(row)
    return _format_contact(row)


@router.delete("/admin/contacts/{contact_id}", status_code=204)
def admin_delete_contact(contact_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = db.query(PublicContact).filter(PublicContact.id == contact_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Contact entry not found.")
    db.delete(row)
    db.commit()
    return None


@router.get("/admin/eligibility", response_model=List[EligibilityRuleOut])
def admin_list_eligibility(lang: str = Query("en"), db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_staff(current_user)
    lcode = _normalize_lang(lang)
    rows = db.query(EligibilityRule).order_by(EligibilityRule.is_eligible.desc(), EligibilityRule.sort_order.asc()).all()
    return [_format_eligibility(r, lcode) for r in rows]


@router.post("/admin/eligibility", response_model=EligibilityRuleOut, status_code=201)
def admin_create_eligibility(payload: EligibilityRuleCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = EligibilityRule(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return _format_eligibility(row, "en")


@router.patch("/admin/eligibility/{rule_id}", response_model=EligibilityRuleOut)
def admin_update_eligibility(rule_id: int, payload: EligibilityRuleUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = db.query(EligibilityRule).filter(EligibilityRule.id == rule_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Eligibility rule not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    db.commit()
    db.refresh(row)
    return _format_eligibility(row, "en")


@router.delete("/admin/eligibility/{rule_id}", status_code=204)
def admin_delete_eligibility(rule_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_admin(current_user)
    row = db.query(EligibilityRule).filter(EligibilityRule.id == rule_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Eligibility rule not found.")
    db.delete(row)
    db.commit()
    return None
