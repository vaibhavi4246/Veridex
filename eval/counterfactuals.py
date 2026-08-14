"""
Counterfactual / minimal-pair tests (R16). Each test mutates EXACTLY ONE attribute
and asserts the ranking moves the right way. Faster to catch scoring bugs than ablations.

Pairs tested:
  1. +retrieval evidence vs -retrieval evidence → A > B
  2. product company vs consulting company → A > B
  3. production ranking system vs academic ranking paper → A > B
  4. corroborated skill (dur+endorse) vs bare keyword → A > B
  5. active+responsive vs dead account → A modestly > B (R2 bounded, not huge gap)
  6. India tier-1 vs outside India no-relocate → A > B

Usage:
  python eval/counterfactuals.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import copy
from src.features import extract_features
from src.scoring import score_candidate
from src.util import load_rubric, load_weights


def _base() -> dict:
    return {
        "candidate_id": "CF_BASE",
        "profile": {
            "headline": "Senior ML Engineer",
            "summary": "Building machine learning systems for 7 years at product companies.",
            "current_title": "Senior ML Engineer",
            "current_company": "Startup",
            "current_industry": "software",
            "years_of_experience": 7,
            "location": "Bengaluru",
            "country": "india",
        },
        "career_history": [
            {
                "title": "Senior ML Engineer",
                "company": "Groww",
                "industry": "fintech",
                "duration_months": 36,
                "start_date": "2021-01-01",
                "end_date": "2024-01-01",
                "is_current": True,
                "description": "Built ML systems serving millions of users.",
            },
        ],
        "education": [{"tier": "tier_2", "start_year": 2012, "end_year": 2016}],
        "skills": [
            {"name": "Python", "proficiency": "expert", "duration_months": 84, "endorsements": 20},
            {"name": "Machine Learning", "proficiency": "expert", "duration_months": 60, "endorsements": 15},
        ],
        "certifications": [],
        "languages": [],
        "redrob_signals": {
            "open_to_work_flag": True,
            "recruiter_response_rate": 0.8,
            "interview_completion_rate": 0.8,
            "last_active_date": "2026-06-01",
            "github_activity_score": 60,
            "profile_completeness_score": 0.75,
            "notice_period_days": 30,
            "willing_to_relocate": True,
            "saved_by_recruiters_30d": 5,
            "skill_assessment_scores": {},
        },
    }


def _score(c: dict, rubric, wt) -> float:
    f = extract_features(c, rubric)
    return score_candidate(f, rubric, wt).final_score


def _mut(base: dict, path: list, value) -> dict:
    c = copy.deepcopy(base)
    obj = c
    for key in path[:-1]:
        if isinstance(key, int):
            obj = obj[key]
        else:
            obj = obj[key]
    if isinstance(path[-1], int):
        obj[path[-1]] = value
    else:
        obj[path[-1]] = value
    return c


Results = list[tuple[str, bool, str]]


def run_tests() -> Results:
    rubric = load_rubric()
    wt = load_weights()
    results: Results = []

    def check(name: str, a: dict, b: dict, min_gap: float = 0.01, max_gap: float = 1.0):
        sa = _score(a, rubric, wt)
        sb = _score(b, rubric, wt)
        passed = sa > sb and (sa - sb) >= min_gap and (sa - sb) <= max_gap
        msg = f"A={sa:.4f} B={sb:.4f} gap={sa-sb:+.4f}"
        results.append((name, passed, msg))

    base = _base()

    # 1. +retrieval evidence vs -retrieval evidence
    a = copy.deepcopy(base)
    a["career_history"][0]["description"] = (
        "Built a semantic search and ranking system for product retrieval. "
        "Used dense embeddings and BM25 hybrid retrieval, deployed to production."
    )
    b = copy.deepcopy(base)
    b["career_history"][0]["description"] = "Built ML systems for data pipelines and ETL."
    check("retrieval_evidence_vs_no_retrieval", a, b)

    # 2. product company vs consulting company
    a = copy.deepcopy(base)
    a["career_history"][0]["industry"] = "e-commerce"
    a["career_history"][0]["description"] = (
        "Shipped recommendation engine at a product company serving users directly."
    )
    b = copy.deepcopy(base)
    b["career_history"][0]["industry"] = "it services"
    b["career_history"][0]["company"] = "Wipro"
    b["career_history"][0]["description"] = (
        "Delivered ML consulting engagements for enterprise clients."
    )
    check("product_company_vs_consulting", a, b)

    # 3. production ranking system vs academic ranking paper
    a = copy.deepcopy(base)
    a["career_history"][0]["description"] = (
        "Deployed a learning-to-rank model for product search used by 5M daily users. "
        "Measured quality with NDCG and A/B tested improvements."
    )
    b = copy.deepcopy(base)
    b["career_history"][0]["description"] = (
        "Published a paper on novel ranking approaches for information retrieval. "
        "Thesis on NDCG optimization in academic search benchmarks."
    )
    check("production_ranking_vs_academic_paper", a, b)

    # 4. corroborated skill vs bare keyword
    a = copy.deepcopy(base)
    a["skills"].append({
        "name": "retrieval", "proficiency": "expert",
        "duration_months": 36, "endorsements": 15,
    })
    a["career_history"][0]["description"] = (
        "Built retrieval systems for 3 years. Used retrieval and ranking extensively."
    )
    b = copy.deepcopy(base)
    b["skills"].append({
        "name": "retrieval", "proficiency": "expert",
        "duration_months": 0, "endorsements": 0,
    })
    # description doesn't mention retrieval
    check("corroborated_skill_vs_bare_keyword", a, b)

    # 5. active vs dead account (gap should be small per R2 — max 0.25 gap)
    a = copy.deepcopy(base)
    a["redrob_signals"]["open_to_work_flag"] = True
    a["redrob_signals"]["recruiter_response_rate"] = 0.9
    a["redrob_signals"]["last_active_date"] = "2026-06-10"
    b = copy.deepcopy(base)
    b["redrob_signals"]["open_to_work_flag"] = False
    b["redrob_signals"]["recruiter_response_rate"] = 0.02
    b["redrob_signals"]["last_active_date"] = "2025-06-01"  # >365d ago
    check("active_vs_dead_account", a, b, min_gap=0.005, max_gap=0.30)

    # 6. India tier-1 vs outside India no relocate
    a = copy.deepcopy(base)
    a["profile"]["location"] = "Bengaluru"
    a["profile"]["country"] = "india"
    a["redrob_signals"]["willing_to_relocate"] = False
    b = copy.deepcopy(base)
    b["profile"]["location"] = "San Francisco"
    b["profile"]["country"] = "usa"
    b["redrob_signals"]["willing_to_relocate"] = False
    check("india_tier1_vs_outside_no_relocate", a, b)

    return results


def main():
    results = run_tests()
    all_passed = True
    print("=== Counterfactual Tests ===\n")
    for name, passed, msg in results:
        status = "PASS" if passed else "FAIL"
        print(f"  [{status}] {name}: {msg}")
        if not passed:
            all_passed = False
    print(f"\n=== {'ALL PASSED' if all_passed else 'FAILURES — fix before submitting'} ===")
    return all_passed


if __name__ == "__main__":
    ok = main()
    sys.exit(0 if ok else 1)
