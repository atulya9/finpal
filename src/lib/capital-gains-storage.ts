import {
  defaultCapitalGainsValues,
  capitalGainsFormSchema,
  newGainLine,
  type CapitalGainsFormValues,
} from '@/components/capital-gains/schema'

export const CAPITAL_GAINS_STORAGE_KEY = 'finpal-capital-gains-inputs'

/** Map legacy single "other" bucket and fill new fields. */
function migrateLine(line: Record<string, unknown>) {
  const rawClass = line.assetClass
  const assetClass =
    rawClass === 'other' || rawClass === 'otherAsset'
      ? 'goldBondsOther'
      : typeof rawClass === 'string'
        ? rawClass
        : 'listedEquityStt'

  return {
    ...newGainLine(),
    ...line,
    assetClass,
    buyDate: typeof line.buyDate === 'string' ? line.buyDate : '',
    sellDate: typeof line.sellDate === 'string' ? line.sellDate : '',
    term: line.term === 'short' ? 'short' : 'long',
    debtMfAcquiredOnOrAfterApr2023:
      typeof line.debtMfAcquiredOnOrAfterApr2023 === 'boolean'
        ? line.debtMfAcquiredOnOrAfterApr2023
        : true,
  }
}

export function loadCapitalGainsValues(): CapitalGainsFormValues {
  if (typeof window === 'undefined') return defaultCapitalGainsValues
  try {
    const raw = localStorage.getItem(CAPITAL_GAINS_STORAGE_KEY)
    if (!raw) return defaultCapitalGainsValues
    const parsed = JSON.parse(raw) as {
      lines?: Array<Record<string, unknown>>
      otherEquityLtcgThisYear?: number
      broughtForwardStcl?: number
      broughtForwardLtcl?: number
    }
    const lines = (parsed.lines ?? defaultCapitalGainsValues.lines).map((line) =>
      migrateLine(line),
    )
    const merged = {
      ...defaultCapitalGainsValues,
      otherEquityLtcgThisYear: parsed.otherEquityLtcgThisYear ?? 0,
      broughtForwardStcl: parsed.broughtForwardStcl ?? 0,
      broughtForwardLtcl: parsed.broughtForwardLtcl ?? 0,
      lines,
    }
    const result = capitalGainsFormSchema.safeParse(merged)
    return result.success ? result.data : defaultCapitalGainsValues
  } catch {
    return defaultCapitalGainsValues
  }
}

export function saveCapitalGainsValues(values: CapitalGainsFormValues): void {
  if (typeof window === 'undefined') return
  try {
    if (JSON.stringify(values) === JSON.stringify(defaultCapitalGainsValues)) {
      localStorage.removeItem(CAPITAL_GAINS_STORAGE_KEY)
      return
    }
    localStorage.setItem(CAPITAL_GAINS_STORAGE_KEY, JSON.stringify(values))
  } catch {
    // ignore
  }
}

export function clearCapitalGainsValues(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(CAPITAL_GAINS_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasSavedCapitalGainsValues(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(CAPITAL_GAINS_STORAGE_KEY) != null
}
