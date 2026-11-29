"""
Phase 6 Complaint Screening Service:
  1. Semantic Duplicate Detection using unit-normalized MiniLM embeddings
  2. Configurable Heuristic Spam / Invalid Complaint Flagging (NEVER auto-rejects; flags for human review)
"""

import datetime
import os
import re
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.services.embedding_service import embedding_service

DEFAULT_DUPLICATE_THRESHOLD = float(os.getenv("DUPLICATE_SIMILARITY_THRESHOLD", "0.76"))
DEFAULT_SPAM_THRESHOLD = float(os.getenv("SPAM_FLAG_THRESHOLD", "0.60"))

SPAM_PHRASES = (
    "buy now",
    "click here",
    "free money",
    "win prize",
    "casino",
    "lottery winner",
    "asdf",
    "qwerty",
    "zzzz",
    "xxxx",
)


def _cosine_unit(vec_a: List[float], vec_b: List[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    score = sum(a * b for a, b in zip(vec_a, vec_b))
    return max(0.0, min(1.0, float(score)))


def find_duplicate_candidates(
    db: Session,
    *,
    title: str,
    description: str,
    category: Optional[str] = None,
    location: Optional[str] = None,
    exclude_complaint_id: Optional[int] = None,
    threshold: Optional[float] = None,
    limit: int = 3,
) -> List[Dict[str, Any]]:
    """Find semantically similar existing grievances in the database."""
    min_score = threshold if threshold is not None else DEFAULT_DUPLICATE_THRESHOLD
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(days=120)

    q = db.query(Complaint).filter(Complaint.created_at >= cutoff)
    if exclude_complaint_id is not None:
        q = q.filter(Complaint.id != exclude_complaint_id)
    if category:
        q = q.filter(Complaint.category.ilike(category.strip()))

    candidates = q.order_by(Complaint.created_at.desc()).limit(80).all()
    if not candidates and category:
        # Fallback across all categories if none matched exact category
        q_all = db.query(Complaint).filter(Complaint.created_at >= cutoff)
        if exclude_complaint_id is not None:
            q_all = q_all.filter(Complaint.id != exclude_complaint_id)
        candidates = q_all.order_by(Complaint.created_at.desc()).limit(60).all()

    if not candidates:
        return []

    probe_text = f"{category or ''} {location or ''} {title} {description}".strip()
    probe_vec = embedding_service.generate_embedding(probe_text)

    scored: List[Dict[str, Any]] = []
    for c in candidates:
        cand_text = f"{c.category or ''} {c.location or ''} {c.title} {c.description}".strip()
        cand_vec = embedding_service.generate_embedding(cand_text)
        sim = round(_cosine_unit(probe_vec, cand_vec), 4)
        if sim >= min_score:
            st = c.status.value if hasattr(c.status, "value") else str(c.status)
            scored.append(
                {
                    "complaint_id": c.id,
                    "complaint_number": c.complaint_number,
                    "title": c.title,
                    "category": c.category,
                    "location": c.location,
                    "status": st,
                    "similarity_score": sim,
                    "created_at": c.created_at,
                }
            )

    scored.sort(key=lambda x: x["similarity_score"], reverse=True)
    return scored[:limit]


def evaluate_spam_heuristics(title: str, description: str) -> Dict[str, Any]:
    """Compute a transparent spam / gibberish / URL risk score in [0, 1] without ever rejecting automatically."""
    combined = f"{title or ''} {description or ''}".strip()
    lower = combined.lower()
    reasons: List[str] = []
    score = 0.0

    if not combined or len(description.strip()) < 8:
        score += 0.45
        reasons.append("Description too brief or empty")

    # Excessive repeated single characters (e.g. aaaaaaaaaa / !!!!!!!!!!)
    if re.search(r"(.)\1{6,}", lower):
        score += 0.45
        reasons.append("Repeated character pattern detected")

    # URL / promotional link spam
    urls = re.findall(r"https?://\S+|www\.\S+", lower)
    if len(urls) >= 1:
        score += 0.35 + min(0.30, 0.15 * len(urls))
        reasons.append("External promotional or web links detected")

    # Known spam/gibberish test strings
    matched_phrases = [p for p in SPAM_PHRASES if p in lower]
    if matched_phrases:
        score += 0.45
        reasons.append(f"Suspicious phrase(s): {', '.join(matched_phrases[:3])}")

    # Low lexical diversity on longer strings
    tokens = re.findall(r"[a-zA-Z0-9\u0900-\u097F\u0B00-\u0B7F]+", lower)
    if len(tokens) >= 6:
        unique_ratio = len(set(tokens)) / len(tokens)
        if unique_ratio < 0.30:
            score += 0.35
            reasons.append("Repeated identical words / low information density")

    # High punctuation/non-alphanumeric symbol density
    non_space = re.sub(r"\s+", "", combined)
    if len(non_space) >= 10:
        symbol_count = sum(1 for ch in non_space if not ch.isalnum())
        if (symbol_count / len(non_space)) > 0.45:
            score += 0.40
            reasons.append("Excessive punctuation/symbol spam")

    final_score = round(min(1.0, score), 4)
    flagged = final_score >= DEFAULT_SPAM_THRESHOLD
    return {
        "is_flagged_spam": flagged,
        "spam_score": final_score,
        "spam_reason": "; ".join(reasons) if reasons else None,
    }


def screen_complaint_submission(
    db: Session,
    *,
    title: str,
    description: str,
    category: Optional[str] = None,
    location: Optional[str] = None,
    exclude_complaint_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Run both semantic duplicate check and spam heuristics; determine human review status."""
    dups = find_duplicate_candidates(
        db,
        title=title,
        description=description,
        category=category,
        location=location,
        exclude_complaint_id=exclude_complaint_id,
    )
    spam = evaluate_spam_heuristics(title, description)

    top_dup = dups[0] if dups else None
    dup_score = top_dup["similarity_score"] if top_dup else None
    dup_id = top_dup["complaint_id"] if top_dup else None

    needs_review = bool(spam["is_flagged_spam"] or top_dup is not None)
    review_status = "PENDING_REVIEW" if needs_review else "CLEAR"

    return {
        "duplicate_candidates": dups,
        "duplicate_score": dup_score,
        "potential_duplicate_of_id": dup_id,
        "is_flagged_spam": spam["is_flagged_spam"],
        "spam_score": spam["spam_score"],
        "spam_reason": spam["spam_reason"],
        "review_status": review_status,
    }
