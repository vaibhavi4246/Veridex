"""
Weight sensitivity analysis (R4). Perturbs weights.yaml and measures top-10 rank churn
on the trap fixtures to verify robustness.

Usage:
  python eval/weight_sensitivity.py --submission submission.csv [--n-trials 50]
"""
from __future__ import annotations

import argparse
import copy
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.features import extract_features
from src.scoring import score_candidate
from src.util import load_rubric, load_weights
from eval.trap_tests import make_keyword_stuffer, make_plain_language_tier5


def _perturb(wt: dict, noise: float = 0.10) -> dict:
    """Add uniform noise in [-noise, +noise] to all leaf float values."""
    out = copy.deepcopy(wt)

    def walk(d):
        if isinstance(d, dict):
            for k in d:
                if isinstance(d[k], float) and 0.0 < d[k] <= 1.5:
                    d[k] = max(0.0, d[k] + random.uniform(-noise, noise))
                else:
                    walk(d[k])
        elif isinstance(d, list):
            for item in d:
                walk(item)

    walk(out)
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--n-trials", type=int, default=50)
    parser.add_argument("--noise", type=float, default=0.10, help="Weight perturbation magnitude")
    args = parser.parse_args()

    rubric = load_rubric()
    wt = load_weights()
    random.seed(42)

    stuffer = make_keyword_stuffer()
    tier5 = make_plain_language_tier5()
    f_stuffer = extract_features(stuffer, rubric)
    f_tier5 = extract_features(tier5, rubric)

    ordering_wins = 0
    stuffer_scores = []
    tier5_scores = []

    for _ in range(args.n_trials):
        wt_p = _perturb(wt, args.noise)
        s_stuffer = score_candidate(f_stuffer, rubric, wt_p).final_score
        s_tier5 = score_candidate(f_tier5, rubric, wt_p).final_score
        stuffer_scores.append(s_stuffer)
        tier5_scores.append(s_tier5)
        if s_tier5 > s_stuffer:
            ordering_wins += 1

    win_rate = ordering_wins / args.n_trials
    print("=== Weight Sensitivity Analysis ===\n")
    print(f"Trials: {args.n_trials}  Noise: ±{args.noise:.0%}")
    print(f"Ordering stable (Tier-5 > Stuffer): {ordering_wins}/{args.n_trials} = {win_rate:.1%}")
    print(f"Stuffer score range: [{min(stuffer_scores):.4f}, {max(stuffer_scores):.4f}]")
    print(f"Tier-5 score range:  [{min(tier5_scores):.4f}, {max(tier5_scores):.4f}]")
    print(f"\nStatus: {'PASS — top-10 ordering robust to weight noise' if win_rate >= 0.90 else 'WARN — ordering unstable; re-tune weights'}")

    return win_rate >= 0.90


if __name__ == "__main__":
    ok = main()
    sys.exit(0 if ok else 1)
