import { useState, useRef, useEffect, useCallback } from 'react'

/* ──────────────────────────────────────────────────────────────────────────
   Documentation: sidebar + content + on-this-page TOC.
   Every claim here is grounded in the actual repo: src/features.py,
   config/rubric.yaml, config/weights.yaml, src/scoring.py, src/auditor.py,
   src/archetype.py, src/disqualifiers.py, src/reasoning.py, eval/*, rank.py.
   Written so a reviewer can understand exactly what was done and why.
   ────────────────────────────────────────────────────────────────────────── */

const BLUE = '#0070f3', CYAN = '#0891b2', VIOLET = '#7c3aed',
      AMBER = '#b45309', GREEN = '#15803d', RED = '#dc2626'

/* ── content primitives ───────────────────────────────────────────────── */

function H2({ id, children }) { return <h2 id={id}>{children}</h2> }
function H3({ id, children }) { return <h3 id={id}>{children}</h3> }
function Code({ children }) { return <pre className="code-block">{children}</pre> }

function Callout({ color = BLUE, label, children }) {
  return (
    <div style={{ background: color + '0e', border: `1px solid ${color}2e`, borderRadius: 12,
      padding: '14px 18px', margin: '20px 0' }}>
      {label && <p style={{ fontSize: 11, fontWeight: 700, color, textTransform: 'uppercase',
        letterSpacing: '0.08em', marginBottom: 8 }}>{label}</p>}
      <div style={{ fontSize: 15, color: '#3f3f46', lineHeight: 1.75 }}>{children}</div>
    </div>
  )
}

function Pill({ color = BLUE, children }) {
  return <span style={{ display: 'inline-block', fontSize: 12.5, fontWeight: 600, padding: '3px 10px',
    borderRadius: 999, background: color + '16', color, border: `1px solid ${color}30`,
    margin: '0 6px 6px 0' }}>{children}</span>
}

/* rows table: [name, description] */
function Rows({ color = BLUE, title, source, rows }) {
  return (
    <div className="glass" style={{ borderRadius: 14, padding: '18px 20px', marginBottom: 16 }}>
      {(title || source) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
          {title && <><span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
          <span style={{ fontSize: 15, fontWeight: 700, color: '#111' }}>{title}</span></>}
          {source && <code style={{ marginLeft: 'auto', fontSize: 11 }}>{source}</code>}
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        {rows.map(([name, desc]) => (
          <div key={name} className="kv-row" style={{ padding: '9px 0', borderTop: '1px solid var(--border)' }}>
            <code style={{ fontSize: 12, color, background: color + '0f', borderColor: color + '24',
              alignSelf: 'start', justifySelf: 'start' }}>{name}</code>
            <span style={{ fontSize: 14, color: '#3f3f46', lineHeight: 1.62 }}>{desc}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* vertical flow chart built from divs (robust, on-theme) */
function Flow({ steps }) {
  return (
    <div style={{ margin: '22px 0' }}>
      {steps.map((s, i) => (
        <div key={s.title}>
          <div className="glass" style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '13px 16px',
            borderLeft: `3px solid ${s.color || BLUE}` }}>
            {s.n != null && (
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 700,
                color: s.color || BLUE, background: (s.color || BLUE) + '14', border: `1px solid ${(s.color || BLUE)}30`,
                borderRadius: 7, padding: '3px 8px', flexShrink: 0 }}>{s.n}</span>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5, color: '#111' }}>{s.title}</div>
              {s.sub && <div style={{ fontSize: 13, color: '#666', marginTop: 2, lineHeight: 1.5 }}>{s.sub}</div>}
            </div>
            {s.branch && (
              <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 600, fontFamily: "'IBM Plex Mono', monospace",
                color: RED, background: RED + '12', border: `1px solid ${RED}2c`, borderRadius: 7, padding: '4px 9px' }}>
                {s.branch}
              </span>
            )}
          </div>
          {i < steps.length - 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0' }}>
              <svg viewBox="0 0 16 16" width={15} height={15} fill="none" stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 2v10M4 9l4 4 4-4" />
              </svg>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/* ── documents ────────────────────────────────────────────────────────── */

const DOCS = [

/* ============================ OVERVIEW ============================ */
{
  id: 'overview', group: 'Getting Started', label: 'Overview',
  toc: [['problem','The problem'],['thesis','The thesis'],['produces','What it produces'],
        ['principles','Design principles'],['results','Headline results']],
  body: (<>
    <H2 id="problem">The problem</H2>
    <p>Recruiters read hundreds of profiles and still miss the right person. Not because the
      talent is absent, but because keyword filters cannot see what actually matters. A keyword
      match cannot separate a <strong>Staff ML Engineer who shipped a production recommender</strong> from
      an <strong>HR Manager who listed nine AI skills at "expert" with zero months of use</strong>.</p>
    <p>This dataset is adversarial on purpose. The pool is 100,000 candidates; roughly 75% are
      India based, about twelve non technical job titles (Business Analyst, HR Manager, Content
      Writer, and similar) appear about 5,700 times each as keyword stuffers, around 80 profiles
      are physically impossible honeypots, and the organizer's own <code>sample_submission.csv</code> ranks
      an HR Manager at #1 as a trap. The task: rank everyone against one role, <strong>Senior AI
      Engineer for a founding team</strong>, the way a great recruiter would.</p>

    <H2 id="thesis">The thesis</H2>
    <p>Veridex is an <strong>evidence grounded, fully deterministic</strong> ranker. Every score
      is computed from observable signals in a candidate's record, never from how many keywords
      they sprayed across a profile. There is <strong>no LLM in the loop at rank time</strong>, so
      the same input always produces the same output and every score is explainable line by line.</p>
    <ul>
      <li><strong>Two layers.</strong> A JD agnostic quality score (60%) blended with a role specific
        alignment score (40%), so we never overfit to the exact wording of the job description.</li>
      <li><strong>Trust weighted skills.</strong> Every skill claim is discounted by corroboration
        (endorsements, duration, assessment, description mention), so stuffing collapses to near zero.</li>
      <li><strong>Graded honeypot auditor.</strong> Only physically impossible profiles are hard zeroed;
        real candidates with messy data are protected.</li>
      <li><strong>Citation style reasoning.</strong> Every clause cites a real field (Role#N, github
        score, a concern), so the explanation cannot hallucinate.</li>
    </ul>

    <H2 id="produces">What it produces</H2>
    <p>A ranked <code>submission.csv</code> in the exact competition format
      (<code>candidate_id, rank, score, reasoning</code>, 100 rows, non increasing score, ties broken
      by <code>candidate_id</code> ascending), plus a full score breakdown for every shortlisted
      candidate. This web app reads that submission directly; the data is baked into the page, so
      there is no upload, no server, and no network call.</p>

    <H2 id="principles">Design principles</H2>
    <p>The whole system follows five rules that the reviewer will see repeated throughout:</p>
    <ul>
      <li><strong>Evidence over assertion.</strong> A claim counts only when something corroborates it.</li>
      <li><strong>Soft over hard.</strong> Only one thing (an L3 honeypot) ever zeroes a score; every
        other negative is a bounded multiplier, so a slightly wrong rule degrades gracefully instead
        of deleting a good candidate.</li>
      <li><strong>Deterministic and reproducible.</strong> Frozen weights, no randomness, no network at
        rank time.</li>
      <li><strong>Justified by ablation.</strong> Every component has to beat its baseline rung or it
        is cut (this is how the cross encoder was removed).</li>
      <li><strong>Explainable by construction.</strong> Reasoning is assembled from record fields, not
        generated prose.</li>
    </ul>

    <H2 id="results">Headline results</H2>
    <ul>
      <li><strong>34 s</strong> CPU wall clock to rank 100K candidates, 8.8x inside the 5 minute budget.</li>
      <li><strong>3,492</strong> honeypots caught pool wide, <strong>0</strong> reaching the top 100.</li>
      <li><strong>8 / 8</strong> evaluation checks passing.</li>
    </ul>
  </>),
},

/* ============================ ARCHITECTURE ============================ */
{
  id: 'architecture', group: 'Getting Started', label: 'Architecture & Pipeline',
  toc: [['stages','Two stages'],['artifacts','Artifacts'],['flow','Rank-time flow'],
        ['retrieval','Retrieval'],['why','Why split it']],
  body: (<>
    <H2 id="stages">Two stages</H2>
    <p>The system is deliberately split into an <strong>offline precompute</strong> stage, where heavy
      work is allowed, and a <strong>reproducible rank</strong> stage that obeys the competition's
      compute rules.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, margin: '18px 0' }}>
      <div className="glass" style={{ padding: '18px 20px' }}>
        <p style={{ fontSize: 11, fontWeight: 700, color: CYAN, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Stage 1 · precompute.py</p>
        <p style={{ fontSize: 14.5, color: '#111', fontWeight: 700, margin: '6px 0 8px' }}>Offline · GPU allowed · network OK</p>
        <p style={{ fontSize: 14, color: '#3f3f46', lineHeight: 1.6 }}>Parses raw career text, extracts the
          full deterministic feature matrix, embeds every candidate with BGE, builds FAISS + BM25
          retrieval indices, and embeds the JD rubric. Writes everything to <code>artifacts/</code>.</p>
      </div>
      <div className="glass" style={{ padding: '18px 20px' }}>
        <p style={{ fontSize: 11, fontWeight: 700, color: BLUE, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Stage 2 · rank.py</p>
        <p style={{ fontSize: 14.5, color: '#111', fontWeight: 700, margin: '6px 0 8px' }}>CPU · ≤5 min · no network · no LLM</p>
        <p style={{ fontSize: 14, color: '#3f3f46', lineHeight: 1.6 }}>Loads the artifacts, scores every
          candidate with the two layer model, re scores the elite pool, applies MMR diversity,
          generates citation reasoning, and writes <code>submission.csv</code>.</p>
      </div>
    </div>
    <Callout color={BLUE} label="Why this matters">
      All weights are frozen and committed. The rank step is a pure function of (candidates ×
      artifacts × config), so re running it reproduces the submission exactly.
    </Callout>

    <H2 id="artifacts">Precomputed artifacts</H2>
    <Rows rows={[
      ['features.parquet', 'The full deterministic feature matrix (about 56 fields) for all 100,000 candidates. The rank step scores from this, never from raw text.'],
      ['embeddings.npy', '(N, 768) float32 BGE embeddings of each candidate evidence text, L2 normalised.'],
      ['faiss.index', 'FAISS IndexFlatIP (inner product = cosine on normalised vectors) for dense recall.'],
      ['candidate_ids.npy', 'Ordered candidate_id list aligned to the embedding rows.'],
      ['bm25.pkl', 'rank_bm25 BM25Okapi sparse lexical index over the evidence text (about 217 MB, tracked via Git LFS).'],
      ['embed_scores.parquet', 'Per candidate semantic score against each of the 3 JD intent clusters.'],
      ['rubric_embeddings.npy / rubric_meta.json', 'Per statement JD intent embeddings and the cluster-to-statement map.'],
      ['score_breakdown.parquet', 'Every sub score persisted for audit and for this demo.'],
    ]} />
    <Callout color={AMBER} label="Reviewer note · Git LFS">
      The large artifacts (notably <code>bm25.pkl</code>, ~217 MB) are tracked with <strong>Git LFS</strong>.
      After cloning, run <code>git lfs install</code> then <code>git lfs pull</code> to fetch them, or
      regenerate everything with <code>precompute.py</code>. See Reproduce &amp; Run.
    </Callout>

    <H2 id="flow">The rank-time flow</H2>
    <p>For each candidate, in order (see <code>src/pipeline.py</code> and <code>src/scoring.py</code>):</p>
    <ul>
      <li><strong>01 Feature load.</strong> Pull the candidate's precomputed feature row.</li>
      <li><strong>02 Honeypot audit.</strong> Graded L0 to L3 impossibility check. An L3 returns score 0
        immediately and short circuits the rest.</li>
      <li><strong>03 Two layer score.</strong> Universal quality (0.60) blended with JD alignment (0.40)
        to a base fit.</li>
      <li><strong>04 Penalties and modifiers.</strong> Subtract bounded negative evidence, then multiply
        by confidence, availability, the honeypot factor, and any soft disqualifier caps.</li>
      <li><strong>05 Elite re score + MMR.</strong> The top 50 are re scored with NDCG@10 tuned head
        weights (blended 70/30 with the base), then MMR diversifies the head.</li>
      <li><strong>06 Reasoning.</strong> Citation style text is assembled from the candidate's real role
        fields for the top N.</li>
    </ul>

    <H2 id="retrieval">Retrieval (hybrid)</H2>
    <p>Because the full feature matrix is precomputed, the rank step scores all 100K candidates
      directly (it is fast enough). Where a shortlist is used, retrieval is hybrid: BM25 lexical
      (<code>weight 0.35</code>) plus dense BGE cosine (<code>weight 0.65</code>), <code>shortlist_k = 3000</code>.
      The embedding model is <code>BAAI/bge-base-en-v1.5</code> with the BGE query prefix and L2
      normalisation. None of this runs at rank time; cluster scores are read from
      <code>embed_scores.parquet</code> and BM25 from <code>bm25.pkl</code>.</p>

    <H2 id="why">Why split it this way</H2>
    <p>The expensive, non reproducible work (embedding 100K descriptions, building the ANN index)
      happens once, offline, where a GPU is fine. The judged step is then small, fast, and
      deterministic, which is exactly what the <em>CPU only, ≤5 min, no network</em> constraint
      rewards, and what a recruiter deploying this would want: a cheap, explainable, repeatable pass.</p>
  </>),
},

/* ============================ DATA & INPUTS ============================ */
{
  id: 'data', group: 'Getting Started', label: 'Data & Inputs',
  toc: [['record','Candidate record'],['signals','Platform signals'],['reality','Dataset reality'],
        ['jd','The job description']],
  body: (<>
    <H2 id="record">The candidate record</H2>
    <p>Each line of <code>candidates.jsonl</code> is one candidate. The fields we read:</p>
    <Rows source="candidate_schema.json" rows={[
      ['profile', 'anonymized_name, headline, summary, location, country, years_of_experience, current_title, current_company, current_industry.'],
      ['career_history', '1 to 10 roles: title, company, industry, duration_months, is_current, start_date, end_date, description (the richest evidence we have).'],
      ['skills', 'name, proficiency (beginner/intermediate/advanced/expert), endorsements, duration_months.'],
      ['education', 'tier (tier_1..tier_5), start_year, end_year.'],
      ['certifications', 'list of certifications.'],
      ['redrob_signals', 'platform behaviour: github_activity_score, open_to_work_flag, recruiter_response_rate, interview_completion_rate, saved_by_recruiters_30d, notice_period_days, willing_to_relocate, last_active_date, skill_assessment_scores, profile_completeness_score.'],
    ]} />

    <H2 id="signals">Why platform signals matter</H2>
    <p>A recruiter does not only ask "can this person do the job", but also "will they respond, and
      can they start". The <code>redrob_signals</code> block feeds the availability modifier and the
      external validation component. Crucially these signals are bounded so they break ties without
      ever burying a strong but unresponsive candidate (see Scoring Model).</p>

    <H2 id="reality">Dataset reality (grounded by a full scan)</H2>
    <ul>
      <li><strong>75.1%</strong> of candidates are India based, so location is a weak differentiator and
        is used as a soft cap, never a hard filter.</li>
      <li>About <strong>twelve decoy non technical titles</strong> (Business Analyst, HR Manager,
        Mechanical Engineer, Accountant, Content Writer, and similar) appear roughly 5,700 times each:
        the keyword stuffer pool.</li>
      <li><code>IT Services</code> appears in about <strong>88,000</strong> candidates' histories, so a
        services only disqualifier must mean <em>every</em> role is services, never "has one services role".</li>
      <li>Genuine AI/ML company experience is rare (around <strong>597</strong> candidates), so it is
        valuable and discriminating.</li>
      <li>About <strong>80 planted honeypots</strong> have physically impossible signatures. Starting
        work before graduating is <strong>common</strong> (around 8,800 candidates) and is explicitly
        <strong>not</strong> treated as impossible.</li>
    </ul>
    <Callout color={AMBER} label="Design consequence">
      Every one of these facts shaped a specific rule. The "soft cap not hard filter" stance, the
      "all roles must be services" check, and the "do not flag work before graduation" exception all
      come directly from this scan, not from a generic template.
    </Callout>

    <H2 id="jd">The job description</H2>
    <p>The role is <strong>Senior AI Engineer for a founding team at a Series A company</strong>, ideal
      6 to 8 years of experience, India based, that wants someone who has built and shipped retrieval,
      ranking, and recommendation systems to real users. The JD is decomposed once into
      <code>config/rubric.yaml</code> (see JD Decomposition). To rank for a different role you swap that
      one file and re run precompute.</p>
  </>),
},

/* ============================ DATA FLOW ============================ */
{
  id: 'dataflow', group: 'Schema & API', label: 'Data Flow',
  toc: [['pipeline','Pipeline flow'],['scoring','Per-candidate scoring'],['honeypot','Honeypot decision']],
  body: (<>
    <H2 id="pipeline">End-to-end pipeline flow</H2>
    <p>From raw data to submission. Stage 1 (precompute) is offline and may use a GPU; stage 2 (rank)
      is CPU only, under five minutes, with no network and no LLM.</p>
    <Flow steps={[
      { n: 'IN', color: '#64748b', title: 'candidates.jsonl', sub: '100,000 raw candidate records, one JSON object per line' },
      { n: '01', color: CYAN, title: 'precompute.py  (offline, GPU ok)', sub: 'extract features, embed every candidate with BGE, build FAISS + BM25, embed the JD rubric' },
      { n: 'OUT', color: '#64748b', title: 'artifacts/', sub: 'features.parquet, embeddings.npy, faiss.index, bm25.pkl, embed_scores.parquet, rubric_embeddings.npy' },
      { n: '02', color: BLUE, title: 'rank.py  ->  pipeline.run_pipeline  (CPU, <=5 min)', sub: 'load artifacts, score every candidate, elite re-score, MMR diversity, citation reasoning' },
      { n: 'OUT', color: GREEN, title: 'submission.csv', sub: 'top 100: candidate_id, rank, score, reasoning' },
    ]} />

    <H2 id="scoring">Per-candidate scoring flow</H2>
    <p>What happens inside <code>score_candidate</code> for a single candidate. An L3 honeypot exits at
      the first gate with score 0.</p>
    <Flow steps={[
      { n: '1', color: AMBER, title: 'audit(features)', sub: 'graded honeypot / consistency check, level 0 to 3', branch: 'L3 -> 0.00' },
      { n: '2', color: VIOLET, title: 'archetypes + disqualifiers + trajectory', sub: 'archetype alignment, soft caps, small positive progression bonus' },
      { n: '3', color: BLUE, title: 'base_fit = 0.60 * universal + 0.40 * jd', sub: 'the two-layer blend' },
      { n: '4', color: RED, title: 'subtract negative_fit', sub: 'bounded at 0.25, fully cancelled by real retrieval evidence' },
      { n: '5', color: BLUE, title: 'multiply by confidence and availability', sub: '[0.90, 1.00] and [0.80, 1.05]' },
      { n: '6', color: AMBER, title: 'multiply by honeypot and disqualifier factors', sub: 'L1 0.97, L2 0.80; soft caps 0.50 to 0.80' },
      { n: '7', color: CYAN, title: 'elite re-score (top 50) + MMR', sub: '0.70 elite + 0.30 base, then diversify the head' },
      { n: '=', color: GREEN, title: 'final_score  ->  tier 0 to 5', sub: 'thresholds in weights.yaml' },
    ]} />

    <H2 id="honeypot">Honeypot decision flow</H2>
    <p>The auditor checks the most severe conditions first and stops at the first match. Only L3 zeroes
      a candidate.</p>
    <Flow steps={[
      { n: '?', color: RED, title: 'Any L3 condition?', sub: 'future-dated role, work before education starts, 18+ months overlap, summed tenure over yoe+60mo, 3+ expert skills at 0 months, 2+ duration/date mismatches', branch: 'yes -> 0.00' },
      { n: '?', color: AMBER, title: 'Any L2 condition?', sub: '1 to 2 expert/0-month skills, one mismatch, tenure over yoe+30mo, 12 to 18 months overlap', branch: 'x0.80' },
      { n: '?', color: BLUE, title: 'Any L1 condition?', sub: 'minor tenure mismatch or minor overlap (rounding noise)', branch: 'x0.97' },
      { n: 'ok', color: GREEN, title: 'L0 clean', sub: 'no penalty', branch: 'x1.00' },
    ]} />
  </>),
},

/* ============================ BACKEND SCHEMA ============================ */
{
  id: 'schema', group: 'Schema & API', label: 'Backend Schema',
  toc: [['input','Input schema'],['internal','Internal models'],['artifacts','Artifact schemas'],
        ['output','Output schema'],['config','Config schema']],
  body: (<>
    <H2 id="input">Input schema (candidates.jsonl)</H2>
    <p>One JSON object per line. Types below are how the code reads them; see
      <code>candidate_schema.json</code> for the organizer spec.</p>
    <Code>
{`CandidateRecord:
  candidate_id: str                  # "CAND_0042871"
  profile: Profile
  career_history: list[Role]         # 1 to 10 roles
  skills: list[Skill]
  education: list[Education]          # 0 to 5
  certifications: list[Certification]
  redrob_signals: RedrobSignals

Profile:
  anonymized_name: str
  headline: str
  summary: str
  location: str
  country: str
  years_of_experience: float
  current_title: str
  current_company: str
  current_industry: str

Role:                                # one career_history entry
  title: str
  company: str
  industry: str
  duration_months: int
  is_current: bool
  start_date: str                    # 'YYYY-MM-DD'
  end_date: str | null
  description: str                   # the richest evidence we have

Skill:
  name: str
  proficiency: 'beginner' | 'intermediate' | 'advanced' | 'expert'
  endorsements: int
  duration_months: int

Education:
  tier: 'tier_1' .. 'tier_5'
  start_year: int
  end_year: int

RedrobSignals:                       # platform behaviour (20+ fields)
  github_activity_score: float
  open_to_work_flag: bool
  recruiter_response_rate: float     # 0..1
  interview_completion_rate: float   # 0..1
  saved_by_recruiters_30d: int
  notice_period_days: int
  willing_to_relocate: bool
  last_active_date: str              # 'YYYY-MM-DD'
  preferred_work_mode: str
  profile_completeness_score: float  # 0..1
  skill_assessment_scores: dict[str, float]`}
    </Code>

    <H2 id="internal">Internal data models</H2>
    <p>Computed at runtime. The feature dict is produced by <code>features.extract_features</code>; the
      score and breakdown by <code>scoring.score_candidate</code>.</p>
    <Code>
{`# features.extract_features(record, rubric) -> dict   (about 56 fields)
Features (selected):
  candidate_id: str
  yoe: float;  n_roles: int;  roles: list[dict]
  product_role_frac: float;  services_role_frac: float;  services_only: bool
  shipping_verb_count: int;  lead_signal: int
  has_tech_title: bool;  tech_title_count: int
  has_retrieval_evidence: bool;  retrieval_evidence_hits: int
  anti_hits: dict[str, int];  anti_signal_frac: float
  avg_tenure_months: float;  short_stints: int
  progression_delta: int;  max_seniority: int;  seniority_seq: list[int]
  must_matched: dict[str, SkillEvidence];  nice_matched: dict[str, SkillEvidence]
  open_to_work: bool;  recruiter_response_rate: float;  notice_days: int
  github_score: float;  best_edu_tier: int;  coverage_sources: int  # 0..6
  expert_zero_dur: int;  date_dur_mismatch: int;  future_dated: int
  overlap_months: int;  edu_start_min: int|None;  earliest_work_year: int|None

# scoring.CandidateScore  (NamedTuple)
CandidateScore:
  candidate_id: str
  final_score: float        # 0..1
  tier: int                 # 0..5
  breakdown: Breakdown

# breakdown dict  ==  one row of score_breakdown.parquet
Breakdown:
  universal_score: float
  u_production_experience, u_skill_depth, u_career_progression: float
  u_consistency, u_ownership, u_external_validation: float
  jd_score: float
  j_intent_graph, j_archetype_fit, j_must_have_skills, j_location_logistics: float
  base_fit: float;  negative_fit: float
  confidence: float;  availability: float
  honeypot_penalty: float;  disq_penalty: float;  trajectory_bonus: float
  final_score: float
  audit_level: int          # 0..3
  audit_reasons: list[str];  disq_reasons: list[str]
  archetype: str;  arch_alignment: float
  tier: int
  elite_score: float        # present only for the top-50 elite pool`}
    </Code>

    <H2 id="artifacts">Artifact schemas</H2>
    <Rows source="precompute.py" rows={[
      ['candidate_ids.npy', 'ndarray[str], shape (N,). Row order aligned to embeddings.'],
      ['embeddings.npy', 'float32, shape (N, 768). L2-normalised BGE vectors.'],
      ['faiss.index', 'FAISS IndexFlatIP (inner product = cosine on normalised vectors).'],
      ['bm25.pkl', 'pickled rank_bm25.BM25Okapi over evidence tokens (~217 MB, Git LFS).'],
      ['features.parquet', 'One row per candidate; columns are the Features schema (list/dict columns JSON-encoded).'],
      ['embed_scores.parquet', 'candidate_id: str, plus production_ai / founding_engineer / product_mindset: float in 0..1.'],
      ['rubric_embeddings.npy', 'float32, shape (S, 768): one vector per JD intent statement.'],
      ['rubric_meta.json', '{cluster_name: [statement_index, ...]} for the 3 clusters.'],
      ['score_breakdown.parquet', '28 columns equal to the Breakdown schema; top rows persisted for audit.'],
    ]} />

    <H2 id="output">Output schema</H2>
    <Code>
{`# submission.csv
candidate_id: str      # "CAND_0077337"
rank: int              # 1 to 100, contiguous
score: float           # 6 decimal places, NON-INCREASING down the file
reasoning: str         # "Fit: <evidence>. Concern: <gaps>."
# constraints: exactly 100 rows; ties broken by candidate_id ascending

# submission_metadata.yaml
team_name, primary_contact, team_members
github_repo, sandbox_link
reproduce_command: "python rank.py --candidates ... --out ..."
compute: { platform, cpu_cores, ram_gb, python_version,
           uses_gpu_for_inference: false, has_network_during_ranking: false }
ai_tools_used: [ "Claude" ]
ai_usage_summary, methodology_summary
declarations: { read_submission_spec, code_is_original_work,
                no_collusion, honeypot_check_done, reproduction_tested }`}
    </Code>

    <H2 id="config">Config schema</H2>
    <Code>
{`# config/weights.yaml  (all scoring is config-driven, nothing hard-coded)
layers:        { universal: 0.60, jd: 0.40 }
universal:     { production_experience: 0.28, skill_depth: 0.22,
                 career_progression: 0.12, consistency: 0.13,
                 ownership: 0.13, external_validation: 0.12 }     # sum 1.0
jd:            { intent_graph: 0.45, archetype_fit: 0.30,
                 must_have_skills: 0.15, location_logistics: 0.10 }
skill_trust:   { endorsement_percentile_weight: 0.25, duration_months_weight: 0.30,
                 assessment_score_weight: 0.25, in_career_description_weight: 0.20,
                 duration_saturation_months: 36, proficiency_multiplier: {...} }
negative_fit:  { max_penalty: 0.25, anti_signal_dominance_threshold: 0.5,
                 rescued_if_retrieval_evidence: true }
confidence:    { coverage_weight: 0.45, consistency_weight: 0.30,
                 completeness_weight: 0.25, min_adjustment: 0.90, adjustment_range: 0.10 }
availability:  { floor: 0.80, ceiling: 1.05, recency_halflife_days: 120,
                 open_to_work_bonus: 0.04, dead_account: {...} }
yoe:           { ideal_min: 6, ideal_max: 8, acceptable_min: 4, acceptable_max: 12 }
elite:         { pool_size: 50, weights: { career_evidence: 0.40, intent_graph: 0.25,
                 archetype_fit: 0.20, skill_trust: 0.15 } }
tier_thresholds:{ tier_5: 0.78, tier_4: 0.60, tier_3: 0.42, tier_2: 0.25, tier_1: 0.10 }
retrieval:     { bm25_weight: 0.35, dense_weight: 0.65, shortlist_k: 3000 }
rerank:        { enabled: false }                # pruned by the baseline ladder

# config/rubric.yaml  (the JD, decomposed)
role:               { title, yoe_band, target_archetypes, location_tier1, ... }
intent_clusters:    { production_ai | founding_engineer | product_mindset:
                      { weight, statements: [...] } }
archetypes:         { <name>: { target_alignment, title_keywords, evidence_keywords } }
must_have_skills:   { family: [synonyms...] }     # 5 families
nice_to_have_skills:{ family: [synonyms...] }     # 6 families
anti_signals:       { computer_vision | speech | robotics | pure_academia: [terms...] }
soft_disqualifiers: [ { id, penalty | cap, ... } ]
product_company_industries / services_company_industries: [...]`}
    </Code>
  </>),
},

/* ============================ FUNCTION REFERENCE ============================ */
{
  id: 'functions', group: 'Schema & API', label: 'Function Reference',
  toc: [['entry','Entrypoints'],['core','Core scoring'],['defense','Defense & support']],
  body: (<>
    <H2 id="entry">Entrypoints & orchestration</H2>
    <Code>
{`# precompute.py
main()
    # Build every artifact in artifacts/ from candidates.jsonl.
    # GPU allowed; network allowed. Run once.

# rank.py
main()
    # Parse args, call run_pipeline, enforce the wall-clock budget,
    # report timing. CPU only, no network.

# src/pipeline.py
run_pipeline(candidates_path: Path, output_path: Path,
             top_n: int = 100, shortlist_k: int | None = None
            ) -> list[CandidateScore]
    # Load artifacts -> score all -> elite re-score -> MMR ->
    # generate reasoning -> persist breakdown -> write submission.csv.`}
    </Code>

    <H2 id="core">Core scoring</H2>
    <Code>
{`# src/features.py
extract_features(c: dict, rubric: dict) -> dict
    # Turn one raw candidate record into the ~56-field feature dict.

# src/scoring.py
score_candidate(f: dict, rubric: dict, wt: dict,
                embed_scores: dict | None = None,
                is_elite: bool = False) -> CandidateScore
_skill_trust(sk: dict, wt: dict) -> float
_universal_score(f, wt, rubric, traj_bonus) -> tuple[float, dict]
_jd_score(f, wt, rubric, embed_scores, arch_alignment) -> tuple[float, dict]
_intent_graph_score(embed_scores, f, rubric, wt) -> float
_availability_modifier(f: dict, wt: dict) -> float
_confidence(f: dict, audit_level: int, wt: dict) -> float
_negative_fit(f: dict, wt: dict) -> float
_elite_rescore(univ_components: dict, jd_components: dict, wt: dict) -> float
_to_tier(score: float, wt: dict) -> int`}
    </Code>

    <H2 id="defense">Defense & support</H2>
    <Code>
{`# src/auditor.py
audit(f: dict) -> tuple[int, list[str]]          # (level 0..3, reasons)
SEVERITY_PENALTY = {0: 1.00, 1: 0.97, 2: 0.80, 3: 0.0}

# src/archetype.py
score_archetypes(f: dict, rubric: dict) -> tuple[str, dict, float]
    # -> (best_archetype, affinity_probs, jd_alignment in 0..1)

# src/disqualifiers.py
apply_disqualifiers(f: dict, rubric: dict) -> tuple[float, list[str]]
    # -> (penalty_factor in (0,1], reasons)

# src/trajectory.py
trajectory_bonus(f: dict, weights: dict) -> tuple[float, str]   # max 0.05

# src/reasoning.py
generate_reasoning(f: dict, breakdown: dict) -> str
    # Citation-style "Fit: ... . Concern: ... ." from real fields only.

# src/util.py
load_rubric() -> dict ;  load_weights() -> dict
clamp(x, lo, hi) ;  safe_div(a, b) ;  tokenize(text)
contains_any(text, terms) -> bool ;  count_any(text, terms) -> int`}
    </Code>
  </>),
},

/* ============================ FILE-BY-FILE ============================ */
{
  id: 'files', group: 'Schema & API', label: 'File-by-file',
  toc: [['root','Top level'],['config','config/'],['src','src/'],['eval','eval/'],['rest','server, web, artifacts']],
  body: (<>
    <H2 id="root">Top level</H2>
    <Rows rows={[
      ['rank.py', 'Stage 2 entrypoint. Parses args, calls run_pipeline, enforces the wall-clock budget, writes submission.csv. CPU only, no network, no LLM.'],
      ['precompute.py', 'Stage 1 entrypoint. Builds every artifact (features, BGE embeddings, FAISS, BM25, rubric embeddings) from candidates.jsonl. GPU allowed.'],
      ['requirements.txt', 'Python dependencies (torch for precompute, sentence-transformers, faiss-cpu, rank-bm25, pandas, pyyaml, fastapi).'],
      ['submission.csv', 'The ranked top-100 output, in competition format.'],
      ['submission_metadata.yaml', 'Team, contact, reproduce command, compute profile, AI-tool disclosure, methodology summary, and declarations.'],
      ['README.md / SUMMARY.md', 'Human-facing overview, quick start, and the Git LFS instructions.'],
    ]} />

    <H2 id="config">config/</H2>
    <Rows rows={[
      ['config/rubric.yaml', 'The JD decomposed: intent clusters, archetypes, must / nice skill families, anti-signals, soft disqualifiers, and company-industry lists. The single source of truth; swap it to rank a new role.'],
      ['config/weights.yaml', 'All frozen scoring weights, tier thresholds, and modifier bounds. Nothing is hard-coded in source, so the model is tuned here and tested by the eval suite.'],
    ]} />

    <H2 id="src">src/</H2>
    <Rows rows={[
      ['src/features.py', 'Deterministic feature extraction. Turns a raw record into the ~56-field feature dict that the rank step scores from.'],
      ['src/scoring.py', 'The two-layer scorer and every modifier; defines CandidateScore and the breakdown dict.'],
      ['src/auditor.py', 'Graded L0 to L3 honeypot / consistency auditor. Only L3 hard-zeroes.'],
      ['src/archetype.py', 'Deterministic archetype affinity with the off-title domain gate (behavioral-twin defense).'],
      ['src/disqualifiers.py', 'Soft multiplicative disqualifier caps read from the rubric.'],
      ['src/trajectory.py', 'Small, positive-only career-progression bonus (never penalizes unconventional paths).'],
      ['src/reasoning.py', 'Citation-style reasoning assembled from real fields. No text generation, so no hallucination.'],
      ['src/retrieval.py', 'Hybrid BM25 + dense retrieval helpers for the shortlist.'],
      ['src/rerank.py', 'Optional cross-encoder re-rank, disabled by default and pruned by the baseline ladder.'],
      ['src/rubric.py', 'Loads the rubric and builds / saves the JD intent-statement embeddings.'],
      ['src/parsing.py', 'JSONL iteration and evidence-text construction from a record.'],
      ['src/pipeline.py', 'Orchestrates the whole rank step: load, score, elite re-score, MMR, reasoning, persist, write CSV.'],
      ['src/util.py', 'Shared helpers: load_rubric / load_weights, clamp, safe_div, tokenize, contains_any, count_any.'],
    ]} />

    <H2 id="eval">eval/</H2>
    <Rows rows={[
      ['eval/honeypot_audit.py', 'Asserts no honeypot reaches the shortlist.'],
      ['eval/trap_tests.py', 'Crafted inputs exercising each trap class.'],
      ['eval/counterfactuals.py', 'Minimal-pair ordering assertions (change one fact, check the move).'],
      ['eval/baseline_ladder.py', 'A to E ablation that decides which components stay.'],
      ['eval/weight_sensitivity.py', 'Ordering stability under +/-10% weight noise.'],
      ['eval/reasoning_qa.py', 'Verifies every reasoning clause maps to a real record field.'],
      ['eval/timing_test.py', 'Enforces the CPU wall-clock budget.'],
    ]} />

    <H2 id="rest">server/, web/, artifacts/</H2>
    <Rows rows={[
      ['server/main.py', 'Optional FastAPI demo server. Not required: the web app is fully static.'],
      ['web/', 'This documentation and the shortlist explorer. Vite + React; the top-100 data is baked into the bundle, so there is no backend and no network call.'],
      ['artifacts/', 'Precomputed indices and matrices (see Backend Schema, Artifacts). bm25.pkl is tracked via Git LFS.'],
    ]} />
  </>),
},

/* ============================ FEATURES ============================ */
{
  id: 'features', group: 'Reference', label: 'Deterministic Features',
  toc: [['philosophy','Philosophy'],['career','Career shape'],['domain','Domain evidence'],
        ['skills','Skill trust'],['anti','Anti-signals'],['avail','Availability'],['honeypot','Honeypot inputs']],
  body: (<>
    <H2 id="philosophy">Philosophy</H2>
    <p>Every text derived signal is computed once at precompute time, from observable data, and stored
      as a structured number in <code>features.parquet</code>. The rank step never re reads free text;
      it scores purely from this matrix. That makes the whole ranker deterministic and inspectable: you
      can open the parquet and see exactly why a candidate scored as they did. The catalog below is the
      complete set, by family, with the exact field names from <code>src/features.py</code>.</p>
    <Callout color={AMBER} label="Anti-stuffing principle">
      Listing a skill is cheap. Having it appear in a dated role description, backed by endorsements and
      an assessment score, is not. Features are built so the cheap version contributes almost nothing.
    </Callout>

    <H2 id="career">Career shape & ownership</H2>
    <Rows color={BLUE} title="Trajectory" source="src/features.py" rows={[
      ['n_roles', 'Number of roles in the career history.'],
      ['product_role_frac', 'Fraction of roles at product companies (software, SaaS, fintech, e-commerce, and similar). Drives production_experience and product_mindset.'],
      ['services_role_frac', 'Fraction at services / outsourcing firms. Reported as a concern; the disqualifier fires only when every role is services.'],
      ['shipping_verb_count', 'Count of shipping verbs (built, shipped, deployed, launched, owned, led, scaled, architected, ...) across descriptions.'],
      ['lead_signal', 'Leadership markers (lead, head, principal, staff, founder, mentored, ...) in titles and descriptions. Drives ownership.'],
      ['avg_tenure_months / short_stints', 'Average tenure and the count of roles under 18 months (the title-chaser signal).'],
      ['progression_delta', 'Seniority of the most recent role minus the oldest (history is recent-first). Drives career_progression.'],
      ['max_seniority / seniority_seq', 'Peak and per-role seniority rank (intern 0 to founder 6) from a keyword ladder.'],
    ]} />

    <H2 id="domain">Domain evidence (is this really an IR/ML person?)</H2>
    <Rows color={CYAN} title="Retrieval / ML signal" source="src/features.py" rows={[
      ['retrieval_evidence_hits', 'Hits on specific IR/ML-systems terms: retrieval, ranking, recommendation, embedding, semantic search, vector search, FAISS, Pinecone, NDCG, MRR, BM25, cross-encoder, and more.'],
      ['has_retrieval_evidence', 'True if there is at least 1 strong term, OR at least 3 soft terms (search, nlp, language model) paired with a real tech title. Soft terms count half, and only when a tech title is present.'],
      ['has_tech_title / tech_title_count', 'Whether any role title is genuinely ML / engineering, and how many. The behavioral-twin gate: vocabulary alone never qualifies an off-title candidate.'],
    ]} />

    <H2 id="skills">Skill trust (per-skill corroboration)</H2>
    <p>Each skill carries a corroboration profile rather than a bare proficiency label:</p>
    <Rows color={VIOLET} title="Per skill" source="src/features.py" rows={[
      ['endorse_pct', "Endorsement count as a percentile within the candidate's own skills (relative corroboration)."],
      ['dur', 'Months the skill was actually used. The strongest anti-stuffing signal.'],
      ['assess', 'Platform skill-assessment score, if present.'],
      ['in_desc', 'Token overlap between the skill name and the career text. Does the work back the claim?'],
      ['must_matched / nice_matched', 'Which of the 5 must-have and 6 nice-to-have skill families match, each with its best evidence row.'],
    ]} />
    <Callout color={AMBER}>
      A skill claimed "expert" with 0 months duration, 0 endorsements, and no description mention scores
      essentially zero, regardless of the proficiency word. The exact trust formula is in Scoring Model.
    </Callout>

    <H2 id="anti">Anti-signals (negative evidence)</H2>
    <Rows color={RED} title="Off-domain dominance" source="config/rubric.yaml" rows={[
      ['anti_hits.computer_vision', 'CV-dominated career (object detection, YOLO, segmentation, OpenCV, ...).'],
      ['anti_hits.speech', 'Speech / ASR / TTS dominated career.'],
      ['anti_hits.robotics', 'Robotics / ROS / SLAM / control-systems dominated career.'],
      ['anti_hits.pure_academia', 'Thesis / TA / coursework / academic-publication signals.'],
      ['anti_signal_frac', 'Anti-signal share of total signal. High without retrieval evidence is evidence against fit, but it is cancelled the moment real retrieval evidence appears.'],
    ]} />

    <H2 id="avail">Availability & external validation</H2>
    <Rows color={BLUE} title="Will they engage, is the profile credible?" source="redrob_signals" rows={[
      ['open_to_work, recruiter_response_rate, interview_completion_rate', 'Engagement signals feeding the bounded availability modifier.'],
      ['github_score, n_certifications, avg_assessment', 'External validation: code, certs, and assessment scores.'],
      ['last_active_days, notice_days, willing_to_relocate', 'Recency, notice period (feeds location/logistics), and relocation.'],
      ['best_edu_tier', 'Best education tier (tier_1 = 5 down to tier_5 = 1).'],
      ['coverage_sources', 'How many independent evidence sources corroborate the profile (0 to 6). Drives the confidence multiplier.'],
    ]} />

    <H2 id="honeypot">Honeypot raw inputs</H2>
    <p>The auditor consumes these physically checkable quantities. Only level 3 combinations hard zero.</p>
    <Rows color={RED} title="Impossibility inputs" source="src/auditor.py" rows={[
      ['expert_zero_dur', '"Expert" skills with 0 months duration. 3+ is an L3 signature; 1 to 2 is L2.'],
      ['earliest_work_year vs edu_start_min', 'Work timing vs education start. Starting work before graduation is common and is NOT flagged; only starting before education even begins is impossible.'],
      ['date_dur_mismatch', 'Stated duration far exceeds the start to end span. 2+ is L3, 1 is L2.'],
      ['future_dated', 'Roles starting more than a year in the future (L3).'],
      ['overlap_months', 'Implausible overlapping full-time roles. 18+ is L3, 12 to 18 is L2.'],
    ]} />
  </>),
},

/* ============================ RUBRIC ============================ */
{
  id: 'rubric', group: 'Reference', label: 'JD Decomposition',
  toc: [['one','One JD, one rubric'],['intent','Intent graph'],['arch','Archetypes'],
        ['skills','Skills'],['disq','Disqualifiers']],
  body: (<>
    <H2 id="one">One JD, one rubric</H2>
    <p>The job description is decomposed once, offline and LLM assisted, then hand reviewed, into
      <code>config/rubric.yaml</code>: the single source of truth for all scoring logic. No candidate
      data is ever shown to an LLM. The rubric is built only from the JD, and to rank for a different
      role you replace this one file and re run precompute.</p>

    <H2 id="intent">Intent graph (3 weighted clusters)</H2>
    <p>The JD's intent is modeled as three weighted clusters of natural language statements. At rank
      time candidate evidence is matched against the precomputed cluster embeddings; a breadth bonus
      (up to <code>0.15</code>) rewards being strong across all three.</p>
    <div className="glass" style={{ padding: '18px 20px', margin: '14px 0' }}>
      <p><Pill color={BLUE}>production_ai · 0.45</Pill> built and deployed retrieval / ranking /
        recommendation systems to real users; vector databases; NDCG / MRR evaluation; LLM integration.</p>
      <p><Pill color={CYAN}>founding_engineer · 0.30</Pill> owned a system end to end at an early
        startup; scrappy, ships a working version in a week then iterates; multiple hats across ML,
        product, and infra.</p>
      <p><Pill color={VIOLET}>product_mindset · 0.25</Pill> shipped ML to real users at a product
        company, measured by engagement or business metrics; opinions backed by systems actually built.</p>
    </div>

    <H2 id="arch">Archetypes (deterministic affinity)</H2>
    <p>Recruiters think "this person <em>is</em> a founding AI engineer", not "has skill X". Each
      candidate is mapped to the archetype they most resemble from title and evidence keywords, with a
      strong domain gate: off title candidates have their builder / engineer affinity cut to 5% and are
      pushed toward Consulting, so a Marketing Manager who wrote about recommendations does not score as
      an ML engineer. Each archetype has a fixed alignment to this role:</p>
    <Rows source="config/rubric.yaml · src/archetype.py" rows={[
      ['founding_ai_builder', 'alignment 1.00, the target.'],
      ['product_ml_engineer', 'alignment 0.92, the target.'],
      ['data_scientist', 'alignment 0.62.'],
      ['platform_backend_engineer', 'alignment 0.50, adjacent, rescuable by retrieval evidence.'],
      ['research_scientist', 'alignment 0.40, pure research without production is a JD disqualifier.'],
      ['consulting_ai_engineer', 'alignment 0.30, services-only is a soft disqualifier.'],
      ['academic_researcher', 'alignment 0.20.'],
    ]} />
    <p>JD alignment is computed as <code>0.5 × expected_alignment(over the archetype distribution) +
      0.5 × dominant_alignment</code>, so the gestalt and the single best fit both count.</p>

    <H2 id="skills">Skills</H2>
    <p><strong>Must have families</strong> (each expands to many synonyms, so "sentence-transformers",
      "bge", and "dense retrieval" all satisfy embeddings, but only when corroborated):</p>
    <p><Pill>embeddings</Pill><Pill>vector_search</Pill><Pill>python</Pill>
      <Pill>ranking_evaluation</Pill><Pill>retrieval</Pill></p>
    <p><strong>Nice to have families:</strong></p>
    <p><Pill color={CYAN}>llm_finetuning</Pill><Pill color={CYAN}>ltr</Pill>
      <Pill color={CYAN}>distributed_systems</Pill><Pill color={CYAN}>open_source</Pill>
      <Pill color={CYAN}>hr_tech</Pill><Pill color={CYAN}>nlp</Pill></p>

    <H2 id="disq">Disqualifiers (soft caps)</H2>
    <p>Only honeypot L3 hard zeroes. Everything else is a multiplicative cap that degrades gracefully
      if the rule is slightly wrong against the hidden labels:</p>
    <Rows color={RED} source="config/rubric.yaml · src/disqualifiers.py" rows={[
      ['off_domain_no_tech_title', '0.50x, no tech / ML role title anywhere (and 2+ roles). The behavioral-twin guard.'],
      ['services_consulting_only', '0.65x, every role at a pure services / outsourcing firm.'],
      ['pure_research_no_production', '0.60x, no product role, no shipping verbs, plus academic signal.'],
      ['cv_speech_robotics_dominant', '0.70x, anti-signal share over 0.5 and no retrieval evidence.'],
      ['inactive_no_current_role', '0.80x, inactive over 18 months, no current role, not open to work.'],
      ['title_chaser', '0.80x, 3+ short (<18mo) stints.'],
      ['too_junior', '0.70x, under 3 years total experience.'],
      ['outside_india_no_relocate', 'soft location cap 0.45, never zero.'],
    ]} />
  </>),
},

/* ============================ SCORING ============================ */
{
  id: 'scoring', group: 'Reference', label: 'Scoring Model',
  toc: [['formula','The formula'],['universal','Universal layer'],['jd','JD layer'],
        ['trust','Skill trust'],['mods','Penalties & modifiers'],['tiers','Tiers'],['head','Elite & MMR']],
  body: (<>
    <H2 id="formula">The formula</H2>
    <p>Defined in <code>src/scoring.py</code>, weights in <code>config/weights.yaml</code> (nothing is
      hard coded in source):</p>
    <Code>
{`base_fit = 0.60 * universal_score + 0.40 * jd_score

adjusted = clamp(base_fit - negative_fit, 0, 1)
           * confidence        # in [0.90, 1.00]
           * availability      # in [0.80, 1.05]

final    = clamp(adjusted * honeypot_penalty * disqualifier, 0, 1)
           # honeypot_penalty: L0 1.00 / L1 0.97 / L2 0.80 / L3 0.00`}
    </Code>
    <p>Blending JD agnostic quality with role specific alignment keeps the ranker from overfitting to
      JD phrasing while still rewarding genuine fit.</p>

    <H2 id="universal">Universal layer (0.60)</H2>
    <p>JD agnostic quality. Six components, weights sum to 1.0:</p>
    <Rows color={BLUE} source="config/weights.yaml" rows={[
      ['production_experience · 0.28', '0.4·product_role_frac + 0.4·(shipping_verbs/8 capped) + 0.2·yoe_fit.'],
      ['skill_depth · 0.22', '0.7·trust-weighted must-have coverage + 0.3·avg_assessment.'],
      ['career_progression · 0.12', 'seniority delta (capped) + small trajectory bonus. Kept low on purpose.'],
      ['consistency · 0.13', '0.6·(1 - short-stint fraction) + 0.4·(avg_tenure/36 capped).'],
      ['ownership · 0.13', 'lead_signal / 8, capped at 1.'],
      ['external_validation · 0.12', '0.6·github + 0.3·certs + 0.1·assessment.'],
    ]} />

    <H2 id="jd">JD layer (0.40)</H2>
    <Rows color={CYAN} source="config/weights.yaml" rows={[
      ['intent_graph · 0.45', 'Weighted mean of the 3 cluster scores + breadth bonus (0.15 if strong in all three).'],
      ['archetype_fit · 0.30', 'The archetype JD alignment described in JD Decomposition.'],
      ['must_have_skills · 0.15', 'Mean trust score over the matched must-have families.'],
      ['location_logistics · 0.10', '0.7·location + 0.3·notice. India tier-1 1.00, other India 0.85, outside+relocate 0.70, outside no-relocate 0.45. Notice: <=30d 1.00, <=60d 0.85, <=90d 0.65, else 0.40.'],
    ]} />

    <H2 id="trust">Skill trust (anti keyword-stuffing)</H2>
    <p>Each matched skill gets a single trust score, then a proficiency multiplier:</p>
    <Code>
{`trust = ( 0.25 * endorsement_percentile
        + 0.30 * min(duration, 36) / 36       # strongest signal
        + 0.25 * assessment / 100
        + 0.20 * in_description_overlap ) * proficiency_mult

proficiency_mult: beginner 0.40 / intermediate 0.70 / advanced 0.90 / expert 1.00`}
    </Code>
    <p>Duration credit saturates at 3 years. A zero duration, zero endorsement, description absent
      "expert" skill therefore lands near zero even with the 1.00 multiplier, which is exactly how
      stuffers collapse.</p>

    <H2 id="mods">Penalties & modifiers</H2>
    <Rows source="config/weights.yaml · src/scoring.py" rows={[
      ['negative_fit', 'Subtracted before modifiers, capped at 0.25, and only when anti-signal share exceeds 0.5. Fully cancelled if any real retrieval evidence is present.'],
      ['confidence', 'In [0.90, 1.00]. 0.45·coverage_sources + 0.30·(auditor severity inverse) + 0.25·profile_completeness. Rewards profiles corroborated by many independent sources.'],
      ['availability', 'In [0.80, 1.05]. Response rate, interview completion, saves, and recency (120-day half-life), plus a 0.04 open-to-work bonus. A genuinely dead account (inactive >270d, response <0.05, not open) is capped harder at 0.55. Bounded so it never buries a strong candidate.'],
      ['trajectory_bonus', 'At most 0.05, added to progression. Never a penalty: top candidates often zig-zag (research to startup to founder).'],
    ]} />

    <H2 id="tiers">Tiers (graded relevance for NDCG)</H2>
    <p>The final score maps to an interpretable tier, calibrated for the graded NDCG metric:</p>
    <Rows source="config/weights.yaml" rows={[
      ['Tier 5 · Exceptional', 'score >= 0.78'],
      ['Tier 4 · Strong', '0.60 to 0.78'],
      ['Tier 3 · Good', '0.42 to 0.60'],
      ['Tier 2 · Marginal', '0.25 to 0.42'],
      ['Tier 1 · Weak', '0.10 to 0.25'],
      ['Tier 0 · Disqualified', 'below 0.10 (or an L3 honeypot)'],
    ]} />

    <H2 id="head">Elite re-score & MMR diversity</H2>
    <p>NDCG@10 is half the metric, so the top 50 are re scored with a precision tuned head
      (<code>career_evidence 0.40, intent_graph 0.25, archetype_fit 0.20, skill_trust 0.15</code>) and
      blended <code>0.70 elite + 0.30 base</code> to avoid overfitting the head. Then Maximal Marginal
      Relevance (<code>lambda = 0.7</code> over the 10 sub score dimensions) diversifies the head, so the
      shortlist is not ten near-identical profiles.</p>
  </>),
},

/* ============================ DEFENSES ============================ */
{
  id: 'defenses', group: 'Quality', label: 'Adversarial Defenses',
  toc: [['traps','Four trap classes'],['auditor','Honeypot auditor'],['levels','Severity levels']],
  body: (<>
    <H2 id="traps">Four trap classes, four defenses</H2>
    <div style={{ display: 'grid', gap: 12, margin: '14px 0' }}>
      {[
        [AMBER, 'Keyword stuffers', 'HR Manager with 9 self-reported AI skills at "expert", zero duration.',
          'Skill trust = endorsement x duration x assessment x description-match, times a proficiency multiplier. Unstanced claims collapse to near zero.'],
        ['#64748b', 'Behavioral twins', 'Off-title candidate using AI vocabulary without AI work.',
          'Title-domain gate: no ML / tech title cuts archetype affinity to 5%, pushes toward Consulting, and applies a 0.50x disqualifier. Vocabulary alone never qualifies.'],
        [BLUE, 'Plain-language Tier-5', 'A strong engineer who writes "built a recommendation system", not "deployed FAISS".',
          'Description-first extraction plus IR vocabulary plus the semantic embedding layer rescue them from keyword-only misses.'],
        [RED, 'Impossible profiles', 'Employment before education begins; tenure exceeding company age; expert skills with zero use.',
          'Graded L0 to L3 auditor; only physically impossible (L3) hard zeroes.'],
      ].map(([c, t, d, def_]) => (
        <div key={t} className="glass" style={{ padding: '16px 18px' }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: c }}>{t}</p>
          <p style={{ fontSize: 14, color: '#3f3f46', margin: '6px 0', lineHeight: 1.6 }}>{d}</p>
          <p style={{ fontSize: 13.5, color: '#52525b', lineHeight: 1.6 }}><strong style={{ color: c }}>Defense. </strong>{def_}</p>
        </div>
      ))}
    </div>

    <H2 id="auditor">The honeypot auditor</H2>
    <p>The auditor (<code>src/auditor.py</code>) returns a graded severity rather than a boolean, so a
      real candidate is never disqualified over rounding noise. It is deliberately conservative: the
      one thing the dataset scan proved common, starting a job before graduating (about 8,800
      candidates), is explicitly never flagged.</p>

    <H2 id="levels">Severity levels (exact rules)</H2>
    <Rows source="src/auditor.py" rows={[
      ['L3 (score 0.00)', 'Any of: a future-dated role; work began before education even started; 18+ months of overlapping full-time roles; summed tenure exceeds stated experience by >5 years; 3+ "expert" skills with 0 months; 2+ roles whose duration far exceeds their date span.'],
      ['L2 (x0.80)', '1 to 2 expert-zero-duration skills; one duration/date mismatch; tenure exceeds experience by >2.5 years; 12 to 18 months of overlap.'],
      ['L1 (x0.97)', 'Minor tenure/experience mismatch or minor overlap (rounding noise).'],
      ['L0 (x1.00)', 'Clean.'],
    ]} />
    <Callout color={GREEN}>
      Result: 3,492 honeypots caught pool wide, and zero L2 or L3 profiles in the top 100.
    </Callout>
  </>),
},

/* ============================ EVALUATION ============================ */
{
  id: 'evaluation', group: 'Quality', label: 'Evaluation',
  toc: [['principle','Governing principle'],['suite','The suite'],['ladder','Baseline ladder'],['results','Results']],
  body: (<>
    <H2 id="principle">Governing principle</H2>
    <p>Every component must beat its baseline rung or it is cut. Nothing stays because it sounds clever;
      it stays because an ablation shows it helps. This is how the cross encoder ended up disabled.</p>

    <H2 id="suite">The suite</H2>
    <Rows source="eval/" rows={[
      ['honeypot_audit.py', 'Verifies no honeypot survives into the shortlist.'],
      ['trap_tests.py', 'Exercises each trap class with crafted inputs (stuffer to 0.000, plain-language Tier-5 surfaced).'],
      ['counterfactuals.py', 'Minimal-pair tests: change one fact, assert the ranking moves the right way (6/6).'],
      ['baseline_ladder.py', 'A to E ablation; prune any rung that does not improve the metric.'],
      ['weight_sensitivity.py', 'Perturb weights +/-10% over 50 trials and measure ordering stability.'],
      ['reasoning_qa.py', 'Checks every reasoning clause maps to a real record field (no hallucination).'],
      ['timing_test.py', 'Enforces the CPU wall-clock budget.'],
    ]} />

    <H2 id="ladder">The baseline ladder (A to E)</H2>
    <p>Each rung adds capability over the last: A lexical baseline, B + features, C + two-layer scoring,
      D + archetypes and intent graph, E + cross encoder re-rank. The result <strong>D &ge; E</strong> means
      the cross encoder did not improve ranking quality, so it was pruned. Simpler and faster won, and
      the model is honest about it.</p>

    <H2 id="results">Results</H2>
    <ul>
      <li>Official validator (<code>validate_submission.py</code>): <strong>PASS</strong>.</li>
      <li>Honeypot audit, top 100: <strong>0 L3, 0 L2</strong>.</li>
      <li>Counterfactuals: <strong>6 / 6 pairs hold</strong>.</li>
      <li>Weight sensitivity: <strong>100% top-10 ordering stability</strong> under +/-10% noise.</li>
      <li>Baseline ladder: <strong>D &ge; E</strong>, cross encoder pruned.</li>
      <li>CPU wall clock, 100K: <strong>34 s</strong>.</li>
    </ul>
  </>),
},

/* ============================ DECISIONS ============================ */
{
  id: 'decisions', group: 'Operations', label: 'Design Decisions',
  toc: [['why','Why these choices'],['tradeoffs','Trade-offs we accepted'],['ai','Use of AI tools']],
  body: (<>
    <H2 id="why">Why these choices (for the reviewer)</H2>
    <p>Each major decision traces to a fact about the data or the metric, not to taste:</p>
    <Rows source="design rationale" rows={[
      ['Soft caps, not hard filters', '75% of the pool is India based and IT Services touches 88k histories. A hard filter on either would delete huge swaths of valid candidates, so every negative except an impossible profile is a bounded multiplier.'],
      ['Only L3 zeroes', 'The dataset has real, messy data. Hard-zeroing on any inconsistency would punish honest candidates, so only physically impossible profiles are removed.'],
      ['Two layers (0.6 / 0.4)', 'A pure JD-match overfits to wording and rewards stuffers. Blending in JD-agnostic quality keeps genuinely strong engineers near the top even when their phrasing differs.'],
      ['Trust-weighted skills', 'Self-reported skills are the primary attack surface. Weighting by corroboration is what actually defeats the stuffer pool.'],
      ['Archetype thinking', 'Recruiters reason about who a person is. Modeling archetypes (with a domain gate) catches behavioral twins that a skill checklist would pass.'],
      ['Bounded availability', 'Engagement signals are useful tie-breakers but noisy; bounding them to [0.80, 1.05] means they never outweigh actual evidence of ability.'],
      ['Cross encoder pruned', 'The baseline ladder showed it did not help (D >= E). Keeping it would add latency and complexity for no gain, so it is off.'],
      ['Citation reasoning', 'A submission is only trustworthy if its explanations are. Assembling text from real fields makes hallucination structurally impossible.'],
      ['MMR diversity at the head', 'NDCG@10 is half the metric. A head of ten near-identical profiles is fragile; diversity over the sub-score space hedges against a single archetype being mis-calibrated.'],
    ]} />

    <H2 id="tradeoffs">Trade-offs we accepted</H2>
    <ul>
      <li>We precompute embeddings offline rather than embed at rank time. This trades a one-time GPU
        pass for a fast, deterministic, network-free rank step, which the constraints reward.</li>
      <li>We prefer recall-friendly soft terms (search, nlp) at half weight rather than ignoring them,
        accepting a little noise to rescue plain-language Tier-5 candidates.</li>
      <li>We keep career_progression weighted low (0.12) because unconventional paths are common and we
        never want to punish them.</li>
    </ul>

    <H2 id="ai">Use of AI tools (disclosure)</H2>
    <p>Claude Code was used for architecture discussion, code review, and implementation help, and the
      JD rubric in <code>config/rubric.yaml</code> was produced by offline, LLM assisted decomposition of
      the job description, then hand reviewed and committed. <strong>No candidate data was ever fed to any
      LLM,</strong> and <strong>all candidate scoring at rank time is fully deterministic with no LLM
      calls.</strong></p>
  </>),
},

/* ============================ REPRODUCE ============================ */
{
  id: 'reproduce', group: 'Operations', label: 'Reproduce & Run',
  toc: [['layout','Repo layout'],['lfs','Git LFS'],['steps','Run it'],['compute','Compute profile'],
        ['format','Submission format'],['web','Run the web app']],
  body: (<>
    <H2 id="layout">Repo layout</H2>
    <Code>
{`redrob-ranker/
  precompute.py        # Stage 1 - GPU ok, builds artifacts/
  rank.py              # Stage 2 - CPU, <=5 min, writes submission.csv
  config/
    rubric.yaml        # JD decomposition (single source of truth)
    weights.yaml       # frozen scoring weights
  src/
    features.py        # deterministic feature extraction
    scoring.py         # two-layer model + modifiers
    auditor.py         # graded L0-L3 honeypot checks
    archetype.py  disqualifiers.py  reasoning.py
    trajectory.py  retrieval.py  rerank.py  pipeline.py
  eval/                # honeypot, traps, counterfactuals, ladder, timing
  artifacts/           # precomputed indices + feature matrix (Git LFS)
  web/                 # this app (static; data baked into the bundle)`}
    </Code>

    <H2 id="lfs">Git LFS (read this first)</H2>
    <p>The large precomputed artifacts are tracked with <strong>Git LFS</strong>, most importantly
      <code>artifacts/bm25.pkl</code> (about 217 MB). A plain <code>git clone</code> fetches only small
      pointer files for these, so you must pull the real binaries before running the rank step:</p>
    <Code>
{`git lfs install        # one-time, enables LFS on your machine
git clone <repo-url>   # or: cd into an existing clone
git lfs pull           # downloads bm25.pkl and the other LFS artifacts`}
    </Code>
    <Callout color={AMBER} label="If you cannot use Git LFS">
      You do not need the committed binaries at all: running <code>precompute.py</code> regenerates every
      artifact in <code>artifacts/</code> (including <code>bm25.pkl</code>) from <code>candidates.jsonl</code>.
      LFS is only there so the reviewer can skip the GPU precompute and go straight to the CPU rank step.
    </Callout>

    <H2 id="steps">Run it</H2>
    <Code>
{`# 1 - install
pip install -r requirements.txt

# 2 - get artifacts: EITHER pull the committed ones via Git LFS ...
git lfs pull
#     ... OR regenerate them (offline, GPU ok):
python precompute.py --candidates ./candidates.jsonl

# 3 - rank (CPU, <=5 min, no network): writes submission.csv
python rank.py --candidates ./candidates.jsonl --out ./submission.csv`}
    </Code>
    <Callout color={BLUE} label="Reproduce command">
      <code>python rank.py --candidates ./candidates.jsonl --out ./submission.csv</code>
    </Callout>

    <H2 id="compute">Compute profile</H2>
    <ul>
      <li>CPU only at rank time, 8 cores, 16 GB RAM, no network, no LLM calls.</li>
      <li>GPU used for precompute only (BGE embeddings + FAISS).</li>
      <li>Rank wall clock: about <strong>34 s</strong> on 100K candidates with the precomputed matrix.</li>
      <li>Python 3.13, torch (precompute), sentence-transformers, faiss-cpu, rank-bm25.</li>
    </ul>

    <H2 id="format">Submission format</H2>
    <p>CSV with columns <code>candidate_id, rank, score, reasoning</code>; 100 rows; score non
      increasing; ties broken by <code>candidate_id</code> ascending. Validated by the organizer's
      <code>validate_submission.py</code> (PASS). Use the Download CSV button on the shortlist to export
      the exact file.</p>

    <H2 id="web">Run the web app</H2>
    <Code>
{`cd web
npm install
npm run dev      # http://localhost:5173`}
    </Code>
    <p>The app imports the top-100 result (with breakdowns) directly into the bundle, so it renders the
      submission with no backend and no network call.</p>
  </>),
},
]

const GROUP_ORDER = ['Getting Started', 'Schema & API', 'Reference', 'Quality', 'Operations']

/* ── main component ───────────────────────────────────────────────────── */

export default function Docs({ onClose }) {
  const [activeId, setActiveId] = useState(DOCS[0].id)
  const [activeAnchor, setActiveAnchor] = useState(null)
  const scrollRef = useRef(null)

  const doc = DOCS.find(d => d.id === activeId) || DOCS[0]
  const grouped = GROUP_ORDER.map(g => [g, DOCS.filter(d => d.group === g)]).filter(([, d]) => d.length)

  const onScroll = useCallback(() => {
    const cont = scrollRef.current
    if (!cont) return
    const top = cont.scrollTop + 130
    let current = doc.toc[0]?.[0] ?? null
    for (const [id] of doc.toc) {
      const el = document.getElementById(id)
      if (el && el.offsetTop <= top) current = id
    }
    setActiveAnchor(current)
  }, [doc])

  useEffect(() => {
    setActiveAnchor(doc.toc[0]?.[0] ?? null)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [activeId]) // eslint-disable-line

  function go(id) { setActiveId(id) }
  function scrollToAnchor(anchor) {
    const el = document.getElementById(anchor)
    const cont = scrollRef.current
    if (el && cont) cont.scrollTo({ top: el.offsetTop - 24, behavior: 'smooth' })
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'var(--bg)',
      display: 'flex', flexDirection: 'column', animation: 'fade-in 0.25s ease' }}>
      {/* top bar */}
      <div style={{ height: 58, flexShrink: 0, borderBottom: '1px solid var(--border)',
        background: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(14px)',
        display: 'flex', alignItems: 'center', gap: 14, padding: '0 22px' }}>
        <button onClick={onClose} className="btn-press" style={{
          display: 'flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 9,
          background: '#fff', border: '1px solid #d9dde2', color: '#111',
          fontSize: 13, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
          <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
          Back to site
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke={BLUE} strokeWidth="1.6">
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <line x1="8" y1="8" x2="16" y2="8" strokeLinecap="round" />
            <line x1="8" y1="12" x2="16" y2="12" strokeLinecap="round" />
            <line x1="8" y1="16" x2="13" y2="16" strokeLinecap="round" />
          </svg>
          <span style={{ fontWeight: 700, fontSize: 15, color: '#111' }}>Veri<span style={{ color: BLUE }}>dex</span> Docs</span>
        </div>
        <span style={{ marginLeft: 'auto', fontSize: 13, color: '#666' }} className="hide-sm">
          Evidence-grounded candidate ranking
        </span>
      </div>

      {/* body */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {/* sidebar */}
        <aside className="hide-sm" style={{ width: 252, flexShrink: 0,
          borderRight: '1px solid var(--border)', overflowY: 'auto', padding: '22px 14px', background: '#fcfcfd' }}>
          {grouped.map(([group, docs]) => (
            <div key={group} style={{ marginBottom: 20 }}>
              <p style={{ fontSize: 10.5, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase',
                letterSpacing: '0.1em', padding: '0 12px', marginBottom: 8 }}>{group}</p>
              {docs.map(d => (
                <div key={d.id} className={`doc-link ${d.id === activeId ? 'active' : ''}`} onClick={() => go(d.id)}>
                  {d.label}
                </div>
              ))}
            </div>
          ))}
        </aside>

        {/* content */}
        <main ref={scrollRef} onScroll={onScroll} className="docs-scroll" style={{
          flex: 1, minWidth: 0, overflowY: 'auto', padding: '46px clamp(24px, 5vw, 76px) 120px' }}>
          <div className="doc-body" style={{ maxWidth: 800, margin: '0 auto' }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: BLUE, textTransform: 'uppercase',
              letterSpacing: '0.12em', marginBottom: 6, fontFamily: "'Inter', sans-serif" }}>{doc.group}</p>
            {doc.body}
            <DocNav activeId={activeId} go={go} />
          </div>
        </main>

        {/* on this page */}
        <aside className="hide-sm" style={{ width: 212, flexShrink: 0,
          borderLeft: '1px solid var(--border)', overflowY: 'auto', padding: '48px 18px' }}>
          <p style={{ fontSize: 10.5, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase',
            letterSpacing: '0.1em', marginBottom: 12 }}>On this page</p>
          {doc.toc.map(([id, label]) => (
            <div key={id} className={`toc-link ${activeAnchor === id ? 'active' : ''}`}
              onClick={() => scrollToAnchor(id)}>{label}</div>
          ))}
        </aside>
      </div>
    </div>
  )
}

function DocNav({ activeId, go }) {
  const i = DOCS.findIndex(d => d.id === activeId)
  const prev = DOCS[i - 1], next = DOCS[i + 1]
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, marginTop: 56,
      paddingTop: 24, borderTop: '1px solid var(--border)' }}>
      {prev ? (
        <button onClick={() => go(prev.id)} className="glass glass-hov btn-press" style={{
          textAlign: 'left', padding: '14px 18px', cursor: 'pointer', maxWidth: '48%' }}>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>Previous</span>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: '#111', marginTop: 3 }}>{prev.label}</div>
        </button>
      ) : <span />}
      {next ? (
        <button onClick={() => go(next.id)} className="glass glass-hov btn-press" style={{
          textAlign: 'right', padding: '14px 18px', cursor: 'pointer', maxWidth: '48%' }}>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>Next</span>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: '#111', marginTop: 3 }}>{next.label}</div>
        </button>
      ) : <span />}
    </div>
  )
}
