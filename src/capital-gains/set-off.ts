import type { CapitalLossSetOff, HoldingTerm } from './types'

export interface GainPools {
  equityStcg: number
  otherStcg: number
  equityLtcg: number
  otherLtcg: number
}

/**
 * Apply capital loss set-off (current year + optional brought-forward).
 *
 * Law sketch (§§70, 74):
 * - Short-term capital loss may be set off against any capital gain (STCG or LTCG).
 * - Long-term capital loss may be set off only against long-term capital gains.
 * - Capital losses cannot be set off against other heads of income (out of scope here).
 *
 * Order (taxpayer-favourable within those rules):
 * 1. STCL → STCG (equity §111A, then non-equity)
 * 2. Remaining STCL → LTCG (non-equity first, then §112A equity — preserves exemption room)
 * 3. LTCL → LTCG only (same non-equity then equity order)
 */
export function applyCapitalLossSetOff(input: {
  gains: GainPools
  currentYearStcl: number
  currentYearLtcl: number
  broughtForwardStcl?: number
  broughtForwardLtcl?: number
}): { nets: GainPools; setOff: CapitalLossSetOff } {
  const gross = {
    equityStcg: roundNonNeg(input.gains.equityStcg),
    otherStcg: roundNonNeg(input.gains.otherStcg),
    equityLtcg: roundNonNeg(input.gains.equityLtcg),
    otherLtcg: roundNonNeg(input.gains.otherLtcg),
  }

  const currentYearStcl = roundNonNeg(input.currentYearStcl)
  const currentYearLtcl = roundNonNeg(input.currentYearLtcl)
  const broughtForwardStcl = roundNonNeg(input.broughtForwardStcl ?? 0)
  const broughtForwardLtcl = roundNonNeg(input.broughtForwardLtcl ?? 0)

  let stcl = currentYearStcl + broughtForwardStcl
  let ltcl = currentYearLtcl + broughtForwardLtcl

  let equityStcg = gross.equityStcg
  let otherStcg = gross.otherStcg
  let equityLtcg = gross.equityLtcg
  let otherLtcg = gross.otherLtcg

  let stclUsedAgainstStcg = 0
  let stclUsedAgainstLtcg = 0
  let ltclUsedAgainstLtcg = 0

  // 1) STCL → STCG
  {
    const r1 = absorb(stcl, equityStcg)
    stcl = r1.lossLeft
    equityStcg = r1.gainLeft
    stclUsedAgainstStcg += r1.used

    const r2 = absorb(stcl, otherStcg)
    stcl = r2.lossLeft
    otherStcg = r2.gainLeft
    stclUsedAgainstStcg += r2.used
  }

  // 2) Remaining STCL → LTCG (non-equity first)
  {
    const r1 = absorb(stcl, otherLtcg)
    stcl = r1.lossLeft
    otherLtcg = r1.gainLeft
    stclUsedAgainstLtcg += r1.used

    const r2 = absorb(stcl, equityLtcg)
    stcl = r2.lossLeft
    equityLtcg = r2.gainLeft
    stclUsedAgainstLtcg += r2.used
  }

  // 3) LTCL → LTCG only (non-equity first)
  {
    const r1 = absorb(ltcl, otherLtcg)
    ltcl = r1.lossLeft
    otherLtcg = r1.gainLeft
    ltclUsedAgainstLtcg += r1.used

    const r2 = absorb(ltcl, equityLtcg)
    ltcl = r2.lossLeft
    equityLtcg = r2.gainLeft
    ltclUsedAgainstLtcg += r2.used
  }

  return {
    nets: {
      equityStcg: roundNonNeg(equityStcg),
      otherStcg: roundNonNeg(otherStcg),
      equityLtcg: roundNonNeg(equityLtcg),
      otherLtcg: roundNonNeg(otherLtcg),
    },
    setOff: {
      currentYearStcl,
      currentYearLtcl,
      broughtForwardStcl,
      broughtForwardLtcl,
      stclAvailable: currentYearStcl + broughtForwardStcl,
      ltclAvailable: currentYearLtcl + broughtForwardLtcl,
      stclUsedAgainstStcg: roundNonNeg(stclUsedAgainstStcg),
      stclUsedAgainstLtcg: roundNonNeg(stclUsedAgainstLtcg),
      ltclUsedAgainstLtcg: roundNonNeg(ltclUsedAgainstLtcg),
      stclUnabsorbed: roundNonNeg(stcl),
      ltclUnabsorbed: roundNonNeg(ltcl),
    },
  }
}

/** Sum absolute current-year losses by holding term. */
export function sumLossesByTerm(
  lines: Array<{ term: HoldingTerm; netGain: number }>,
): { stcl: number; ltcl: number } {
  let stcl = 0
  let ltcl = 0
  for (const line of lines) {
    if (line.netGain >= 0) continue
    const loss = Math.abs(line.netGain)
    if (line.term === 'short') stcl += loss
    else ltcl += loss
  }
  return { stcl: Math.round(stcl), ltcl: Math.round(ltcl) }
}

function absorb(loss: number, gain: number): { lossLeft: number; gainLeft: number; used: number } {
  const used = Math.min(loss, gain)
  return {
    used,
    lossLeft: loss - used,
    gainLeft: gain - used,
  }
}

function roundNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.round(n)
}
