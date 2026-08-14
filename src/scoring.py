"""
Two-layer fit scorer (R10): final_fit = 0.6 * universal + 0.4 * jd_layer
then × confidence_adjustment × bounded_availability - negative_fit,
after honeypot zeroing (L3) and disqualifier penalty from auditor/disqualifiers.

Returns a CandidateScore namedtuple + the R15 score-decomposition dict.
"""
from __future__ import annotations

import math
from typing import NamedTuple

from .archetype import score_archetypes
from .auditor import SEVERITY_PENALTY, audit
from .disqualifiers import apply_disqualifiers
from .trajectory import trajectory_bonus
from .util import clamp, safe_div


class CandidateScore(NamedTuple):
    candidate_id: str
    final_score: float
    tier: int
    breakdown: dict


def _skill_trust(sk: dict, wt: dict) -> float:
    """Trust-weighted score for a single matched skill (anti keyword-stuffing)."""
    sw = wt["skill_trust"]
    endorse_score = sk.get("endorse_pct", 0.0)
    dur = min(sk.get("dur", 0), sw["duration_saturation_months"])
    dur_score = dur / sw["duration_saturation_months"]
    assess = clamp(sk.get("assess", 0.0) / 100.0, 0.0, 1.0)
    in_desc = clamp(float(sk.get("in_desc", 0.0)), 0.0, 1.0)
    prof_mult = sw["proficiency_multiplier"].get(sk.get("prof", "intermediate"), 0.70)

    raw = (sw["endorsement_percentile_weight"] * endorse_score
           + sw["duration_months_weight"] * dur_score
           + sw["assessment_score_weight"] * assess
           + sw["in_career_description_weight"] * in_desc)
    return clamp(raw * prof_mult, 0.0, 1.0)


def _must_have_skill_score(must_matched: dict, wt: dict) -> float:
    """Trust-weighted coverage of must-have skills."""
    if not must_matched:
        return 0.0
    scores = [_skill_trust(sk, wt) for sk in must_matched.values()]
    return sum(scores) / len(scores)


def _yoe_score(yoe: float, wt: dict) -> float:
    yw = wt["yoe"]
    if yw["ideal_min"] <= yoe <= yw["ideal_max"]:
        return yw["ideal_score"]
    if yw["acceptable_min"] <= yoe <= yw["acceptable_max"]:
        return yw["acceptable_score"]
    # decay outside acceptable band
    below = max(0, yw["acceptable_min"] - yoe)
    above = max(0, yoe - yw["acceptable_max"])
    gap = below + above
    return max(0.0, yw["acceptable_score"] - gap * yw["decay_per_year"])


def _location_score(f: dict, wt: dict) -> float:
    lw = wt["location"]
    if f.get("is_india"):
        return lw["tier1_india"] if f.get("is_tier1") else lw["other_india"]
    return lw["outside_willing_relocate"] if f.get("willing_to_relocate") else lw["outside_no_relocate"]


def _notice_score(f: dict, wt: dict) -> float:
    nw = wt["notice_period"]
    d = f.get("notice_days", 90)
    if d <= 30:
        return nw["d0_30"]
    if d <= 60:
        return nw["d31_60"]
    if d <= 90:
        return nw["d61_90"]
    return nw["d91_plus"]


def _availability_modifier(f: dict, wt: dict) -> float:
    aw = wt["availability"]
    dw = aw["dead_account"]
    # hard dead-account gate
    if (f.get("last_active_days", 365) > dw["last_active_days_gt"]
            and f.get("recruiter_response_rate", 0) < dw["response_rate_lt"]
            and not f.get("open_to_work")):
        return dw["cap"]

    recency_days = f.get("last_active_days", 120)
    recency = math.exp(-recency_days / aw["recency_halflife_days"])
    rrr = clamp(f.get("recruiter_response_rate", 0.0), 0.0, 1.0)
    icr = clamp(f.get("interview_completion_rate", 0.0), 0.0, 1.0)
    saved = clamp(f.get("saved_by_recruiters_30d", 0) / 10.0, 0.0, 1.0)

    raw = (aw["recruiter_response_rate_weight"] * rrr
           + aw["interview_completion_rate_weight"] * icr
           + aw["saved_by_recruiters_weight"] * saved
           + aw["recency_weight"] * recency)

    bonus = aw["open_to_work_bonus"] if f.get("open_to_work") else 0.0
    return clamp(raw + bonus, aw["floor"], aw["ceiling"])


def _intent_graph_score(embed_scores: dict | None, f: dict, rubric: dict, wt: dict) -> float:
    """
    Intent-graph cluster score. At rank time we use precomputed per-cluster semantic scores
    if embed_scores provided; else fall back to keyword hit rates from features.

    embed_scores: {cluster_name: float in [0,1]} if precomputed.
    """
    clusters = rubric.get("intent_clusters", {})
    igw = wt.get("intent_graph", {})
    breadth_bonus = igw.get("breadth_bonus", 0.15)

    if embed_scores:
        cluster_scores = {k: embed_scores.get(k, 0.0) for k in clusters}
    else:
        # fallback: keyword evidence from features (feature-only path)
        retrieval_frac = clamp(f.get("retrieval_evidence_hits", 0) / 10.0, 0.0, 1.0)
        product_frac = f.get("product_role_frac", 0.0)
        ship = clamp(f.get("shipping_verb_count", 0) / 8.0, 0.0, 1.0)
        lead = clamp(f.get("lead_signal", 0) / 5.0, 0.0, 1.0)
        cluster_scores = {
            "production_ai": 0.7 * retrieval_frac + 0.3 * product_frac,
            "founding_engineer": 0.5 * lead + 0.3 * ship + 0.2 * product_frac,
            "product_mindset": 0.6 * product_frac + 0.4 * ship,
        }

    # weighted mean + breadth bonus for cross-cluster strength
    total = sum(clusters[k]["weight"] * cluster_scores.get(k, 0.0) for k in clusters)
    threshold = 0.35
    n_strong = sum(1 for k in clusters if cluster_scores.get(k, 0.0) >= threshold)
    bonus = breadth_bonus if n_strong == len(clusters) else (breadth_bonus * 0.5 if n_strong >= 2 else 0.0)
    return clamp(total + bonus, 0.0, 1.0)


def _universal_score(f: dict, wt: dict, rubric: dict, traj_bonus: float) -> tuple[float, dict]:
    uw = wt["universal"]

    # production_experience: product company fraction × shipping verbs × yoe fit
    prod_exp = (0.4 * f.get("product_role_frac", 0.0)
                + 0.4 * clamp(f.get("shipping_verb_count", 0) / 8.0, 0.0, 1.0)
                + 0.2 * _yoe_score(f.get("yoe", 0), wt))

    # skill_depth: trust-weighted must-have coverage + avg assessment
    must_score = _must_have_skill_score(f.get("must_matched", {}), wt)
    assess = clamp(f.get("avg_assessment", 0.0) / 100.0, 0.0, 1.0)
    skill_depth = 0.7 * must_score + 0.3 * assess

    # career_progression: seniority delta + trajectory bonus
    seq = f.get("seniority_seq", [])
    progression = clamp(f.get("progression_delta", 0) / 4.0, 0.0, 1.0) if len(seq) >= 2 else 0.5
    career_prog = clamp(progression + traj_bonus, 0.0, 1.0)

    # consistency: inverse of short stints fraction
    n_roles = max(f.get("n_roles", 1), 1)
    short_frac = f.get("short_stints", 0) / n_roles
    avg_tenure = f.get("avg_tenure_months", 24)
    consistency = 0.6 * clamp(1.0 - short_frac, 0.0, 1.0) + 0.4 * clamp(avg_tenure / 36.0, 0.0, 1.0)

    # ownership: lead signal + founding archetype affinity
    ownership = clamp(f.get("lead_signal", 0) / 8.0, 0.0, 1.0)

    # external_validation: github + certs + assessment scores
    github = f.get("github_score", -1)
    github_score = clamp(github / 100.0, 0.0, 1.0) if github >= 0 else 0.3
    certs = clamp(f.get("n_certifications", 0) / 3.0, 0.0, 1.0)
    ext_val = 0.6 * github_score + 0.3 * certs + 0.1 * clamp(f.get("avg_assessment", 0.0) / 100.0, 0.0, 1.0)

    components = {
        "production_experience": prod_exp,
        "skill_depth": skill_depth,
        "career_progression": career_prog,
        "consistency": consistency,
        "ownership": ownership,
        "external_validation": ext_val,
    }
    score = sum(uw[k] * v for k, v in components.items())
    return clamp(score, 0.0, 1.0), components


def _jd_score(f: dict, wt: dict, rubric: dict,
              embed_scores: dict | None, arch_alignment: float) -> tuple[float, dict]:
    jw = wt["jd"]

    intent = _intent_graph_score(embed_scores, f, rubric, wt)

    must_cov = _must_have_skill_score(f.get("must_matched", {}), wt)

    loc = _location_score(f, wt)
    notice = _notice_score(f, wt)
    location_logistics = 0.7 * loc + 0.3 * notice

    components = {
        "intent_graph": intent,
        "archetype_fit": arch_alignment,
        "must_have_skills": must_cov,
        "location_logistics": location_logistics,
    }
    score = sum(jw[k] * v for k, v in components.items())
    return clamp(score, 0.0, 1.0), components


def _negative_fit(f: dict, wt: dict) -> float:
    nw = wt["negative_fit"]
    if nw.get("rescued_if_retrieval_evidence") and f.get("has_retrieval_evidence"):
        return 0.0
    frac = f.get("anti_signal_frac", 0.0)
    if frac < nw["anti_signal_dominance_threshold"]:
        return 0.0
    # proportional to how far above threshold
    excess = frac - nw["anti_signal_dominance_threshold"]
    penalty = excess * nw["max_penalty"] / (1.0 - nw["anti_signal_dominance_threshold"])
    return clamp(penalty, 0.0, nw["max_penalty"])


def _confidence(f: dict, audit_level: int, wt: dict) -> float:
    cw = wt["confidence"]
    coverage = clamp(f.get("coverage_sources", 0) / 6.0, 0.0, 1.0)
    audit_ok = {0: 1.0, 1: 0.85, 2: 0.60, 3: 0.0}.get(audit_level, 1.0)
    completeness = clamp(f.get("profile_completeness", 0.0), 0.0, 1.0)

    raw = (cw["coverage_weight"] * coverage
           + cw["consistency_weight"] * audit_ok
           + cw["completeness_weight"] * completeness)
    adj = cw["min_adjustment"] + cw["adjustment_range"] * clamp(raw, 0.0, 1.0)
    return clamp(adj, cw["min_adjustment"], cw["min_adjustment"] + cw["adjustment_range"])


def _elite_rescore(univ_components: dict, jd_components: dict, wt: dict) -> float:
    """Head-tuned re-score for the top-50 elite pool (R7), precision-optimized for NDCG@10."""
    ew = wt["elite"]["weights"]
    career_evidence = (univ_components.get("production_experience", 0) * 0.6
                       + jd_components.get("intent_graph", 0) * 0.4)
    return clamp(
        ew["career_evidence"] * career_evidence
        + ew["intent_graph"] * jd_components.get("intent_graph", 0)
        + ew["archetype_fit"] * jd_components.get("archetype_fit", 0)
        + ew["skill_trust"] * univ_components.get("skill_depth", 0),
        0.0, 1.0,
    )


def _to_tier(score: float, wt: dict) -> int:
    th = wt["tier_thresholds"]
    if score >= th["tier_5"]:
        return 5
    if score >= th["tier_4"]:
        return 4
    if score >= th["tier_3"]:
        return 3
    if score >= th["tier_2"]:
        return 2
    if score >= th["tier_1"]:
        return 1
    return 0


def score_candidate(
    f: dict,
    rubric: dict,
    wt: dict,
    embed_scores: dict | None = None,
    is_elite: bool = False,
) -> CandidateScore:
    """
    Score a single candidate. embed_scores = {cluster: float} from precomputed dense
    retrieval; if None, falls back to keyword features.
    """
    cid = f["candidate_id"]

    # ---- honeypot / auditor ----
    audit_level, audit_reasons = audit(f)
    honeypot_penalty = SEVERITY_PENALTY[audit_level]
    if honeypot_penalty == 0.0:
        bd = _zero_breakdown(cid, audit_reasons)
        return CandidateScore(cid, 0.0, 0, bd)

    # ---- disqualifiers ----
    disq_factor, disq_reasons = apply_disqualifiers(f, rubric)

    # ---- trajectory bonus (R14: very small) ----
    traj, traj_note = trajectory_bonus(f, wt)

    # ---- archetypes (R13) ----
    best_arch, arch_probs, arch_alignment = score_archetypes(f, rubric)

    # ---- two-layer score (R10) ----
    u_score, u_components = _universal_score(f, wt, rubric, traj)
    j_score, j_components = _jd_score(f, wt, rubric, embed_scores, arch_alignment)

    lw = wt["layers"]
    base_fit = lw["universal"] * u_score + lw["jd"] * j_score

    # ---- negative-evidence penalty (R5) ----
    neg = _negative_fit(f, wt)

    # ---- confidence (R11) ----
    conf = _confidence(f, audit_level, wt)

    # ---- availability modifier (R2) ----
    avail = _availability_modifier(f, wt)

    # ---- combine ----
    # negative_fit subtracted before modifiers (keeps it bounded)
    adjusted = clamp(base_fit - neg, 0.0, 1.0) * conf * avail

    # honeypot and disqualifier penalties
    final = clamp(adjusted * honeypot_penalty * disq_factor, 0.0, 1.0)

    # ---- elite re-score at head (R7) ----
    elite_score = None
    if is_elite:
        elite_score = _elite_rescore(u_components, j_components, wt)
        # blend: 0.7 elite precision-tuned + 0.3 original to avoid overfitting head
        final = clamp(0.70 * elite_score + 0.30 * final, 0.0, 1.0)

    tier = _to_tier(final, wt)

    breakdown = {
        "candidate_id": cid,
        # universal layer
        "universal_score": round(u_score, 4),
        **{f"u_{k}": round(v, 4) for k, v in u_components.items()},
        # jd layer
        "jd_score": round(j_score, 4),
        **{f"j_{k}": round(v, 4) for k, v in j_components.items()},
        # combination
        "base_fit": round(base_fit, 4),
        "negative_fit": round(-neg, 4),
        "confidence": round(conf, 4),
        "availability": round(avail, 4),
        "honeypot_penalty": round(honeypot_penalty, 4),
        "disq_penalty": round(disq_factor, 4),
        "trajectory_bonus": round(traj, 4),
        "final_score": round(final, 4),
        # metadata
        "audit_level": audit_level,
        "audit_reasons": audit_reasons,
        "disq_reasons": disq_reasons,
        "archetype": best_arch,
        "arch_alignment": round(arch_alignment, 4),
        "tier": tier,
        **({"elite_score": round(elite_score, 4)} if elite_score is not None else {}),
    }
    return CandidateScore(cid, final, tier, breakdown)


def _zero_breakdown(cid: str, audit_reasons: list[str]) -> dict:
    return {
        "candidate_id": cid,
        "final_score": 0.0,
        "tier": 0,
        "audit_level": 3,
        "audit_reasons": audit_reasons,
        "honeypot_penalty": 0.0,
    }
