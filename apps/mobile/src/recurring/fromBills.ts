import { billMatchesSeries } from './cycles'
import { bankName, investmentRole, type SeriesSuggestion } from './detect'
import { addDays } from './schedule'
import type { BillText, Day, RecurringSeries } from './types'

/** A statement or notice this recent can start a suggestion. */
const FRESH_DAYS = 45

/**
 * Bills a statement or pre-debit text names that nothing tracks yet, as suggestions.
 * A card statement becomes "<bank> card ••1234", keyed like the card's payments
 * (`unnamed:<FAMILY>:<last4>:credit`); a pre-debit notice becomes its payee. The amount
 * stays open: each cycle takes it from its own text, never from a guess.
 *
 * `covered`: every series and detected suggestion, so a bill already followed is skipped.
 * `knownKeys`: merchant keys in the ledger, to finish a card number a text only half gives.
 */
export function suggestFromBills(
  bills: readonly BillText[],
  covered: readonly Pick<RecurringSeries, 'direction' | 'name' | 'merchantKey'>[],
  knownKeys: ReadonlySet<string>,
  today: Day,
): SeriesSuggestion[] {
  const out = new Map<string, SeriesSuggestion & { receivedOn: Day }>()
  const since = addDays(today, -FRESH_DAYS)
  for (const bill of bills) {
    if (bill.receivedOn < since || bill.receivedOn > today) continue
    if (covered.some((series) => billMatchesSeries(series, bill))) continue
    const item = bill.kind === 'card_bill' ? fromStatement(bill, knownKeys) : fromNotice(bill)
    if (!item) continue
    const current = out.get(item.key)
    if (current && current.receivedOn >= bill.receivedOn) continue
    out.set(item.key, { ...item, receivedOn: bill.receivedOn })
  }
  return [...out.values()].map(({ receivedOn: _, ...item }) => item)
}

function fromStatement(bill: BillText, knownKeys: ReadonlySet<string>): SeriesSuggestion | null {
  const family = bill.family?.trim().toUpperCase()
  if (!family || !bill.last4) return null
  const merchantKey = cardKey(family, bill.last4, knownKeys)
  // Without a full card number the name carries the digits the text gave.
  const last4 = merchantKey?.split(':')[2] ?? bill.last4
  return suggestion(bill, {
    key: merchantKey ?? `name:${family.toLowerCase()} card ${last4}`,
    name: `${bankName(family)} card ••${last4}`,
    merchantKey,
    kind: 'transfer',
    role: 'bill',
  })
}

function fromNotice(bill: BillText): SeriesSuggestion | null {
  const name = bill.payeeName?.trim() || bill.merchant?.trim()
  if (!name || name.length < 3) return null
  const role = investmentRole([name, bill.merchant ?? ''])
  return suggestion(bill, {
    key: bill.payeeKey ?? `name:${name.toLowerCase()}`,
    name,
    merchantKey: bill.payeeKey ?? null,
    // Investments are booked as transfers, like the detector's SIPs.
    kind: role === 'investment' ? 'transfer' : 'spend',
    role,
  })
}

/** The card payment key: the four digits given, else the one ledger card ending in them. */
function cardKey(family: string, last4: string, knownKeys: ReadonlySet<string>): string | null {
  if (/^\d{4}$/.test(last4)) return `unnamed:${family}:${last4}:credit`
  const matches = [...knownKeys].filter((key) => {
    const [kind, bank, digits, direction] = key.split(':')
    return (
      kind === 'unnamed' &&
      bank === family &&
      direction === 'credit' &&
      /^\d{4}$/.test(digits ?? '') &&
      digits!.endsWith(last4)
    )
  })
  return matches.length === 1 ? matches[0]! : null
}

function suggestion(
  bill: BillText,
  fields: Pick<SeriesSuggestion, 'key' | 'name' | 'merchantKey' | 'kind' | 'role'>,
): SeriesSuggestion {
  return {
    ...fields,
    categoryId: null,
    cadence: 'month',
    every: 1,
    startsOn: bill.dueOn,
    amountPaise: null,
    hits: 0,
    lastPaidOn: bill.receivedOn,
  }
}
