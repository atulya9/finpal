import type { SmsParse } from './parseSms'
import { classifySender } from './sender'
import type { SmsEnrichmentFacts } from './smsRule'

export function enrichmentFacts(
  parsed: SmsParse,
  sender: string,
  body: string,
): SmsEnrichmentFacts | null {
  if (parsed.outcome === 'ignore') return null
  const identity = classifySender(sender)
  const shared = {
    family: identity.family,
    header: identity.header,
    body,
    accountIconKey: parsed.institution,
  }
  if (parsed.outcome === 'reversal')
    return {
      ...shared,
      merchant: parsed.merchant,
      accountLast4: parsed.accountLast4,
      creditCard: parsed.creditCard,
      direction: parsed.direction,
      instrument: parsed.instrument ?? null,
      amountPaise: parsed.amountPaise,
      kind: parsed.direction === 'credit' ? 'income' : 'unknown',
    }
  return {
    ...shared,
    merchant: parsed.merchant,
    accountLast4: parsed.accountLast4,
    creditCard: parsed.creditCard,
    direction: parsed.direction,
    instrument: parsed.instrument,
    amountPaise: parsed.amountPaise,
    kind:
      parsed.outcome === 'review'
        ? 'unknown'
        : parsed.cardPayment
          ? 'transfer'
          : parsed.direction === 'debit'
            ? 'spend'
            : 'income',
  }
}
