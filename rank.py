"""
REPRODUCIBLE RANK STEP — CPU-only, ≤5 min, no network, no GPU.

Usage:
  python rank.py --candidates ./candidates.jsonl --out ./submission.csv

Constraints: CPU-only, ≤16 GB RAM, ≤5 GB disk, no external API calls.
Requires precomputed artifacts in ./artifacts/ (produced by precompute.py).
"""
from __future__ import annotations

import argparse
import logging
import sys
import time
from pathlib import Path

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)

WALL_CLOCK_BUDGET_S = 280  # warn at 280s, hard enforce nothing (validator checks output)


def main():
    parser = argparse.ArgumentParser(description="Veridex candidate ranker — CPU reproduce path")
    parser.add_argument("--candidates", required=True, help="Path to candidates.jsonl(.gz)")
    parser.add_argument("--out", default="submission.csv", help="Output CSV path")
    parser.add_argument("--top-n", type=int, default=100, help="Number of candidates to rank")
    args = parser.parse_args()

    t_start = time.time()

    candidates_path = Path(args.candidates)
    output_path = Path(args.out)

    if not candidates_path.exists():
        log.error(f"Candidates file not found: {candidates_path}")
        sys.exit(1)

    log.info(f"Veridex — CPU rank step")
    log.info(f"Candidates: {candidates_path}")
    log.info(f"Output: {output_path}")
    log.info(f"Top-N: {args.top_n}")

    from src.pipeline import run_pipeline

    results = run_pipeline(
        candidates_path=candidates_path,
        output_path=output_path,
        top_n=args.top_n,
    )

    elapsed = time.time() - t_start
    log.info(f"Total wall-clock time: {elapsed:.1f}s")

    if elapsed > WALL_CLOCK_BUDGET_S:
        log.warning(f"Wall-clock {elapsed:.0f}s > budget hint {WALL_CLOCK_BUDGET_S}s — check compute constraints.")
    else:
        log.info(f"Within 5-minute budget. OK")

    log.info(f"Top candidate: {results[0].candidate_id if results else 'none'} "
             f"(score={results[0].final_score:.4f})" if results else "")
    log.info(f"Written: {output_path}")


if __name__ == "__main__":
    main()
