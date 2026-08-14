"""
JD disqualifier logic (R2). SOFT caps / multiplicative penalties only — never deletes.
Only honeypot-L3 (in auditor.py) ever hard-zeroes. These degrade gracefully if a rule
is slightly wrong vs the hidden recruiter labels.

Returns: (penalty_factor in (0,1], reasons[]). penalty_factor multiplies the final score.
"""
from __future__ import annotations


def apply_disqualifiers(f: dict, rubric: dict) -> tuple[float, list[str]]:
    softs = {d["id"]: d for d in rubric.get("soft_disqualifiers", [])}
    factor = 1.0
    reasons: list[str] = []

    def penalize(pid, default, reason):
        nonlocal factor
        spec = softs.get(pid, {})
        p = spec.get("penalty", spec.get("cap", default))
        factor *= p
        reasons.append(reason)

    # off-domain: no tech/ML role title anywhere in career history
    # A Marketing Manager or Civil Engineer with AI descriptions is a behavioral twin, not an ML hire
    if not f.get("has_tech_title") and f.get("n_roles", 0) >= 2:
        penalize("off_domain_no_tech_title", 0.50, "no technical/ML role title in career history")

    # services/consulting-only entire career
    if f.get("services_only"):
        penalize("services_consulting_only", 0.65, "entire career at services/outsourcing firms")

    # pure research / no production
    research_ish = (f.get("product_role_frac", 0) == 0 and f.get("shipping_verb_count", 0) == 0
                    and f.get("anti_hits", {}).get("pure_academia", 0) >= 1)
    if research_ish:
        penalize("pure_research_no_production", 0.60, "research/academic only, no production shipping")

    # CV / speech / robotics dominant without retrieval/IR
    if f.get("anti_signal_frac", 0) > 0.5 and not f.get("has_retrieval_evidence"):
        penalize("cv_speech_robotics_dominant", 0.70,
                 "career dominated by CV/speech/robotics without retrieval/NLP evidence")

    # no-code gap: inactive >18 months with no current role (coding skills decay)
    has_current_role = any(r.get("is_current") for r in f.get("roles", []))
    if (f.get("last_active_days", 0) > 540
            and not has_current_role
            and not f.get("open_to_work")):
        penalize("inactive_no_current_role", 0.80,
                 f"inactive >{int(f.get('last_active_days', 0) // 30)}mo with no active role")

    # title chaser: 3+ short stints
    if f.get("short_stints", 0) >= softs.get("title_chaser", {}).get("max_short_stints", 3):
        penalize("title_chaser", 0.80, f"{f['short_stints']} short (<18mo) stints — possible title-chasing")

    # too junior
    min_yoe = softs.get("too_junior", {}).get("min_yoe", 3)
    if f.get("yoe", 0) < min_yoe:
        penalize("too_junior", 0.70, f"only {f.get('yoe', 0):.1f} yrs experience")

    return factor, reasons
