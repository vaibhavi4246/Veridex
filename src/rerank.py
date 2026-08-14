"""
A/B-gated CPU cross-encoder re-rank (R3). OFF by default — only enabled if
eval/baseline_ladder.py shows it improves top-10 stability over the feature ranker.

The cross-encoder scores (query, candidate_text) pairs; at CPU budget ~120s max,
only practical on the top-300 shortlist.
"""
from __future__ import annotations

import time
from pathlib import Path

ARTIFACTS = Path(__file__).resolve().parent.parent / "artifacts"


def rerank_top_k(
    query_text: str,
    candidates: list[tuple[str, str, float]],  # (candidate_id, evidence_text, prior_score)
    wt: dict,
) -> list[tuple[str, float]]:
    """
    Re-rank using cross-encoder. Returns [(candidate_id, blended_score)].
    Falls back gracefully if model not loadable or budget exceeded.

    wt["rerank"]["enabled"] must be True to run. CPU-only.
    """
    rw = wt.get("rerank", {})
    if not rw.get("enabled", False):
        return [(cid, prior) for cid, _, prior in candidates]

    budget = rw.get("budget_seconds", 120)
    top_k = rw.get("top_k", 300)
    ce_weight = rw.get("cross_encoder_weight", 0.25)
    model_name = rw.get("cross_encoder_model", "cross-encoder/ms-marco-MiniLM-L-6-v2")

    candidates = candidates[:top_k]

    try:
        from sentence_transformers import CrossEncoder
        model = CrossEncoder(model_name)
    except Exception as e:
        # cross-encoder unavailable — degrade gracefully
        return [(cid, prior) for cid, _, prior in candidates]

    pairs = [(query_text, text) for _, text, _ in candidates]
    t0 = time.time()
    try:
        ce_scores = model.predict(pairs, show_progress_bar=False)
    except Exception:
        return [(cid, prior) for cid, _, prior in candidates]

    elapsed = time.time() - t0
    if elapsed > budget:
        # budget blown — return prior scores (should not happen at top-300)
        return [(cid, prior) for cid, _, prior in candidates]

    # normalize CE scores to [0,1]
    ce_min, ce_max = min(ce_scores), max(ce_scores)
    span = ce_max - ce_min if ce_max > ce_min else 1.0
    ce_norm = [(s - ce_min) / span for s in ce_scores]

    results = []
    for i, (cid, _, prior) in enumerate(candidates):
        blended = (1.0 - ce_weight) * prior + ce_weight * ce_norm[i]
        results.append((cid, blended))

    results.sort(key=lambda x: -x[1])
    return results
