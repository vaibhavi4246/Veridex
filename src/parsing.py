"""Load candidates.jsonl(.gz) and build evidence text for each candidate."""
import gzip
import json
import re
from datetime import date
from pathlib import Path
from typing import Iterator


def iter_candidates(path: str | Path) -> Iterator[dict]:
    p = Path(path)
    opener = gzip.open if p.suffix == ".gz" else open
    with opener(p, "rt", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                yield json.loads(line)


def build_evidence_text(c: dict) -> str:
    """
    Concatenate the most signal-rich text for embedding.
    Emphasis on career descriptions (where plain-language Tier-5s live),
    then headline/summary, then skills with duration.
    """
    parts = []

    # Profile summary and headline
    p = c.get("profile", {})
    if p.get("headline"):
        parts.append(p["headline"])
    if p.get("summary"):
        parts.append(p["summary"])
    if p.get("current_title"):
        parts.append(f"Current role: {p['current_title']} at {p.get('current_company', '')}")

    # Career history descriptions — the most important signal
    for role in c.get("career_history", []):
        desc = role.get("description", "").strip()
        title = role.get("title", "")
        company = role.get("company", "")
        industry = role.get("industry", "")
        if desc or title:
            parts.append(f"Role: {title} at {company} ({industry}). {desc}")

    # Skills with duration > 0 (filter out zero-duration keyword stuffers)
    skill_parts = []
    for sk in c.get("skills", []):
        dur = sk.get("duration_months", 0) or 0
        if dur > 0:
            skill_parts.append(f"{sk['name']} ({dur}mo, {sk.get('proficiency', '')})")
    if skill_parts:
        parts.append("Skills with duration: " + ", ".join(skill_parts[:20]))

    # Certifications
    certs = [f"{x['name']} by {x['issuer']}" for x in c.get("certifications", [])]
    if certs:
        parts.append("Certifications: " + "; ".join(certs))

    return " | ".join(parts)


def build_candidate_features_dict(c: dict) -> dict:
    """Extract a flat dict of deterministic numeric/categorical features."""
    p = c.get("profile", {})
    rs = c.get("redrob_signals", {})
    history = c.get("career_history", [])
    skills = c.get("skills", [])
    education = c.get("education", [])

    # ---- Basic profile ----
    yoe = float(p.get("years_of_experience", 0) or 0)
    current_title = (p.get("current_title") or "").lower()
    current_industry = (p.get("current_industry") or "").lower()
    location = (p.get("location") or "").lower()
    country = (p.get("country") or "").lower()
    company_size = p.get("current_company_size", "")

    # ---- Availability signals ----
    open_to_work = bool(rs.get("open_to_work_flag", False))
    recruiter_response_rate = float(rs.get("recruiter_response_rate", 0) or 0)
    avg_response_time = float(rs.get("avg_response_time_hours", 999) or 999)
    interview_completion = float(rs.get("interview_completion_rate", 0) or 0)
    offer_acceptance = float(rs.get("offer_acceptance_rate", -1) or -1)
    saved_30d = int(rs.get("saved_by_recruiters_30d", 0) or 0)
    apps_30d = int(rs.get("applications_submitted_30d", 0) or 0)
    profile_completeness = float(rs.get("profile_completeness_score", 0) or 0)
    notice_days = int(rs.get("notice_period_days", 90) or 90)
    willing_to_relocate = bool(rs.get("willing_to_relocate", False))
    github_score = float(rs.get("github_activity_score", -1))
    if github_score < 0:
        github_score = 0.0
    verified = int(rs.get("verified_email", False)) + int(rs.get("verified_phone", False))
    linkedin = bool(rs.get("linkedin_connected", False))
    preferred_mode = rs.get("preferred_work_mode", "flexible")
    search_30d = int(rs.get("search_appearance_30d", 0) or 0)

    # Salary midpoint
    sal = rs.get("expected_salary_range_inr_lpa", {}) or {}
    sal_mid = (float(sal.get("min", 0) or 0) + float(sal.get("max", 0) or 0)) / 2.0

    # Last active recency (days ago)
    last_active_str = rs.get("last_active_date", "")
    last_active_days = _days_since(last_active_str)

    # ---- Career history derived ----
    total_role_months = sum(r.get("duration_months", 0) or 0 for r in history)
    num_roles = len(history)
    avg_tenure = total_role_months / max(num_roles, 1)

    # Short stints (< 18 months)
    short_stints = sum(1 for r in history if 0 < (r.get("duration_months") or 0) < 18)

    # Industries
    role_industries = [(r.get("industry") or "").lower() for r in history]
    role_companies = [(r.get("company") or "").lower() for r in history]
    role_titles = [(r.get("title") or "").lower() for r in history]
    role_sizes = [r.get("company_size", "") for r in history]
    role_descriptions = [r.get("description", "") or "" for r in history]

    # Is current role recent code-writing (not architecture-only)?
    current_role_desc = history[0].get("description", "") if history else ""

    # ---- Skills ----
    total_skills = len(skills)
    skills_with_duration = sum(1 for s in skills if (s.get("duration_months") or 0) > 0)
    skills_zero_duration = total_skills - skills_with_duration
    avg_endorsements = (
        sum(s.get("endorsements", 0) or 0 for s in skills) / max(total_skills, 1)
    )
    # Assessment scores
    assessment_scores = rs.get("skill_assessment_scores", {}) or {}
    avg_assessment = (
        sum(assessment_scores.values()) / len(assessment_scores)
        if assessment_scores else 0.0
    )

    # ---- Education ----
    edu_tiers = [e.get("tier", "unknown") for e in education]
    best_edu_tier = _best_tier(edu_tiers)
    cs_degree = any(
        "computer" in (e.get("field_of_study") or "").lower()
        or "data" in (e.get("field_of_study") or "").lower()
        or "machine" in (e.get("field_of_study") or "").lower()
        or "software" in (e.get("field_of_study") or "").lower()
        for e in education
    )

    num_certifications = len(c.get("certifications", []))

    return {
        "candidate_id": c["candidate_id"],
        "yoe": yoe,
        "current_title": current_title,
        "current_industry": current_industry,
        "location": location,
        "country": country,
        "company_size": company_size,
        # availability
        "open_to_work": open_to_work,
        "recruiter_response_rate": recruiter_response_rate,
        "avg_response_time_hours": avg_response_time,
        "interview_completion_rate": interview_completion,
        "offer_acceptance_rate": offer_acceptance,
        "saved_30d": saved_30d,
        "apps_30d": apps_30d,
        "profile_completeness": profile_completeness,
        "notice_days": notice_days,
        "willing_to_relocate": willing_to_relocate,
        "github_score": github_score,
        "verified_count": verified,
        "linkedin_connected": linkedin,
        "preferred_work_mode": preferred_mode,
        "search_30d": search_30d,
        "sal_mid_lpa": sal_mid,
        "last_active_days": last_active_days,
        # career
        "total_role_months": total_role_months,
        "num_roles": num_roles,
        "avg_tenure_months": avg_tenure,
        "short_stints": short_stints,
        "role_industries": role_industries,
        "role_companies": role_companies,
        "role_titles": role_titles,
        "role_sizes": role_sizes,
        "role_descriptions": role_descriptions,
        "current_role_desc": current_role_desc,
        # skills
        "total_skills": total_skills,
        "skills_with_duration": skills_with_duration,
        "skills_zero_duration": skills_zero_duration,
        "avg_endorsements": avg_endorsements,
        "avg_assessment_score": avg_assessment,
        "assessment_scores": assessment_scores,
        "raw_skills": skills,
        # education
        "best_edu_tier": best_edu_tier,
        "cs_degree": cs_degree,
        "num_certifications": num_certifications,
    }


def _days_since(date_str: str) -> float:
    if not date_str:
        return 365.0
    try:
        d = date.fromisoformat(date_str)
        return (date.today() - d).days
    except Exception:
        return 365.0


def _best_tier(tiers: list[str]) -> int:
    mapping = {"tier_1": 5, "tier_2": 4, "tier_3": 3, "tier_4": 2, "tier_5": 1, "unknown": 0}
    return max((mapping.get(t, 0) for t in tiers), default=0)
