"""
Rich, deterministic feature extraction. Runs at PRECOMPUTE time (where raw career
descriptions are available) so the rank step can score purely from structured features.

Every text-derived signal (retrieval evidence, anti-signal dominance, shipping verbs,
product-vs-services fractions, skill corroboration) is computed here and stored.
This is the evidence layer the whole ranker stands on — keep it grounded in observable data.
"""
from __future__ import annotations

import re
from datetime import date

from .util import contains_any, count_any, safe_div, tokenize

SHIPPING_VERBS = [
    "built", "shipped", "deployed", "launched", "designed", "developed", "implemented",
    "owned", "led", "scaled", "architected", "delivered", "created", "drove", "founded",
]
LEAD_TERMS = ["lead", "led", "head", "principal", "staff", "founder", "founding", "owned", "ownership", "mentored", "managed"]
SENIORITY_RANK = [
    ("intern", 0), ("junior", 1), ("associate", 1), ("analyst", 1),
    ("engineer", 2), ("developer", 2), ("scientist", 2), ("specialist", 2),
    ("senior", 3), ("sr.", 3), ("sr ", 3),
    ("lead", 4), ("staff", 4), ("manager", 4),
    ("principal", 5), ("head", 5), ("director", 5),
    ("vp", 6), ("chief", 6), ("founder", 6), ("founding", 5),
]
RETRIEVAL_EVIDENCE_TERMS = [
    "retrieval", "ranking", "recommendation", "recommender", "embedding",
    "semantic search", "vector search", "personalization", "information retrieval",
    "learning to rank", "natural language processing", "relevance",
    "dense retrieval", "sparse retrieval", "hybrid search", "search ranking",
    "recommendation system", "ranking model", "vector database", "faiss", "pinecone",
    "weaviate", "qdrant", "sentence transformer", "bi-encoder", "cross-encoder",
    "ndcg", "mrr", "bm25", "query understanding",
]

# Domain-adjacent soft signals that only count if paired with strong signals
RETRIEVAL_SOFT_TERMS = [
    "search", "nlp", "language model", "text classification", "named entity",
]

# ML/AI/software engineering role title markers for domain-gating
ML_TITLE_TERMS = [
    "machine learning", "ml engineer", "ai engineer", "data scientist", "data science",
    "nlp", "applied scientist", "research scientist", "software engineer",
    "software developer", "backend engineer", "platform engineer", "data engineer",
    "search engineer", "ranking engineer", "recommendation", "ml", " ai ",
    "computer science", "full stack", "frontend", "backend", "sde", "swe",
    "tech lead", "engineering lead", "principal engineer", "staff engineer",
]


def _seniority(title: str) -> int:
    t = (title or "").lower()
    best = 2  # default IC engineer level
    matched = False
    for kw, rank in SENIORITY_RANK:
        if kw in t:
            best = max(best, rank) if matched else rank
            matched = True
    return best if matched else 2


def _parse_year(date_str) -> int | None:
    if not date_str:
        return None
    try:
        return int(str(date_str)[:4])
    except Exception:
        return None


def _days_since(date_str: str) -> float:
    if not date_str:
        return 365.0
    try:
        return float((date.today() - date.fromisoformat(date_str)).days)
    except Exception:
        return 365.0


def extract_features(c: dict, rubric: dict) -> dict:
    p = c.get("profile", {}) or {}
    rs = c.get("redrob_signals", {}) or {}
    history = c.get("career_history", []) or []
    skills = c.get("skills", []) or []
    education = c.get("education", []) or []
    certs = c.get("certifications", []) or []

    yoe = float(p.get("years_of_experience", 0) or 0)
    current_title = (p.get("current_title") or "")
    location = (p.get("location") or "").lower()
    country = (p.get("country") or "").lower()

    # ---- Location ----
    is_india = country == "india"
    tier1 = rubric["role"]["location_tier1"]
    is_tier1 = is_india and contains_any(location, tier1)

    # ---- Career history analysis ----
    product_inds = set(rubric.get("product_company_industries", []))
    services_inds = set(rubric.get("services_company_industries", []))
    services_companies = []
    for d in rubric.get("soft_disqualifiers", []):
        if d.get("id") == "services_consulting_only":
            services_companies = d.get("companies", [])

    roles = []
    product_roles = services_roles = 0
    shipping_verb_count = 0
    lead_signal = 0
    all_desc = []
    n_services_company_roles = 0
    seniority_seq = []

    for i, r in enumerate(history):
        desc = (r.get("description") or "")
        title = (r.get("title") or "")
        company = (r.get("company") or "")
        industry = (r.get("industry") or "").lower()
        dur = int(r.get("duration_months") or 0)
        all_desc.append(desc)
        shipping_verb_count += count_any(desc, SHIPPING_VERBS)
        lead_signal += count_any(title + " " + desc, LEAD_TERMS)
        if industry in product_inds:
            product_roles += 1
        if industry in services_inds:
            services_roles += 1
        if contains_any(company, services_companies):
            n_services_company_roles += 1
        seniority_seq.append(_seniority(title))
        roles.append({
            "i": i,
            "title": title,
            "company": company,
            "industry": r.get("industry") or "",
            "dur": dur,
            "is_current": bool(r.get("is_current")),
            "start": r.get("start_date"),
            "end": r.get("end_date"),
            "desc": desc[:240],  # trimmed for citation-style reasoning
        })

    n_roles = len(history)
    full_blob = " ".join(all_desc).lower() + " " + (p.get("summary") or "").lower() + " " + (p.get("headline") or "").lower()

    product_role_frac = safe_div(product_roles, n_roles)
    services_role_frac = safe_div(services_roles, n_roles)
    services_only = n_roles > 0 and n_services_company_roles == n_roles

    # ---- Domain-relevant title check (gates retrieval/archetype evidence) ----
    all_titles_blob = current_title.lower() + " " + " ".join(
        r.get("title", "") for r in history
    ).lower()
    tech_title_count = sum(
        1 for r in history
        if contains_any((r.get("title") or "").lower(), ML_TITLE_TERMS)
    )
    has_tech_title = tech_title_count > 0 or contains_any(current_title.lower(), ML_TITLE_TERMS)

    # ---- Retrieval / domain evidence ----
    # Strong terms: specific IR/ML-system terms. Require at least 1 strong hit OR
    # 3+ soft hits AND a tech-relevant title (prevents off-title candidates from faking domain).
    strong_hits = count_any(full_blob, RETRIEVAL_EVIDENCE_TERMS)
    soft_hits = count_any(full_blob, RETRIEVAL_SOFT_TERMS)
    retrieval_evidence_hits = strong_hits
    if has_tech_title:
        retrieval_evidence_hits += soft_hits // 2  # soft terms count half if title is tech
    has_retrieval_evidence = (
        strong_hits >= 1
        or (soft_hits >= 3 and has_tech_title)
    )

    # ---- Anti-signals (R5 negative evidence) ----
    anti = rubric.get("anti_signals", {})
    anti_hits = {k: count_any(full_blob, terms) for k, terms in anti.items()}
    total_anti = sum(anti_hits.values())
    total_pos = retrieval_evidence_hits + shipping_verb_count + 1
    anti_signal_frac = safe_div(total_anti, total_anti + total_pos)

    # ---- Tenure / progression / consistency ----
    total_role_months = sum(r["dur"] for r in roles)
    avg_tenure = safe_div(total_role_months, max(n_roles, 1))
    short_stints = sum(1 for r in roles if 0 < r["dur"] < 18)
    # progression: are later (earlier-in-list = more recent) roles more senior?
    # history is typically most-recent-first; check recent vs oldest seniority delta
    if len(seniority_seq) >= 2:
        progression_delta = seniority_seq[0] - seniority_seq[-1]  # recent minus oldest
    else:
        progression_delta = 0
    max_seniority = max(seniority_seq) if seniority_seq else 2

    # ---- Skills + trust corroboration ----
    must = rubric.get("must_have_skills", {})
    nice = rubric.get("nice_to_have_skills", {})
    assessment = rs.get("skill_assessment_scores", {}) or {}
    endorsements_all = sorted([int(s.get("endorsements") or 0) for s in skills]) or [0]

    def endorsement_pct(e):
        # percentile within this candidate's own skills (relative corroboration)
        below = sum(1 for x in endorsements_all if x <= e)
        return safe_div(below, len(endorsements_all))

    skill_index = []
    for s in skills:
        name = (s.get("name") or "")
        nl = name.lower()
        dur = int(s.get("duration_months") or 0)
        # Soft word-overlap: fraction of skill-name tokens that appear in the
        # career blob. More lenient than exact phrase match — "recommendation
        # system" still matches "recommendation systems deployed at scale".
        if len(nl) > 2:
            skill_tokens = set(nl.split())
            blob_tokens = set(full_blob.split())
            overlap = len(skill_tokens & blob_tokens)
            in_desc = overlap / max(len(skill_tokens), 1)
        else:
            in_desc = 0.0
        assess = float(assessment.get(name, assessment.get(nl, 0)) or 0)
        skill_index.append({
            "name": name, "prof": s.get("proficiency", "intermediate"),
            "endorse": int(s.get("endorsements") or 0),
            "endorse_pct": endorsement_pct(int(s.get("endorsements") or 0)),
            "dur": dur, "in_desc": in_desc, "assess": assess,
        })

    def matched_skills(skill_map):
        out = {}
        for canon, syns in skill_map.items():
            best = None
            for sk in skill_index:
                if contains_any(sk["name"], syns) or any(syn in full_blob for syn in syns):
                    if best is None or sk["dur"] > best["dur"]:
                        best = sk
            if best is None:
                # evidence only in description, no listed skill
                if any(syn in full_blob for syn in syns):
                    out[canon] = {"name": canon, "prof": "intermediate", "endorse": 0,
                                  "endorse_pct": 0.3, "dur": 0, "in_desc": True, "assess": 0,
                                  "desc_only": True}
            else:
                out[canon] = best
        return out

    must_matched = matched_skills(must)
    nice_matched = matched_skills(nice)

    # ---- Availability raw ----
    github = float(rs.get("github_activity_score", -1))
    last_active_days = _days_since(rs.get("last_active_date", ""))

    # ---- Education ----
    edu_tiers = [e.get("tier", "unknown") for e in education]
    tier_rank = {"tier_1": 5, "tier_2": 4, "tier_3": 3, "tier_4": 2, "tier_5": 1, "unknown": 0}
    best_edu_tier = max((tier_rank.get(t, 0) for t in edu_tiers), default=0)

    # ---- Evidence coverage sources (R6 confidence) ----
    coverage_sources = sum([
        bool(current_title.strip()),
        bool(full_blob.strip()) and has_retrieval_evidence,
        any(sk["dur"] > 0 and sk["in_desc"] for sk in skill_index),
        len(certs) > 0,
        github > 10,
        len(assessment) > 0,
    ])

    # ---- Honeypot raw inputs (auditor consumes these) ----
    expert_zero_dur = sum(1 for s in skills if s.get("proficiency") == "expert" and int(s.get("duration_months") or 0) == 0)
    edu_end_min = min([_parse_year(e.get("end_year")) for e in education if _parse_year(e.get("end_year"))], default=None)
    edu_start_min = min([_parse_year(e.get("start_year")) for e in education if _parse_year(e.get("start_year"))], default=None)
    earliest_work_year = min([_parse_year(r["start"]) for r in roles if _parse_year(r["start"])], default=None)

    # role date/duration consistency + overlaps
    date_dur_mismatch = 0
    future_dated = 0
    overlap_months = 0
    intervals = []
    this_year = date.today().year
    for r in roles:
        sy = _parse_year(r["start"]); ey = _parse_year(r["end"])
        if sy and sy > this_year + 1:
            future_dated += 1
        if sy and (ey or this_year):
            span_months = ((ey or this_year) - sy) * 12
            if span_months >= 0 and r["dur"] > span_months + 18:
                date_dur_mismatch += 1
            intervals.append((sy, ey or this_year))
    intervals.sort()
    for a in range(len(intervals) - 1):
        s1, e1 = intervals[a]; s2, e2 = intervals[a + 1]
        if e1 > s2:
            overlap_months += (e1 - s2) * 12

    return {
        "candidate_id": c["candidate_id"],
        "anonymized_name": p.get("anonymized_name", ""),
        "headline": p.get("headline", ""),
        "summary": (p.get("summary") or "")[:400],
        "yoe": yoe,
        "current_title": current_title,
        "current_company": p.get("current_company", ""),
        "current_industry": p.get("current_industry", ""),
        "location": p.get("location", ""),
        "country": p.get("country", ""),
        "is_india": is_india,
        "is_tier1": is_tier1,
        "has_tech_title": has_tech_title,
        "tech_title_count": tech_title_count,
        # career
        "n_roles": n_roles,
        "roles": roles,
        "product_role_frac": product_role_frac,
        "services_role_frac": services_role_frac,
        "services_only": services_only,
        "shipping_verb_count": shipping_verb_count,
        "lead_signal": lead_signal,
        "has_retrieval_evidence": has_retrieval_evidence,
        "retrieval_evidence_hits": retrieval_evidence_hits,
        "anti_hits": anti_hits,
        "anti_signal_frac": anti_signal_frac,
        "total_role_months": total_role_months,
        "avg_tenure_months": avg_tenure,
        "short_stints": short_stints,
        "progression_delta": progression_delta,
        "max_seniority": max_seniority,
        "seniority_seq": seniority_seq,
        # skills
        "n_skills": len(skills),
        "skills_with_duration": sum(1 for s in skills if int(s.get("duration_months") or 0) > 0),
        "must_matched": must_matched,
        "nice_matched": nice_matched,
        "avg_assessment": safe_div(sum(assessment.values()), len(assessment)) if assessment else 0.0,
        # availability raw
        "open_to_work": bool(rs.get("open_to_work_flag", False)),
        "recruiter_response_rate": float(rs.get("recruiter_response_rate", 0) or 0),
        "interview_completion_rate": float(rs.get("interview_completion_rate", 0) or 0),
        "saved_by_recruiters_30d": int(rs.get("saved_by_recruiters_30d", 0) or 0),
        "profile_completeness": float(rs.get("profile_completeness_score", 0) or 0),
        "last_active_days": last_active_days,
        "notice_days": int(rs.get("notice_period_days", 90) or 90),
        "willing_to_relocate": bool(rs.get("willing_to_relocate", False)),
        "github_score": github,
        "preferred_work_mode": rs.get("preferred_work_mode", "flexible"),
        # education
        "best_edu_tier": best_edu_tier,
        "n_certifications": len(certs),
        # confidence
        "coverage_sources": coverage_sources,
        # honeypot raw
        "expert_zero_dur": expert_zero_dur,
        "edu_end_min": edu_end_min,
        "edu_start_min": edu_start_min,
        "earliest_work_year": earliest_work_year,
        "date_dur_mismatch": date_dur_mismatch,
        "future_dated": future_dated,
        "overlap_months": overlap_months,
    }
