"""
Candidate archetype modeling (R13). Recruiters think "this person IS a founding AI
engineer", not "has skill X". We score deterministic affinity over latent archetypes
from observable evidence, then align to the JD's target archetype.

Returns: (best_archetype, affinity_dict, jd_alignment_score in [0,1]).
"""
from __future__ import annotations

from .util import contains_any, count_any


def score_archetypes(f: dict, rubric: dict) -> tuple[str, dict, float]:
    archetypes = rubric["archetypes"]
    title = (f.get("current_title", "") + " " + " ".join(
        r["title"] for r in f.get("roles", []))).lower()
    blob = (f.get("summary", "") + " " + " ".join(
        r["desc"] for r in f.get("roles", []))).lower()
    role_sizes = [r.get("company") for r in f.get("roles", [])]
    cur_size = f.get("current_company_size", "")

    # Domain gate: off-title candidates should not get high archetype scores from
    # generic verbs ("built", "owned") in non-ML descriptions.
    from .features import ML_TITLE_TERMS
    has_tech_title = f.get("has_tech_title", False) or count_any(title, ML_TITLE_TERMS) > 0
    # Evidence keyword weight scaled down for off-title candidates (prevents
    # behavioral twin inflation: a "HR Manager who owned brand identity" shouldn't
    # score high on founding_ai_builder just because of "owned").
    ev_weight = 1.0 if has_tech_title else 0.20

    affinity = {}
    for name, spec in archetypes.items():
        title_hits = count_any(title, spec.get("title_keywords", []))
        ev_hits = count_any(blob, spec.get("evidence_keywords", []))
        raw = 1.6 * title_hits + ev_weight * ev_hits
        affinity[name] = raw

    # Domain corrections grounded in the JD's explicit disqualifiers

    # Off-domain behavioral-twin correction: candidates with no tech/ML title should NOT
    # score high on founding_ai_builder / product_ml_engineer, even if their descriptions
    # mention AI topics. A Marketing Manager discussing recommendations ≠ ML engineer.
    # Title context is the primary domain signal; retrieval evidence alone is insufficient.
    if not has_tech_title:
        affinity["product_ml_engineer"] = affinity.get("product_ml_engineer", 0) * 0.05
        affinity["founding_ai_builder"] = affinity.get("founding_ai_builder", 0) * 0.05
        affinity["research_scientist"] = affinity.get("research_scientist", 0) * 0.05
        # Boost non-target archetypes so off-domain candidates get realistic low alignment
        affinity["consulting_ai_engineer"] = affinity.get("consulting_ai_engineer", 0) + 3.0
        affinity["platform_backend_engineer"] = affinity.get("platform_backend_engineer", 0) + 1.0

    # Pure CV/speech/robotics without retrieval -> push toward non-target archetypes
    elif f.get("anti_signal_frac", 0) > 0.5 and not f.get("has_retrieval_evidence"):
        affinity["product_ml_engineer"] = affinity.get("product_ml_engineer", 0) * 0.4
        affinity["founding_ai_builder"] = affinity.get("founding_ai_builder", 0) * 0.4

    # services-only -> consulting archetype boost
    if f.get("services_only"):
        affinity["consulting_ai_engineer"] = affinity.get("consulting_ai_engineer", 0) + 2.0

    # strong product + shipping + retrieval -> builder boost
    if f.get("product_role_frac", 0) > 0.4 and f.get("has_retrieval_evidence") and f.get("shipping_verb_count", 0) >= 2:
        affinity["product_ml_engineer"] = affinity.get("product_ml_engineer", 0) + 1.5
        if f.get("lead_signal", 0) >= 2:
            affinity["founding_ai_builder"] = affinity.get("founding_ai_builder", 0) + 1.5

    total = sum(affinity.values())
    if total <= 0:
        # no archetype evidence at all -> weak platform/backend default
        return "platform_backend_engineer", {k: 0.0 for k in archetypes}, \
            archetypes["platform_backend_engineer"]["target_alignment"] * 0.3

    probs = {k: v / total for k, v in affinity.items()}
    best = max(probs, key=probs.get)

    # JD alignment = expected target_alignment over the archetype distribution,
    # but weighted toward the dominant archetype (recruiters anchor on the gestalt).
    expected_alignment = sum(probs[k] * archetypes[k]["target_alignment"] for k in probs)
    dominant_alignment = archetypes[best]["target_alignment"]
    jd_alignment = 0.5 * expected_alignment + 0.5 * dominant_alignment

    return best, probs, jd_alignment
