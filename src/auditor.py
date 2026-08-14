"""
Honeypot / consistency auditor (R12). Returns a GRADED severity level, not a boolean,
so we never disqualify a real candidate over rounding noise.

  L0 clean      -> no penalty
  L1 minor      -> tiny penalty (rounding/overlap noise)
  L2 strong     -> meaningful penalty / tier cap
  L3 impossible -> hard tier 0 (only this zeroes)

Grounded in dataset scan: career-start-before-graduation is COMMON and NOT impossible,
so it is never flagged alone. The ~80 planted honeypots show physically-impossible
signatures (expert proficiency w/ 0 months across many skills; phantom tenure; overlaps).
"""
from __future__ import annotations


def audit(f: dict) -> tuple[int, list[str]]:
    yoe_months = float(f.get("yoe", 0)) * 12
    total = f.get("total_role_months", 0)
    reasons: list[str] = []
    level = 0

    # ---------- L3: physically impossible ----------
    l3 = []
    if f.get("future_dated", 0) >= 1:
        l3.append("role start date is in the future")
    ews, eds = f.get("earliest_work_year"), f.get("edu_start_min")
    if ews and eds and ews < eds - 1:
        l3.append(f"started working ({ews}) before beginning education ({eds})")
    if f.get("overlap_months", 0) >= 18:
        l3.append(f"{f['overlap_months']}mo of physically overlapping full-time roles")
    if total > yoe_months + 60:
        l3.append(f"summed tenure {total}mo exceeds stated experience by >5 years")
    if f.get("expert_zero_dur", 0) >= 3:
        l3.append(f"{f['expert_zero_dur']} skills marked 'expert' with 0 months used")
    if f.get("date_dur_mismatch", 0) >= 2:
        l3.append("multiple roles with duration far exceeding their date span")
    if l3:
        return 3, l3

    # ---------- L2: strong inconsistency ----------
    l2 = []
    if 1 <= f.get("expert_zero_dur", 0) <= 2:
        l2.append(f"{f['expert_zero_dur']} 'expert' skill(s) with 0 months used")
    if f.get("date_dur_mismatch", 0) == 1:
        l2.append("a role's duration exceeds its date span")
    if total > yoe_months + 30:
        l2.append(f"summed tenure {total}mo exceeds stated experience by >2.5 years")
    if 12 <= f.get("overlap_months", 0) < 18:
        l2.append("substantial overlapping employment")
    if l2:
        level, reasons = 2, l2

    # ---------- L1: minor noise ----------
    if level == 0:
        l1 = []
        if total > yoe_months + 12:
            l1.append("minor tenure/experience mismatch")
        if 1 <= f.get("overlap_months", 0) < 12:
            l1.append("minor employment overlap")
        if l1:
            level, reasons = 1, l1

    return level, reasons


# Penalty multipliers applied to the final score by severity.
SEVERITY_PENALTY = {0: 1.00, 1: 0.97, 2: 0.80, 3: 0.0}
