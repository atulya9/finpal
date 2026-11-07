import type { AssetClassMeta, CapitalAssetClass } from './types'

/**
 * Holding periods and labels aligned with post–Budget 2024 classification
 * (transfers from 23 Jul 2024; debt MF rule from Finance Act 2023).
 */
export const ASSET_CLASS_META: Record<CapitalAssetClass, AssetClassMeta> = {
  listedEquityStt: {
    id: 'listedEquityStt',
    shortLabel: 'Listed equity',
    label: 'Listed equity shares (STT)',
    longTermMonths: 12,
    isEquity112A: true,
    description:
      'Listed shares with STT — LTCG if held > 12 months (STCG §111A, now s.196; LTCG §112A, now s.198).',
  },
  equityOrientedMf: {
    id: 'equityOrientedMf',
    shortLabel: 'Equity MF',
    label: 'Equity-oriented mutual fund (STT)',
    longTermMonths: 12,
    isEquity112A: true,
    description:
      'Equity-oriented funds with STT — LTCG if held > 12 months (same §111A / §112A path as listed equity).',
  },
  unlistedShares: {
    id: 'unlistedShares',
    shortLabel: 'Unlisted shares',
    label: 'Unlisted equity shares',
    longTermMonths: 24,
    isEquity112A: false,
    description: 'Unlisted shares — LTCG if held > 24 months (not §112A).',
  },
  immovableProperty: {
    id: 'immovableProperty',
    shortLabel: 'Property',
    label: 'Immovable property (land / building)',
    longTermMonths: 24,
    isEquity112A: false,
    description: 'Land or building — LTCG if held > 24 months.',
  },
  goldBondsOther: {
    id: 'goldBondsOther',
    shortLabel: 'Gold / other',
    label: 'Gold, bonds & other capital assets',
    longTermMonths: 24,
    isEquity112A: false,
    description: 'Gold, bonds, and similar capital assets — LTCG if held > 24 months.',
  },
  debtMf: {
    id: 'debtMf',
    shortLabel: 'Debt MF',
    label: 'Debt / non-equity mutual fund',
    longTermMonths: 24,
    isEquity112A: false,
    description:
      'Debt/non-equity funds — units acquired on/after 1 Apr 2023 are always short-term; older units are LTCG if held > 24 months.',
  },
}

export const ASSET_CLASS_OPTIONS = (Object.keys(ASSET_CLASS_META) as CapitalAssetClass[]).map(
  (id) => ASSET_CLASS_META[id],
)

export function isEquity112AClass(assetClass: CapitalAssetClass): boolean {
  return ASSET_CLASS_META[assetClass].isEquity112A
}

export function longTermMonthsFor(assetClass: CapitalAssetClass): number | null {
  return ASSET_CLASS_META[assetClass].longTermMonths
}
