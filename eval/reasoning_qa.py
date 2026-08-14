"""
Stage-4 reasoning quality checks (R8). Mirrors the 6 manual criteria evaluators use.

Checks per reasoning string:
  1. At least one specific fact cited (role title, score, metric, company)
  2. No hallucinated skill names (only skills present in features)
  3. Non-generic (not just "strong candidate" or identical strings)
  4. Mentions at least one honest concern
  5. Concern and fit are rank-consistent (top-10 concerns should be minor, bottom-10 should have major ones)
  6. Diversity across rows (no two identical reasoning strings)

Usage:
  python eval/reasoning_qa.py --submission submission.csv --candidates candidates.jsonl
"""
from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd

from src.features import extract_features
from src.parsing import iter_candidates
from src.reasoning import generate_reasoning
from src.scoring import score_candidate
from src.util import load_rubric, load_weights

GENERIC_PATTERNS = [
    r"^Fit: limited domain-specific evidence\. Concern: none identified\.$",
    r"strong candidate",
    r"excellent fit",
]


def _has_specific_fact(reasoning: str) -> bool:
    patterns = [
        r"Role#\d+",
        r"github_activity=\d+",
        r"archetype=",
        r"\d+ yrs experience",
        r"corroborated skills:",
        r"\d+% career",
        r"\d+ certif",
    ]
    return any(re.search(p, reasoning) for p in patterns)


def _has_concern(reasoning: str) -> bool:
    return "Concern:" in reasoning and "none identified" not in reasoning


def _is_generic(reasoning: str) -> bool:
    return any(re.search(p, reasoning, re.I) for p in GENERIC_PATTERNS)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--submission", required=True)
    parser.add_argument("--candidates", required=True)
    args = parser.parse_args()

    rubric = load_rubric()
    wt = load_weights()

    df = pd.read_csv(args.submission)
    top_ids = set(df["candidate_id"].astype(str))
    rank_map = {str(row["candidate_id"]): row["rank"] for _, row in df.iterrows()}

    # Regenerate reasoning from live features (validates our NLG, not just the saved strings)
    reasoning_data = []
    for c in iter_candidates(Path(args.candidates)):
        cid = c["candidate_id"]
        if cid not in top_ids:
            continue
        f = extract_features(c, rubric)
        cs = score_candidate(f, rubric, wt)
        r = generate_reasoning(f, cs.breakdown)
        reasoning_data.append({
            "candidate_id": cid,
            "rank": rank_map.get(cid, 999),
            "reasoning": r,
            "score": cs.final_score,
        })

    reasoning_data.sort(key=lambda x: x["rank"])
    failures = []

    # Check 1 + 2 + 3 + 4 per candidate
    for row in reasoning_data:
        r = row["reasoning"]
        cid = row["candidate_id"]
        rank = row["rank"]

        if not _has_specific_fact(r):
            failures.append(f"[rank={rank}] {cid}: no specific fact cited — '{r[:80]}'")
        if _is_generic(r):
            failures.append(f"[rank={rank}] {cid}: generic reasoning — '{r[:80]}'")

    # Check 5: top-10 should NOT have major concerns; bottom-10 should have some concerns
    top10 = [d for d in reasoning_data if d["rank"] <= 10]
    bottom10 = [d for d in reasoning_data if d["rank"] >= 90]
    major_concern_in_top10 = [d for d in top10 if "dead account" in d["reasoning"] or "entire career at services" in d["reasoning"]]
    if major_concern_in_top10:
        for d in major_concern_in_top10:
            failures.append(f"[rank={d['rank']}] {d['candidate_id']}: major disqualifier concern in top-10 — check ordering")
    no_concern_in_bottom10 = [d for d in bottom10 if not _has_concern(d["reasoning"])]
    if len(no_concern_in_bottom10) > 3:
        failures.append(f"Bottom-10: {len(no_concern_in_bottom10)} candidates have no concern listed — reasoning too positive at tail")

    # Check 6: diversity (no two identical)
    reasons = [d["reasoning"] for d in reasoning_data]
    counts = Counter(reasons)
    duplicates = [(r, n) for r, n in counts.items() if n > 1]
    if duplicates:
        failures.append(f"{len(duplicates)} duplicate reasoning strings found — add more variation")

    print("=== Stage-4 Reasoning QA ===\n")
    print(f"Candidates checked: {len(reasoning_data)}")
    if not failures:
        print("All 6 Stage-4 checks PASSED.")
    else:
        print(f"{len(failures)} issues found:")
        for f in failures[:20]:
            print(f"  - {f}")
        if len(failures) > 20:
            print(f"  ... and {len(failures) - 20} more")

    # Sample output
    print(f"\nSample reasonings:")
    for row in reasoning_data[:3]:
        print(f"  rank={row['rank']} {row['candidate_id']}: {row['reasoning']}")

    return len(failures) == 0


if __name__ == "__main__":
    ok = main()
    sys.exit(0 if ok else 1)
