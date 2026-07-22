export {
  computeCapitalGains,
  suggestedTerm,
  longTermMonths,
  holdingDaysBetween,
  isLongTermByDates,
  resolveHoldingTerm,
  EQUITY_STCG_RATE,
  EQUITY_LTCG_RATE,
  EQUITY_LTCG_EXEMPTION,
  OTHER_STCG_RATE,
  OTHER_LTCG_RATE,
  ASSET_CLASS_META,
  ASSET_CLASS_OPTIONS,
  isEquity112AClass,
} from './compute'
export { applyCapitalLossSetOff, sumLossesByTerm } from './set-off'
export {
  GRANDFATHERING_ACQUIRED_BEFORE,
  GRANDFATHERING_COST_EXPLAINER,
  GRANDFATHERING_CUTOFF_LABEL,
  getGrandfatheringHint,
  isAcquiredBeforeGrandfatheringCutoff,
  isGrandfatheringEligible,
} from './grandfathering'
export type {
  CapitalAssetClass,
  HoldingTerm,
  TermMode,
  CapitalGainLine,
  CapitalGainsInput,
  CapitalGainLineResult,
  CapitalGainsBreakdown,
  CapitalLossSetOff,
  AssetClassMeta,
} from './types'
export type { GrandfatheringHint, GrandfatheringHintKind } from './grandfathering'
