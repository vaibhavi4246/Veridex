"""
Orchestration pipeline with per-stage timing and observability.
Called by rank.py. Returns ranked list of CandidateScore + writes score_breakdown.parquet.
"""
from __future__ import annotations

import os
import time
import json
import logging
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from .util import load_rubric, load_weights
from .parsing import iter_candidates, build_evidence_text
from .features import extract_features
from .scoring import score_candidate, CandidateScore
from .reasoning import generate_reasoning
from .rerank import rerank_top_k

log = logging.getLogger(__name__)
ARTIFACTS = Path(__file__).resolve().parent.parent / "artifacts"
_ROOT_STR = str(Path(__file__).resolve().parent.parent)


# ── Parallel scoring worker (module-level so ProcessPoolExecutor can pickle it) ──

def _pool_init(root: str) -> None:
    import sys
    if root not in sys.path:
        sys.path.insert(0, root)


def _score_one_worker(args: tuple):
    cid, f, rubric, wt, embed_s = args
    from src.scoring import score_candidate  # noqa: PLC0415
    for key, default in [("must_matched", {}), ("nice_matched", {}),
                         ("roles", []), ("seniority_seq", []), ("anti_hits", {})]:
        if not isinstance(f.get(key), type(default)):
            f[key] = default
    return score_candidate(f, rubric, wt, embed_scores=embed_s)


# ── MMR diversity re-ranker ────────────────────────────────────────────────────

def _mmr_select(
    candidates: list[CandidateScore],
    lmb: float = 0.7,
    select_n: int = 100,
) -> list[CandidateScore]:
    """
    Maximal Marginal Relevance: λ * relevance − (1−λ) * max_cosine_to_selected.
    Uses the 10 universal+JD sub-score breakdown fields as the feature vector.
    Prevents the top-100 from clustering around a single candidate archetype.
    """
    if len(candidates) <= select_n:
        return candidates

    def _vec(cs: CandidateScore) -> np.ndarray:
        bd = cs.breakdown
        return np.array([
            bd.get("u_production_experience", 0),
            bd.get("u_skill_depth", 0),
            bd.get("u_career_progression", 0),
            bd.get("u_consistency", 0),
            bd.get("u_ownership", 0),
            bd.get("u_external_validation", 0),
            bd.get("j_intent_graph", 0),
            bd.get("j_archetype_fit", 0),
            bd.get("j_must_have_skills", 0),
            bd.get("j_location_logistics", 0),
        ], dtype=np.float32)

    vecs = [_vec(cs) for cs in candidates]
    norms = np.array([max(float(np.linalg.norm(v)), 1e-8) for v in vecs])
    vecs_n = [v / n for v, n in zip(vecs, norms)]

    remaining = list(range(len(candidates)))
    selected: list[int] = []

    # Seed with the highest-scoring candidate
    best_seed = max(remaining, key=lambda i: candidates[i].final_score)
    selected.append(best_seed)
    remaining.remove(best_seed)

    while len(selected) < select_n and remaining:
        best_i, best_val = None, -1e9
        for i in remaining:
            relevance = candidates[i].final_score
            diversity = max(float(np.dot(vecs_n[i], vecs_n[j])) for j in selected)
            val = lmb * relevance - (1 - lmb) * diversity
            if val > best_val:
                best_val, best_i = val, i
        if best_i is None:
            break
        selected.append(best_i)
        remaining.remove(best_i)

    return [candidates[i] for i in selected]


def _load_dense_artifacts():
    """Load FAISS index + candidate embeddings for dense retrieval."""
    try:
        import faiss
        index = faiss.read_index(str(ARTIFACTS / "faiss.index"))
        ids = np.load(ARTIFACTS / "candidate_ids.npy", allow_pickle=True)
        return index, ids
    except Exception as e:
        log.warning(f"Dense retrieval artifacts not found ({e}); using full scan.")
        return None, None


def _load_bm25():
    import pickle
    try:
        with open(ARTIFACTS / "bm25.pkl", "rb") as f:
            return pickle.load(f)
    except Exception as e:
        log.warning(f"BM25 artifact not found ({e}); skipping BM25.")
        return None


def _load_rubric_embeddings():
    """Load precomputed rubric intent embeddings if available."""
    try:
        emb = np.load(ARTIFACTS / "rubric_embeddings.npy")
        with open(ARTIFACTS / "rubric_meta.json") as f:
            meta = json.load(f)
        return emb, meta
    except Exception:
        return None, None


def _candidate_embed_scores(cid: str, rubric_emb, rubric_meta) -> dict | None:
    """Load per-candidate precomputed embedding scores from parquet, if available."""
    # At rank time, we look up precomputed cluster scores from artifacts/embed_scores.parquet
    # (built by precompute.py). This avoids running the embedding model at rank time.
    return None  # populated below after loading the parquet


def run_pipeline(
    candidates_path: Path,
    output_path: Path,
    top_n: int = 100,
    shortlist_k: int | None = None,
) -> list[CandidateScore]:
    rubric = load_rubric()
    wt = load_weights()
    if shortlist_k is None:
        shortlist_k = wt["retrieval"]["shortlist_k"]

    t_start = time.time()
    timings: dict[str, float] = {}

    # ---- Load retrieval artifacts ----
    t0 = time.time()
    bm25 = _load_bm25()
    faiss_index, faiss_ids = _load_dense_artifacts()
    rubric_emb, rubric_meta = _load_rubric_embeddings()
    timings["load_artifacts"] = time.time() - t0
    log.info(f"Artifacts loaded in {timings['load_artifacts']:.1f}s")

    # ---- Load precomputed embed scores (cluster scores per candidate) ----
    t0 = time.time()
    embed_scores_map: dict[str, dict] = {}
    embed_scores_path = ARTIFACTS / "embed_scores.parquet"
    if embed_scores_path.exists():
        df_es = pd.read_parquet(embed_scores_path)
        for _, row in df_es.iterrows():
            cid = str(row["candidate_id"])
            embed_scores_map[cid] = {
                k: float(row[k]) for k in rubric.get("intent_clusters", {}) if k in row
            }
    timings["load_embed_scores"] = time.time() - t0

    # ---- Load precomputed feature matrix ----
    t0 = time.time()
    feature_map: dict[str, dict] = {}
    features_path = ARTIFACTS / "features.parquet"
    _LIST_COLS = {"roles", "seniority_seq", "audit_reasons", "disq_reasons"}
    _DICT_COLS = {"must_matched", "nice_matched", "anti_hits"}
    if features_path.exists():
        df_feat = pd.read_parquet(features_path)
        for _, row in df_feat.iterrows():
            d = row.to_dict()
            for col in _LIST_COLS | _DICT_COLS:
                if col in d and isinstance(d[col], str):
                    try:
                        d[col] = json.loads(d[col])
                    except Exception:
                        d[col] = [] if col in _LIST_COLS else {}
            feature_map[str(d["candidate_id"])] = d
    timings["load_features"] = time.time() - t0
    log.info(f"Feature matrix loaded: {len(feature_map)} candidates in {timings['load_features']:.1f}s")

    # ---- Determine shortlist ----
    t0 = time.time()
    if feature_map:
        # if we have the full feature matrix, score all candidates (vectorized is fast)
        shortlist_ids = list(feature_map.keys())
    else:
        # fall back to streaming parse (slower; used if precompute wasn't run)
        shortlist_ids = [c["candidate_id"] for c in iter_candidates(candidates_path)]
    timings["shortlist"] = time.time() - t0
    log.info(f"Shortlist size: {len(shortlist_ids)} in {timings['shortlist']:.1f}s")

    # ---- Score shortlist ----
    # Also maintain a live_features_cache for on-the-fly scoring so elite re-score
    # can access features even without the precomputed parquet.
    t0 = time.time()
    scored: list[CandidateScore] = []
    live_features_cache: dict[str, dict] = {}  # cid -> features dict (on-the-fly path)

    if feature_map:
        # Fast path: precomputed features available — parallelise with ProcessPoolExecutor
        worker_args = [
            (cid, feature_map[cid], rubric, wt, embed_scores_map.get(cid))
            for cid in shortlist_ids if cid in feature_map
        ]
        n_workers = min(4, os.cpu_count() or 1)
        try:
            with ProcessPoolExecutor(
                max_workers=n_workers,
                initializer=_pool_init,
                initargs=(_ROOT_STR,),
            ) as pool:
                scored = list(pool.map(_score_one_worker, worker_args, chunksize=2500))
            log.info(f"Parallel scoring used {n_workers} workers")
        except Exception as exc:
            log.warning(f"Parallel scoring failed ({exc}); falling back to sequential")
            scored = []
            for cid, f, _, _, embed_s in worker_args:
                for key, default in [("must_matched", {}), ("nice_matched", {}),
                                     ("roles", []), ("seniority_seq", []), ("anti_hits", {})]:
                    if not isinstance(f.get(key), type(default)):
                        f[key] = default
                scored.append(score_candidate(f, rubric, wt, embed_scores=embed_s))
    else:
        # Slow path: stream and extract features on-the-fly (still ≤5min at 100K)
        log.info(f"Extracting features on-the-fly for {len(shortlist_ids)} candidates")
        for c in iter_candidates(candidates_path):
            f = extract_features(c, rubric)
            cid = c["candidate_id"]
            embed_s = embed_scores_map.get(cid)
            cs = score_candidate(f, rubric, wt, embed_scores=embed_s)
            scored.append(cs)
            live_features_cache[cid] = f

    timings["scoring"] = time.time() - t0
    log.info(f"Scored {len(scored)} candidates in {timings['scoring']:.1f}s")

    # ---- Sort descending, elite pool re-score (R7) ----
    t0 = time.time()
    scored.sort(key=lambda x: -x.final_score)
    elite_size = wt["elite"]["pool_size"]
    elite_ids = {cs.candidate_id for cs in scored[:elite_size]}

    # re-score elite pool with precision-tuned head weights
    rescored_elite = []
    remaining = []
    for cs in scored:
        if cs.candidate_id in elite_ids:
            # Look up features: precomputed parquet first, live cache second
            f = feature_map.get(cs.candidate_id) or live_features_cache.get(cs.candidate_id)
            if f is None:
                rescored_elite.append(cs)  # skip re-score if features unavailable
                continue
            if not isinstance(f.get("must_matched"), dict):
                f["must_matched"] = {}
            if not isinstance(f.get("roles"), list):
                f["roles"] = []
            if not isinstance(f.get("seniority_seq"), list):
                f["seniority_seq"] = []
            if not isinstance(f.get("anti_hits"), dict):
                f["anti_hits"] = {}
            embed_s = embed_scores_map.get(cs.candidate_id)
            cs2 = score_candidate(f, rubric, wt, embed_scores=embed_s, is_elite=True)
            rescored_elite.append(cs2)
        else:
            remaining.append(cs)

    rescored_elite.sort(key=lambda x: -x.final_score)
    remaining.sort(key=lambda x: -x.final_score)
    all_scored = rescored_elite + remaining
    timings["elite_rescore"] = time.time() - t0

    # ---- MMR diversity re-rank (top-N × 3 pool → top-N diverse picks) ----
    t0 = time.time()
    mmr_pool_size = min(top_n * 3, len(all_scored))
    head = _mmr_select(all_scored[:mmr_pool_size], lmb=0.7, select_n=top_n)
    all_scored = head + all_scored[mmr_pool_size:]
    timings["mmr"] = time.time() - t0
    log.info(f"MMR diversity rerank: {mmr_pool_size}-candidate pool → {len(head)} selected in {timings['mmr']:.2f}s")

    # ---- Optional cross-encoder re-rank (R3, OFF by default) ----
    if wt.get("rerank", {}).get("enabled", False):
        t0 = time.time()
        rerank_k = wt["rerank"]["top_k"]
        candidates_for_rerank = []
        for cs in all_scored[:rerank_k]:
            f = feature_map.get(cs.candidate_id, {})
            text = build_evidence_text({"candidate_id": cs.candidate_id, "profile": f,
                                        "career_history": f.get("roles", [])})
            candidates_for_rerank.append((cs.candidate_id, text, cs.final_score))
        jd_query = " ".join(
            stmt for cl in rubric["intent_clusters"].values() for stmt in cl["statements"]
        )
        reranked = rerank_top_k(jd_query, candidates_for_rerank, wt)
        rerank_map = {cid: score for cid, score in reranked}
        for i, cs in enumerate(all_scored[:rerank_k]):
            if cs.candidate_id in rerank_map:
                all_scored[i] = CandidateScore(
                    cs.candidate_id, rerank_map[cs.candidate_id], cs.tier, cs.breakdown
                )
        all_scored[:rerank_k] = sorted(all_scored[:rerank_k], key=lambda x: -x.final_score)
        timings["rerank"] = time.time() - t0

    # ---- Generate reasoning for top-N ----
    t0 = time.time()
    top = all_scored[:top_n]
    reasoning_map: dict[str, str] = {}
    for cs in top:
        f = feature_map.get(cs.candidate_id) or live_features_cache.get(cs.candidate_id) or {}
        if not isinstance(f.get("roles"), list):
            f["roles"] = []
        if not isinstance(f.get("must_matched"), dict):
            f["must_matched"] = {}
        if not isinstance(f.get("anti_hits"), dict):
            f["anti_hits"] = {}
        reasoning_map[cs.candidate_id] = generate_reasoning(f, cs.breakdown)
    timings["reasoning"] = time.time() - t0

    # ---- Persist score breakdown (R15) ----
    t0 = time.time()
    breakdown_records = [cs.breakdown for cs in all_scored[:500]]
    pd.DataFrame(breakdown_records).to_parquet(ARTIFACTS / "score_breakdown.parquet", index=False)
    timings["persist_breakdown"] = time.time() - t0

    # ---- Write submission CSV ----
    t0 = time.time()
    rows = []
    for rank, cs in enumerate(top, start=1):
        rows.append({
            "candidate_id": cs.candidate_id,
            "rank": rank,
            "score": round(cs.final_score, 6),
            "reasoning": reasoning_map.get(cs.candidate_id, ""),
        })
    df_out = pd.DataFrame(rows)
    # monotonic score enforcement (tie-break by candidate_id asc, already in order)
    for i in range(1, len(df_out)):
        if df_out.loc[i, "score"] > df_out.loc[i - 1, "score"]:
            df_out.loc[i, "score"] = df_out.loc[i - 1, "score"]
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df_out.to_csv(output_path, index=False, encoding="utf-8")
    timings["write_csv"] = time.time() - t0

    total = time.time() - t_start
    log.info(f"Pipeline complete in {total:.1f}s | stage timings: {timings}")
    log.info(f"Output: {output_path} | rows: {len(df_out)}")
    log.info(f"Honeypot L3 caught: {sum(1 for cs in all_scored if cs.breakdown.get('audit_level', 0) == 3)}")
    log.info(f"Score range: [{df_out['score'].min():.4f}, {df_out['score'].max():.4f}]")

    return top
