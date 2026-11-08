import type { ManualTransaction } from '../types'
import { dayOf } from './schedule'
import type { CycleTxn } from './types'

/** The matcher's view of a ledger row. */
export function toCycleTxn(txn: ManualTransaction): CycleTxn {
  return {
    id: txn.id,
    ref: txn.originRef ?? `tx:${txn.id}`,
    day: dayOf(new Date(txn.createdAt)),
    amountPaise: txn.amountPaise,
    direction: txn.direction,
    note: txn.note,
    merchantKey: txn.enrichment?.merchantKey ?? null,
    accountId: txn.accountId,
    counterpartyAccountId: txn.counterpartyAccountId,
    counts: !txn.ignored && txn.confirmed !== false,
  }
}
