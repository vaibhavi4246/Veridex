import { useState, useEffect, useRef } from 'react'
import Docs from './Docs'
import resultsData from './results.json'

const RESULTS = resultsData.results || []
const POOL_STATS = resultsData.stats || null
const TIER_LABEL = { 5:'Tier 5', 4:'Tier 4', 3:'Tier 3', 2:'Tier 2', 1:'Tier 1', 0:'Tier 0' }
const TIER_DESC  = { 5:'Exceptional', 4:'Strong', 3:'Good', 2:'Marginal', 1:'Weak', 0:'Disqualified' }

function useInView(threshold = 0.18) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) setVisible(true) },
      { threshold }
    )
    if (ref.current) obs.observe(ref.current)
    return () => obs.disconnect()
  }, [threshold])
  return [ref, visible]
}

/* ── Pipeline SVG ─────────────────────────────────────────────────────── */

const PIPE_STEPS = [
  { label: 'candidates\n.jsonl',    sub: '100K profiles',  c: '#0070f3' },
  { label: 'Feature\nExtraction',   sub: '56 features',    c: '#0070f3' },
  { label: 'Honeypot\nAudit',       sub: 'L0-L3 graded',   c: '#d97706' },
  { label: 'Two-Layer\nScoring',    sub: '0.6U + 0.4JD',   c: '#0070f3' },
  { label: 'Elite Pool\nRe-score',  sub: 'NDCG@10 head',   c: '#0891b2' },
  { label: 'submission\n.csv',      sub: 'Top-100 ranked', c: '#0070f3' },
]

const NODE_W = 108, NODE_H = 72, GAP = 38, PAD = 14
const totalW = PAD * 2 + PIPE_STEPS.length * NODE_W + (PIPE_STEPS.length - 1) * GAP
const CY = 54

function nodeX(i) { return PAD + i * (NODE_W + GAP) }

function PipelineSVG({ on }) {
  return (
    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <svg viewBox={`0 0 ${totalW} 108`} style={{ minWidth: 680, width: '100%', maxWidth: 900, display: 'block', margin: '0 auto' }}>
        {PIPE_STEPS.slice(0, -1).map((s, i) => {
          const x1 = nodeX(i) + NODE_W, x2 = nodeX(i + 1)
          return (
            <g key={i}>
              <line x1={x1} y1={CY} x2={x2} y2={CY} stroke="rgba(0,112,243,0.08)" strokeWidth="1.5" />
              {on && (
                <line x1={x1} y1={CY} x2={x2} y2={CY}
                  stroke="#0070f3" strokeWidth="1.2" strokeDasharray="5 5"
                  className="pipe-line" style={{ animationDelay: `${i * 0.18}s` }} />
              )}
              <polygon points={`${x2 - 1},${CY - 5} ${x2 + 7},${CY} ${x2 - 1},${CY + 5}`}
                fill="#0070f3" opacity={on ? 0.55 : 0.12} style={{ transition: 'opacity 0.5s' }} />
              {on && (
                <circle r="2.5" fill="#0070f3" style={{ filter: 'drop-shadow(0 0 4px #0070f3)' }}>
                  <animateMotion dur={`${1.4 + i * 0.05}s`} begin={`${i * 0.25}s`}
                    repeatCount="indefinite" path={`M ${x1} ${CY} L ${x2 - 8} ${CY}`} />
                </circle>
              )}
            </g>
          )
        })}
        {PIPE_STEPS.map((s, i) => {
          const x = nodeX(i)
          const lines = s.label.split('\n')
          return (
            <g key={i} style={{
              opacity: on ? 1 : 0, transform: on ? 'none' : 'translateY(8px)',
              transition: `opacity 0.55s ${i * 0.09}s, transform 0.55s ${i * 0.09}s`,
            }}>
              {on && <rect x={x - 3} y={CY - NODE_H / 2 - 3} width={NODE_W + 6} height={NODE_H + 6}
                rx="15" fill="none" stroke={s.c} strokeWidth="0.8" opacity="0.15" />}
              <rect x={x} y={CY - NODE_H / 2} width={NODE_W} height={NODE_H}
                rx="12" fill="#ffffff" stroke={s.c} strokeWidth="1"
                opacity={on ? 1 : 0.25} style={{ transition: `opacity 0.5s ${i * 0.09}s` }} />
              <text x={x + 7} y={CY - NODE_H / 2 + 13} fill={s.c} fontSize="8" opacity="0.45"
                fontFamily="'IBM Plex Mono', monospace" fontWeight="600">{String(i + 1).padStart(2, '0')}</text>
              {lines.map((ln, li) => (
                <text key={li} x={x + NODE_W / 2} y={CY - 5 + li * 13}
                  textAnchor="middle" fill={on ? '#111111' : s.c}
                  fontSize="10.5" fontWeight="600" fontFamily="'Inter', sans-serif"
                  style={{ transition: `fill 0.4s ${i * 0.09}s` }}>{ln}</text>
              ))}
              <text x={x + NODE_W / 2} y={CY + 22} textAnchor="middle"
                fill={s.c} fontSize="8.5" opacity="0.6" fontFamily="'Inter', sans-serif">{s.sub}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/* ── Trap SVGs ────────────────────────────────────────────────────────── */

function StufferSVG() {
  return (
    <svg viewBox="0 0 72 72" width={64} height={64} fill="none">
      <rect x="16" y="10" width="36" height="48" rx="5" stroke="#d97706" strokeWidth="1.3" />
      <line x1="24" y1="24" x2="44" y2="24" stroke="#d97706" strokeWidth="1" opacity=".4" />
      <line x1="24" y1="31" x2="44" y2="31" stroke="#d97706" strokeWidth="1" opacity=".4" />
      <line x1="24" y1="38" x2="36" y2="38" stroke="#d97706" strokeWidth="1" opacity=".4" />
      <text x="5"  y="18" fill="#d97706" fontSize="7" fontWeight="700" opacity=".55">AI</text>
      <text x="55" y="14" fill="#d97706" fontSize="7" fontWeight="700" opacity=".45">ML</text>
      <text x="2"  y="54" fill="#d97706" fontSize="6.5" fontWeight="700" opacity=".4">RAG</text>
      <text x="55" y="58" fill="#d97706" fontSize="6.5" fontWeight="700" opacity=".45">NLP</text>
      <line x1="50" y1="46" x2="64" y2="60" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="64" y1="46" x2="50" y2="60" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

function TwinSVG() {
  return (
    <svg viewBox="0 0 72 72" width={64} height={64} fill="none">
      <circle cx="20" cy="22" r="9" stroke="#64748b" strokeWidth="1.2" />
      <path d="M10 46 Q20 34 30 46" stroke="#64748b" strokeWidth="1.2" />
      <text x="11" y="60" fill="#64748b" fontSize="5.5" fontWeight="600">HR Mgr</text>
      <circle cx="52" cy="22" r="9" stroke="#0070f3" strokeWidth="1.2" />
      <path d="M42 46 Q52 34 62 46" stroke="#0070f3" strokeWidth="1.2" />
      <text x="40" y="60" fill="#0070f3" fontSize="5.5" fontWeight="600">ML Eng</text>
      <path d="M36 28 l3.5-1.5 3.5 1.5v4c0 2.5-3.5 4.5-3.5 4.5s-3.5-2-3.5-4.5z"
        fill="none" stroke="#0070f3" strokeWidth="1.2" />
    </svg>
  )
}

function HoneypotSVG() {
  return (
    <svg viewBox="0 0 72 72" width={64} height={64} fill="none">
      <rect x="8" y="12" width="56" height="48" rx="6"
        stroke="#dc2626" strokeWidth="1.2" strokeDasharray="4 3" />
      <line x1="8" y1="26" x2="64" y2="26" stroke="#dc2626" strokeWidth="0.8" opacity=".35" />
      <text x="36" y="22" textAnchor="middle" fill="#dc2626" fontSize="7" fontWeight="700">IMPOSSIBLE</text>
      <text x="36" y="40" textAnchor="middle" fill="#dc2626" fontSize="7" opacity=".65">Employed: 2020</text>
      <text x="36" y="51" textAnchor="middle" fill="#dc2626" fontSize="7" opacity=".65">Graduated: 2025</text>
      <path d="M54 4 l6 11 H48 z" fill="#dc2626" opacity=".85" />
      <text x="59.5" y="13" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="900">!</text>
    </svg>
  )
}

function GemSVG() {
  return (
    <svg viewBox="0 0 72 72" width={64} height={64} fill="none">
      <line x1="8"  y1="16" x2="64" y2="16" stroke="#52525b" strokeWidth="1.5" opacity=".5" />
      <line x1="8"  y1="24" x2="56" y2="24" stroke="#52525b" strokeWidth="1.5" opacity=".4" />
      <line x1="8"  y1="32" x2="60" y2="32" stroke="#52525b" strokeWidth="1.5" opacity=".35" />
      <line x1="8"  y1="56" x2="50" y2="56" stroke="#52525b" strokeWidth="1"   opacity=".3" />
      <path d="M36 42 L26 54 H46 z" fill="none" stroke="#0070f3" strokeWidth="1.2" opacity=".3" />
      <circle cx="36" cy="38" r="12" fill="none" stroke="#0070f3" strokeWidth="1.3" opacity=".35" strokeDasharray="3 2" />
      <polygon points="36,30 38.5,36 45,36 39.8,39.8 41.8,46 36,42 30.2,46 32.2,39.8 27,36 33.5,36"
        fill="#0070f3" opacity=".8" />
    </svg>
  )
}

/* ── Score bar ────────────────────────────────────────────────────────── */

function Bar({ label, value, color, delay, on }) {
  return (
    <div className="mb-3">
      <div className="flex justify-between mb-1.5" style={{ fontSize: 13 }}>
        <span style={{ color: '#666666' }}>{label}</span>
        <span style={{ color, fontWeight: 600 }}>{Math.round(value * 100)}%</span>
      </div>
      <div style={{ height: 6, background: 'rgba(0,112,243,0.07)', borderRadius: 8, overflow: 'hidden' }}>
        <div className="bar-fill" style={{
          height: '100%', background: color,
          width: on ? `${value * 100}%` : '0%',
          transitionDelay: `${delay}s`,
        }} />
      </div>
    </div>
  )
}

/* ── Candidate card ───────────────────────────────────────────────────── */

function generateOutreach(cs) {
  const arch = (cs.breakdown?.archetype || 'senior ai engineer').replace(/_/g, ' ')
  const firstLine = (cs.reasoning || '').split('.')[0]?.trim() || 'your background in AI engineering'
  return `Hi,\n\nI came across your profile and was struck by ${firstLine}.\n\nWe're hiring a ${arch} to join our founding team, and your experience stands out.\n\nWould you be open to a quick 15-minute call this week?\n\nBest regards`
}

function CandidateCard({ cs, expanded, onToggle, stability, customScore, compareChecked, onCompareToggle }) {
  const bd = cs.breakdown || {}
  const displayScore = customScore !== undefined ? customScore : (cs.score ?? 0)
  const scoreShifted = customScore !== undefined && Math.abs(customScore - (cs.score ?? 0)) > 0.0005
  const borderCol = expanded ? 'rgba(0,112,243,0.25)' : 'rgba(0,112,243,0.10)'
  const stabColor  = stability >= 80 ? '#0070f3' : stability >= 50 ? '#d97706' : '#dc2626'
  const stabBg     = stability >= 80 ? 'rgba(0,112,243,0.08)' : stability >= 50 ? 'rgba(217,119,6,0.08)' : 'rgba(220,38,38,0.08)'
  const stabBorder = stability >= 80 ? 'rgba(0,112,243,0.2)'  : stability >= 50 ? 'rgba(217,119,6,0.2)'  : 'rgba(220,38,38,0.2)'
  return (
    <div className="glass glass-hov mb-3 cursor-pointer"
      style={{ border: `1px solid ${borderCol}`, transition: 'border-color 0.2s' }}
      onClick={onToggle}>
      <div className="flex items-center gap-3 p-5">
        {onCompareToggle && (
          <input type="checkbox" checked={compareChecked || false} onChange={onCompareToggle}
            onClick={e => e.stopPropagation()}
            style={{ width: 15, height: 15, accentColor: '#d97706', flexShrink: 0, cursor: 'pointer' }} />
        )}
        <span className="rank-badge">{cs.rank}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="flex items-center gap-2 flex-wrap">
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 14, color: '#111111', fontWeight: 600 }}>{cs.candidate_id}</span>
            <span className={`tier-${cs.tier}`}
              style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 6 }}>
              {TIER_LABEL[cs.tier] ?? '?'} · {TIER_DESC[cs.tier] ?? ''}
            </span>
            {bd.audit_level >= 2 && (
              <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 5, fontWeight: 600,
                background: 'rgba(220,38,38,0.12)', color: '#dc2626', border: '1px solid rgba(220,38,38,0.25)' }}>
                Honeypot L{bd.audit_level}
              </span>
            )}
            {stability !== undefined && (
              <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 5, fontWeight: 600,
                background: stabBg, color: stabColor, border: `1px solid ${stabBorder}` }}>
                {stability}% stable
              </span>
            )}
          </div>
          <p style={{ fontSize: 13, color: '#666666', marginTop: 5, overflow: 'hidden',
            whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{cs.reasoning}</p>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#0070f3', fontVariantNumeric: 'tabular-nums' }}>
            {displayScore.toFixed(3)}
          </div>
          {scoreShifted && (
            <div style={{ fontSize: 10, color: '#666666', fontVariantNumeric: 'tabular-nums' }}>
              was {(cs.score ?? 0).toFixed(3)}
            </div>
          )}
          <div style={{ fontSize: 11, color: '#666666' }}>score</div>
        </div>
      </div>

      {expanded && (
        <div className="fade-in" style={{ padding: '0 20px 20px', borderTop: '1px solid rgba(0,112,243,0.08)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20, paddingTop: 16 }}>
            <div>
              <p style={{ fontSize: 11, fontWeight: 700, color: '#666666', marginBottom: 12,
                textTransform: 'uppercase', letterSpacing: '0.08em' }}>Universal · 0.60</p>
              {[
                ['Production exp.', bd.u_production_experience],
                ['Skill depth', bd.u_skill_depth],
                ['Career progression', bd.u_career_progression],
                ['Consistency', bd.u_consistency],
                ['Ownership', bd.u_ownership],
                ['External validation', bd.u_external_validation],
              ].map(([l, v]) => <Bar key={l} label={l} value={v ?? 0} color="#0070f3" delay={0} on />)}
            </div>
            <div>
              <p style={{ fontSize: 11, fontWeight: 700, color: '#666666', marginBottom: 12,
                textTransform: 'uppercase', letterSpacing: '0.08em' }}>JD Layer · 0.40</p>
              {[
                ['Intent graph', bd.j_intent_graph],
                ['Archetype fit', bd.j_archetype_fit],
                ['Must-have skills', bd.j_must_have_skills],
                ['Location/notice', bd.j_location_logistics],
              ].map(([l, v]) => <Bar key={l} label={l} value={v ?? 0} color="#0891b2" delay={0} on />)}
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(0,112,243,0.08)' }}>
                {[['Confidence', bd.confidence], ['Availability', bd.availability]].map(([k, v]) => (
                  <div key={k} className="flex justify-between" style={{ fontSize: 13, marginBottom: 5 }}>
                    <span style={{ color: '#666666' }}>{k}</span>
                    <span style={{ color: '#0070f3', fontVariantNumeric: 'tabular-nums' }}>{(v ?? 0).toFixed(3)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(0,112,243,0.08)' }}>
            <span style={{ fontSize: 13, color: '#666666' }}>Archetype: </span>
            <span style={{ fontSize: 13, color: '#0070f3', fontWeight: 700 }}>{bd.archetype ?? '·'}</span>
            <span style={{ fontSize: 13, color: '#999999', marginLeft: 8 }}>
              ({(bd.arch_alignment ?? 0).toFixed(2)} alignment)
            </span>
          </div>
          <p style={{
            marginTop: 10, fontSize: 13, color: '#6b7280', lineHeight: 1.65,
            background: 'rgba(0,112,243,0.03)', border: '1px solid rgba(0,112,243,0.08)',
            borderRadius: 8, padding: '10px 14px',
          }}>{cs.reasoning}</p>
          <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              onClick={e => { e.stopPropagation(); navigator.clipboard?.writeText(generateOutreach(cs)) }}
              style={{
                fontSize: 11, padding: '5px 12px', borderRadius: 7, cursor: 'pointer',
                background: 'rgba(0,112,243,0.06)', border: '1px solid rgba(0,112,243,0.2)',
                color: '#666666', fontWeight: 600,
              }}>
              Copy Outreach
            </button>
          </div>
          {(bd.audit_reasons?.length > 0 || bd.disq_reasons?.length > 0) && (
            <p style={{ fontSize: 12, color: '#dc2626', marginTop: 8 }}>
              ⚠ {[...(bd.audit_reasons ?? []), ...(bd.disq_reasons ?? [])].join(' · ')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Results page overlay ─────────────────────────────────────────────── */

function downloadSubmission(results) {
  // Official competition format: candidate_id,rank,score,reasoning
  const cols = ['candidate_id','rank','score','reasoning']
  const esc = v => {
    const s = String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s
  }
  const rows = results.map(cs => [cs.candidate_id, cs.rank, (cs.score ?? 0).toFixed(6), cs.reasoning].map(esc).join(','))
  const csv = [cols.join(','), ...rows].join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = 'submission.csv'
  a.click(); URL.revokeObjectURL(url)
}

function downloadCSV(results) {
  const cols = ['rank','candidate_id','score','tier','reasoning']
  const rows = results.map(cs => cols.map(k => {
    const v = cs[k] ?? ''
    return typeof v === 'string' && v.includes(',') ? `"${v.replace(/"/g,'""')}"` : v
  }).join(','))
  const csv = [cols.join(','), ...rows].join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = 'ranked_candidates.csv'
  a.click(); URL.revokeObjectURL(url)
}

function computeStability(results, trials = 80) {
  const n = results.length
  if (n < 2) return {}
  const topN = Math.min(n, 10)
  const stayCount = new Array(n).fill(0)
  for (let t = 0; t < trials; t++) {
    const wu = Math.max(0.1, Math.min(0.9, 0.6 + (Math.random() - 0.5) * 0.2))
    const wj = 1 - wu
    const scored = results.map((cs, i) => {
      const bd = cs.breakdown || {}
      const hp = bd.honeypot_penalty ?? 1
      if (hp === 0) return { i, s: 0 }
      const base = wu * (bd.universal_score ?? 0) + wj * (bd.jd_score ?? 0)
      const s = Math.max(0, Math.min(1,
        Math.max(0, base + (bd.negative_fit ?? 0))
          * (bd.confidence ?? 1) * (bd.availability ?? 1) * hp * (bd.disq_penalty ?? 1)
      ))
      return { i, s }
    })
    scored.sort((a, b) => b.s - a.s)
    for (let k = 0; k < topN; k++) stayCount[scored[k].i]++
  }
  const out = {}
  results.forEach((cs, i) => { out[cs.candidate_id] = Math.round(stayCount[i] / trials * 100) })
  return out
}

function recomputeScore(bd, wu, wj) {
  if (!bd || (bd.honeypot_penalty ?? 1) === 0) return 0
  const base = wu * (bd.universal_score ?? 0) + wj * (bd.jd_score ?? 0)
  return Math.max(0, Math.min(1,
    Math.max(0, base + (bd.negative_fit ?? 0))
      * (bd.confidence ?? 1) * (bd.availability ?? 1)
      * (bd.honeypot_penalty ?? 1) * (bd.disq_penalty ?? 1)
  ))
}

function ResultsPage({ results, poolStats, onClose }) {
  const [search, setSearch]             = useState('')
  const [sort, setSort]                 = useState('high-to-low')
  const [expanded, setExpanded]         = useState(null)
  const [universalPct, setUniversalPct] = useState(60)
  const [showWeights, setShowWeights]   = useState(false)
  const [showAudit, setShowAudit]       = useState(false)
  const [stability, setStability]       = useState({})
  const [compareSet, setCompareSet]     = useState(new Set())
  const [showCompare, setShowCompare]   = useState(false)

  useEffect(() => {
    const id = setTimeout(() => setStability(computeStability(results)), 60)
    return () => clearTimeout(id)
  }, [results])

  const wu = universalPct / 100
  const wj = 1 - wu
  const weightsChanged = universalPct !== 60

  const resultsWithDisplay = results.map(cs => ({
    ...cs,
    // Use the real frozen score by default; only recompute when the weight slider moves.
    displayScore: weightsChanged ? recomputeScore(cs.breakdown, wu, wj) : (cs.score ?? 0),
  }))

  const filtered = resultsWithDisplay
    .filter(cs => {
      if (!search.trim()) return true
      const q = search.toLowerCase()
      return cs.candidate_id.toLowerCase().includes(q) ||
        (cs.reasoning ?? '').toLowerCase().includes(q)
    })
    .slice()
    .sort((a, b) => sort === 'high-to-low' ? b.displayScore - a.displayScore : a.displayScore - b.displayScore)

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'var(--bg)', overflowY: 'auto',
      animation: 'fade-in 0.25s ease',
    }}>
      {/* Sticky header */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 10,
        background: 'rgba(255,255,255,0.82)',
        backdropFilter: 'blur(20px) saturate(1.4)',
        WebkitBackdropFilter: 'blur(20px) saturate(1.4)',
        borderBottom: '1px solid rgba(0,112,243,0.1)',
        padding: '0 24px',
      }}>
        {/* Main header row */}
        <div style={{
          maxWidth: 1280, margin: '0 auto', height: 64,
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap',
        }}>
          <button onClick={onClose} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '7px 13px', borderRadius: 10,
            background: 'rgba(0,112,243,0.08)', border: '1px solid rgba(0,112,243,0.2)',
            color: '#0070f3', fontSize: 13, fontWeight: 600, cursor: 'pointer', flexShrink: 0,
          }}>
            <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M10 3L5 8l5 5" />
            </svg>
            Back
          </button>

          <div style={{ fontSize: 13, fontWeight: 700, color: '#111111', flexShrink: 0 }}>
            <span style={{ color: '#0070f3' }}>{results.length}</span>
            <span style={{ color: '#666666', fontWeight: 400 }}> ranked</span>
          </div>

          <div style={{ flex: 1, position: 'relative', minWidth: 80 }}>
            <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="#666666" strokeWidth="1.8"
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
              <circle cx="6.5" cy="6.5" r="4.5" /><path d="M10 10l3 3" strokeLinecap="round" />
            </svg>
            <input type="text" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)}
              style={{
                width: '100%', padding: '8px 10px 8px 28px', borderRadius: 9, fontSize: 13,
                background: '#ffffff', border: '1px solid rgba(0,112,243,0.15)',
                color: '#1a1a1a', outline: 'none',
              }}
            />
          </div>

          {[['high-to-low','↓'],['low-to-high','↑']].map(([v, lbl]) => (
            <button key={v} onClick={() => setSort(v)} style={{
              padding: '7px 9px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${sort === v ? 'rgba(0,112,243,0.35)' : 'rgba(0,112,243,0.1)'}`,
              background: sort === v ? 'rgba(0,112,243,0.12)' : 'transparent',
              color: sort === v ? '#0070f3' : '#666666', transition: 'all 0.15s', flexShrink: 0,
            }}>{lbl}</button>
          ))}

          {/* Weight sliders toggle */}
          <button onClick={() => { setShowWeights(v => !v); if (!showWeights) setShowAudit(false) }} style={{
            display: 'flex', alignItems: 'center', gap: 5,
            padding: '7px 11px', borderRadius: 9, fontSize: 12, fontWeight: 600, cursor: 'pointer',
            border: `1px solid ${showWeights || weightsChanged ? 'rgba(8,145,178,0.35)' : 'rgba(8,145,178,0.15)'}`,
            background: showWeights || weightsChanged ? 'rgba(8,145,178,0.1)' : 'transparent',
            color: showWeights || weightsChanged ? '#0891b2' : '#666666', transition: 'all 0.15s', flexShrink: 0,
          }}>
            <svg viewBox="0 0 14 14" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <line x1="1" y1="4" x2="13" y2="4"/>
              <circle cx="5" cy="4" r="1.8" fill="currentColor" stroke="none"/>
              <line x1="1" y1="10" x2="13" y2="10"/>
              <circle cx="9" cy="10" r="1.8" fill="currentColor" stroke="none"/>
            </svg>
            Weights{weightsChanged ? ` ${universalPct}/${100-universalPct}` : ''}
          </button>

          {/* Compare button · visible when 2+ checked */}
          {compareSet.size >= 2 && (
            <button onClick={() => setShowCompare(true)} style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '7px 11px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: '1px solid rgba(217,119,6,0.4)',
              background: 'rgba(217,119,6,0.12)',
              color: '#d97706', transition: 'all 0.15s', flexShrink: 0,
            }}>
              Compare {compareSet.size}
            </button>
          )}

          {/* Fairness audit toggle */}
          <button onClick={() => { setShowAudit(v => !v); if (!showAudit) setShowWeights(false) }} style={{
            display: 'flex', alignItems: 'center', gap: 5,
            padding: '7px 11px', borderRadius: 9, fontSize: 12, fontWeight: 600, cursor: 'pointer',
            border: `1px solid ${showAudit ? 'rgba(124,58,237,0.35)' : 'rgba(124,58,237,0.15)'}`,
            background: showAudit ? 'rgba(124,58,237,0.1)' : 'transparent',
            color: showAudit ? '#7c3aed' : '#666666', transition: 'all 0.15s', flexShrink: 0,
          }}>
            <svg viewBox="0 0 14 14" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <rect x="1" y="8" width="3" height="5" rx="0.5"/>
              <rect x="5.5" y="5" width="3" height="8" rx="0.5"/>
              <rect x="10" y="2" width="3" height="11" rx="0.5"/>
            </svg>
            Audit
          </button>

          <button onClick={() => downloadCSV(results)} style={{
            display: 'flex', alignItems: 'center', gap: 5,
            padding: '7px 11px', borderRadius: 9,
            background: 'rgba(8,145,178,0.06)', border: '1px solid rgba(8,145,178,0.18)',
            color: '#0891b2', fontSize: 12, fontWeight: 600, cursor: 'pointer', flexShrink: 0,
          }}>
            <svg viewBox="0 0 16 16" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 2v8M5 7l3 3 3-3"/><path d="M2 12h12"/>
            </svg>
            CSV
          </button>
        </div>

        {/* Weight slider panel */}
        {showWeights && (
          <div style={{
            maxWidth: 1280, margin: '0 auto', padding: '10px 0 14px',
            borderTop: '1px solid rgba(0,112,243,0.07)',
            animation: 'fade-in 0.2s ease',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#0070f3', flexShrink: 0 }}>
                Universal <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: '#111111' }}>{universalPct}%</span>
              </span>
              <input type="range" min={10} max={90} value={universalPct}
                onChange={e => setUniversalPct(Number(e.target.value))}
                style={{ flex: 1, accentColor: '#0070f3', cursor: 'pointer' }}
              />
              <span style={{ fontSize: 12, fontWeight: 700, color: '#0891b2', flexShrink: 0 }}>
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: '#111111' }}>{100 - universalPct}%</span> JD
              </span>
              {weightsChanged && (
                <button onClick={() => setUniversalPct(60)} style={{
                  fontSize: 11, padding: '4px 9px', borderRadius: 6, cursor: 'pointer',
                  background: 'transparent', border: '1px solid rgba(0,112,243,0.2)', color: '#666666',
                }}>Reset 60/40</button>
              )}
            </div>
            <p style={{ fontSize: 11, color: '#999999', marginTop: 5 }}>
              Re-ranking uses stored sub-scores client-side · instant, no re-fetch needed
            </p>
          </div>
        )}
      </div>

      {/* Compare modal */}
      {showCompare && compareSet.size >= 2 && (
        <CompareModal
          candidates={results.filter(cs => compareSet.has(cs.candidate_id)).slice(0, 4)}
          onClose={() => setShowCompare(false)}
        />
      )}

      {/* Content */}
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '28px 24px' }}>
        {showAudit ? (
          <FairnessPanel results={results} poolStats={poolStats} />
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#666666', fontSize: 15 }}>
            No candidates match "<span style={{ color: '#111111' }}>{search}</span>"
          </div>
        ) : filtered.map(cs => (
          <CandidateCard key={cs.candidate_id} cs={cs}
            expanded={expanded === cs.candidate_id}
            onToggle={() => setExpanded(expanded === cs.candidate_id ? null : cs.candidate_id)}
            stability={stability[cs.candidate_id]}
            customScore={weightsChanged ? cs.displayScore : undefined}
            compareChecked={compareSet.has(cs.candidate_id)}
            onCompareToggle={e => {
              e.stopPropagation()
              setCompareSet(prev => {
                const next = new Set(prev)
                next.has(cs.candidate_id) ? next.delete(cs.candidate_id) : next.add(cs.candidate_id)
                return next
              })
            }}
          />
        ))}
      </div>
    </div>
  )
}

/* ── Radar chart + Compare modal ──────────────────────────────────────── */

const RADAR_AXES = [
  ['Prod exp',    'u_production_experience'],
  ['Skill depth', 'u_skill_depth'],
  ['Progression', 'u_career_progression'],
  ['Consistency', 'u_consistency'],
  ['Ownership',   'u_ownership'],
  ['Ext. val.',   'u_external_validation'],
]
const COMPARE_COLORS = ['#0070f3', '#0891b2', '#7c3aed', '#d97706']

function RadarChart({ radarData }) {
  const N = RADAR_AXES.length
  const cx = 165, cy = 150, r = 105
  const angles = RADAR_AXES.map((_, i) => -Math.PI / 2 + (2 * Math.PI * i) / N)
  const pt = (v, i) => [cx + r * v * Math.cos(angles[i]), cy + r * v * Math.sin(angles[i])]
  const gridLevels = [0.25, 0.5, 0.75, 1.0]

  return (
    <svg viewBox="0 0 330 300" style={{ width: '100%', maxWidth: 420, display: 'block', margin: '0 auto' }}>
      {/* grid polygons */}
      {gridLevels.map(lvl => (
        <polygon key={lvl}
          points={angles.map((_, i) => pt(lvl, i).join(',')).join(' ')}
          fill="none" stroke="rgba(0,112,243,0.1)" strokeWidth="1" />
      ))}
      {/* axes */}
      {angles.map((_, i) => {
        const [x, y] = pt(1, i)
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(0,112,243,0.18)" strokeWidth="1" />
      })}
      {/* axis labels */}
      {RADAR_AXES.map(([label], i) => {
        const [x, y] = pt(1.28, i)
        return (
          <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="middle"
            fill="#666666" fontSize="9.5" fontFamily="'Inter', sans-serif" fontWeight="500">
            {label}
          </text>
        )
      })}
      {/* candidate polygons */}
      {radarData.map(({ id, values, color }) => (
        <polygon key={id}
          points={values.map((v, i) => pt(Math.max(0, v), i).join(',')).join(' ')}
          fill={color} fillOpacity="0.12"
          stroke={color} strokeWidth="2" strokeLinejoin="round" />
      ))}
    </svg>
  )
}

function CompareModal({ candidates, onClose }) {
  const radarData = candidates.map((cs, idx) => ({
    id: cs.candidate_id,
    values: RADAR_AXES.map(([, key]) => cs.breakdown?.[key] ?? 0),
    color: COMPARE_COLORS[idx],
  }))
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 2000,
      background: 'rgba(17,24,39,0.40)', backdropFilter: 'blur(12px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      animation: 'fade-in 0.2s ease',
    }} onClick={onClose}>
      <div style={{
        background: '#ffffff', border: '1px solid rgba(0,112,243,0.2)',
        borderRadius: 24, padding: '28px 32px', maxWidth: 520, width: '90%',
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#d97706', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Universal Layer · side-by-side
          </p>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#666666', cursor: 'pointer', fontSize: 20, lineHeight: 1 }}>×</button>
        </div>
        <RadarChart radarData={radarData} />
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 18, flexWrap: 'wrap' }}>
          {candidates.map((cs, idx) => (
            <div key={cs.candidate_id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: COMPARE_COLORS[idx], display: 'inline-block', flexShrink: 0 }} />
              <span style={{ fontSize: 12, fontFamily: "'IBM Plex Mono', monospace", color: '#111111' }}>{cs.candidate_id}</span>
              <span style={{ fontSize: 11, color: '#666666' }}>({(cs.score ?? 0).toFixed(3)})</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ── Fairness audit panel ─────────────────────────────────────────────── */

function FairnessPanel({ results, poolStats }) {
  const TIER_COLORS = { 5: '#0070f3', 4: '#0891b2', 3: '#7c3aed', 2: '#d97706', 1: '#dc2626', 0: '#999999' }

  const tierCounts = [5, 4, 3, 2, 1, 0].map(t => ({
    tier: t, count: results.filter(r => r.tier === t).length,
  }))
  const maxTierCount = Math.max(...tierCounts.map(t => t.count), 1)

  const scoreBins = new Array(10).fill(0)
  results.forEach(r => {
    const b = Math.min(9, Math.floor((r.score ?? 0) * 10))
    scoreBins[b]++
  })
  const maxBin = Math.max(...scoreBins, 1)

  const archMap = {}
  results.forEach(r => {
    const a = r.breakdown?.archetype || 'unknown'
    archMap[a] = (archMap[a] || 0) + 1
  })
  const archetypes = Object.entries(archMap).sort((a, b) => b[1] - a[1])

  const avgScore = results.length
    ? (results.reduce((s, r) => s + (r.score ?? 0), 0) / results.length).toFixed(3)
    : '·'
  const topScore = results.length ? Math.max(...results.map(r => r.score ?? 0)).toFixed(3) : '·'
  const disqCount = results.filter(r => r.tier === 0).length

  return (
    <div style={{ animation: 'fade-in 0.25s ease' }}>
      <p style={{ fontSize: 12, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase',
        letterSpacing: '0.1em', marginBottom: 20 }}>Fairness Audit · {results.length} candidates</p>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(148px, 1fr))', gap: 12, marginBottom: 18 }}>
        {[
          { l: 'Avg score', v: avgScore, c: '#0070f3' },
          { l: 'Top score', v: topScore, c: '#0891b2' },
          { l: 'Archetypes', v: archetypes.length, c: '#7c3aed' },
          { l: 'Disqualified', v: disqCount, c: disqCount > 0 ? '#dc2626' : '#666666' },
        ].map(({ l, v, c }) => (
          <div key={l} className="glass" style={{ padding: '14px', borderRadius: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 24, fontWeight: 800, color: c, fontVariantNumeric: 'tabular-nums' }}>{v}</div>
            <div style={{ fontSize: 11, color: '#666666', marginTop: 5 }}>{l}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, marginBottom: 14 }}>
        {/* Tier distribution */}
        <div className="glass" style={{ padding: '20px', borderRadius: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: '#666666', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: 14 }}>Tier Distribution</p>
          {tierCounts.map(({ tier, count }) => (
            <div key={tier} style={{ marginBottom: 9 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: TIER_COLORS[tier] }}>
                  {TIER_LABEL[tier] ?? `Tier ${tier}`}
                </span>
                <span style={{ fontSize: 12, color: '#666666', fontVariantNumeric: 'tabular-nums' }}>{count}</span>
              </div>
              <div style={{ height: 5, background: 'rgba(0,112,243,0.07)', borderRadius: 4 }}>
                <div style={{
                  height: '100%', borderRadius: 4, opacity: 0.75,
                  background: TIER_COLORS[tier],
                  width: `${count === 0 ? 0 : (count / maxTierCount) * 100}%`,
                  transition: 'width 0.5s ease',
                }} />
              </div>
            </div>
          ))}
        </div>

        {/* Score histogram */}
        <div className="glass" style={{ padding: '20px', borderRadius: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: '#666666', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: 14 }}>Score Distribution</p>
          <div style={{ display: 'flex', alignItems: 'flex-end', height: 80, gap: 3 }}>
            {scoreBins.map((count, i) => (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <div style={{
                  width: '100%', borderRadius: '3px 3px 0 0', opacity: 0.8,
                  background: i >= 7 ? '#0070f3' : i >= 4 ? '#0891b2' : '#52525b',
                  height: `${count === 0 ? 0 : Math.max(3, (count / maxBin) * 70)}px`,
                  transition: 'height 0.5s ease',
                }} />
                <span style={{ fontSize: 7, color: '#999999', fontFamily: "'IBM Plex Mono', monospace" }}>.{i}</span>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 10, color: '#999999', marginTop: 8, textAlign: 'center' }}>
            Teal = 0.7+ · Blue = 0.4-0.7 · Gray = below 0.4
          </p>
        </div>
      </div>

      {/* Archetype distribution */}
      {archetypes.length > 0 && (
        <div className="glass" style={{ padding: '20px', borderRadius: 16, marginBottom: 14 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: '#666666', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: 14 }}>Archetype Distribution</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
            {archetypes.map(([arch, count]) => (
              <div key={arch} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '8px 12px', borderRadius: 10,
                background: 'rgba(0,112,243,0.04)', border: '1px solid rgba(0,112,243,0.09)',
              }}>
                <span style={{ fontSize: 11, color: '#666666', overflow: 'hidden',
                  textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '75%' }}>
                  {(arch || 'unknown').replace(/_/g, ' ')}
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#0070f3', marginLeft: 8, flexShrink: 0 }}>
                  {count}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pool vs shortlist tier comparison */}
      {poolStats?.tier_distribution_pct && results.length > 0 && (
        <div className="glass" style={{ padding: '20px', borderRadius: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: 6 }}>Pool vs Shortlist · tier bias</p>
          <p style={{ fontSize: 11, color: '#999999', marginBottom: 14 }}>
            How much does this shortlist over- or under-represent each tier vs the full scored pool?
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8 }}>
            {[5, 4, 3, 2, 1, 0].map(t => {
              const poolPct  = parseFloat(poolStats.tier_distribution_pct[String(t)] ?? 0)
              const shortN   = results.filter(r => r.tier === t).length
              const shortPct = results.length ? (shortN / results.length * 100) : 0
              const delta    = shortPct - poolPct
              const absDelta = Math.abs(delta)
              const deltaCol = delta > 5 ? '#0070f3' : delta < -5 ? '#dc2626' : '#666666'
              return (
                <div key={t} style={{
                  padding: '10px 14px', borderRadius: 10,
                  background: 'rgba(124,58,237,0.04)', border: '1px solid rgba(124,58,237,0.09)',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: TIER_COLORS[t] }}>{TIER_LABEL[t]}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: deltaCol }}>
                      {delta >= 0 ? '+' : ''}{delta.toFixed(1)}%
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#999999' }}>
                    Pool {poolPct.toFixed(1)}% → Shortlist {shortPct.toFixed(1)}%
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Submission leaderboard row ───────────────────────────────────────── */

const ARCH_COLOR = {
  founding_ai_builder:       '#0070f3',
  product_ml_engineer:       '#0891b2',
  platform_backend_engineer: '#7c3aed',
  data_scientist:            '#8b5cf6',
  consulting_ai_engineer:    '#d97706',
  research_scientist:        '#d97706',
  academic_researcher:       '#64748b',
}
const archColor = a => ARCH_COLOR[a] || '#666666'
const prettyArch = a => (a || '·').replace(/_/g, ' ')

function LeaderRow({ cs, expanded, onToggle }) {
  const bd = cs.breakdown || {}
  const tier = cs.tier
  const arch = bd.archetype
  const score = cs.score ?? 0
  return (
    <div style={{
      borderBottom: '1px solid rgba(0,112,243,0.06)',
      background: expanded ? 'rgba(0,112,243,0.03)' : 'transparent',
      transition: 'background 0.2s',
    }}>
      {/* row */}
      <div onClick={onToggle} className="leader-row" style={{
        display: 'grid',
        gridTemplateColumns: '44px minmax(120px,1.1fr) minmax(110px,0.9fr) 1.5fr 78px 22px',
        alignItems: 'center', gap: 12, padding: '13px 18px', cursor: 'pointer',
      }}>
        <span className="rank-badge" style={{ justifySelf: 'start' }}>{cs.rank}</span>

        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 13.5, color: '#111111', fontWeight: 600,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cs.candidate_id}</div>
          {tier != null && (
            <span className={`tier-${tier}`} style={{ fontSize: 10.5, fontWeight: 600,
              padding: '1px 7px', borderRadius: 5, display: 'inline-block', marginTop: 3 }}>
              {TIER_LABEL[tier]} · {TIER_DESC[tier]}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: archColor(arch), flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: '#666666', overflow: 'hidden',
            textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{prettyArch(arch)}</span>
        </div>

        <div className="hide-sm" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div style={{ flex: 1, height: 5, background: 'rgba(0,112,243,0.08)', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ height: '100%', borderRadius: 6, background: archColor(arch),
              width: `${score * 100}%`, opacity: 0.85 }} />
          </div>
        </div>

        <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: '#0070f3' }}>{score.toFixed(3)}</span>
        </div>

        <svg viewBox="0 0 12 12" width={12} height={12} fill="none" stroke="#666666" strokeWidth="1.8"
          style={{ justifySelf: 'center', transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
          <path d="M3 4.5L6 7.5l3-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      {/* expanded detail */}
      {expanded && (
        <div className="fade-in" style={{ padding: '4px 18px 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20 }}>
            <div>
              <p style={{ fontSize: 10.5, fontWeight: 700, color: '#666666', marginBottom: 11,
                textTransform: 'uppercase', letterSpacing: '0.08em' }}>Universal · 0.60</p>
              {[
                ['Production exp.', bd.u_production_experience],
                ['Skill depth', bd.u_skill_depth],
                ['Career progression', bd.u_career_progression],
                ['Consistency', bd.u_consistency],
                ['Ownership', bd.u_ownership],
                ['External validation', bd.u_external_validation],
              ].map(([l, v]) => <Bar key={l} label={l} value={v ?? 0} color="#0070f3" delay={0} on />)}
            </div>
            <div>
              <p style={{ fontSize: 10.5, fontWeight: 700, color: '#666666', marginBottom: 11,
                textTransform: 'uppercase', letterSpacing: '0.08em' }}>JD Layer · 0.40</p>
              {[
                ['Intent graph', bd.j_intent_graph],
                ['Archetype fit', bd.j_archetype_fit],
                ['Must-have skills', bd.j_must_have_skills],
                ['Location/notice', bd.j_location_logistics],
              ].map(([l, v]) => <Bar key={l} label={l} value={v ?? 0} color="#0891b2" delay={0} on />)}
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(0,112,243,0.08)' }}>
                {[['Confidence', bd.confidence], ['Availability', bd.availability],
                  ['Archetype align', bd.arch_alignment]].map(([k, v]) => (
                  <div key={k} className="flex justify-between" style={{ fontSize: 12.5, marginBottom: 4 }}>
                    <span style={{ color: '#666666' }}>{k}</span>
                    <span style={{ color: '#0070f3', fontVariantNumeric: 'tabular-nums' }}>{(v ?? 0).toFixed(3)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <p style={{ marginTop: 12, fontSize: 12.5, color: '#6b7280', lineHeight: 1.65,
            background: 'rgba(0,112,243,0.03)', border: '1px solid rgba(0,112,243,0.08)',
            borderRadius: 8, padding: '10px 14px' }}>{cs.reasoning}</p>
        </div>
      )}
    </div>
  )
}

/* ── Layout primitives ────────────────────────────────────────────────── */

function Section({ id, children, style = {} }) {
  return (
    <section id={id} style={{ padding: '100px 24px', ...style }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>{children}</div>
    </section>
  )
}

function SectionHeader({ eyebrow, title, sub, on, delay = 0 }) {
  return (
    <div style={{
      textAlign: 'center', marginBottom: 64,
      opacity: on ? 1 : 0, transform: on ? 'none' : 'translateY(20px)',
      transition: `all 0.7s ${delay}s`,
    }}>
      <p style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.14em',
        color: '#0070f3', marginBottom: 14 }}>{eyebrow}</p>
      <h2 style={{ fontSize: 'clamp(30px, 5vw, 46px)', fontWeight: 600, color: '#111111', lineHeight: 1.12, letterSpacing: '-0.015em' }}>{title}</h2>
      {sub && <p style={{ color: '#666666', fontSize: 16.5, maxWidth: 580, margin: '16px auto 0', lineHeight: 1.7 }}>{sub}</p>}
    </div>
  )
}

/* ── App ──────────────────────────────────────────────────────────────── */

export default function App() {
  const results = RESULTS
  const stats = POOL_STATS
  const [showResults, setShowResults] = useState(false)
  const [showDocs, setShowDocs] = useState(false)
  const [previewExpanded, setPreviewExpanded] = useState(null)

  const [heroRef, heroOn]   = useInView(0.05)
  const [pipeRef, pipeOn]   = useInView(0.15)
  const [featRef, featOn]   = useInView(0.06)
  const [trapRef, trapOn]   = useInView(0.12)
  const [scoreRef, scoreOn] = useInView(0.15)
  const [runRef, runOn]     = useInView(0.10)
  const [evalRef, evalOn]   = useInView(0.15)
  const [demoRef, demoOn]   = useInView(0.06)

  const TRAPS = [
    {
      SVG: StufferSVG, bc: '#d97706',
      title: 'Keyword Stuffers',
      desc: 'HR Manager with 9 self-reported AI skills, all listed at "expert" level with zero employment duration.',
      defense: 'Skill Trust Score = endorsement_pct × duration_months × assessment_score × description_match. Unstanced claims collapse to near-zero regardless of proficiency label.',
      badge: 'score → 0.000',
    },
    {
      SVG: TwinSVG, bc: '#64748b',
      title: 'Behavioral Twins',
      desc: 'Civil Engineer writing "content on AI/ML topics for SEO", using AI vocabulary without AI work.',
      defense: 'Title-domain gate: no ML/tech role in career history → 0.50× disqualifier penalty + archetype affinity collapses to Consulting. Three-layer defense.',
      badge: '0.50× multiplier',
    },
    {
      SVG: GemSVG, bc: '#0070f3',
      title: 'Plain-Language Tier-5',
      desc: 'Exceptional ML Engineer who writes "built recommendation system" instead of "deployed FAISS with RAG pipeline."',
      defense: 'Description-first evidence extraction with domain IR vocabulary. Semantic embedding layer rescues candidates missed by exact keyword match.',
      badge: 'rescued → tier 3+',
    },
    {
      SVG: HoneypotSVG, bc: '#dc2626',
      title: 'Impossible Profiles',
      desc: 'Full-time employment before graduation, tenure at a company exceeding the company\'s founding date.',
      defense: 'Graded L0-L3 auditor. Only L3 (physically impossible) hard-zeros, protecting candidates with real-world messy data from false disqualification.',
      badge: '3,492 caught / 0 in top-100',
    },
  ]

  const EVAL_METRICS = [
    { v: '8 / 8', l: 'Checks passing' },
    { v: '0', l: 'Honeypots in top-100' },
    { v: '100%', l: 'Ordering stability' },
    { v: '34s', l: 'CPU · 100K candidates' },
  ]
  const EVAL_GROUPS = [
    {
      group: 'Submission validity', file: 'validate_submission.py',
      checks: [
        { label: 'Official organizer validator', note: 'Schema, 100 rows, non-increasing score, tie-break order · all valid', val: 'PASS' },
      ],
    },
    {
      group: 'Adversarial robustness', file: 'eval/honeypot_audit.py · trap_tests.py',
      checks: [
        { label: 'Honeypot audit · top-100', note: '0 L3 · 0 L2 surfaced · 3,492 caught pool-wide', val: 'PASS' },
        { label: 'Trap · keyword stuffer', note: 'score → 0.000 (L3 zeroed)', val: 'PASS' },
        { label: 'Trap · plain-language Tier-5', note: 'score 0.546 · correctly surfaced, not missed', val: 'PASS' },
      ],
    },
    {
      group: 'Ablation & stability', file: 'eval/baseline_ladder.py · weight_sensitivity.py',
      checks: [
        { label: 'Counterfactuals · 6 / 6 minimal pairs', note: 'Every single-fact change moves the ranking the right way', val: 'PASS' },
        { label: 'Weight sensitivity · 50 trials ±10%', note: '100% top-10 ordering stability under weight noise', val: 'PASS' },
        { label: 'Baseline ladder · A → E ablation', note: 'D ≥ E confirmed → cross-encoder pruned (simpler wins)', val: 'PASS' },
      ],
    },
    {
      group: 'Performance', file: 'eval/timing_test.py',
      checks: [
        { label: 'CPU wall-clock · 100K candidates', note: '34s · 8.8× inside the 5-minute budget', val: '34s', gold: true },
      ],
    },
  ]

  const NAV_LINKS = [
    ['#demo', 'Shortlist', 'M3 5h10M3 9h10M3 13h6'],
    ['#how', 'Pipeline', 'M2 8h3l2-4 2 8 2-4h3'],
    ['#scoring', 'Scoring', 'M3 13V7M8 13V3M13 13V9'],
    ['#eval', 'Validation', 'M3 8.5l3 3 7-8'],
  ]

  return (
    <div className="app-shell" style={{ background: 'var(--bg)', minHeight: '100vh' }}>

      {/* ── Results page ────────────────────────────────────── */}
      {showResults && results.length > 0 && (
        <ResultsPage results={results} poolStats={stats} onClose={() => setShowResults(false)} />
      )}

      {/* ── Documentation ───────────────────────────────────── */}
      {showDocs && <Docs onClose={() => setShowDocs(false)} />}

      {/* ── Left sidebar nav ────────────────────────────────── */}
      <aside className="side-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '4px 12px 18px' }}>
          <svg viewBox="0 0 28 28" width={22} height={22} fill="none">
            <circle cx="14" cy="14" r="12" stroke="#0070f3" strokeWidth="1.4" />
            <circle cx="14" cy="14" r="5" fill="none" stroke="#0070f3" strokeWidth="1.4" />
            <line x1="14" y1="2" x2="14" y2="9" stroke="#0070f3" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="14" y1="19" x2="14" y2="26" stroke="#0070f3" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="2" y1="14" x2="9" y2="14" stroke="#0070f3" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="19" y1="14" x2="26" y2="14" stroke="#0070f3" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span style={{ fontWeight: 700, fontSize: 16, color: '#111111', letterSpacing: '-0.02em' }}>
            Veri<span style={{ color: '#0070f3' }}>dex</span>
          </span>
        </div>

        <div className="side-links" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {NAV_LINKS.map(([h, l, d]) => (
            <a key={h} href={h} className="side-link">
              <svg viewBox="0 0 16 16" width={15} height={15} fill="none" stroke="currentColor"
                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
              {l}
            </a>
          ))}
        </div>

        <div className="side-spacer" />

        <button onClick={() => setShowDocs(true)} className="nav-cta side-docs" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          padding: '10px 14px', borderRadius: 9,
          background: '#0070f3', border: '1px solid #0070f3',
          color: '#ffffff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
        }}>
          <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth="1.7">
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <line x1="8" y1="8" x2="16" y2="8" strokeLinecap="round" />
            <line x1="8" y1="12" x2="16" y2="12" strokeLinecap="round" />
          </svg>
          Read the docs
        </button>
      </aside>

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section ref={heroRef} id="hero" style={{
        position: 'relative', minHeight: '100vh',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', padding: '100px 24px 64px',
      }}>
        <div className="grid-bg" style={{ position: 'absolute', inset: 0, opacity: 0.5, pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 1, maxWidth: 880, width: '100%' }}>
          {/* headline */}
          <h1 style={{
            fontSize: 'clamp(36px, 5.4vw, 62px)', fontWeight: 700,
            lineHeight: 1.05, letterSpacing: '-0.035em', marginBottom: 22, color: '#111111',
            opacity: heroOn ? 1 : 0, transform: heroOn ? 'none' : 'translateY(22px)',
            transition: 'all 0.8s 0.08s cubic-bezier(0.4,0,0.2,1)',
          }}>
            Candidate intelligence,<br /><span style={{ color: '#0070f3' }}>not keyword matching.</span>
          </h1>

          {/* subtitle */}
          <p style={{
            fontSize: 'clamp(15px, 1.5vw, 17px)', color: '#555555', fontWeight: 400,
            maxWidth: 620, margin: '0 auto 36px', lineHeight: 1.65, letterSpacing: '-0.005em',
            opacity: heroOn ? 1 : 0, transform: heroOn ? 'none' : 'translateY(16px)',
            transition: 'all 0.8s 0.18s cubic-bezier(0.4,0,0.2,1)',
          }}>
            A fully deterministic ranker that reads the evidence (career history, corroborated
            skills, platform signals) and sees through keyword stuffers, behavioral twins, and
            honeypot traps. 100K candidates ranked in 34 seconds.
          </p>

          {/* CTAs */}
          <div style={{
            display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 56,
            opacity: heroOn ? 1 : 0, transform: heroOn ? 'none' : 'translateY(14px)',
            transition: 'all 0.8s 0.24s cubic-bezier(0.4,0,0.2,1)',
          }}>
            <a href="#demo" style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 22px',
              borderRadius: 11, background: '#0070f3', color: '#ffffff',
              fontSize: 14.5, fontWeight: 600, textDecoration: 'none',
              boxShadow: '0 6px 26px rgba(0,112,243,0.24)',
            }}>
              View the shortlist
              <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </a>
            <button onClick={() => setShowDocs(true)} style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 22px',
              borderRadius: 11, background: '#ffffff',
              border: '1px solid #d9dde2', color: '#111111',
              fontSize: 14.5, fontWeight: 600, cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
            }}>
              Read the docs
            </button>
          </div>

          {/* ── Bento stats grid ── */}
          <div className="bento" style={{
            marginBottom: 52, textAlign: 'left',
            opacity: heroOn ? 1 : 0, transform: heroOn ? 'none' : 'translateY(12px)',
            transition: 'all 0.8s 0.28s cubic-bezier(0.4,0,0.2,1)',
          }}>
            {/* Big card: 34s · spans 2 rows */}
            <div className="glass" style={{
              gridRow: 'span 2', padding: '32px 28px', borderRadius: 20,
              display: 'flex', flexDirection: 'column', justifyContent: 'center',
              borderColor: 'rgba(0,112,243,0.18)',
            }}>
              <div style={{ fontSize: 'clamp(52px, 8vw, 72px)', fontWeight: 700, color: '#0070f3',
                lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>34s</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: '#111111', marginTop: 10 }}>CPU Wall-Clock</div>
              <div style={{ fontSize: 14, color: '#666666', marginTop: 6, lineHeight: 1.5 }}>
                100K candidates<br />8.8× within 5-min budget
              </div>
            </div>

            {/* 100K */}
            <div className="glass" style={{ padding: '22px 20px', borderRadius: 16 }}>
              <div style={{ fontSize: 'clamp(28px, 4vw, 38px)', fontWeight: 700, color: '#111111',
                fontVariantNumeric: 'tabular-nums' }}>100K</div>
              <div style={{ fontSize: 14, color: '#666666', marginTop: 6 }}>Candidates ranked</div>
            </div>

            {/* 3,492 */}
            <div className="glass" style={{ padding: '22px 20px', borderRadius: 16 }}>
              <div style={{ fontSize: 'clamp(28px, 4vw, 38px)', fontWeight: 700, color: '#111111',
                fontVariantNumeric: 'tabular-nums' }}>3,492</div>
              <div style={{ fontSize: 14, color: '#666666', marginTop: 6 }}>Honeypots caught</div>
            </div>

            {/* 8/8 evals · spans 2 cols */}
            <div className="glass" style={{
              gridColumn: 'span 2', padding: '22px 24px', borderRadius: 16,
              display: 'flex', alignItems: 'center', gap: 20,
            }}>
              <div style={{ fontSize: 'clamp(28px, 4vw, 38px)', fontWeight: 700, color: '#0070f3',
                fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>8 / 8</div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#111111' }}>Evaluations Passing</div>
                <div style={{ fontSize: 13, color: '#666666', marginTop: 4 }}>
                  honeypot audit · trap tests · baseline ladder · weight sensitivity
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Pipeline ──────────────────────────────────────────── */}
      <Section id="how">
        <div ref={pipeRef}>
          <SectionHeader on={pipeOn} eyebrow="Architecture" title="How it works"
            sub="Two-stage retrieve-then-rank. Precomputed artifacts keep the scored CPU step blazingly fast: no GPU, no network, no LLM calls at rank time." />
          <div style={{ opacity: pipeOn ? 1 : 0, transform: pipeOn ? 'none' : 'translateY(16px)', transition: 'all 0.7s 0.15s' }}>
            <PipelineSVG on={pipeOn} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginTop: 40 }}>
            {[
              { n:'01', title:'Feature extraction', body:'56 deterministic features per candidate: career shape, skill trust scores, availability signals, domain indicators, anti-signal detection.' },
              { n:'02', title:'Honeypot audit', body:'Graded L0-L3 impossibility checks. Only physically-impossible profiles (L3) hard-zero, protecting real candidates with noisy data.' },
              { n:'03', title:'Two-layer scoring', body:'Universal score (60%) captures JD-agnostic quality. JD score (40%) measures alignment to this specific Senior AI Engineer role.' },
              { n:'04', title:'Disqualifier logic', body:'Soft multiplicative caps for services-only, pure-research, off-domain careers. Never hard-delete; it degrades gracefully if a rule is slightly wrong.' },
              { n:'05', title:'Elite pool re-score', body:'Top-50 re-scored with NDCG@10-tuned head weights. NDCG@10 is 50% of the metric, so we optimize the head explicitly.' },
              { n:'06', title:'Grounded reasoning', body:'Citation-style NLG cites Role#N indices directly. Hallucination is structurally impossible: every clause maps to a real record field.' },
            ].map(({ n, title, body }, i) => (
              <div key={n} className="glass" style={{
                padding: '22px 20px', borderRadius: 16,
                opacity: pipeOn ? 1 : 0, transform: pipeOn ? 'none' : 'translateY(14px)',
                transition: `all 0.6s ${0.08 * i + 0.25}s`,
              }}>
                <div style={{ fontSize: 11, fontFamily: "'IBM Plex Mono', monospace", color: '#0070f3', opacity: 0.5, marginBottom: 8, fontWeight: 700 }}>{n}</div>
                <p style={{ fontSize: 15, fontWeight: 700, color: '#111111', marginBottom: 8 }}>{title}</p>
                <p style={{ fontSize: 13, color: '#666666', lineHeight: 1.65 }}>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ── Trap Defense ──────────────────────────────────────── */}
      <Section id="traps">
        <div ref={trapRef}>
          <SectionHeader on={trapOn} eyebrow="Adversarial robustness" title="Four traps. Four defenses."
            sub="The organizers built the dataset adversarially. The sample submission's #1 candidate is an HR Manager. We built explicit defenses for every trap class." />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
            {TRAPS.map(({ SVG, title, desc, defense, badge, bc }, i) => (
              <div key={title} className="glass glass-hov" style={{
                padding: '28px 24px', borderRadius: 20,
                opacity: trapOn ? 1 : 0, transform: trapOn ? 'none' : 'translateY(18px)',
                transition: `all 0.65s ${i * 0.1}s`,
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18, marginBottom: 18 }}>
                  <SVG />
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: bc, marginBottom: 8 }}>{title}</h3>
                    <p style={{ fontSize: 14, color: '#666666', lineHeight: 1.6 }}>{desc}</p>
                  </div>
                </div>
                <div style={{ borderTop: '1px solid rgba(0,112,243,0.08)', paddingTop: 16 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: '#999999', textTransform: 'uppercase',
                    letterSpacing: '0.07em', marginBottom: 8 }}>Defense</p>
                  <p style={{ fontSize: 13, color: '#52525b', lineHeight: 1.65, marginBottom: 14 }}>{defense}</p>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    fontSize: 13, fontWeight: 600, padding: '5px 12px', borderRadius: 999,
                    background: bc + '14', color: bc, border: `1px solid ${bc}30`,
                  }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: bc }} />
                    {badge}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ── Scoring ───────────────────────────────────────────── */}
      <Section id="scoring">
        <div ref={scoreRef}>
          <SectionHeader on={scoreOn} eyebrow="Scoring model" title="Two-layer scoring"
            sub="Blending JD-agnostic quality with role-specific alignment prevents overfitting to JD wording while preserving signal." />

          <div style={{ textAlign: 'center', marginBottom: 40, opacity: scoreOn ? 1 : 0, transition: 'opacity 0.7s 0.1s' }}>
            <div style={{
              display: 'inline-block', fontFamily: "'IBM Plex Mono', monospace", fontSize: 'clamp(14px, 2vw, 17px)',
              padding: '16px 28px', borderRadius: 14,
              background: 'rgba(0,112,243,0.05)', border: '1px solid rgba(0,112,243,0.14)', color: '#6b7280',
            }}>
              final_fit = <span style={{ color: '#0070f3', fontWeight: 700 }}>0.6 × universal</span>
              {'  +  '}
              <span style={{ color: '#0891b2', fontWeight: 700 }}>0.4 × jd_score</span>
              <br />
              <span style={{ fontSize: '0.85em', opacity: 0.6 }}>
                × confidence [0.90,1.00] × availability [0.80,1.05] − negative_fit
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 22 }}>
            <div className="glass" style={{
              padding: '26px 24px', borderRadius: 20,
              opacity: scoreOn ? 1 : 0, transform: scoreOn ? 'none' : 'translateX(-16px)',
              transition: 'all 0.7s 0.15s',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#0070f3' }} />
                <span style={{ fontSize: 15, fontWeight: 700, color: '#111111' }}>Universal Layer</span>
                <span style={{ marginLeft: 'auto', fontSize: 12, fontFamily: "'IBM Plex Mono', monospace",
                  padding: '3px 10px', borderRadius: 6, background: 'rgba(0,112,243,0.1)', color: '#0070f3' }}>weight: 0.60</span>
              </div>
              <p style={{ fontSize: 13, color: '#666666', marginBottom: 18 }}>JD-agnostic candidate quality that generalises across any role.</p>
              {[
                ['Production experience', 0.82],
                ['Skill depth (trust-weighted)', 0.76],
                ['Career progression', 0.70],
                ['Consistency & tenure', 0.74],
                ['Ownership signals', 0.62],
                ['External validation', 0.57],
              ].map(([l, v], i) => <Bar key={l} label={l} value={v} color="#0070f3" delay={i*0.06 + 0.3} on={scoreOn} />)}
            </div>

            <div className="glass" style={{
              padding: '26px 24px', borderRadius: 20,
              opacity: scoreOn ? 1 : 0, transform: scoreOn ? 'none' : 'translateX(16px)',
              transition: 'all 0.7s 0.25s',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#0891b2' }} />
                <span style={{ fontSize: 15, fontWeight: 700, color: '#111111' }}>JD-Specific Layer</span>
                <span style={{ marginLeft: 'auto', fontSize: 12, fontFamily: "'IBM Plex Mono', monospace",
                  padding: '3px 10px', borderRadius: 6, background: 'rgba(8,145,178,0.1)', color: '#0891b2' }}>weight: 0.40</span>
              </div>
              <p style={{ fontSize: 13, color: '#666666', marginBottom: 18 }}>Alignment to this specific Senior AI Engineer (founding team) role.</p>
              {[
                ['Intent graph · 3 clusters', 0.88],
                ['Archetype fit · 7 archetypes', 0.80],
                ['Must-have skills (trust-weighted)', 0.73],
                ['Location & logistics', 0.92],
              ].map(([l, v], i) => <Bar key={l} label={l} value={v} color="#0891b2" delay={i*0.07 + 0.4} on={scoreOn} />)}
              <div style={{ marginTop: 18, padding: '14px 16px', borderRadius: 14,
                background: 'rgba(0,112,243,0.04)', border: '1px solid rgba(0,112,243,0.1)' }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: '#999999', textTransform: 'uppercase',
                  letterSpacing: '0.07em', marginBottom: 10 }}>Applied multipliers</p>
                {[
                  ['Confidence adjustment', '∈ [0.90, 1.00]'],
                  ['Availability modifier', '∈ [0.80, 1.05]'],
                  ['Honeypot factor (L3)', '→ 0.0'],
                  ['Disqualifier factor', '∈ [0.50, 1.00]'],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                    <span style={{ color: '#666666' }}>{k}</span>
                    <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: '#0070f3', opacity: 0.75 }}>{v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* ── Validation report ─────────────────────────────────── */}
      <Section id="eval">
        <div ref={evalRef}>
          <SectionHeader on={evalOn} eyebrow="Validation" title="The validation report"
            sub="Nothing ships on vibes. Every component is justified by an ablation, every weight tested under noise, and every trap class explicitly exercised. These are the checks, run from the repo." />

          {/* headline metric strip */}
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(148px, 1fr))', gap: 12, marginBottom: 28, maxWidth: 920, margin: '0 auto 28px',
            opacity: evalOn ? 1 : 0, transform: evalOn ? 'none' : 'translateY(14px)', transition: 'all 0.6s 0.1s',
          }}>
            {EVAL_METRICS.map(({ v, l }, i) => (
              <div key={l} className="glass" style={{ padding: '18px 16px', textAlign: 'center',
                opacity: evalOn ? 1 : 0, transition: `opacity 0.5s ${0.12 + i * 0.06}s` }}>
                <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 'clamp(22px,3vw,30px)',
                  fontWeight: 600, color: '#0070f3', letterSpacing: '-0.02em' }}>{v}</div>
                <div style={{ fontSize: 12.5, color: '#666666', marginTop: 6 }}>{l}</div>
              </div>
            ))}
          </div>

          {/* report card */}
          <div className="glass" style={{
            maxWidth: 920, margin: '0 auto', overflow: 'hidden',
            opacity: evalOn ? 1 : 0, transform: evalOn ? 'none' : 'translateY(16px)', transition: 'all 0.7s 0.18s',
          }}>
            {/* report bar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 22px',
              borderBottom: '1px solid var(--border)', background: '#fbfdff' }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#16a34a',
                boxShadow: '0 0 0 3px rgba(22,163,74,0.12)' }} />
              <span style={{ fontSize: 13.5, fontWeight: 600, color: '#111111' }}>All checks passing</span>
              <span style={{ marginLeft: 'auto', fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5, color: '#666666' }}>
                pytest eval/ · 8 passed
              </span>
            </div>

            {/* grouped checks */}
            {EVAL_GROUPS.map(({ group, file, checks }, gi) => (
              <div key={group} style={{ borderBottom: gi < EVAL_GROUPS.length - 1 ? '1px solid var(--border)' : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '14px 22px 6px' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.09em' }}>{group}</span>
                  <code style={{ fontSize: 11, marginLeft: 'auto' }}>{file}</code>
                </div>
                {checks.map(({ label, note, val, gold }) => (
                  <div key={label} style={{
                    display: 'flex', alignItems: 'center', gap: 14, padding: '11px 22px',
                  }}>
                    <span style={{
                      width: 22, height: 22, borderRadius: 6, flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'rgba(22,163,74,0.10)', border: '1px solid rgba(22,163,74,0.22)',
                    }}>
                      <svg viewBox="0 0 12 12" width={12} height={12}>
                        <polyline points="2 6 5 9 10 3" fill="none" stroke="#16a34a"
                          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 14.5, color: '#111111', fontWeight: 500 }}>{label}</p>
                      <p style={{ fontSize: 13, color: '#666666', marginTop: 2 }}>{note}</p>
                    </div>
                    <span style={{
                      fontSize: 12.5, fontWeight: 600, fontFamily: "'IBM Plex Mono', monospace",
                      padding: '4px 11px', borderRadius: 7, flexShrink: 0,
                      color: gold ? '#b45309' : '#15803d',
                      background: gold ? 'rgba(217,119,6,0.10)' : 'rgba(22,163,74,0.10)',
                      border: `1px solid ${gold ? 'rgba(217,119,6,0.22)' : 'rgba(22,163,74,0.22)'}`,
                    }}>{val}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ── Ranked Submission ──────────────────────────────────── */}
      <Section id="demo">
        <div ref={demoRef}>
          <SectionHeader on={demoOn} eyebrow="The output" title="The ranked shortlist"
            sub="Our submission: the top 100 of 100,000 candidates, in competition format (candidate_id · rank · score · reasoning). Every score is reproducible and every line of reasoning cites the evidence it came from. Click any row to open its full breakdown." />

          {/* stats strip */}
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 24,
            opacity: demoOn ? 1 : 0, transition: 'opacity 0.6s 0.1s',
          }}>
            {[
              { l: 'Pool ranked', v: '100K' },
              { l: 'Shortlisted', v: results.length || '·', teal: true },
              { l: 'Top fit', v: stats?.top_score?.toFixed(3) ?? '·' },
              { l: 'Median fit', v: stats?.median_score?.toFixed(3) ?? '·' },
              { l: 'Honeypots in top-100', v: stats?.honeypots_top100 ?? 0, teal: true },
            ].map(({ l, v, teal }) => (
              <div key={l} className="glass" style={{ padding: '16px 14px', textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 'clamp(20px,3vw,26px)', fontWeight: 800, color: teal ? '#0070f3' : '#111111',
                  fontVariantNumeric: 'tabular-nums' }}>{v}</div>
                <div style={{ fontSize: 11.5, color: '#666666', marginTop: 6 }}>{l}</div>
              </div>
            ))}
          </div>

          {/* leaderboard */}
          <div className="glass" style={{
            borderRadius: 20, overflow: 'hidden',
            opacity: demoOn ? 1 : 0, transform: demoOn ? 'none' : 'translateY(14px)',
            transition: 'all 0.7s 0.18s',
          }}>
            {/* toolbar */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14,
              padding: '16px 18px', borderBottom: '1px solid rgba(0,112,243,0.08)', flexWrap: 'wrap',
            }}>
              <div>
                <p style={{ fontSize: 14.5, fontWeight: 700, color: '#111111' }}>submission.csv</p>
                <p style={{ fontSize: 12, color: '#666666', marginTop: 3 }}>
                  {results.length} rows · sorted by fit · non-increasing score · tie-break candidate_id ↑
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                <button onClick={() => downloadSubmission(results)} disabled={!results.length} style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '9px 15px', borderRadius: 10,
                  background: 'rgba(8,145,178,0.08)', border: '1px solid rgba(8,145,178,0.2)',
                  color: '#0891b2', fontSize: 13, fontWeight: 600, cursor: results.length ? 'pointer' : 'not-allowed',
                }}>
                  <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 2v8M5 7l3 3 3-3" /><path d="M2 12h12" />
                  </svg>
                  Download CSV
                </button>
                <button onClick={() => setShowResults(true)} disabled={!results.length} style={{
                  padding: '9px 18px', borderRadius: 10, border: 'none',
                  background: results.length ? '#0070f3' : 'rgba(0,112,243,0.1)',
                  color: results.length ? '#ffffff' : '#0070f366',
                  fontSize: 13.5, fontWeight: 700, cursor: results.length ? 'pointer' : 'not-allowed',
                  boxShadow: results.length ? '0 4px 18px rgba(0,112,243,0.22)' : 'none',
                }}>
                  Explorer →
                </button>
              </div>
            </div>

            {/* column header */}
            <div className="hide-sm" style={{
              display: 'grid',
              gridTemplateColumns: '44px minmax(120px,1.1fr) minmax(110px,0.9fr) 1.5fr 78px 22px',
              gap: 12, padding: '10px 18px', borderBottom: '1px solid rgba(0,112,243,0.06)',
              fontSize: 10.5, fontWeight: 700, color: '#666666', textTransform: 'uppercase', letterSpacing: '0.06em',
            }}>
              <span>#</span><span>Candidate</span><span>Archetype</span><span>Fit</span>
              <span style={{ textAlign: 'right' }}>Score</span><span />
            </div>

            {/* rows */}
            <div className="docs-scroll" style={{ maxHeight: 640, overflowY: 'auto' }}>
              {results.map(cs => (
                <LeaderRow key={cs.candidate_id} cs={cs}
                  expanded={previewExpanded === cs.candidate_id}
                  onToggle={() => setPreviewExpanded(previewExpanded === cs.candidate_id ? null : cs.candidate_id)} />
              ))}
              {!results.length && (
                <div style={{ padding: '50px 24px', textAlign: 'center', color: '#999999', fontSize: 15 }}>
                  No results loaded.
                </div>
              )}
            </div>
          </div>

          <p style={{ fontSize: 12, color: '#999999', marginTop: 14, textAlign: 'center' }}>
            The full Explorer adds search, weight re-tuning, side-by-side compare, and a fairness audit over the same data.
          </p>
        </div>
      </Section>


      {/* ── Footer ────────────────────────────────────────────── */}
      <footer style={{ borderTop: '1px solid rgba(0,112,243,0.08)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex',
          flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <svg viewBox="0 0 28 28" width={20} height={20} fill="none">
              <circle cx="14" cy="14" r="12" stroke="#0070f3" strokeWidth="1.4" />
              <circle cx="14" cy="14" r="5" fill="none" stroke="#0070f3" strokeWidth="1.4" />
            </svg>
            <span style={{ fontSize: 15, fontWeight: 700, color: '#0070f3' }}>Veridex</span>
          </div>
          <p style={{ fontSize: 13, color: '#9ca3af', textAlign: 'center' }}>
            Data & AI Challenge · evidence-grounded · 0 honeypots in top-100 · 8/8 evals passing
          </p>
          <p style={{ fontSize: 13, color: '#9ca3af' }}>100K candidates · 34s CPU · Python 3.13</p>
        </div>
      </footer>

    </div>
  )
}
