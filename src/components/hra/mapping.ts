/**
 * Map between full HRA tool form, compact income-tax slice, and engines.
 * Does not own storage or RHF forms. No dependency on schema.ts (avoids cycles).
 */

import type { HraInput as FullHraInput } from '@/hra'

/** Full HRA tool form shape (no RHF/schema dependency). */
export type HraFormSlice = {
  basicAnnual: number
  dearnessAllowanceAnnual: number
  commissionAnnual: number
  hraReceivedAnnual: number
  rentPaidAnnual: number
  cityType: 'metro' | 'nonMetro'
}

/** Compact HRA fields as stored on the income tax calculator. */
export type HraExemptionCompact = {
  hraReceived: number
  rentPaid: number
  /** Basic + DA (+ commission if any) for Rule 2A salary base. */
  basicAndDa: number
  isMetro: boolean
}

/**
 * Compact → tax-engine HRA input shape.
 * Type adapter only; field names match (required compact → optional engine fields).
 */
export type TaxEngineHraShape = {
  hraReceived?: number
  rentPaid?: number
  basicAndDa?: number
  isMetro?: boolean
}

/** Full HRA form → dedicated HRA engine input (`@/hra`). */
export function hraFormToFullEngineInput(values: HraFormSlice): FullHraInput {
  return {
    basicAnnual: values.basicAnnual,
    dearnessAllowanceAnnual: values.dearnessAllowanceAnnual,
    commissionAnnual: values.commissionAnnual,
    hraReceivedAnnual: values.hraReceivedAnnual,
    rentPaidAnnual: values.rentPaidAnnual,
    cityType: values.cityType,
  }
}

/** Full HRA form → compact income-tax / tax-engine shape (handoff). */
export function hraFormToCompact(values: HraFormSlice): HraExemptionCompact {
  return {
    hraReceived: values.hraReceivedAnnual,
    rentPaid: values.rentPaidAnnual,
    basicAndDa:
      values.basicAnnual + values.dearnessAllowanceAnnual + values.commissionAnnual,
    isMetro: values.cityType === 'metro',
  }
}

/**
 * Basic + DA only for §80CCD(2). Excludes turnover commission
 * (commission is part of Rule 2A HRA salary, not NPS salary).
 */
export function hraFormToNpsBasicAndDa(values: HraFormSlice): number {
  const basic = Number.isFinite(values.basicAnnual) ? Math.max(0, values.basicAnnual) : 0
  const da = Number.isFinite(values.dearnessAllowanceAnnual)
    ? Math.max(0, values.dearnessAllowanceAnnual)
    : 0
  return basic + da
}

/**
 * Compact slice → tax-engine HRA input shape.
 * Type adapter only; field names and values match (required → optional).
 * Tax-engine `computeHraExemption` maps compact → `@/hra` internally.
 */
export function compactToTaxEngineHra(compact: HraExemptionCompact): TaxEngineHraShape {
  return {
    hraReceived: compact.hraReceived,
    rentPaid: compact.rentPaid,
    basicAndDa: compact.basicAndDa,
    isMetro: compact.isMetro,
  }
}
