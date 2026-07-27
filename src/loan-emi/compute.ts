import { formatMonthsAsYearsMonths } from '@/lib/format'
import type {
  LoanEmiBreakdown,
  LoanEmiInput,
  LoanEmiMonthRow,
  LoanEmiYearRow,
  LoanPrepaymentInput,
  PrepaymentImpact,
} from './types'

export const LOAN_EMI_MAX_MONTHS = 50 * 12

function clampNonNeg(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0
  return n
}

function roundRupee(n: number): number {
  return Math.round(n)
}

/**
 * Standard fixed EMI for a reducing-balance loan:
 *   EMI = P × r × (1+r)^n / ((1+r)^n − 1)
 * when r = 0: EMI = P / n
 */
export function computeMonthlyEmi(
  principal: number,
  monthlyRate: number,
  tenureMonths: number,
): number {
  const p = clampNonNeg(principal)
  const n = Math.max(0, Math.floor(tenureMonths))
  if (p === 0 || n === 0) return 0
  const r = monthlyRate
  if (r === 0) return p / n
  const factor = Math.pow(1 + r, n)
  return (p * r * factor) / (factor - 1)
}

/** Absolute instalment month (1-based) for an "after" schedule. */
export function afterPrepaymentMonth(p: Pick<LoanPrepaymentInput, 'atYear' | 'atMonth'>): number {
  const y = Math.max(1, Math.floor(p.atYear ?? 1))
  const mo = Math.min(12, Math.max(1, Math.floor(p.atMonth ?? 1)))
  return (y - 1) * 12 + mo
}

/**
 * Soft warnings when prepayment lines cannot hit the scheduled tenure
 * (ignored by amortize, not hard errors).
 */
export function prepaymentWarnings(
  prepayments: LoanPrepaymentInput[],
  tenureMonths: number,
): string[] {
  const warnings: string[] = []
  const tenure = Math.max(0, Math.floor(tenureMonths))
  if (tenure === 0) return warnings

  for (const p of prepayments) {
    const amount = clampNonNeg(p.amount)
    if (amount === 0) continue
    const label = p.label?.trim() ? `“${p.label.trim()}”` : 'A prepayment'

    if (p.schedule === 'after') {
      const month = afterPrepaymentMonth(p)
      if (month > tenure) {
        warnings.push(
          `${label} is scheduled after month ${month}, but the loan tenure is only ${formatMonthsAsYearsMonths(tenure)} (${tenure} instalments) — it will not be applied.`,
        )
      }
      continue
    }

    const every = Math.max(1, Math.floor(p.everyMonths ?? 12))
    if (every > tenure) {
      warnings.push(
        `${label} repeats every ${every} months, which is longer than the ${tenure}-month tenure — no instalments match.`,
      )
    }
  }
  return warnings
}

/** Build a map: month index (1-based) → total prepayment amount that month. */
export function prepaymentByMonth(
  prepayments: LoanPrepaymentInput[],
  tenureMonths: number,
): Map<number, number> {
  const map = new Map<number, number>()
  const add = (month: number, amount: number) => {
    if (month < 1 || month > tenureMonths || amount <= 0) return
    map.set(month, (map.get(month) ?? 0) + amount)
  }

  for (const p of prepayments) {
    const amount = clampNonNeg(p.amount)
    if (amount === 0) continue

    if (p.schedule === 'after') {
      add(afterPrepaymentMonth(p), amount)
      continue
    }

    // schedule === 'every'
    const every = Math.max(1, Math.floor(p.everyMonths ?? 12))
    for (let m = every; m <= tenureMonths; m += every) {
      add(m, amount)
    }
  }
  return map
}

export function computeLoanEmi(input: LoanEmiInput): LoanEmiBreakdown {
  const principal = clampNonNeg(input.principal)
  const annualRatePercent = clampNonNeg(input.annualRatePercent)
  const tenureMonths = Math.min(
    LOAN_EMI_MAX_MONTHS,
    Math.max(0, Math.floor(clampNonNeg(input.tenureMonths))),
  )
  const tenureYears = Math.floor(tenureMonths / 12)
  const tenureExtraMonths = tenureMonths % 12
  const monthlyRate = annualRatePercent / 100 / 12
  const prepayments = input.prepayments ?? []
  const prepaymentImpact: PrepaymentImpact =
    input.prepaymentImpact === 'reduceEmi' ? 'reduceEmi' : 'reduceTenure'

  const notes: string[] = [
    'Fixed EMI, reducing-balance interest (standard home/personal loan model).',
    'Monthly rate = annual rate ÷ 12 (nominal). Not a bank quote — fees and floating rates differ.',
  ]

  const warnings = prepaymentWarnings(prepayments, tenureMonths)

  const empty = (extra: Partial<LoanEmiBreakdown> = {}): LoanEmiBreakdown => ({
    principal,
    annualRatePercent,
    tenureMonths,
    tenureYears,
    tenureExtraMonths,
    monthlyRate,
    emi: 0,
    revisedEmi: 0,
    prepaymentImpact,
    monthsToClose: 0,
    totalPayment: 0,
    totalInterest: 0,
    totalPrepayments: 0,
    interestWithoutPrepayments: 0,
    interestSaved: 0,
    monthly: [],
    yearly: [],
    notes,
    warnings,
    ...extra,
  })

  if (principal === 0 || tenureMonths === 0) {
    return empty()
  }

  const emiRaw = computeMonthlyEmi(principal, monthlyRate, tenureMonths)
  const emi = roundRupee(emiRaw)

  // Baseline without prepayments (for interest saved)
  const baseline = amortize({
    principal,
    monthlyRate,
    tenureMonths,
    emi,
    prepayMap: new Map(),
    impact: 'reduceTenure',
  })
  const interestWithoutPrepayments = baseline.totalInterest

  const prepayMap = prepaymentByMonth(prepayments, tenureMonths)
  if (prepayMap.size > 0) {
    if (prepaymentImpact === 'reduceEmi') {
      notes.push(
        'Prepayments reduce principal after that month’s EMI; EMI is recalculated so the original end date is kept.',
      )
    } else {
      notes.push(
        'Prepayments reduce principal after that month’s EMI; EMI stays fixed and the loan may close early.',
      )
    }
  }

  const result = amortize({
    principal,
    monthlyRate,
    tenureMonths,
    emi,
    prepayMap,
    impact: prepaymentImpact,
  })

  const interestSaved = Math.max(0, interestWithoutPrepayments - result.totalInterest)
  if (interestSaved > 0) {
    notes.push(
      `Prepayments save about ₹${interestSaved.toLocaleString('en-IN')} in interest vs the original schedule.`,
    )
  }
  if (
    prepaymentImpact === 'reduceTenure' &&
    result.monthsToClose < tenureMonths &&
    result.monthsToClose > 0
  ) {
    notes.push(
      `Loan closes in ${formatMonthsAsYearsMonths(result.monthsToClose)} instead of the scheduled ${formatMonthsAsYearsMonths(tenureMonths)}.`,
    )
  }
  if (
    prepaymentImpact === 'reduceEmi' &&
    result.monthsToClose < tenureMonths &&
    result.monthsToClose > 0
  ) {
    notes.push(
      `Despite reduce-EMI mode, prepayments clear the loan early in ${formatMonthsAsYearsMonths(result.monthsToClose)}.`,
    )
  }
  if (
    prepaymentImpact === 'reduceEmi' &&
    result.revisedEmi > 0 &&
    result.revisedEmi < emi
  ) {
    notes.push(
      `EMI reduces from ₹${emi.toLocaleString('en-IN')} to ₹${result.revisedEmi.toLocaleString('en-IN')} after prepayments.`,
    )
  }

  return {
    principal: roundRupee(principal),
    annualRatePercent,
    tenureMonths,
    tenureYears,
    tenureExtraMonths,
    monthlyRate,
    emi,
    revisedEmi: result.revisedEmi,
    prepaymentImpact,
    monthsToClose: result.monthsToClose,
    totalPayment: roundRupee(result.totalPayment),
    totalInterest: roundRupee(result.totalInterest),
    totalPrepayments: roundRupee(result.totalPrepayments),
    interestWithoutPrepayments: roundRupee(interestWithoutPrepayments),
    interestSaved: roundRupee(interestSaved),
    monthly: result.monthly,
    yearly: aggregateYears(result.monthly),
    notes,
    warnings,
  }
}

function amortize(args: {
  principal: number
  monthlyRate: number
  tenureMonths: number
  emi: number
  prepayMap: Map<number, number>
  impact: PrepaymentImpact
}): {
  monthly: LoanEmiMonthRow[]
  totalInterest: number
  totalPayment: number
  totalPrepayments: number
  monthsToClose: number
  revisedEmi: number
} {
  const monthly: LoanEmiMonthRow[] = []
  let balance = args.principal
  let totalInterest = 0
  let totalPayment = 0
  let totalPrepayments = 0
  let monthsToClose = 0
  let currentEmi = args.emi

  for (let m = 1; m <= args.tenureMonths && balance > 0; m++) {
    let interestComp = roundRupee(balance * args.monthlyRate)
    let principalComp: number
    let payment: number

    const isLastScheduled = m === args.tenureMonths

    if (isLastScheduled || balance + interestComp <= currentEmi + 1) {
      // Closing instalment (scheduled last or balance fits in one EMI)
      interestComp = roundRupee(balance * args.monthlyRate)
      principalComp = roundRupee(balance)
      payment = principalComp + interestComp
      balance = 0
    } else {
      interestComp = roundRupee(balance * args.monthlyRate)
      principalComp = Math.min(roundRupee(currentEmi - interestComp), roundRupee(balance))
      if (principalComp < 0) {
        interestComp = roundRupee(currentEmi)
        principalComp = 0
      }
      payment = principalComp + interestComp
      balance = Math.max(0, roundRupee(balance - principalComp))
    }

    let prepayment = 0
    const prepayDue = args.prepayMap.get(m) ?? 0
    if (prepayDue > 0 && balance > 0) {
      prepayment = Math.min(roundRupee(prepayDue), balance)
      balance = Math.max(0, roundRupee(balance - prepayment))
      totalPrepayments += prepayment

      // Recalculate EMI on remaining term so the original end date is kept.
      if (args.impact === 'reduceEmi' && balance > 0) {
        const remainingMonths = args.tenureMonths - m
        if (remainingMonths > 0) {
          currentEmi = roundRupee(
            computeMonthlyEmi(balance, args.monthlyRate, remainingMonths),
          )
        }
      }
    }

    totalInterest += interestComp
    totalPayment += payment + prepayment
    monthsToClose = m

    monthly.push({
      month: m,
      year: Math.ceil(m / 12),
      emi: payment,
      principalComponent: principalComp,
      interestComponent: interestComp,
      prepayment,
      balanceAfter: balance,
    })

    if (balance === 0) break
  }

  return {
    monthly,
    totalInterest,
    totalPayment,
    totalPrepayments,
    monthsToClose,
    revisedEmi: currentEmi,
  }
}

function aggregateYears(monthly: LoanEmiMonthRow[]): LoanEmiYearRow[] {
  const byYear = new Map<number, LoanEmiYearRow>()
  for (const row of monthly) {
    const existing = byYear.get(row.year)
    if (!existing) {
      byYear.set(row.year, {
        year: row.year,
        principalPaid: row.principalComponent,
        interestPaid: row.interestComponent,
        prepaymentPaid: row.prepayment,
        totalPaid: row.emi + row.prepayment,
        balanceAfter: row.balanceAfter,
      })
    } else {
      existing.principalPaid += row.principalComponent
      existing.interestPaid += row.interestComponent
      existing.prepaymentPaid += row.prepayment
      existing.totalPaid += row.emi + row.prepayment
      existing.balanceAfter = row.balanceAfter
    }
  }
  return [...byYear.values()].map((y) => ({
    ...y,
    principalPaid: roundRupee(y.principalPaid),
    interestPaid: roundRupee(y.interestPaid),
    prepaymentPaid: roundRupee(y.prepaymentPaid),
    totalPaid: roundRupee(y.totalPaid),
    balanceAfter: roundRupee(y.balanceAfter),
  }))
}
