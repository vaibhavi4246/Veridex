"""
Timing test: measures CPU-only feature extraction + scoring throughput
on a sample of candidates to project full 100K runtime.

Usage:
  python eval/timing_test.py --candidates path/to/candidates.jsonl --n 5000
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.features import extract_features
from src.scoring import score_candidate
from src.parsing import iter_candidates
from src.util import load_rubric, load_weights


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidates", required=True)
    parser.add_argument("--n", type=int, default=5000)
    args = parser.parse_args()

    rubric = load_rubric()
    wt = load_weights()

    print(f"Timing feature extraction + scoring on {args.n} candidates...")
    t0 = time.time()
    scores = []
    for i, c in enumerate(iter_candidates(Path(args.candidates))):
        f = extract_features(c, rubric)
        cs = score_candidate(f, rubric, wt)
        scores.append(cs.final_score)
        if i + 1 >= args.n:
            break

    elapsed = time.time() - t0
    per_cand = elapsed / args.n
    projected_100k = per_cand * 100_000

    print(f"\nProcessed {args.n} candidates in {elapsed:.1f}s")
    print(f"  Throughput: {args.n/elapsed:.0f} cand/sec ({per_cand*1000:.1f} ms/cand)")
    print(f"  Projected 100K time: {projected_100k:.0f}s ({projected_100k/60:.1f} min)")
    print(f"\n  Score distribution: min={min(scores):.4f} max={max(scores):.4f} mean={sum(scores)/len(scores):.4f}")
    tier_counts = {}
    for s in scores:
        t = 5 if s >= 0.78 else 4 if s >= 0.60 else 3 if s >= 0.42 else 2 if s >= 0.25 else 1 if s >= 0.10 else 0
        tier_counts[t] = tier_counts.get(t, 0) + 1
    print(f"  Tiers: {dict(sorted(tier_counts.items()))}")

    if projected_100k <= 300:
        print(f"\n  STATUS: Within 5-min CPU budget (projected {projected_100k:.0f}s < 300s)")
    else:
        print(f"\n  WARNING: Projected {projected_100k:.0f}s exceeds 5-min budget — precompute required")


if __name__ == "__main__":
    main()
