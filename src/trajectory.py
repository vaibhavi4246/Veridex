"""
Career-graph coherence (R1, downweighted per R14 to a SMALL positive bonus only).
We reward clear upward progression and domain consistency, but we NEVER penalize
unconventional paths — top candidates often zig-zag (Research -> Startup -> Founder).
"""
from __future__ import annotations

from .util import clamp


def trajectory_bonus(f: dict, weights: dict) -> tuple[float, str]:
    max_bonus = weights["trajectory"]["max_bonus"]
    seq = f.get("seniority_seq", [])
    if len(seq) < 2:
        return 0.0, ""

    # progression_delta = recent seniority - oldest seniority (history is recent-first)
    delta = f.get("progression_delta", 0)
    progression = clamp(delta / 4.0, 0.0, 1.0)  # +4 levels of growth = full

    # domain consistency: stayed in a coherent track (retrieval/ML/product)
    consistency = 1.0 if f.get("has_retrieval_evidence") and f.get("product_role_frac", 0) > 0.3 else 0.5

    bonus = max_bonus * (0.7 * progression + 0.3 * consistency)
    note = ""
    if delta >= 2:
        note = f"clear progression (+{delta} seniority levels)"
    return clamp(bonus, 0.0, max_bonus), note
