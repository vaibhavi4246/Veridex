"""
FastAPI server for the Veridex sandbox demo.
Loads precomputed artifacts on startup; no GPU required at serve time.

Endpoints:
  GET  /               health check + stats
  POST /rank           sample ≤100 candidates -> ranked results
  GET  /candidate/{id} breakdown for a single candidate
  GET  /rubric         expose rubric config
  GET  /stats          pipeline stats + score distribution
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent

app = FastAPI(title="Veridex Candidate Ranker API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---- Startup: load artifacts ----

_breakdown_df: pd.DataFrame | None = None
_rubric: dict | None = None
_weights: dict | None = None


@app.on_event("startup")
def load_artifacts():
    global _breakdown_df, _rubric, _weights
    import sys; sys.path.insert(0, str(ROOT))
    from src.util import load_rubric, load_weights
    _rubric = load_rubric()
    _weights = load_weights()

    breakdown_path = ROOT / "artifacts" / "score_breakdown.parquet"
    if breakdown_path.exists():
        _breakdown_df = pd.read_parquet(breakdown_path)


# ---- Models ----

class RankRequest(BaseModel):
    candidates: list[dict]  # raw candidate JSON objects (≤100)
    top_n: int = 10
    job_description: str | None = None
    candidate_schema: dict | None = None


class RankResult(BaseModel):
    candidate_id: str
    rank: int
    score: float
    tier: int
    reasoning: str
    breakdown: dict


# ---- Endpoints ----

@app.get("/")
def health():
    loaded = _breakdown_df is not None
    n_candidates = len(_breakdown_df) if loaded else 0
    return {
        "status": "ok",
        "artifacts_loaded": loaded,
        "scored_candidates": n_candidates,
        "version": "1.0.0",
    }


@app.post("/rank")
def rank_candidates(req: RankRequest) -> list[RankResult]:
    if len(req.candidates) > 100:
        raise HTTPException(status_code=400, detail="Maximum 100 candidates per request")
    if len(req.candidates) == 0:
        raise HTTPException(status_code=400, detail="No candidates provided")

    import sys; sys.path.insert(0, str(ROOT))
    from src.features import extract_features
    from src.scoring import score_candidate
    from src.reasoning import generate_reasoning

    results = []
    for c in req.candidates:
        if "candidate_id" not in c:
            raise HTTPException(status_code=400, detail="Each candidate must have candidate_id")
        f = extract_features(c, _rubric)
        cs = score_candidate(f, _rubric, _weights)
        reasoning = generate_reasoning(f, cs.breakdown)
        results.append(RankResult(
            candidate_id=cs.candidate_id,
            rank=0,  # filled below
            score=round(cs.final_score, 6),
            tier=cs.tier,
            reasoning=reasoning,
            breakdown={k: v for k, v in cs.breakdown.items()
                       if not isinstance(v, (list, dict)) or k in ("audit_reasons", "disq_reasons")},
        ))

    results.sort(key=lambda x: (-x.score, x.candidate_id))
    for i, r in enumerate(results[: req.top_n], start=1):
        r.rank = i
    return results[: req.top_n]


@app.get("/candidate/{candidate_id}")
def get_candidate(candidate_id: str) -> dict:
    if _breakdown_df is None:
        raise HTTPException(status_code=503, detail="Score breakdown not loaded; run rank.py first")
    row = _breakdown_df[_breakdown_df["candidate_id"] == candidate_id]
    if row.empty:
        raise HTTPException(status_code=404, detail=f"Candidate {candidate_id} not found in breakdown")
    return row.iloc[0].to_dict()


@app.get("/rubric")
def get_rubric() -> dict:
    return _rubric or {}


@app.get("/stats")
def get_stats() -> dict[str, Any]:
    if _breakdown_df is None:
        return {"error": "No breakdown data; run rank.py first"}
    df = _breakdown_df
    tier_dist = df["tier"].value_counts().to_dict() if "tier" in df.columns else {}
    score_col = "final_score" if "final_score" in df.columns else "final"
    total = max(sum(tier_dist.values()), 1)
    tier_pct = {str(k): round(int(v) / total * 100, 2) for k, v in tier_dist.items()}

    archetype_dist: dict = {}
    if "archetype" in df.columns:
        archetype_dist = {str(k): int(v) for k, v in df["archetype"].value_counts().head(20).items()}

    return {
        "total_scored": len(df),
        "score_mean": float(df[score_col].mean()) if score_col in df.columns else None,
        "score_p50": float(df[score_col].quantile(0.5)) if score_col in df.columns else None,
        "score_p90": float(df[score_col].quantile(0.9)) if score_col in df.columns else None,
        "score_p99": float(df[score_col].quantile(0.99)) if score_col in df.columns else None,
        "tier_distribution": {str(k): int(v) for k, v in tier_dist.items()},
        "tier_distribution_pct": tier_pct,
        "archetype_distribution": archetype_dist,
        "honeypots_caught": int((df.get("audit_level", pd.Series()) == 3).sum()),
    }
