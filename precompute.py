"""
OFFLINE PRECOMPUTE — run once on GPU/cloud before submitting.
No compute constraints apply here (GPU, network OK).

Produces in artifacts/:
  candidate_ids.npy       — ordered list of candidate_ids
  embeddings.npy          — (N, dim) float32, L2-normalised
  faiss.index             — FAISS IndexFlatIP (inner product = cosine on normalised vecs)
  bm25.pkl                — rank_bm25 BM25Okapi
  features.parquet        — per-candidate feature dicts (extracted by features.py)
  embed_scores.parquet    — per-candidate cluster scores (dot product vs rubric embeddings)
  rubric_embeddings.npy   — per-statement JD-intent embeddings
  rubric_meta.json        — {cluster_name: [statement_indices]}

Usage:
  python precompute.py --candidates path/to/candidates.jsonl [--device cuda] [--batch 256]
"""
from __future__ import annotations

import argparse
import json
import logging
import pickle
import time
from pathlib import Path

import numpy as np
import pandas as pd
from rank_bm25 import BM25Okapi

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / "artifacts"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidates", required=True, help="Path to candidates.jsonl(.gz)")
    parser.add_argument("--device", default="cuda", help="cuda or cpu")
    parser.add_argument("--batch", type=int, default=256)
    parser.add_argument("--no-embed", action="store_true",
                        help="Skip dense embedding + FAISS; only save BM25, features, and rubric artifacts")
    args = parser.parse_args()

    ARTIFACTS.mkdir(exist_ok=True)

    from src.util import load_rubric, load_weights, tokenize
    from src.parsing import iter_candidates, build_evidence_text
    from src.features import extract_features
    from src.rubric import build_rubric_embeddings, save_rubric_artifacts

    rubric = load_rubric()
    wt = load_weights()
    embed_cfg = wt.get("embedding", {})
    model_name = embed_cfg.get("model", "BAAI/bge-base-en-v1.5")
    query_prefix = embed_cfg.get("query_prefix", "")
    normalize = embed_cfg.get("normalize", True)

    # ---- Load sentence-transformer model ----
    t0 = time.time()
    from sentence_transformers import SentenceTransformer
    model = SentenceTransformer(model_name, device=args.device)
    log.info(f"Model loaded in {time.time()-t0:.1f}s: {model_name}")

    # ---- Embed JD-intent rubric statements ----
    log.info("Embedding JD-intent statements...")
    rubric_emb, rubric_meta = build_rubric_embeddings(model)
    save_rubric_artifacts(rubric_emb, rubric_meta)
    log.info(f"Rubric embeddings: {rubric_emb.shape}")

    # ---- Stream candidates: extract features + evidence text ----
    log.info("Streaming candidates for feature extraction and evidence text...")
    t0 = time.time()
    candidate_ids = []
    evidence_texts = []
    feature_rows = []

    for c in iter_candidates(Path(args.candidates)):
        cid = c["candidate_id"]
        text = build_evidence_text(c)
        feats = extract_features(c, rubric)
        candidate_ids.append(cid)
        evidence_texts.append(text)
        feature_rows.append(feats)
        if len(candidate_ids) % 10_000 == 0:
            log.info(f"  Processed {len(candidate_ids):,} candidates ({time.time()-t0:.0f}s)")

    log.info(f"Extracted features for {len(candidate_ids):,} candidates in {time.time()-t0:.1f}s")

    # ---- Save candidate IDs ----
    ids_arr = np.array(candidate_ids, dtype=object)
    np.save(ARTIFACTS / "candidate_ids.npy", ids_arr)

    # ---- Build BM25 index ----
    log.info("Building BM25 index...")
    t0 = time.time()
    tokenized = [tokenize(t) for t in evidence_texts]
    bm25 = BM25Okapi(tokenized)
    with open(ARTIFACTS / "bm25.pkl", "wb") as f:
        pickle.dump(bm25, f)
    log.info(f"BM25 built in {time.time()-t0:.1f}s")

    # ---- Save feature matrix (before embedding — survives --no-embed) ----
    log.info("Saving feature matrix...")
    t0 = time.time()
    flat_rows = []
    for f in feature_rows:
        row = {}
        for k, v in f.items():
            if isinstance(v, (dict, list)):
                row[k] = json.dumps(v)
            else:
                row[k] = v
        flat_rows.append(row)
    df_feat = pd.DataFrame(flat_rows)
    df_feat.to_parquet(ARTIFACTS / "features.parquet", index=False)
    log.info(f"Feature matrix saved: {df_feat.shape} in {time.time()-t0:.1f}s")

    if args.no_embed:
        log.info("--no-embed set: skipping dense embeddings and FAISS. Done.")
        log.info("Artifacts written to: " + str(ARTIFACTS))
        return

    # ---- Build dense embeddings (batched GPU) ----
    log.info(f"Encoding {len(evidence_texts):,} candidates on {args.device}...")
    t0 = time.time()
    embeddings = model.encode(
        evidence_texts,
        batch_size=args.batch,
        normalize_embeddings=normalize,
        show_progress_bar=True,
        device=args.device,
    )
    embeddings = np.array(embeddings, dtype=np.float32)
    np.save(ARTIFACTS / "embeddings.npy", embeddings)
    log.info(f"Embeddings: {embeddings.shape} in {time.time()-t0:.1f}s")

    # ---- Build FAISS index ----
    log.info("Building FAISS IndexFlatIP...")
    t0 = time.time()
    import faiss
    dim = embeddings.shape[1]
    index = faiss.IndexFlatIP(dim)
    index.add(embeddings)
    faiss.write_index(index, str(ARTIFACTS / "faiss.index"))
    log.info(f"FAISS index built ({index.ntotal} vectors) in {time.time()-t0:.1f}s")

    # ---- Compute per-candidate cluster embed scores ----
    log.info("Computing per-candidate cluster scores...")
    t0 = time.time()
    embed_score_rows = []
    for i, cid in enumerate(candidate_ids):
        cand_emb = embeddings[i]  # already normalised
        row = {"candidate_id": cid}
        for cluster_name, indices in rubric_meta.items():
            cl_emb = rubric_emb[indices]
            sims = cl_emb @ cand_emb
            sims = (sims + 1.0) / 2.0
            row[cluster_name] = float(sims.mean())
        embed_score_rows.append(row)
    df_es = pd.DataFrame(embed_score_rows)
    df_es.to_parquet(ARTIFACTS / "embed_scores.parquet", index=False)
    log.info(f"Embed scores computed in {time.time()-t0:.1f}s")

    log.info("Precompute complete. Artifacts written to: " + str(ARTIFACTS))


if __name__ == "__main__":
    main()
