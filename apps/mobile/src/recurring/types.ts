import type { TxDirection, TxPurpose } from '../types'

/** `every` multiplies it: month × 3 is quarterly. */
export type Cadence = 'week' | 'month' | 'year'

/** Fixed: rent, subscriptions, EMIs. Variable: only the due date is known (card bill, electricity). */
export type AmountMode = 'fixed' | 'variable'

export type SeriesStatus = 'suggested' | 'active' | 'paused' | 'ended' | 'dismissed'

/** A bill counts in bill totals. An investment (SIP, RD, NPS) is tracked the same way, apart. */
export type SeriesRole = 'bill' | 'investment'

export type SeriesSource = 'manual' | 'detected' | 'bill_text'

/** A local calendar day, `YYYY-MM-DD`. */
export type Day = string

export type RecurringSeries = {
  id: string
  name: string
  /** Remember's merchant key. SMS rows with this key match. */
  merchantKey: string | null
  direction: TxDirection
  kind: TxPurpose
  /** When set, only rows on this account match. */
  accountId: string | null
  categoryId: string | null
  cadence: Cadence
  every: number
  /** First due day. Later due days keep its day of month (clamped to short months). */
  startsOn: Day
  /** Last day a cycle can fall on. Null runs on. */
  endsOn: Day | null
  amountMode: AmountMode
  /** Expected amount for `fixed`. Null for `variable`. */
  amountPaise: number | null
  status: SeriesStatus
  source: SeriesSource
  role: SeriesRole
  /** Days before the due day to remind. Empty: no reminders. */
  remindDays: number[]
  /** Change cards the user answered "Keep as is", e.g. `amount:64900`. */
  keptChanges: string[]
  createdAt: string
  updatedAt: string
}

export type CycleMark = {
  seriesId: string
  dueOn: Day
  status: 'paid' | 'skipped'
}

/** `ref` is `sms:<message id>` for SMS rows and `tx:<id>` for manual rows. */
export type SeriesLink = {
  seriesId: string
  ref: string
  /** True adds the row to the series, false keeps it out. */
  linked: boolean
}

/** The fields of a ledger row the matcher reads. */
export type CycleTxn = {
  id: string
  ref: string
  day: Day
  amountPaise: number
  direction: TxDirection
  note: string
  merchantKey: string | null
  accountId: string | null
  counterpartyAccountId: string | null
  /** Ignored or unconfirmed rows never pay a cycle. */
  counts: boolean
}

export type CycleStatus = 'paid' | 'partial' | 'skipped' | 'due' | 'overdue'

export type Cycle = {
  seriesId: string
  dueOn: Day
  status: CycleStatus
  /** The series' fixed amount; null when it has none (never estimated). */
  expectedPaise: number | null
  paidPaise: number
  /** Latest payment day for this cycle. */
  paidOn: Day | null
  txnIds: string[]
  /** Paid or skipped by hand. */
  marked: boolean
  /** From a statement or pre-debit text: what this cycle actually costs. */
  bill?: CycleBill | null
}

export type CycleBill = { totalPaise: number; minDuePaise: number | null; dueOn: Day; ref: string }

/** A card statement or autopay pre-debit text, as the engine reads it. */
export type BillText = {
  /** `sms:<message id>`. */
  ref: string
  kind: 'card_bill' | 'upcoming'
  /** Card (statements) or paying account (pre-debit) last four digits. */
  last4: string | null
  institution: string | null
  merchant: string | null
  /** Sender family, e.g. `ICICI`: the bank part of a card payment's `unnamed:` key. */
  family?: string | null
  /** Pre-debit notices: the payee's merchant key and display name, when it has one. */
  payeeKey?: string | null
  payeeName?: string | null
  amountPaise: number
  minDuePaise: number | null
  dueOn: Day
  receivedOn: Day
}

export type RecurringData = {
  series: RecurringSeries[]
  marks: CycleMark[]
  links: SeriesLink[]
  txns: CycleTxn[]
  /** Statements and pre-debit texts near the window. */
  bills?: BillText[]
}
