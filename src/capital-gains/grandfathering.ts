import { isEquity112AClass } from './asset-classes'
import type { CapitalAssetClass, HoldingTerm } from './types'

/**
 * §112A grandfathering: assets acquired before this date may use FMV as on
 * 31 Jan 2018 when computing cost of acquisition under §55(2)(ac).
 */
export const GRANDFATHERING_ACQUIRED_BEFORE = '2018-02-01'

/** Human-readable cutoff for UI copy (buy must be before this day). */
export const GRANDFATHERING_CUTOFF_LABEL = '1 Feb 2018'

export type GrandfatheringHintKind =
  /** Equity/MF + long-term + buy before 1 Feb 2018. */
  | 'eligible'
  /** Equity/MF + long-term but no buy date yet. */
  | 'add_buy_date'

export interface GrandfatheringHint {
  kind: GrandfatheringHintKind
  /** Short inline message (plain language). */
  message: string
}

/** Plain-language explanation for the “grandfathering cost” tooltip. */
export const GRANDFATHERING_COST_EXPLAINER =
  'For listed shares and equity mutual funds bought before 1 February 2018, long-term tax often uses a special cost based on the market value on 31 January 2018—not only what you originally paid. Your broker’s capital gains report usually shows this amount. Enter that figure in Cost.'

/** True when buy ISO date is strictly before 1 Feb 2018. */
export function isAcquiredBeforeGrandfatheringCutoff(
  buyDate: string | null | undefined,
): boolean {
  if (!buyDate || !/^\d{4}-\d{2}-\d{2}$/.test(buyDate)) return false
  return buyDate < GRANDFATHERING_ACQUIRED_BEFORE
}

/**
 * UI tips only when they change what the user should type in Cost:
 * - eligible (buy before cutoff, long-term equity/MF)
 * - missing buy date on long-term equity/MF
 * Short-term and post–1 Feb 2018 buys get no tip.
 */
export function getGrandfatheringHint(input: {
  assetClass: CapitalAssetClass
  term: HoldingTerm
  buyDate?: string | null
}): GrandfatheringHint | null {
  if (!isEquity112AClass(input.assetClass)) return null
  if (input.term !== 'long') return null

  const buy = input.buyDate?.trim() || ''
  if (!buy) {
    return {
      kind: 'add_buy_date',
      message: `If you bought before ${GRANDFATHERING_CUTOFF_LABEL}, use the grandfathering cost.`,
    }
  }

  if (isAcquiredBeforeGrandfatheringCutoff(buy)) {
    return {
      kind: 'eligible',
      message: 'Bought before Feb 2018. Use the grandfathering cost.',
    }
  }

  return null
}

/** True when we should treat the line as grandfathering-eligible for UI/notes. */
export function isGrandfatheringEligible(input: {
  assetClass: CapitalAssetClass
  term: HoldingTerm
  buyDate?: string | null
}): boolean {
  return (
    isEquity112AClass(input.assetClass) &&
    input.term === 'long' &&
    isAcquiredBeforeGrandfatheringCutoff(input.buyDate)
  )
}
