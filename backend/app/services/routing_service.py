"""
Configurable Automatic Department & Officer Routing Service (Phase 2).

Scores active `routing_rules` against complaint category, text keywords, and location
patterns to produce explainable department & nodal officer recommendations.
Administrators retain full override authority with recorded reasons.
"""

import json
import re
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session, joinedload

from app.models.department import Department
from app.models.governance import Officer, RoutingRule


def _parse_keywords(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(k).strip().lower() for k in parsed if str(k).strip()]
    except Exception:
        pass
    return [part.strip().lower() for part in str(raw).split(",") if part.strip()]


def recommend_routing(
    db: Session,
    *,
    category: str,
    title: str,
    description: str,
    location: Optional[str] = None,
    limit: int = 3,
) -> List[Dict[str, Any]]:
    """Return ranked department/officer routing recommendations with transparent match reasons."""
    haystack = f"{title or ''} {description or ''}".lower()
    cat_lower = (category or "").strip().lower()
    loc_lower = (location or "").strip().lower()

    rules = (
        db.query(RoutingRule)
        .options(joinedload(RoutingRule.target_department), joinedload(RoutingRule.target_officer))
        .filter(RoutingRule.is_active.is_(True))
        .order_by(RoutingRule.priority_weight.desc(), RoutingRule.id.asc())
        .all()
    )

    scored: Dict[int, Dict[str, Any]] = {}

    for r in rules:
        if not r.target_department:
            continue
        score = 0.0
        reasons: List[str] = []

        rule_cat = (r.category or "").strip().lower()
        if rule_cat:
            if rule_cat == cat_lower:
                score += 45.0
                reasons.append(f"Category exact match '{r.category}'")
            elif rule_cat in cat_lower or cat_lower in rule_cat:
                score += 28.0
                reasons.append(f"Category partial match '{r.category}'")

        kws = _parse_keywords(r.keywords_json)
        matched_kws = [kw for kw in kws if kw in haystack]
        if matched_kws:
            kw_points = min(40.0, 12.0 * len(matched_kws))
            score += kw_points
            reasons.append(f"Matched keywords: {', '.join(matched_kws[:4])}")

        loc_pat = (r.location_pattern or "").strip().lower()
        if loc_pat and loc_lower:
            try:
                if re.search(loc_pat, loc_lower) or loc_pat in loc_lower:
                    score += 20.0
                    reasons.append(f"Location matched '{r.location_pattern}'")
            except re.error:
                if loc_pat in loc_lower:
                    score += 20.0
                    reasons.append(f"Location matched '{r.location_pattern}'")

        if score <= 0:
            continue

        score = min(99.0, score + min(10.0, float(r.priority_weight or 0) * 0.2))

        dept_id = r.target_department_id
        # Resolve default active Nodal Officer for department if rule does not specify one
        officer_id = r.target_officer_id
        officer_name = r.target_officer.name if (r.target_officer and r.target_officer.is_active) else None
        if not officer_name:
            officer_id = None
            nodal = (
                db.query(Officer)
                .filter(
                    Officer.department_id == dept_id,
                    Officer.is_active.is_(True),
                    Officer.is_nodal_officer.is_(True),
                )
                .first()
            )
            if nodal:
                officer_id = nodal.id
                officer_name = nodal.name

        prev = scored.get(dept_id)
        if prev is None or score > prev["confidence_score"]:
            scored[dept_id] = {
                "department_id": dept_id,
                "department_name": r.target_department.name,
                "officer_id": officer_id,
                "officer_name": officer_name,
                "rule_id": r.id,
                "rule_name": r.name,
                "confidence_score": round(score, 1),
                "reasons": reasons,
            }

    ranked = sorted(scored.values(), key=lambda x: x["confidence_score"], reverse=True)

    # Fallback: match against Department name/description if no routing rule matched
    if not ranked:
        depts = db.query(Department).all()
        for d in depts:
            dept_text = f"{d.name} {d.description or ''}".lower()
            overlap = [w for w in cat_lower.split() if len(w) >= 4 and w in dept_text]
            if overlap or any(w in haystack for w in d.name.lower().split() if len(w) >= 4):
                nodal = (
                    db.query(Officer)
                    .filter(
                        Officer.department_id == d.id,
                        Officer.is_active.is_(True),
                        Officer.is_nodal_officer.is_(True),
                    )
                    .first()
                )
                ranked.append(
                    {
                        "department_id": d.id,
                        "department_name": d.name,
                        "officer_id": nodal.id if nodal else None,
                        "officer_name": nodal.name if nodal else None,
                        "rule_id": None,
                        "rule_name": "Department Keyword Fallback",
                        "confidence_score": 55.0,
                        "reasons": [f"Matched department '{d.name}'"],
                    }
                )

    return ranked[:limit]
