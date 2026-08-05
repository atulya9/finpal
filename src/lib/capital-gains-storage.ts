import {
  defaultCapitalGainsValues,
  capitalGainsFormSchema,
  newGainLine,
  type CapitalGainsFormValues,
} from '@/components/capital-gains/schema'
import { createFormStorage } from '@/lib/form-storage'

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

const storage = createFormStorage<CapitalGainsFormValues>({
  key: CAPITAL_GAINS_STORAGE_KEY,
  schema: capitalGainsFormSchema,
  defaults: defaultCapitalGainsValues,
  prepare: (parsed) => {
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    const obj = parsed as {
      lines?: Array<Record<string, unknown>>
      otherEquityLtcgThisYear?: number
      broughtForwardStcl?: number
      broughtForwardLtcl?: number
    }
    const lines = (obj.lines ?? defaultCapitalGainsValues.lines).map((line) =>
      migrateLine(line),
    )
    return {
      ...defaultCapitalGainsValues,
      otherEquityLtcgThisYear: obj.otherEquityLtcgThisYear ?? 0,
      broughtForwardStcl: obj.broughtForwardStcl ?? 0,
      broughtForwardLtcl: obj.broughtForwardLtcl ?? 0,
      lines,
    }
  },
})

export const loadCapitalGainsValues = storage.load
export const saveCapitalGainsValues = storage.save
export const clearCapitalGainsValues = storage.clear
export const hasSavedCapitalGainsValues = storage.hasSaved
