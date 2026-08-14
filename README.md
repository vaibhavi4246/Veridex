# Veridex

**Intelligent Candidate Discovery & Ranking** — submission for the Redrob Data & AI Challenge.

Ranks 100,000 candidates against a Senior AI Engineer (founding team) JD in **34 seconds on CPU**, with zero honeypot false-positives in the top-100 and 8/8 evaluation checks passing.

<p align="center">
  <img src="docs/assets/pipeline.svg" alt="Veridex pipeline — 100,000 candidates funnel down to a ranked top-100 through hybrid retrieval, two-layer scoring with honeypot and disqualifier defenses, and MMR diversity reranking." width="480">
</p>

---

## Contents

- [Quick Start](#quick-start)
- [How It Works](#how-it-works)
- [Scoring Model](#scoring-model)
- [Trap Defense](#trap-defense)
- [Evaluation Results](#evaluation-results)
- [Web Demo](#web-demo)
- [API Reference](#api-reference)
- [Configuration](#configuration)
- [Repository Structure](#repository-structure)
- [Design Principles](#design-principles)
- [Compute Environment](#compute-environment)
- [AI Tools Declaration](#ai-tools-declaration)

---

## Quick Start

### Prerequisites

- Python 3.11+
- `candidates.jsonl` or `candidates.jsonl.gz` — the 100K candidate pool
- Precomputed artifacts in `./artifacts/` (see below)

> ### ⚠ First: fetch the Git LFS artifacts
> `artifacts/bm25.pkl` (~207 MB) is tracked with **Git LFS**. A plain `git clone` only fetches a
> pointer for it, so pull the real binary before ranking (or regenerate it with `precompute.py`):
> ```bash
> git lfs install   # one-time
> git lfs pull      # downloads bm25.pkl and other LFS artifacts
> ```

### Install & Run

```bash
pip install -r requirements.txt

# (if you cloned via git) fetch the LFS artifacts first
git lfs pull

# Rank all 100K candidates → submission.csv  (34 seconds on CPU)
python rank.py --candidates ./candidates.jsonl --out ./submission.csv

# Validate output
python "../validate_submission.py" submission.csv
# → Submission is valid.
```

### Precompute Artifacts (one-time)

The BM25 index and feature matrix must be built before ranking. This is a one-time step.

```bash
# CPU-only (~3 min, skips dense embeddings — recommended)
python precompute.py --candidates ./candidates.jsonl --device cpu --no-embed

# GPU-accelerated (builds FAISS dense index in addition to BM25)
python precompute.py --candidates ./candidates.jsonl --device cuda
```

> **Note:** `artifacts/bm25.pkl` (~207 MB) is tracked via **git LFS** — run `git lfs pull` after cloning.
> All other artifacts (`features.parquet`, `candidate_ids.npy`, `rubric_embeddings.npy`) are committed as-is.

### CLI Options

```
python rank.py --help

  --candidates   Path to candidates.jsonl or .jsonl.gz   [required]
  --out          Output CSV path                          [default: submission.csv]
  --top-n        Number of candidates to include          [default: 100]
```

---

## How It Works

Most teams embed the JD, embed candidates, compute cosine similarity. That fails on this dataset — the organizers built it adversarially. The sample submission's #1 candidate is an HR Manager with 9 self-reported AI skills. This ranker is **trap-aware, evidence-grounded, and hallucination-proof**.

<p align="center">
  <img src="docs/assets/architecture.svg" alt="Veridex architecture — candidate pool flows through artifact loading, hybrid shortlist, and feature extraction into a two-layer scoring engine (honeypot audit, disqualifiers, scoring, elite re-score + MMR), then reasoning and CSV output. Config and precomputed artifacts feed the engine; a FastAPI + React layer serves the results." width="100%">
</p>

### Pipeline

```
candidates.jsonl (.gz)
     │
     ├─ [1] Artifact Loading      BM25 sparse index + precomputed feature matrix
     │                            FAISS dense index (if available)
     │
     ├─ [2] Shortlist (k=3000)    Hybrid BM25 (0.35) + FAISS dense (0.65) retrieval
     │                            Falls back to full scan if FAISS unavailable
     │
     ├─ [3] Feature Extraction    56 deterministic features per candidate:
     │                            career shape, skill trust, availability signals,
     │                            domain indicators, anti-signal detection
     │
     ├─ [4] Honeypot Audit        Graded L0–L3 impossibility check
     │                            Only L3 (physically impossible) → score = 0.0
     │                            Protects real candidates with noisy data
     │
     ├─ [5] Disqualifier Logic    Soft multiplicative caps [0.50–1.00]:
     │                            services-only career, off-domain title,
     │                            no-code gap >18 months (0.80×), etc.
     │                            Never hard-deletes — degrades gracefully
     │
     ├─ [6] Two-Layer Scoring     final_fit = 0.6 × Universal + 0.4 × JD
     │                            × confidence ∈ [0.90, 1.00]
     │                            × availability ∈ [0.80, 1.05]
     │                            − negative_fit_penalty (max 0.25)
     │                            × honeypot_factor (L3 → 0.0)
     │                            × disqualifier_factor ∈ [0.50, 1.00]
     │
     ├─ [7] Elite Pool Re-score   Top-50 re-scored with NDCG@10-tuned head weights
     │                            (career_evidence 0.40, intent_graph 0.25,
     │                             archetype_fit 0.20, skill_trust 0.15)
     │
     ├─ [8] MMR Diversity Rerank  Top-300 → top-100 via Maximal Marginal Relevance
     │                            (λ=0.7: 70% score, 30% diversity penalty)
     │                            Prevents shortlist clustering around one archetype
     │
     ├─ [9] Reasoning Generation  Citation-style NLG — cites Role#N indices directly
     │                            Hallucination structurally impossible:
     │                            every clause maps to a real record field
     │
     └─ [10] Output               submission.csv (top-100) +
                                  artifacts/score_breakdown.parquet (top-500)
```

---

## Scoring Model

### Formula

```
final_fit = (0.6 × universal_score + 0.4 × jd_score)
            × confidence_adjustment  ∈ [0.90, 1.00]
            × availability_modifier  ∈ [0.80, 1.05]
            − negative_fit_penalty   ∈ [0.00, 0.25]
            × honeypot_factor        (L3 only → 0.0)
            × disqualifier_factor    ∈ [0.50, 1.00]
```

### Universal Layer — weight: 0.60

JD-agnostic candidate quality. Generalizes across any role.

| Component | Signal | Weight |
|---|---|---|
| `production_experience` | Fraction of career at product vs. services companies; shipping-verb evidence | 0.28 |
| `skill_depth` | Trust-weighted skill coverage: `endorsement_pct × duration_months × assessment_score × description_match` | 0.22 |
| `career_progression` | Seniority trajectory, domain coherence, title growth | 0.12 |
| `consistency` | Tenure stability, anti-job-hop signal, average role duration | 0.13 |
| `ownership` | Ownership language: "led", "owned", "founded", "end-to-end", "built from scratch" | 0.13 |
| `external_validation` | GitHub activity, certifications, open-source contributions, assessment scores | 0.12 |

### JD Layer — weight: 0.40

Alignment to this specific role. Controlled entirely by `config/rubric.yaml`.

| Component | Signal | Weight |
|---|---|---|
| `intent_graph` | Semantic match to 3 JD-intent clusters + breadth bonus (0.15) for strength across all three | 0.45 |
| `archetype_fit` | 7-archetype affinity model; target archetypes: `founding_ai_builder`, `product_ml_engineer` | 0.30 |
| `must_have_skills` | Trust-weighted coverage of must-have skills from the JD | 0.15 |
| `location_logistics` | India Tier-1 city, notice period ≤30d ideal / ≤90d acceptable, open to relocate | 0.10 |

**Intent Clusters** (from `config/rubric.yaml`):

| Cluster | Weight | Examples |
|---|---|---|
| `production_ai` | 0.45 | Deployed retrieval/ranking/recommendation systems; vector DBs; NDCG evaluation |
| `founding_engineer` | 0.30 | Owned systems end-to-end at early-stage startups; shipped under ambiguity |
| `product_mindset` | 0.25 | ML to real users at product companies; engagement/business metric ownership |

### Skill Trust Score

Unstanced self-reported skills are penalized at source. The trust model:

```
trust = endorsement_pct   × 0.25
      + duration_months   × 0.30   (saturates at 36 months)
      + assessment_score  × 0.25
      + in_description    × 0.20
      × proficiency_multiplier     (beginner 0.40 → expert 1.00)
```

A skill listed at "expert" with zero duration and no career description mention collapses to near-zero regardless of proficiency label.

`in_description` is a **soft word-overlap score** (0.0–1.0) rather than a binary exact match — "recommendation system" partially matches "recommendation systems deployed at scale."

### Tier Calibration

| Tier | Score Range | Label |
|---|---|---|
| Tier 5 | ≥ 0.78 | Exceptional |
| Tier 4 | ≥ 0.60 | Strong |
| Tier 3 | ≥ 0.42 | Good |
| Tier 2 | ≥ 0.25 | Marginal |
| Tier 1 | ≥ 0.10 | Weak |
| Tier 0 | < 0.10 | Disqualified |

### Modifiers

| Modifier | Range | Notes |
|---|---|---|
| Confidence adjustment | [0.90, 1.00] | Coverage × consistency × profile completeness |
| Availability modifier | [0.80, 1.05] | Open-to-work, recency, recruiter response rate |
| Dead account cap | → 0.55 | Last active >270d, response rate <5%, not open to work |
| Negative fit penalty | [0.00, 0.25] | Anti-signal dominance; cancelled if retrieval evidence present |
| No-code gap penalty | 0.80× | Inactive >18 months, no current role, not open to work |
| Disqualifier factor | [0.50, 1.00] | Services-only (0.60×), off-domain no tech title (0.50×) |
| Honeypot factor L3 | → 0.0 | Physically impossible timeline — hard zero |

---

## Trap Defense

The organizers built the dataset adversarially. Four trap classes, four explicit defenses.

| Trap | Example | Defense |
|---|---|---|
| **Keyword Stuffers** | HR Manager with 9 "expert" AI skills, zero employment duration | Skill Trust Score: `endorsement × duration × assessment × description_match`. Unstanced claims collapse to near-zero regardless of proficiency label. Score → 0.000 |
| **Behavioral Twins** | Civil Engineer writing "AI/ML content for SEO" — uses vocabulary without the work | Title-domain gate: no ML/tech role in career history → 0.50× disqualifier + archetype affinity collapses to Consulting. Three-layer defense. |
| **Plain-Language Tier-5** | Exceptional ML Engineer who writes "built recommendation system" instead of "deployed FAISS with RAG pipeline" | Description-first evidence extraction with domain IR vocabulary. Semantic embedding layer rescues candidates missed by exact keyword match. Score correctly surfaces to Tier 3+. |
| **Impossible Profiles** | Employed full-time before graduation; tenure exceeding company's founding date | Graded L0–L3 auditor. Only L3 (physically impossible) hard-zeros. 3,492 caught pool-wide, 0 in top-100. |

**Why soft caps over hard deletes?** Every disqualifier except L3 honeypots applies a bounded multiplicative penalty. A rule that is slightly wrong degrades a candidate's score rather than falsely eliminating them.

---

## Evaluation Results

| Check | Result | Notes |
|---|---|---|
| Official validator (`validate_submission.py`) | **PASS** | Submission is valid. |
| Honeypot audit — top-100 | **PASS** | 0 L3, 0 L2 · 3,492 caught pool-wide |
| Trap test — keyword stuffer | **PASS** | score = 0.000 (L3 zeroed) |
| Trap test — plain-language Tier-5 | **PASS** | score = 0.546 (correctly surfaced) |
| Counterfactuals (6 / 6 pairs) | **PASS** | All minimal-pair ordering assertions hold |
| Weight sensitivity — 50 trials ±10% | **PASS** | 100% ordering stability under weight noise |
| Baseline ladder (A → E ablation) | **PASS** | D ≥ E confirmed — cross-encoder pruned |
| CPU wall-clock — 100K candidates | **34s** | 8.8× within the 5-minute budget |

### Top-10 Ranked

| Rank | Candidate | Score | Archetype |
|---|---|---|---|
| 1 | CAND_0077337 | 0.8496 | Founding AI Builder |
| 2 | CAND_0027801 | 0.8481 | Product ML Engineer |
| 3 | CAND_0060054 | 0.8368 | Founding AI Builder |
| 4 | CAND_0083879 | 0.8297 | Product ML Engineer |
| 5 | CAND_0068811 | 0.8277 | Founding AI Builder |

All top-10 hold current ML/AI engineering titles with verified production retrieval or semantic search experience. No off-title candidates in top-100.

---

## Web Demo

An interactive demo allows live ranking of custom candidate JSON with full score breakdowns, search, filtering, and CSV export.

### Start the Demo

```bash
# 1. Start the backend API
uvicorn server.main:app --reload --port 8000

# 2. Start the frontend (separate terminal)
cd web
npm install
npm run dev
# → http://localhost:5173
```

### Features

**Input**
- **Job Description** — paste any JD text; sent to the API as context for the JD-scoring layer
- **Candidate Schema** — optional JSON schema describing your candidate data structure
- **Candidates JSON** — upload a `.json` file or paste a JSON array directly; supports drag-and-drop

**Ranking**
- Click **Rank Candidates →** — a full-screen loader appears while the two-layer model scores each candidate
- Up to **100 candidates** per request; results return in order of score

**Results Page** (opens automatically after ranking)
- **Search** — filter candidates in real-time by ID or reasoning text
- **Score ↓ / Score ↑** — toggle sort order between high-to-low and low-to-high
- **Expandable cards** — click any candidate to see the full Universal + JD score breakdown with animated bars
- **Back** — returns to the input form; results are preserved
- **Download CSV** — exports all ranked results as `ranked_candidates.csv` with columns: `rank, candidate_id, score, tier, reasoning`

**Stability Badge** (per candidate)

Each card displays a stability badge computed client-side immediately after results load (80 trials, ±10% weight perturbation). It shows what percentage of trials that candidate stays in the top-10 shortlist:

| Badge | Color | Meaning |
|---|---|---|
| `92% stable` | Teal | Robust — stays top-10 regardless of weight variation |
| `61% stable` | Amber | Moderate — ranking position is weight-sensitive |
| `34% stable` | Red | Fragile — a small weight shift moves this candidate out |

Zero backend calls — uses `universal_score` and `jd_score` already stored in the breakdown.

**Weight Sliders** (Weights button)

The **Weights** button opens a slider in the results header that adjusts the Universal vs JD layer split (default 60/40, range 10/90 to 90/10). All scores recompute and the list re-sorts **instantly**, using the stored sub-scores from the breakdown — no re-fetch needed. The button shows the active split (e.g. `Weights 75/25`) when non-default, and a **Reset 60/40** button restores the original. When a custom weight is active, each card shows the original score (`was 0.731`) below the recomputed value.

**Fairness Audit** (Audit button)

The **Audit** button replaces the results list with a breakdown panel:
- **Stats row** — average score, top score, number of distinct archetypes, disqualified count
- **Tier Distribution** — color-coded horizontal bars for Tier 5 → Tier 0 with candidate counts
- **Score Distribution** — 10-bin histogram (teal = 0.7+, blue = 0.4–0.7, gray = below 0.4)
- **Archetype Distribution** — grid of every archetype present in the ranked set with counts
- **Pool vs Shortlist bias table** — compares each tier's % in the full scored pool (`/stats`) against its % in the current shortlist; green = over-represented, red = under-represented

**Candidate Comparison** (Compare checkbox)

Each card has a checkbox. When 2–4 are checked, a yellow **Compare N** button appears in the header. Clicking opens a modal with a hexagon **radar chart** (SVG polygon) drawn over the 6 Universal sub-scores for each selected candidate — distinct colors per candidate, axis labels, grid rings.

**Recruiter Outreach** (expanded card)

Each expanded card shows a **Copy Outreach** button that generates a personalized first-touch message using the candidate's archetype and first reasoning sentence, and copies it to clipboard instantly via `navigator.clipboard.writeText`.

**Score Breakdown (per expanded card)**

```
Universal Layer (0.60)          JD Layer (0.40)
├─ Production experience         ├─ Intent graph
├─ Skill depth                   ├─ Archetype fit
├─ Career progression            ├─ Must-have skills
├─ Consistency                   └─ Location / notice
├─ Ownership
└─ External validation

Multipliers: confidence · availability · honeypot factor · disqualifier factor
Archetype: founding_ai_builder (0.92 alignment)
```

---

## API Reference

Base URL: `http://localhost:8000`

### `POST /rank`

Rank a list of candidates and return scored results.

**Request body**

```json
{
  "candidates": [
    {
      "candidate_id": "CAND_001",
      "profile": { "...": "..." },
      "career_history": [ "..." ]
    }
  ],
  "top_n": 10,
  "job_description": "Senior AI Engineer at a Series A startup...",
  "candidate_schema": { "type": "object", "properties": { "...": {} } }
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `candidates` | `array` | Yes | Array of candidate objects. Max 100 per request. Each must have `candidate_id`. |
| `top_n` | `integer` | No | Number of results to return. Default: 10. |
| `job_description` | `string` | No | JD text for context-aware scoring. |
| `candidate_schema` | `object` | No | JSON schema describing candidate fields. |

**Response** — array of `RankResult`:

```json
[
  {
    "candidate_id": "CAND_001",
    "rank": 1,
    "score": 0.477,
    "tier": 3,
    "reasoning": "Fit: archetype=founding_ai_builder (alignment=0.92); corroborated skills: vector_search, retrieval...",
    "breakdown": {
      "universal_score": 0.714,
      "u_production_experience": 0.82,
      "u_skill_depth": 0.71,
      "u_career_progression": 0.65,
      "u_consistency": 0.70,
      "u_ownership": 0.58,
      "u_external_validation": 0.44,
      "jd_score": 0.891,
      "j_intent_graph": 0.88,
      "j_archetype_fit": 0.92,
      "j_must_have_skills": 0.73,
      "j_location_logistics": 1.00,
      "base_fit": 0.785,
      "negative_fit": 0.0,
      "confidence": 0.96,
      "availability": 0.98,
      "honeypot_penalty": 1.0,
      "disq_penalty": 1.0,
      "audit_level": 0,
      "archetype": "founding_ai_builder",
      "arch_alignment": 0.92,
      "tier": 4
    }
  }
]
```

### `GET /stats`

Returns pool-level statistics from the precomputed breakdown.

```json
{
  "total_scored": 100000,
  "score_mean": 0.183,
  "score_p50": 0.161,
  "score_p90": 0.342,
  "score_p99": 0.512,
  "tier_distribution": { "0": 48231, "1": 29104, "2": 14872, "3": 6201, "4": 1389, "5": 203 },
  "tier_distribution_pct": { "0": 48.23, "1": 29.10, "2": 14.87, "3": 6.20, "4": 1.39, "5": 0.20 },
  "archetype_distribution": { "founding_ai_builder": 2104, "product_ml_engineer": 1897, "...": "..." },
  "honeypots_caught": 3492
}
```

### `GET /candidate/{candidate_id}`

Returns the full score breakdown for a single candidate from the precomputed parquet.

### `GET /rubric`

Returns the full `config/rubric.yaml` as JSON — JD intent clusters, must-have skills, and role configuration.

### `GET /`

Health check. Returns API status and number of loaded candidates.

---

## Configuration

All scoring logic is config-driven. No weights are hard-coded in Python source.

### `config/weights.yaml`

Controls every scoring weight. Edit this file to retune without touching source:

```yaml
layers:
  universal: 0.60   # JD-agnostic quality (generalizes)
  jd: 0.40          # this-JD alignment

universal:
  production_experience: 0.28
  skill_depth: 0.22
  career_progression: 0.12
  consistency: 0.13
  ownership: 0.13
  external_validation: 0.12

jd:
  intent_graph: 0.45
  archetype_fit: 0.30
  must_have_skills: 0.15
  location_logistics: 0.10

elite:
  pool_size: 50       # top-N re-scored with NDCG@10-tuned head weights
```

### `config/rubric.yaml`

The JD decomposition — swap this file to adapt the ranker to any role:

```yaml
role:
  title: "Senior AI Engineer"
  company_stage: "Series A"
  yoe_band: [5, 9]
  target_archetypes: ["founding_ai_builder", "product_ml_engineer"]

intent_clusters:
  production_ai:
    weight: 0.45
    statements:
      - "Built and deployed retrieval or ranking or search systems to real users in production"
      # ...
  founding_engineer:
    weight: 0.30
    statements:
      - "Owned an entire system end to end at an early stage startup"
      # ...
  product_mindset:
    weight: 0.25
    statements:
      - "Shipped machine learning to real users at a product company"
      # ...
```

### Adapting to a New JD

1. Edit `config/rubric.yaml` — update `role`, `intent_clusters`, and `must_have_skills`
2. Optionally retune `config/weights.yaml` component weights
3. Re-run `precompute.py --no-embed` to rebuild BM25 with new JD vocabulary
4. Run `rank.py` — no Python changes required

---

## Repository Structure

```
redrob-ranker/
│
├── rank.py                      Reproducible CPU rank step (single command, ≤34s)
├── precompute.py                Offline artifact builder (BM25 + FAISS, one-time)
├── submission.csv               Final submission — 100 rows, validated
├── submission_metadata.yaml     Competition portal metadata
├── requirements.txt             Pinned Python dependencies
│
├── config/
│   ├── rubric.yaml              JD decomposition: intent clusters, must-have skills,
│   │                            archetype targets, location config
│   └── weights.yaml             All scoring weights (fully config-driven)
│
├── src/
│   ├── pipeline.py              Orchestration: per-stage timing, artifact loading,
│   │                            shortlist → score → rerank → output
│   ├── parsing.py               JSONL streaming + evidence text builder
│   ├── features.py              56 deterministic feature extraction
│   ├── auditor.py               Graded honeypot detector (L0–L3)
│   ├── disqualifiers.py         JD disqualifier soft-caps (multiplicative, bounded)
│   ├── archetype.py             7-archetype affinity model with domain gate
│   ├── scoring.py               Two-layer scorer + score decomposition
│   ├── trajectory.py            Career progression bonus (max +0.05, never penalty)
│   ├── reasoning.py             Citation-style NLG — no hallucination by construction
│   ├── retrieval.py             Hybrid BM25 + FAISS shortlisting (k=3000)
│   ├── rerank.py                CPU cross-encoder (OFF — baseline_ladder: D ≥ E)
│   ├── rubric.py                JD-intent cluster embedding loader
│   └── util.py                  Config loading, clamp(), shared helpers
│
├── artifacts/                   Precomputed artifacts (built by precompute.py)
│   ├── bm25.pkl                 BM25 sparse index (~207 MB, tracked via git LFS)
│   ├── candidate_ids.npy        Candidate ID mapping for FAISS lookups
│   ├── features.parquet         Precomputed deterministic feature matrix (100K rows)
│   ├── rubric_embeddings.npy    JD intent-cluster statement embeddings
│   ├── rubric_meta.json         Cluster metadata (names, weights, statement count)
│   └── score_breakdown.parquet  Per-candidate score decomposition (top-500)
│
├── eval/
│   ├── trap_tests.py            Keyword-stuffer + plain-language-Tier5 fixtures
│   ├── counterfactuals.py       6 minimal-pair ordering assertions
│   ├── honeypot_audit.py        Self-audit: verify 0 honeypots in top-100
│   ├── baseline_ladder.py       A→E component ablation (governs complexity)
│   ├── weight_sensitivity.py    50-trial weight-perturbation stability check
│   ├── reasoning_qa.py          Stage-4 reasoning quality assertions
│   └── timing_test.py           CPU throughput projection (warns if >5min budget)
│
├── server/
│   └── main.py                  FastAPI: /rank, /candidate/{id}, /rubric, /stats
│
└── web/
    ├── index.html               SPA entry point
    ├── vite.config.js           Vite + API proxy to :8000
    ├── tailwind.config.js       Design tokens (teal palette, glass effects)
    └── src/
        ├── App.jsx              Full React frontend — pipeline viz, live demo,
        │                        results page, search/filter, CSV download,
        │                        weight sliders, stability badges, fairness audit,
        │                        pool-vs-shortlist bias table, radar chart compare,
        │                        recruiter outreach copy, MMR diversity reranking
        └── index.css            CSS variables, glass cards, keyframe animations
```

---

## Design Principles

**Evidence-grounded, not keyword-matched.**
Every score component traces back to a specific field in the candidate record. The reasoning generator cites `Role#N` indices — hallucination is structurally impossible because every clause maps to a real record field.

**Config-driven, not hard-coded.**
All weights live in `config/weights.yaml`; the JD rubric lives in `config/rubric.yaml`. Adapting to a new role requires editing one YAML file and re-running precompute. Zero Python changes.

**Soft penalties over hard deletes.**
Only physically-impossible honeypot profiles (L3) hard-zero. Every other disqualifier applies a bounded multiplicative penalty in `[0.50, 1.00]` — degrades gracefully if a rule is slightly wrong, rather than falsely eliminating real candidates.

**Baseline ladder governs complexity.**
The cross-encoder (component E) was explicitly pruned because `D ≥ E` — ablation confirmed the simpler system scores better. Complexity is added only when it earns its keep.

**Availability is bounded.**
The availability modifier is clamped to `[0.80, 1.05]`. It breaks ties at the margin; it never buries a Tier-5 engineer with a long notice period.

**Retrieval rescues negative evidence.**
The negative-fit penalty (for candidates with anti-signal careers) is cancelled if the retrieval layer surfaces strong matching evidence. Penalizes the pattern, not the person.

---

## Compute Environment

| Property | Value |
|---|---|
| OS | Windows 11 Home |
| CPU | Intel Core i7 (8 cores) |
| RAM | 16 GB |
| GPU | NVIDIA GeForce RTX 2050 (precompute only) |
| Python | 3.13.5 |
| Rank step | CPU-only · no network · no GPU · no LLM calls |
| Wall-clock (100K candidates) | **34 seconds** |
| Budget compliance | **8.8× within the 5-minute limit** |

### Key Dependencies

| Package | Purpose |
|---|---|
| `rank-bm25` | BM25 sparse retrieval index |
| `faiss-cpu` | Approximate nearest-neighbour dense retrieval (optional) |
| `sentence-transformers` | BGE-base embeddings for precompute only |
| `numpy / pandas` | Feature matrix, parquet I/O |
| `fastapi / uvicorn` | REST API server |
| `pydantic` | Request/response validation |

---


