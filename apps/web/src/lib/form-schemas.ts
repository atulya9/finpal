import { z } from 'zod'

/** Annual tax / salary style amounts (default cap ₹1e9). */
export const MONEY_MAX_ANNUAL = 1_000_000_000
/** Corpus / loan principal style amounts (default cap ₹1e12). */
export const MONEY_MAX_CORPUS = 1_000_000_000_000

export function moneySchema(options?: {
  max?: number
  message?: string
  /** When true, losses (negative amounts) are allowed. */
  allowNegative?: boolean
}): z.ZodNumber {
  const max = options?.max ?? MONEY_MAX_ANNUAL
  const min = options?.allowNegative ? -max : 0
  return z
    .number({ error: options?.message ?? 'Enter a valid amount' })
    .min(min, options?.allowNegative ? 'Amount is too large' : 'Cannot be negative')
    .max(max, 'Amount is too large')
    .finite(options?.message ?? 'Enter a valid amount')
}

/** Shared default for tax/salary forms. */
export const moneyField = moneySchema()

/** Net heads that may be a loss (house property, business). */
export const signedMoneyField = moneySchema({ allowNegative: true })

/** Shared default for FIRE / loan principal-scale amounts. */
export const corpusMoneyField = moneySchema({ max: MONEY_MAX_CORPUS })
