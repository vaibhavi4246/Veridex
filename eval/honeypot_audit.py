"""
Self-audit: count how many of our top-100 are honeypots (honeypot rate must = 0).

Usage:
  python eval/honeypot_audit.py --submission submission.csv --candidates candidates.jsonl
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd

from src.auditor import audit, SEVERITY_PENALTY
from src.features import extract_features
from src.parsing import iter_candidates
from src.util import load_rubric


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--submission", required=True)
    parser.add_argument("--candidates", required=True)
    args = parser.parse_args()

    rubric = load_rubric()
    df = pd.read_csv(args.submission)
    top_ids = set(df["candidate_id"].astype(str))

    print(f"Auditing {len(top_ids)} candidates from submission...")
    honeypots = []
    l2_flags = []

    for c in iter_candidates(Path(args.candidates)):
        cid = c["candidate_id"]
        if cid not in top_ids:
            continue
        f = extract_features(c, rubric)
        level, reasons = audit(f)
        if level == 3:
            rank = int(df.loc[df["candidate_id"] == cid, "rank"].iloc[0]) if cid in df["candidate_id"].values else -1
            honeypots.append((cid, rank, reasons))
        elif level == 2:
            l2_flags.append((cid, reasons))

    honeypot_rate = len(honeypots) / len(top_ids)
    print(f"\n=== Honeypot Audit Results ===")
    print(f"Top-100 size: {len(top_ids)}")
    print(f"L3 honeypots in top-100: {len(honeypots)} ({honeypot_rate:.1%})")
    print(f"L2 flags in top-100: {len(l2_flags)}")
    print(f"Status: {'PASS' if len(honeypots) == 0 else 'FAIL — honeypots in submission!'}")

    if honeypots:
        print("\nHoneypots found:")
        for cid, rank, reasons in sorted(honeypots, key=lambda x: x[1]):
            print(f"  rank={rank} {cid}: {'; '.join(reasons)}")

    if honeypot_rate > 0.10:
        print(f"\n!!! DISQUALIFICATION RISK: honeypot rate {honeypot_rate:.1%} > 10% !!!")
        sys.exit(1)

    return len(honeypots)


if __name__ == "__main__":
    main()
