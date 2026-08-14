"""
Rubric loader + JD-intent statement embedder. Run at PRECOMPUTE time to produce
per-cluster query embeddings; at rank time loads those precomputed embeddings.

Artifacts produced:
  artifacts/rubric_embeddings.npy  — shape (n_statements, embed_dim), row order matches
  artifacts/rubric_meta.json       — {cluster: [statement_indices]}

At rank time, embed_candidate_against_rubric() loads these and returns per-cluster scores.
"""
from __future__ import annotations

import json
import numpy as np
from pathlib import Path
from functools import lru_cache

from .util import load_rubric, load_weights

ARTIFACTS = Path(__file__).resolve().parent.parent / "artifacts"


def build_rubric_embeddings(model) -> tuple[np.ndarray, dict]:
    """
    Encodes all JD-intent statements using the provided sentence-transformer model.
    Returns (embeddings np.ndarray, meta dict mapping cluster→index_range).

    Call from precompute.py on GPU, save to artifacts/.
    """
    rubric = load_rubric()
    wt = load_weights()
    prefix = wt.get("embedding", {}).get("query_prefix", "")
    clusters = rubric["intent_clusters"]

    statements = []
    meta: dict[str, list[int]] = {}
    for cluster_name, spec in clusters.items():
        start = len(statements)
        for stmt in spec["statements"]:
            statements.append(prefix + stmt)
        meta[cluster_name] = list(range(start, len(statements)))

    embeddings = model.encode(statements, normalize_embeddings=True, show_progress_bar=True)
    return np.array(embeddings, dtype=np.float32), meta


def save_rubric_artifacts(embeddings: np.ndarray, meta: dict) -> None:
    ARTIFACTS.mkdir(exist_ok=True)
    np.save(ARTIFACTS / "rubric_embeddings.npy", embeddings)
    with open(ARTIFACTS / "rubric_meta.json", "w") as f:
        json.dump(meta, f)


@lru_cache(maxsize=1)
def _load_rubric_artifacts() -> tuple[np.ndarray, dict]:
    emb = np.load(ARTIFACTS / "rubric_embeddings.npy")
    with open(ARTIFACTS / "rubric_meta.json") as f:
        meta = json.load(f)
    return emb, meta


def embed_candidate_against_rubric(
    candidate_embedding: np.ndarray,
) -> dict[str, float]:
    """
    Given a normalised candidate embedding vector, return {cluster: score in [0,1]}.
    Cosine similarity (dot product on normalised vecs) against each cluster's statements,
    then mean-pooled per cluster.
    """
    rubric_emb, meta = _load_rubric_artifacts()
    rubric = load_rubric()
    result = {}
    for cluster_name, indices in meta.items():
        cluster_emb = rubric_emb[indices]  # (n_stmts, dim)
        sims = cluster_emb @ candidate_embedding  # (n_stmts,)
        # shift cosine from [-1,1] to [0,1]
        sims = (sims + 1.0) / 2.0
        result[cluster_name] = float(sims.mean())
    return result
