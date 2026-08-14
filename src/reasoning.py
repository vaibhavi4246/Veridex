"""
Citation-style reasoning generator (R8). Every clause is pulled from a real field in
features/breakdown — no prose generation, no hallucination risk.

Format: "Fit: <evidence>. Concern: <honest gaps>."
Each cited piece is traceable to a specific record (Role#N, skill name, redrob_signals field).
"""
from __future__ import annotations

import re


def _excerpt(text: str, max_len: int = 60) -> str:
    text = re.sub(r"\s+", " ", (text or "").strip())
    return text[:max_len].rstrip() + ("…" if len(text) > max_len else "")


def generate_reasoning(f: dict, breakdown: dict) -> str:
    parts_fit: list[str] = []
    parts_concern: list[str] = []

    # ---- FIT EVIDENCE ----

    _EVAL_KWS = ("ndcg", "mrr", "map", "a/b test", "offline eval", "online eval",
                 "experiment", "evaluation framework", "precision@", "recall@")
    _RETRIEVAL_KWS = ("retrieval", "ranking", "search", "recommendation", "embedding",
                      "vector", "nlp", "relevance", "personalization", "semantic")

    # retrieval / intent evidence from career roles
    roles = f.get("roles", [])
    cited = 0
    eval_role_cited = False
    for r in roles:
        desc = r.get("desc", "").lower()
        has_eval = any(kw in desc for kw in _EVAL_KWS)
        has_retrieval = any(kw in desc for kw in _RETRIEVAL_KWS)
        # Prefer citing roles that show evaluation mindset alongside retrieval
        if (has_retrieval or has_eval) and cited < 3:
            title = r.get("title", "role")
            excerpt = _excerpt(r.get("desc", ""), 70)
            parts_fit.append(f'Role#{r["i"] + 1} ({title}) "{excerpt}"')
            cited += 1
            if has_eval:
                eval_role_cited = True

    if cited == 0 and f.get("has_retrieval_evidence"):
        parts_fit.append("retrieval/NLP evidence found in career descriptions")

    # surface evaluation framework evidence when not already cited in a role
    if not eval_role_cited:
        for r in roles:
            desc = r.get("desc", "").lower()
            if any(kw in desc for kw in _EVAL_KWS):
                title = r.get("title", "role")
                excerpt = _excerpt(r.get("desc", ""), 60)
                parts_fit.append(f'eval evidence: Role#{r["i"]+1} "{excerpt}"')
                break

    # archetype + alignment
    arch = breakdown.get("archetype")
    arch_align = breakdown.get("arch_alignment", 0.0)
    if arch and arch_align >= 0.60:
        parts_fit.append(f"archetype={arch} (alignment={arch_align:.2f})")

    # strong must-have skill with corroboration
    must = f.get("must_matched", {})
    trusted = [(k, v) for k, v in must.items() if v.get("dur", 0) >= 12 or v.get("endorse", 0) >= 3]
    if trusted:
        names = ", ".join(k for k, _ in trusted[:3])
        parts_fit.append(f"corroborated skills: {names}")

    # external validation
    gh = f.get("github_score", -1)
    if gh >= 50:
        parts_fit.append(f"github_activity={int(gh)}")
    certs = f.get("n_certifications", 0)
    if certs >= 2:
        parts_fit.append(f"{certs} certifications")

    # product company history
    pf = f.get("product_role_frac", 0.0)
    if pf >= 0.5:
        parts_fit.append(f"{int(pf*100)}% career at product companies")

    # founding / startup evidence
    if f.get("has_startup_exp") and breakdown.get("archetype") in (
        "founding_ai_builder", "product_ml_engineer"
    ):
        parts_fit.append("startup/founding-team experience")

    # YOE
    yoe = f.get("yoe", 0)
    if 5 <= yoe <= 10:
        parts_fit.append(f"{yoe:.0f} yrs experience")

    # evidence coverage source count
    cov = breakdown.get("confidence", 0.0)
    if cov >= 0.95:
        parts_fit.append(f"high evidence confidence ({cov:.2f})")

    # ---- CONCERNS ----

    # notice period
    notice = f.get("notice_days", 90)
    if notice > 60:
        parts_concern.append(f"{notice}-day notice period")

    # outside India
    if not f.get("is_india") and not f.get("willing_to_relocate"):
        country = f.get("country") or "outside India"
        parts_concern.append(f"based in {country}, not open to relocation")

    # services-heavy
    sf = f.get("services_role_frac", 0.0)
    if sf >= 0.5:
        parts_concern.append(f"{int(sf*100)}% career at services firms")

    # anti-signals
    anti = f.get("anti_hits", {})
    dominant_anti = [k for k, v in anti.items() if v >= 3]
    if dominant_anti and not f.get("has_retrieval_evidence"):
        parts_concern.append(f"career dominated by {', '.join(dominant_anti)} (no retrieval evidence)")

    # short stints
    if f.get("short_stints", 0) >= 3:
        parts_concern.append(f"{f['short_stints']} short (<18mo) stints")

    # limited corroboration
    if breakdown.get("confidence", 1.0) < 0.91:
        parts_concern.append("limited evidence corroboration")

    # last active
    last_active = f.get("last_active_days", 0)
    if last_active > 180:
        parts_concern.append(f"last active {int(last_active)}d ago")

    # disqualifiers
    for reason in breakdown.get("disq_reasons", []):
        parts_concern.append(reason)

    # ---- ASSEMBLE ----
    fit_str = "; ".join(parts_fit) if parts_fit else "limited domain-specific evidence"
    concern_str = "; ".join(parts_concern) if parts_concern else "none identified"

    return f"Fit: {fit_str}. Concern: {concern_str}."
