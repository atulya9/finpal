import type { ManualTransaction } from '../types'
import { purposeOf } from '../txnKind'
import type { DetectTxn } from './detect'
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

/** The detector's view: the matcher's fields plus the title and kind a suggestion shows. */
export function toDetectTxn(txn: ManualTransaction): DetectTxn {
  return {
    ...toCycleTxn(txn),
    label: txn.note.trim() || txn.enrichment?.merchantName || txn.merchant || '',
    kind: purposeOf(txn),
    categoryId: txn.categoryId,
  }
}
