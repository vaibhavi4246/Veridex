# Veridex: Complete Project Summary

> **Challenge:** Redrob Data & AI Challenge. Rank 100,000 candidates for a Senior AI Engineer (founding team) role and submit the top 100.
> **Result:** 34s CPU · 8/8 evals passing · 0 honeypots in the top 100 · 3,492 traps caught.

This document mirrors the in-app documentation (`web/src/Docs.jsx`) so a reviewer can read everything in one place. Every claim is grounded in the actual repo: `src/features.py`, `config/rubric.yaml`, `config/weights.yaml`, `src/scoring.py`, `src/auditor.py`, `src/archetype.py`, `src/disqualifiers.py`, `src/reasoning.py`, `eval/*`, `rank.py`.

## Contents

- [Overview](#overview)
- [Architecture and Pipeline](#architecture-and-pipeline)
- [Data Flow](#data-flow)
- [Data and Inputs](#data-and-inputs)
- [Backend Schema](#backend-schema)
- [Function Reference](#function-reference)
- [File by File](#file-by-file)
- [Deterministic Features](#deterministic-features)
- [JD Decomposition](#jd-decomposition)
- [Scoring Model](#scoring-model)
- [Adversarial Defenses](#adversarial-defenses)
- [Evaluation](#evaluation)
- [Design Decisions](#design-decisions)
- [Reproduce and Run](#reproduce-and-run)

---

## Overview

### The problem

Recruiters read hundreds of profiles and still miss the right person. Not because the talent is absent, but because keyword filters cannot see what actually matters. A keyword match cannot separate a **Staff ML Engineer who shipped a production recommender** from an **HR Manager who listed nine AI skills at "expert" with zero months of use**.

This dataset is adversarial on purpose. The pool is 100,000 candidates; roughly 75% are India based, about twelve non technical job titles (Business Analyst, HR Manager, Content Writer, and similar) appear about 5,700 times each as keyword stuffers, around 80 profiles are physically impossible honeypots, and the organizer's own `sample_submission.csv` ranks an HR Manager at #1 as a trap. The task: rank everyone against one role, **Senior AI Engineer for a founding team**, the way a great recruiter would.

### The thesis

Veridex is an **evidence grounded, fully deterministic** ranker. Every score is computed from observable signals in a candidate's record, never from how many keywords they sprayed across a profile. There is **no LLM in the loop at rank time**, so the same input always produces the same output and every score is explainable line by line.

- **Two layers.** A JD agnostic quality score (60%) blended with a role specific alignment score (40%), so we never overfit to the exact wording of the job description.
- **Trust weighted skills.** Every skill claim is discounted by corroboration (endorsements, duration, assessment, description mention), so stuffing collapses to near zero.
- **Graded honeypot auditor.** Only physically impossible profiles are hard zeroed; real candidates with messy data are protected.
- **Citation style reasoning.** Every clause cites a real field (Role#N, github score, a concern), so the explanation cannot hallucinate.

### Design principles

1. **Evidence over assertion.** A claim counts only when something corroborates it.
2. **Soft over hard.** Only one thing (an L3 honeypot) ever zeroes a score; every other negative is a bounded multiplier, so a slightly wrong rule degrades gracefully instead of deleting a good candidate.
3. **Deterministic and reproducible.** Frozen weights, no randomness, no network at rank time.
4. **Justified by ablation.** Every component must beat its baseline rung or it is cut (this is how the cross encoder was removed).
5. **Explainable by construction.** Reasoning is assembled from record fields, not generated prose.

### Headline results

- **34 s** CPU wall clock to rank 100K candidates, 8.8x inside the 5 minute budget.
- **3,492** honeypots caught pool wide, **0** reaching the top 100.
- **8 / 8** evaluation checks passing.

---

## Architecture and Pipeline

The system is split into an **offline precompute** stage (heavy work allowed, GPU and network OK) and a **reproducible rank** stage (CPU only, under 5 minutes, no network, no LLM).

- **Stage 1, `precompute.py`:** parses raw career text, extracts the full deterministic feature matrix, embeds every candidate with BGE, builds FAISS and BM25 retrieval indices, and embeds the JD rubric. Writes everything to `artifacts/`.
- **Stage 2, `rank.py`:** loads the artifacts, scores every candidate with the two layer model, re scores the elite pool, applies MMR diversity, generates citation reasoning, and writes `submission.csv`.

All weights are frozen and committed, so the rank step is a pure function of (candidates x artifacts x config) and reproduces the submission exactly.

### Precomputed artifacts

| Artifact | Schema |
|---|---|
| `features.parquet` | The full deterministic feature matrix (about 56 fields) for all 100,000 candidates. |
| `embeddings.npy` | (N, 768) float32 BGE embeddings, L2 normalised. |
| `faiss.index` | FAISS IndexFlatIP (inner product = cosine on normalised vectors). |
| `candidate_ids.npy` | Ordered candidate_id list aligned to the embedding rows. |
| `bm25.pkl` | rank_bm25 BM25Okapi sparse index (about 217 MB, tracked via Git LFS). |
| `embed_scores.parquet` | Per candidate semantic score against each of the 3 JD intent clusters. |
| `rubric_embeddings.npy` / `rubric_meta.json` | Per statement JD intent embeddings and the cluster to statement map. |
| `score_breakdown.parquet` | Every sub score persisted for audit and the demo. |

> **Git LFS:** the large artifacts (notably `bm25.pkl`) are tracked with Git LFS. After cloning, run `git lfs install` then `git lfs pull`, or regenerate everything with `precompute.py`.

### Why split it this way

The expensive, non reproducible work (embedding 100K descriptions, building the ANN index) happens once, offline, where a GPU is fine. The judged step is then small, fast, and deterministic, which is exactly what the CPU only, under 5 minute, no network constraint rewards.

---

## Data Flow

### End-to-end pipeline

```
candidates.jsonl  (100,000 records, one JSON per line)
        |
        v
precompute.py  (offline, GPU ok)
   extract features, BGE embeddings, FAISS + BM25, rubric embeddings
        |
        v
artifacts/  (features.parquet, embeddings.npy, faiss.index, bm25.pkl, ...)
        |
        v
rank.py -> pipeline.run_pipeline  (CPU, <=5 min)
   score all -> elite re-score -> MMR -> reasoning
        |
        v
submission.csv  (top 100: candidate_id, rank, score, reasoning)
```

### Per-candidate scoring (inside score_candidate)

```
features
  | 1. audit()                      -> if L3 honeypot: final = 0.00 (exit)
  | 2. archetypes + disqualifiers + trajectory
  | 3. base_fit = 0.60*universal + 0.40*jd
  | 4. subtract negative_fit        (<=0.25, cancelled by retrieval evidence)
  | 5. * confidence * availability  ([0.90,1.00] * [0.80,1.05])
  | 6. * honeypot_penalty * disqualifier
  | 7. elite (top 50): 0.70*elite + 0.30*base, then MMR
  v
final_score -> tier 0..5
```

### Honeypot decision (checks most severe first, stops at first match)

```
Any L3 condition?  -> yes: score 0.00
Any L2 condition?  -> yes: x0.80
Any L1 condition?  -> yes: x0.97
otherwise L0 clean -> x1.00
```

---

## Data and Inputs

Each line of `candidates.jsonl` is one candidate (full schema in `candidate_schema.json`):

- **profile:** anonymized_name, headline, summary, location, country, years_of_experience, current_title, current_company, current_industry.
- **career_history:** 1 to 10 roles: title, company, industry, duration_months, is_current, start_date, end_date, description.
- **skills:** name, proficiency (beginner/intermediate/advanced/expert), endorsements, duration_months.
- **education:** tier (tier_1 to tier_5), start_year, end_year.
- **certifications:** list.
- **redrob_signals:** github_activity_score, open_to_work_flag, recruiter_response_rate, interview_completion_rate, saved_by_recruiters_30d, notice_period_days, willing_to_relocate, last_active_date, skill_assessment_scores, profile_completeness_score.

### Dataset reality (grounded by a full scan)

- **75.1%** of candidates are India based: location is a weak differentiator, used as a soft cap, never a hard filter.
- About **twelve decoy non technical titles** appear roughly 5,700 times each (the keyword stuffer pool).
- `IT Services` appears in about **88,000** histories, so a services only disqualifier must mean *every* role is services.
- Genuine AI/ML company experience is rare (around **597** candidates), so it is valuable and discriminating.
- About **80 planted honeypots** have physically impossible signatures. Starting work before graduating is **common** (around 8,800 candidates) and is explicitly **not** treated as impossible.

Every one of these facts shaped a specific rule, not a generic template.

---

## Backend Schema

### Input schema (candidates.jsonl)

```
CandidateRecord:
  candidate_id: str                  # "CAND_0042871"
  profile: Profile
  career_history: list[Role]         # 1 to 10
  skills: list[Skill]
  education: list[Education]          # 0 to 5
  certifications: list[Certification]
  redrob_signals: RedrobSignals

Profile: anonymized_name, headline, summary, location, country: str;
         years_of_experience: float; current_title, current_company, current_industry: str
Role:    title, company, industry: str; duration_months: int; is_current: bool;
         start_date: str ('YYYY-MM-DD'); end_date: str|null; description: str
Skill:   name: str; proficiency: 'beginner'|'intermediate'|'advanced'|'expert';
         endorsements: int; duration_months: int
Education: tier: 'tier_1'..'tier_5'; start_year: int; end_year: int
RedrobSignals: github_activity_score: float; open_to_work_flag: bool;
         recruiter_response_rate, interview_completion_rate: float (0..1);
         saved_by_recruiters_30d, notice_period_days: int; willing_to_relocate: bool;
         last_active_date: str; preferred_work_mode: str;
         profile_completeness_score: float; skill_assessment_scores: dict[str,float]
```

### Internal data models

```
# features.extract_features(record, rubric) -> dict (about 56 fields)
Features (selected): candidate_id: str; yoe: float; n_roles: int; roles: list[dict];
  product_role_frac, services_role_frac: float; services_only: bool;
  shipping_verb_count, lead_signal: int; has_tech_title: bool; tech_title_count: int;
  has_retrieval_evidence: bool; retrieval_evidence_hits: int;
  anti_hits: dict[str,int]; anti_signal_frac: float;
  avg_tenure_months: float; short_stints: int; progression_delta, max_seniority: int;
  seniority_seq: list[int]; must_matched, nice_matched: dict[str,SkillEvidence];
  coverage_sources: int (0..6); expert_zero_dur, date_dur_mismatch, future_dated,
  overlap_months: int; edu_start_min, earliest_work_year: int|None

# scoring.CandidateScore (NamedTuple)
CandidateScore: candidate_id: str; final_score: float (0..1); tier: int (0..5); breakdown: dict

# breakdown dict == one row of score_breakdown.parquet
Breakdown: universal_score; u_production_experience, u_skill_depth, u_career_progression,
  u_consistency, u_ownership, u_external_validation; jd_score; j_intent_graph, j_archetype_fit,
  j_must_have_skills, j_location_logistics; base_fit, negative_fit, confidence, availability,
  honeypot_penalty, disq_penalty, trajectory_bonus, final_score: float;
  audit_level: int (0..3); audit_reasons, disq_reasons: list[str];
  archetype: str; arch_alignment: float; tier: int; elite_score: float (top-50 only)
```

### Artifact schemas

| File | Schema |
|---|---|
| `candidate_ids.npy` | ndarray[str], shape (N,). |
| `embeddings.npy` | float32, shape (N, 768), L2 normalised. |
| `faiss.index` | FAISS IndexFlatIP. |
| `bm25.pkl` | pickled rank_bm25.BM25Okapi (~217 MB, Git LFS). |
| `features.parquet` | one row per candidate; columns are the Features schema (list/dict cols JSON-encoded). |
| `embed_scores.parquet` | candidate_id: str + production_ai, founding_engineer, product_mindset: float (0..1). |
| `rubric_embeddings.npy` | float32, shape (S, 768): one vector per JD intent statement. |
| `rubric_meta.json` | {cluster_name: [statement_index, ...]} for the 3 clusters. |
| `score_breakdown.parquet` | 28 columns equal to the Breakdown schema. |

### Output schema

```
# submission.csv
candidate_id: str      # "CAND_0077337"
rank: int              # 1 to 100, contiguous
score: float           # 6 decimal places, NON-INCREASING down the file
reasoning: str         # "Fit: <evidence>. Concern: <gaps>."
# constraints: exactly 100 rows; ties broken by candidate_id ascending

# submission_metadata.yaml
team_name, primary_contact, team_members, github_repo, sandbox_link,
reproduce_command, compute {cpu_cores, ram_gb, uses_gpu_for_inference: false,
has_network_during_ranking: false}, ai_tools_used: ["Claude"],
ai_usage_summary, methodology_summary, declarations
```

### Config schema

`config/weights.yaml` holds every scoring weight (layers 0.60/0.40, the six universal weights, the four JD weights, skill_trust, negative_fit, confidence, availability, yoe band, elite head, tier_thresholds, retrieval, rerank). `config/rubric.yaml` holds the decomposed JD (role, intent_clusters, archetypes, must/nice skill families, anti_signals, soft_disqualifiers, company-industry lists). Nothing is hard coded in source.

---

## Function Reference

```
# entrypoints
precompute.py: main()                      # build all artifacts/ from candidates.jsonl
rank.py:       main()                       # parse args, call run_pipeline, enforce budget
pipeline.run_pipeline(candidates_path: Path, output_path: Path,
                      top_n: int = 100, shortlist_k: int|None = None) -> list[CandidateScore]

# core scoring
features.extract_features(c: dict, rubric: dict) -> dict
scoring.score_candidate(f, rubric, wt, embed_scores=None, is_elite=False) -> CandidateScore
scoring._skill_trust(sk, wt) -> float
scoring._universal_score(f, wt, rubric, traj_bonus) -> tuple[float, dict]
scoring._jd_score(f, wt, rubric, embed_scores, arch_alignment) -> tuple[float, dict]
scoring._intent_graph_score(embed_scores, f, rubric, wt) -> float
scoring._availability_modifier(f, wt) -> float
scoring._confidence(f, audit_level, wt) -> float
scoring._negative_fit(f, wt) -> float
scoring._elite_rescore(univ_components, jd_components, wt) -> float
scoring._to_tier(score, wt) -> int

# defense and support
auditor.audit(f: dict) -> tuple[int, list[str]]            # (level 0..3, reasons)
auditor.SEVERITY_PENALTY = {0:1.00, 1:0.97, 2:0.80, 3:0.0}
archetype.score_archetypes(f, rubric) -> tuple[str, dict, float]   # (best, probs, alignment)
disqualifiers.apply_disqualifiers(f, rubric) -> tuple[float, list[str]]
trajectory.trajectory_bonus(f, weights) -> tuple[float, str]       # max 0.05
reasoning.generate_reasoning(f, breakdown) -> str
util: load_rubric(), load_weights(), clamp(), safe_div(), tokenize(), contains_any(), count_any()
```

---

## File by File

**Top level**

| File | Purpose |
|---|---|
| `rank.py` | Stage 2 entrypoint. Parses args, calls run_pipeline, enforces the wall-clock budget, writes submission.csv. CPU only, no network, no LLM. |
| `precompute.py` | Stage 1 entrypoint. Builds every artifact from candidates.jsonl. GPU allowed. |
| `requirements.txt` | Python dependencies. |
| `submission.csv` | The ranked top-100 output. |
| `submission_metadata.yaml` | Team, contact, reproduce command, compute profile, AI-tool disclosure, methodology, declarations. |
| `README.md` / `SUMMARY.md` | Human-facing overview, quick start, and Git LFS instructions. |

**config/**

| File | Purpose |
|---|---|
| `config/rubric.yaml` | The JD decomposed: intent clusters, archetypes, skills, anti-signals, disqualifiers, industry lists. Single source of truth. |
| `config/weights.yaml` | All frozen scoring weights, thresholds, and modifier bounds. |

**src/**

| File | Purpose |
|---|---|
| `src/features.py` | Deterministic feature extraction (record -> ~56-field feature dict). |
| `src/scoring.py` | Two-layer scorer and all modifiers; defines CandidateScore and the breakdown. |
| `src/auditor.py` | Graded L0 to L3 honeypot / consistency auditor. Only L3 zeroes. |
| `src/archetype.py` | Deterministic archetype affinity with the off-title domain gate. |
| `src/disqualifiers.py` | Soft multiplicative disqualifier caps from the rubric. |
| `src/trajectory.py` | Small, positive-only career-progression bonus. |
| `src/reasoning.py` | Citation-style reasoning assembled from real fields (no generation). |
| `src/retrieval.py` | Hybrid BM25 + dense retrieval helpers (shortlist). |
| `src/rerank.py` | Optional cross-encoder re-rank, disabled by default (pruned by the ladder). |
| `src/rubric.py` | Loads the rubric and builds / saves JD intent embeddings. |
| `src/parsing.py` | JSONL iteration and evidence-text construction. |
| `src/pipeline.py` | Orchestrates the rank step: load, score, elite re-score, MMR, reasoning, persist, write CSV. |
| `src/util.py` | Shared helpers: load_rubric/load_weights, clamp, safe_div, tokenize, contains_any, count_any. |

**eval/**

| File | Purpose |
|---|---|
| `eval/honeypot_audit.py` | Asserts no honeypot reaches the shortlist. |
| `eval/trap_tests.py` | Crafted inputs for each trap class. |
| `eval/counterfactuals.py` | Minimal-pair ordering assertions. |
| `eval/baseline_ladder.py` | A to E ablation that decides what stays. |
| `eval/weight_sensitivity.py` | Stability under +/-10% weight noise. |
| `eval/reasoning_qa.py` | Verifies every reasoning clause maps to a real field. |
| `eval/timing_test.py` | Enforces the CPU wall-clock budget. |

**server/, web/, artifacts/**

| File | Purpose |
|---|---|
| `server/main.py` | Optional FastAPI demo server (not required; the web app is static). |
| `web/` | Documentation + shortlist app. Vite + React; data baked into the bundle. |
| `artifacts/` | Precomputed indices and matrices. `bm25.pkl` is Git LFS. |

---

## Deterministic Features

Every text derived signal is computed once at precompute time, from observable data, and stored as a structured number in `features.parquet`. The rank step never re reads free text. Catalog by family (field names from `src/features.py`):

**Career shape and ownership:** `n_roles`, `product_role_frac`, `services_role_frac`, `shipping_verb_count`, `lead_signal`, `avg_tenure_months`, `short_stints`, `progression_delta`, `max_seniority`, `seniority_seq`.

**Domain evidence:** `retrieval_evidence_hits` (specific IR/ML terms), `has_retrieval_evidence` (1 strong term, or 3 soft terms plus a tech title), `has_tech_title` / `tech_title_count` (the behavioral-twin gate).

**Skill trust (per skill):** `endorse_pct`, `dur`, `assess`, `in_desc`, `must_matched` / `nice_matched`.

**Anti-signals:** `anti_hits.{computer_vision, speech, robotics, pure_academia}`, `anti_signal_frac` (cancelled by real retrieval evidence).

**Availability and validation:** `open_to_work`, `recruiter_response_rate`, `interview_completion_rate`, `github_score`, `n_certifications`, `last_active_days`, `notice_days`, `willing_to_relocate`, `best_edu_tier`, `coverage_sources`.

**Honeypot raw inputs:** `expert_zero_dur`, `earliest_work_year` vs `edu_start_min`, `date_dur_mismatch`, `future_dated`, `overlap_months`.

Anti-stuffing principle: listing a skill is cheap; having it appear in a dated role description, backed by endorsements and an assessment, is not. Features are built so the cheap version contributes almost nothing.

---

## JD Decomposition

The JD is decomposed once (offline, LLM assisted, then hand reviewed) into `config/rubric.yaml`, the single source of truth. No candidate data is ever shown to an LLM.

**Intent graph (3 weighted clusters), matched semantically with a breadth bonus up to 0.15:**

- `production_ai` (0.45): built and deployed retrieval / ranking / recommendation systems; vector DBs; NDCG / MRR; LLM integration.
- `founding_engineer` (0.30): owned a system end to end at an early startup; scrappy; multiple hats.
- `product_mindset` (0.25): shipped ML to real users at a product company, measured by metrics.

**Archetypes (deterministic affinity with an off-title domain gate; alignment to this role):** founding_ai_builder 1.00, product_ml_engineer 0.92, data_scientist 0.62, platform_backend_engineer 0.50, research_scientist 0.40, consulting_ai_engineer 0.30, academic_researcher 0.20. JD alignment = `0.5*expected_alignment + 0.5*dominant_alignment`.

**Must-have skill families:** embeddings, vector_search, python, ranking_evaluation, retrieval. **Nice-to-have:** llm_finetuning, ltr, distributed_systems, open_source, hr_tech, nlp. Each family expands to many synonyms, but only counts when corroborated.

**Disqualifiers (soft caps; only honeypot L3 hard zeroes):** off_domain_no_tech_title 0.50x, services_consulting_only 0.65x, pure_research_no_production 0.60x, cv_speech_robotics_dominant 0.70x, inactive_no_current_role 0.80x, title_chaser 0.80x, too_junior 0.70x, outside_india_no_relocate cap 0.45.

---

## Scoring Model

```
base_fit = 0.60 * universal_score + 0.40 * jd_score
adjusted = clamp(base_fit - negative_fit, 0, 1) * confidence * availability
final    = clamp(adjusted * honeypot_penalty * disqualifier, 0, 1)
           # honeypot_penalty: L0 1.00 / L1 0.97 / L2 0.80 / L3 0.00
           # confidence in [0.90,1.00]; availability in [0.80,1.05]
```

**Universal layer (0.60):** production_experience 0.28, skill_depth 0.22, career_progression 0.12, consistency 0.13, ownership 0.13, external_validation 0.12.

**JD layer (0.40):** intent_graph 0.45, archetype_fit 0.30, must_have_skills 0.15, location_logistics 0.10. Location: India tier-1 1.00, other India 0.85, outside + relocate 0.70, outside no-relocate 0.45. Notice: <=30d 1.00, <=60d 0.85, <=90d 0.65, else 0.40.

**Skill trust:** `(0.25*endorsement_percentile + 0.30*min(dur,36)/36 + 0.25*assessment/100 + 0.20*in_description) * proficiency_mult`, where proficiency_mult is beginner 0.40 / intermediate 0.70 / advanced 0.90 / expert 1.00. Duration saturates at 3 years, so a zero-duration expert skill lands near zero.

**Modifiers:** negative_fit (capped 0.25, only when anti-signal share > 0.5, cancelled by retrieval evidence); confidence (coverage, auditor severity, completeness; [0.90,1.00]); availability (response, interviews, saves, 120-day recency half-life, +0.04 open-to-work; dead account capped 0.55; bounded [0.80,1.05]); trajectory_bonus (<= 0.05, positive only).

**Tiers:** 5 (>=0.78), 4 (0.60), 3 (0.42), 2 (0.25), 1 (0.10), 0 (below, or an L3 honeypot).

**Elite re-score and MMR:** top 50 re scored with a precision head (career_evidence 0.40, intent_graph 0.25, archetype_fit 0.20, skill_trust 0.15), blended 0.70 elite + 0.30 base, then MMR (lambda 0.7 over the 10 sub scores) diversifies the head.

---

## Adversarial Defenses

| Trap | Defense |
|---|---|
| **Keyword stuffers** (expert skills, zero duration) | Skill trust = endorsement x duration x assessment x description-match x proficiency. Unstanced claims collapse to near zero. |
| **Behavioral twins** (off-title AI vocabulary) | Title-domain gate cuts archetype affinity to 5%, pushes toward Consulting, applies a 0.50x disqualifier. |
| **Plain-language Tier-5** ("built a recommendation system") | Description-first extraction + IR vocabulary + semantic layer rescue them from keyword-only misses. |
| **Impossible profiles** | Graded L0 to L3 auditor; only physically impossible (L3) hard zeroes. |

**Honeypot auditor (`src/auditor.py`), exact rules:**

- **L3 (score 0.00):** future-dated role; work began before education started; 18+ months of overlapping full-time roles; summed tenure exceeds stated experience by >5 years; 3+ expert skills with 0 months; 2+ roles whose duration far exceeds their date span.
- **L2 (x0.80):** 1 to 2 expert-zero-duration skills; one duration/date mismatch; tenure exceeds experience by >2.5 years; 12 to 18 months of overlap.
- **L1 (x0.97):** minor tenure/experience mismatch or minor overlap.
- **L0 (x1.00):** clean.

Starting a job before graduating (about 8,800 candidates) is common and is explicitly never flagged. Result: 3,492 honeypots caught pool wide, 0 in the top 100.

---

## Evaluation

Governing principle: every component must beat its baseline rung or it is cut.

| Eval | Asserts |
|---|---|
| `eval/honeypot_audit.py` | No honeypot survives into the shortlist. |
| `eval/trap_tests.py` | Each trap class handled (stuffer -> 0.000, plain-language Tier-5 surfaced). |
| `eval/counterfactuals.py` | Minimal-pair ordering (6/6). |
| `eval/baseline_ladder.py` | A to E ablation; prune what does not help. |
| `eval/weight_sensitivity.py` | Ordering stable under +/-10% weight noise. |
| `eval/reasoning_qa.py` | Every reasoning clause maps to a real field. |
| `eval/timing_test.py` | CPU wall-clock budget. |

**Baseline ladder (A to E):** A lexical, B + features, C + two-layer, D + archetypes/intent, E + cross encoder. Result `D >= E`, so the cross encoder was pruned (simpler and faster won).

**Results:** validator PASS; top-100 honeypot audit 0 L3 / 0 L2; counterfactuals 6/6; weight sensitivity 100% stable; baseline ladder D >= E; CPU wall clock 34 s.

---

## Design Decisions

Each major decision traces to a fact about the data or the metric:

- **Soft caps, not hard filters:** 75% India and IT Services touches 88k histories; a hard filter deletes valid candidates.
- **Only L3 zeroes:** the data is messy and real; hard-zeroing on any inconsistency would punish honest candidates.
- **Two layers (0.6/0.4):** pure JD-match overfits to wording and rewards stuffers.
- **Trust-weighted skills:** self-reported skills are the main attack surface.
- **Archetype thinking:** recruiters reason about who a person is; this catches behavioral twins.
- **Bounded availability:** engagement signals are noisy tie-breakers, never outweighing ability.
- **Cross encoder pruned:** the ladder showed it did not help (D >= E).
- **Citation reasoning:** assembling from real fields makes hallucination structurally impossible.
- **MMR diversity:** NDCG@10 is half the metric; a diverse head hedges against a mis-calibrated archetype.

**Use of AI tools (disclosure):** Claude Code was used for architecture, code review, and implementation help, and the rubric was produced by offline LLM-assisted decomposition of the JD, then hand reviewed. No candidate data was ever fed to any LLM, and all candidate scoring at rank time is fully deterministic with no LLM calls.

---

## Reproduce and Run

**Git LFS first.** `artifacts/bm25.pkl` (~217 MB) is tracked with Git LFS. A plain `git clone` fetches only a pointer, so pull the binary before ranking (or regenerate with `precompute.py`):

```bash
git lfs install        # one-time
git lfs pull           # downloads bm25.pkl and other LFS artifacts
```

**Run:**

```bash
pip install -r requirements.txt

# get artifacts: EITHER pull committed ones ...
git lfs pull
#   ... OR regenerate (offline, GPU ok):
python precompute.py --candidates ./candidates.jsonl

# rank (CPU, <=5 min, no network):
python rank.py --candidates ./candidates.jsonl --out ./submission.csv
```

**Compute profile:** CPU only at rank time, 8 cores, 16 GB RAM, no network, no LLM. GPU used for precompute only. Rank wall clock about 34 s on 100K candidates. Python 3.13, torch (precompute), sentence-transformers, faiss-cpu, rank-bm25.

**Submission format:** CSV with `candidate_id, rank, score, reasoning`; 100 rows; score non increasing; ties broken by candidate_id ascending. Validated by the organizer's `validate_submission.py` (PASS).

**Web app:**

```bash
cd web
npm install
npm run dev      # http://localhost:5173
```

The app imports the top-100 result (with breakdowns) directly into the bundle, so it renders with no backend and no network call.
