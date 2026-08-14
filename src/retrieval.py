"""
Two-stage retrieve-then-rank (R9 baseline rung B). Loads precomputed artifacts and
returns a shortlist of candidate indices. CPU-only, no network.

Expected artifacts (produced by precompute.py):
  artifacts/bm25.pkl            - rank_bm25 BM25Okapi object
  artifacts/faiss.index         - FAISS IndexFlatIP (L2-normalised = cosine)
  artifacts/candidate_ids.npy   - np.array of candidate_id strings, same order as FAISS rows
  artifacts/feature_matrix.parquet - full feature dicts, indexed by candidate_id
"""
from __future__ import annotations

import pickle
from pathlib import Path
from typing import Callable

import numpy as np

try:
    import faiss
except ImportError:
    faiss = None  # type: ignore

ARTIFACTS = Path(__file__).resolve().parent.parent / "artifacts"


def _load_bm25():
    with open(ARTIFACTS / "bm25.pkl", "rb") as f:
        return pickle.load(f)


def _load_faiss():
    if faiss is None:
        raise ImportError("faiss-cpu not installed; run: pip install faiss-cpu")
    return faiss.read_index(str(ARTIFACTS / "faiss.index"))


def _load_candidate_ids() -> np.ndarray:
    return np.load(ARTIFACTS / "candidate_ids.npy", allow_pickle=True)


def retrieve_shortlist(
    query_embedding: np.ndarray,
    query_tokens: list[str],
    bm25=None,
    faiss_index=None,
    candidate_ids: np.ndarray | None = None,
    wt: dict | None = None,
) -> list[str]:
    """
    Returns up to `shortlist_k` candidate_ids sorted by hybrid retrieval score.
    Loads artifacts lazily if not provided (useful in test contexts).
    """
    if wt is None:
        wt = {"retrieval": {"bm25_weight": 0.35, "dense_weight": 0.65, "shortlist_k": 3000}}
    rw = wt["retrieval"]
    k = rw["shortlist_k"]

    if bm25 is None:
        bm25 = _load_bm25()
    if faiss_index is None:
        faiss_index = _load_faiss()
    if candidate_ids is None:
        candidate_ids = _load_candidate_ids()

    n = len(candidate_ids)

    # ---- BM25 ----
    bm25_scores = np.array(bm25.get_scores(query_tokens), dtype=np.float32)
    bm25_max = bm25_scores.max()
    if bm25_max > 0:
        bm25_scores /= bm25_max  # normalize to [0,1]

    # ---- Dense ANN (cosine via IP on normalised vecs) ----
    q = query_embedding.astype(np.float32).reshape(1, -1)
    faiss_k = min(k * 2, n)
    dense_scores_k, dense_ids_k = faiss_index.search(q, faiss_k)
    dense_scores = np.zeros(n, dtype=np.float32)
    dense_scores[dense_ids_k[0]] = dense_scores_k[0]
    # cosine from FAISS is already in [−1,1]; shift to [0,1]
    dense_scores = (dense_scores + 1.0) / 2.0

    # ---- Hybrid fusion ----
    hybrid = rw["bm25_weight"] * bm25_scores + rw["dense_weight"] * dense_scores
    top_idx = np.argpartition(hybrid, -k)[-k:]
    top_idx = top_idx[np.argsort(-hybrid[top_idx])]

    return [str(candidate_ids[i]) for i in top_idx]


def load_artifacts() -> tuple:
    """Load all retrieval artifacts; returns (bm25, faiss_index, candidate_ids)."""
    return _load_bm25(), _load_faiss(), _load_candidate_ids()
