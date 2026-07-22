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
} from './compute'
export type {
  CapitalAssetClass,
  HoldingTerm,
  TermMode,
  CapitalGainLine,
  CapitalGainsInput,
  CapitalGainLineResult,
  CapitalGainsBreakdown,
} from './types'
