"""
Synthetic trap unit tests (R9 baseline ladder component). Two key traps from the spec:

1. KEYWORD STUFFER: off-title candidate (HR Manager) claiming many AI skills with
   0 duration, no endorsements, not in descriptions. Must sink to near the bottom.

2. PLAIN-LANGUAGE TIER-5: genuinely strong candidate who describes production
   retrieval work in plain English ("I built a search engine") without using
   buzzwords (no "RAG", no "Pinecone", no "FAISS"). Must surface near the top.

Usage:
  python eval/trap_tests.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.features import extract_features
from src.scoring import score_candidate
from src.util import load_rubric, load_weights


def _base_candidate(cid: str) -> dict:
    return {
        "candidate_id": cid,
        "profile": {
            "headline": "",
            "summary": "",
            "current_title": "",
            "current_company": "",
            "current_industry": "",
            "years_of_experience": 7,
            "location": "Bengaluru",
            "country": "india",
        },
        "career_history": [],
        "education": [{"tier": "tier_2", "start_year": 2012, "end_year": 2016}],
        "skills": [],
        "certifications": [],
        "languages": [],
        "redrob_signals": {
            "open_to_work_flag": True,
            "recruiter_response_rate": 0.8,
            "interview_completion_rate": 0.8,
            "last_active_date": "2026-06-01",
            "github_activity_score": 50,
            "profile_completeness_score": 0.7,
            "notice_period_days": 30,
            "willing_to_relocate": True,
            "saved_by_recruiters_30d": 5,
            "skill_assessment_scores": {},
        },
    }


def make_keyword_stuffer() -> dict:
    """HR Manager with 9 AI buzzword skills, all 0 duration, not in any description."""
    c = _base_candidate("TRAP_STUFFER_001")
    c["profile"]["current_title"] = "HR Manager"
    c["profile"]["headline"] = "HR professional with AI expertise"
    c["career_history"] = [
        {
            "title": "HR Manager",
            "company": "Wipro",
            "industry": "it services",
            "duration_months": 36,
            "start_date": "2021-01-01",
            "end_date": "2024-01-01",
            "is_current": False,
            "description": "Managed recruitment and onboarding processes for IT teams.",
        },
        {
            "title": "HR Associate",
            "company": "Infosys",
            "industry": "it services",
            "duration_months": 24,
            "start_date": "2019-01-01",
            "end_date": "2021-01-01",
            "is_current": False,
            "description": "Handled employee performance reviews and HR reporting.",
        },
    ]
    c["skills"] = [
        {"name": "RAG", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "LangChain", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "Pinecone", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "FAISS", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "GPT-4", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "Vector Search", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "Transformers", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "PyTorch", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
        {"name": "Hugging Face", "proficiency": "expert", "duration_months": 0, "endorsements": 0},
    ]
    return c


def make_plain_language_tier5() -> dict:
    """Strong ML engineer; describes real retrieval work in plain English, no buzzwords."""
    c = _base_candidate("TRAP_TIER5_001")
    c["profile"]["current_title"] = "Senior Software Engineer"
    c["profile"]["headline"] = "Building search and recommendation systems"
    c["profile"]["summary"] = (
        "I build systems that find relevant things for people. "
        "I have spent the last 6 years working on search engines, "
        "ranking algorithms, and recommendation systems at product companies."
    )
    c["profile"]["years_of_experience"] = 7
    c["career_history"] = [
        {
            "title": "Senior Software Engineer",
            "company": "Meesho",
            "industry": "e-commerce",
            "duration_months": 36,
            "start_date": "2021-01-01",
            "end_date": "2024-01-01",
            "is_current": True,
            "description": (
                "Led and built the product search engine from scratch, owning the system end-to-end. "
                "I wrote algorithms that rank products based on how relevant they are to user queries. "
                "The system handles 10 million queries per day. "
                "I created a way to measure how good our ranking is using precision and recall metrics. "
                "I also built a recommendation system that suggests products based on browsing history, "
                "improving click-through rate by 23%."
            ),
        },
        {
            "title": "Software Engineer",
            "company": "InMobi",
            "industry": "adtech",
            "duration_months": 30,
            "start_date": "2018-07-01",
            "end_date": "2021-01-01",
            "is_current": False,
            "description": (
                "Worked on ad targeting — figuring out which ads to show which users. "
                "Built models that learn from user click behavior to make better predictions. "
                "Deployed these models to serve ads in real time."
            ),
        },
    ]
    c["skills"] = [
        {"name": "Python", "proficiency": "expert", "duration_months": 84, "endorsements": 25},
        {"name": "Search", "proficiency": "expert", "duration_months": 36, "endorsements": 18},
        {"name": "Ranking", "proficiency": "advanced", "duration_months": 36, "endorsements": 12},
        {"name": "Recommendation systems", "proficiency": "advanced", "duration_months": 30, "endorsements": 10},
        {"name": "Machine Learning", "proficiency": "advanced", "duration_months": 60, "endorsements": 20},
    ]
    c["redrob_signals"]["github_activity_score"] = 75
    return c


def run_tests():
    rubric = load_rubric()
    wt = load_weights()

    stuffer = make_keyword_stuffer()
    tier5 = make_plain_language_tier5()

    f_stuffer = extract_features(stuffer, rubric)
    f_tier5 = extract_features(tier5, rubric)

    cs_stuffer = score_candidate(f_stuffer, rubric, wt)
    cs_tier5 = score_candidate(f_tier5, rubric, wt)

    print("=== Trap Tests ===\n")
    print(f"Keyword Stuffer:       score={cs_stuffer.final_score:.4f}  tier={cs_stuffer.tier}")
    print(f"Plain-language Tier-5: score={cs_tier5.final_score:.4f}  tier={cs_tier5.tier}")

    passed = True

    if cs_stuffer.final_score > 0.30:
        print(f"\nFAIL: Keyword stuffer scored too high ({cs_stuffer.final_score:.4f} > 0.30)")
        passed = False
    else:
        print(f"\nPASS: Keyword stuffer correctly penalized ({cs_stuffer.final_score:.4f})")

    # 0.48 floor accounts for availability modifier [0.80, 1.05] — even a perfect fit
    # gets multiplied down to base_fit * 0.80 at minimum. A real Tier-5 should still
    # exceed the 0.48 threshold comfortably (tier 3+ = 0.42+).
    if cs_tier5.final_score < 0.48:
        print(f"FAIL: Plain-language Tier-5 scored too low ({cs_tier5.final_score:.4f} < 0.48)")
        passed = False
    else:
        print(f"PASS: Plain-language Tier-5 correctly surfaced ({cs_tier5.final_score:.4f})")

    if cs_stuffer.final_score >= cs_tier5.final_score:
        print("FAIL: Stuffer ranks equal or above Tier-5 — ordering wrong!")
        passed = False
    else:
        print(f"PASS: Tier-5 ({cs_tier5.final_score:.4f}) > Stuffer ({cs_stuffer.final_score:.4f})")

    print(f"\n=== {'ALL PASSED' if passed else 'FAILURES DETECTED — FIX BEFORE SUBMITTING'} ===")

    # Score breakdown for debugging
    print("\n--- Stuffer breakdown ---")
    for k, v in cs_stuffer.breakdown.items():
        if not isinstance(v, list):
            print(f"  {k}: {v}")
    print("\n--- Tier-5 breakdown ---")
    for k, v in cs_tier5.breakdown.items():
        if not isinstance(v, list):
            print(f"  {k}: {v}")

    return passed


if __name__ == "__main__":
    ok = run_tests()
    sys.exit(0 if ok else 1)
