/**
 * Validate and narrow handoff payloads from localStorage.
 */

import type {
  FireTransferExpense,
  FireTransferInvestment,
  IncomeTaxTransferFields,
  ToolTransfer,
} from './types'
import { isToolId } from './types'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isNonNegNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

/** Normalize once | every | legacy monthly/annual → form frequency + everyMonths. */
function parseFireFrequency(
  raw: Record<string, unknown>,
): { frequency: 'once' | 'every'; everyMonths: number } | null {
  const em =
    typeof raw.everyMonths === 'number' && Number.isFinite(raw.everyMonths) && raw.everyMonths >= 1
      ? Math.floor(raw.everyMonths)
      : null
  if (raw.frequency === 'once') return { frequency: 'once', everyMonths: 1 }
  if (raw.frequency === 'every') return { frequency: 'every', everyMonths: em ?? 1 }
  if (raw.frequency === 'monthly') return { frequency: 'every', everyMonths: em ?? 1 }
  if (raw.frequency === 'annual') return { frequency: 'every', everyMonths: em ?? 12 }
  return null
}

/** Optional “ends after” years/months from a handoff line (null = open / omitted). */
function parseEndAfter(raw: Record<string, unknown>): {
  endAfterYears: number | null
  endAfterMonths: number | null
} {
  const years =
    raw.endAfterYears == null
      ? null
      : isNonNegNumber(raw.endAfterYears)
        ? Math.floor(raw.endAfterYears)
        : null
  const months =
    raw.endAfterMonths == null
      ? null
      : isNonNegNumber(raw.endAfterMonths) && raw.endAfterMonths <= 11
        ? Math.floor(raw.endAfterMonths)
        : null
  return { endAfterYears: years, endAfterMonths: months }
}

function parseFireInvestment(raw: unknown): FireTransferInvestment | null {
  if (!isRecord(raw)) return null
  if (typeof raw.label !== 'string') return null
  if (!isNonNegNumber(raw.amount)) return null
  const freq = parseFireFrequency(raw)
  if (!freq) return null
  if (!isNonNegNumber(raw.returnPercent)) return null
  if (!isNonNegNumber(raw.stepUpPercent)) return null
  const ends = parseEndAfter(raw)
  return {
    label: raw.label,
    amount: raw.amount,
    frequency: freq.frequency,
    everyMonths: freq.everyMonths,
    returnPercent: raw.returnPercent,
    stepUpPercent: raw.stepUpPercent,
    endAfterYears: ends.endAfterYears,
    endAfterMonths: ends.endAfterMonths,
  }
}

function parseFireExpense(raw: unknown): FireTransferExpense | null {
  if (!isRecord(raw)) return null
  if (typeof raw.label !== 'string') return null
  if (!isNonNegNumber(raw.amount)) return null
  const freq = parseFireFrequency(raw)
  if (!freq) return null
  if (!isNonNegNumber(raw.inflationPercent)) return null
  if (!isNonNegNumber(raw.yearsFromNow)) return null
  const ends = parseEndAfter(raw)
  return {
    label: raw.label,
    amount: raw.amount,
    frequency: freq.frequency,
    everyMonths: freq.everyMonths,
    inflationPercent: raw.inflationPercent,
    yearsFromNow: raw.yearsFromNow,
    endAfterYears: ends.endAfterYears,
    endAfterMonths: ends.endAfterMonths,
  }
}

/** Validate and narrow a raw payload (e.g. from localStorage). */
export function parseToolTransfer(raw: unknown): ToolTransfer | null {
  if (!isRecord(raw)) return null
  if (raw.version !== 1) return null
  if (!isToolId(raw.source)) return null
  if (typeof raw.createdAt !== 'string' || !raw.createdAt) return null
  if (typeof raw.summary !== 'string') return null
  if (!isRecord(raw.fields)) return null

  if (raw.target === 'advance-tax') {
    if (!isNonNegNumber(raw.fields.estimatedTotalTax)) return null
    return {
      version: 1,
      source: raw.source,
      target: 'advance-tax',
      createdAt: raw.createdAt,
      summary: raw.summary,
      fields: { estimatedTotalTax: raw.fields.estimatedTotalTax },
    }
  }

  if (raw.target === 'income-tax') {
    const fields: IncomeTaxTransferFields = {}
    const f = raw.fields

    if (isNonNegNumber(f.salaryIncome)) fields.salaryIncome = f.salaryIncome
    if (
      f.ageCategory === 'below60' ||
      f.ageCategory === 'senior' ||
      f.ageCategory === 'superSenior'
    ) {
      fields.ageCategory = f.ageCategory
    }
    if (isNonNegNumber(f.professionalTax)) fields.professionalTax = f.professionalTax
    if (isNonNegNumber(f.section80Ccd2)) fields.section80Ccd2 = f.section80Ccd2
    if (isNonNegNumber(f.npsBasicAndDa)) fields.npsBasicAndDa = f.npsBasicAndDa
    if (isNonNegNumber(f.hraReceived)) fields.hraReceived = f.hraReceived
    if (isNonNegNumber(f.rentPaid)) fields.rentPaid = f.rentPaid
    if (isNonNegNumber(f.basicAndDa)) fields.basicAndDa = f.basicAndDa
    if (typeof f.isMetro === 'boolean') fields.isMetro = f.isMetro
    if (isNonNegNumber(f.ltcg112A)) fields.ltcg112A = f.ltcg112A
    if (isNonNegNumber(f.otherCapitalGains)) fields.otherCapitalGains = f.otherCapitalGains
    if (isNonNegNumber(f.slabCapitalGains)) fields.slabCapitalGains = f.slabCapitalGains

    if (Object.keys(fields).length === 0) return null

    return {
      version: 1,
      source: raw.source,
      target: 'income-tax',
      createdAt: raw.createdAt,
      summary: raw.summary,
      fields,
    }
  }

  if (raw.target === 'fire') {
    const investments: FireTransferInvestment[] = []
    if (Array.isArray(raw.fields.investments)) {
      for (const item of raw.fields.investments) {
        const inv = parseFireInvestment(item)
        if (inv && inv.amount > 0) investments.push(inv)
      }
    }
    const expenses: FireTransferExpense[] = []
    if (Array.isArray(raw.fields.expenses)) {
      for (const item of raw.fields.expenses) {
        const exp = parseFireExpense(item)
        if (exp && exp.amount > 0) expenses.push(exp)
      }
    }
    if (investments.length === 0 && expenses.length === 0) return null
    return {
      version: 1,
      source: raw.source,
      target: 'fire',
      createdAt: raw.createdAt,
      summary: raw.summary,
      fields: {
        ...(investments.length > 0 ? { investments } : {}),
        ...(expenses.length > 0 ? { expenses } : {}),
      },
    }
  }

  return null
}
