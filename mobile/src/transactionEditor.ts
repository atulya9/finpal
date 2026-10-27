import { groupIndian, parseRupeesToPaise } from './format'
import type { AccountRecord } from './db/accounts'
import type { CategoryRecord } from './db/categories'
import type { LabelRecord } from './db/labels'
import { namesMatch } from './parseEntry'
import { accountSideFrom, applyAccountSides, directionForPurpose, kindForPurpose } from './txnKind'
import type { ManualTransaction, TxPurpose } from './types'

export type EditorDraft = {
  amountText: string
  note: string
  category: string
  purpose: TxPurpose
  when: Date
  accountId: string | null
  toAccountId: string | null
  labels: string[]
  ignored: boolean
}

export function parseEditorAmount(text: string): number | null {
  const amount = parseRupeesToPaise(text)
  return amount !== null && amount > 0 ? amount : null
}

/** Invalid amounts never produce a row that can be written. Account sides are already purpose-switched. */
export function buildEditedTransaction(
  base: ManualTransaction,
  draft: EditorDraft & {
    accounts: readonly AccountRecord[]
    categories: readonly CategoryRecord[]
    labelCatalog: readonly LabelRecord[]
  },
): ManualTransaction | null {
  const amountPaise = parseEditorAmount(draft.amountText)
  if (amountPaise === null) return null
  const from = draft.accounts.find((account) => account.id === draft.accountId) ?? null
  const to = draft.accounts.find((account) => account.id === draft.toAccountId) ?? null
  const category = draft.category
    ? draft.categories.find((item) => namesMatch(item.name, draft.category))
    : undefined
  // A name not in the catalog yet gets its id when it is saved.
  const labelIds = draft.labels.flatMap((name) => {
    const id = draft.labelCatalog.find((item) => namesMatch(item.name, name))?.id
    return id ? [id] : []
  })
  return {
    ...base,
    amountPaise,
    direction: directionForPurpose(draft.purpose),
    kind: kindForPurpose(draft.purpose),
    note: draft.note.trim(),
    category: draft.category,
    categoryId: category?.id ?? null,
    categoryEmoji: draft.category ? (category?.emoji ?? base.categoryEmoji) : null,
    labels: [...draft.labels],
    labelIds,
    ...applyAccountSides(accountSideFrom(from), accountSideFrom(to)),
    ignored: draft.ignored,
    createdAt: draft.when.toISOString(),
  }
}

/** Compare editable, persisted values, not display metadata or label order. */
export function hasEditorChanges(
  snapshotRow: ManualTransaction,
  current: ManualTransaction,
): boolean {
  const labels = (row: ManualTransaction) => JSON.stringify([...new Set(row.labels)].sort())
  return (
    snapshotRow.amountPaise !== current.amountPaise ||
    snapshotRow.direction !== current.direction ||
    snapshotRow.kind !== current.kind ||
    snapshotRow.note !== current.note ||
    snapshotRow.category !== current.category ||
    snapshotRow.accountId !== current.accountId ||
    snapshotRow.counterpartyAccountId !== current.counterpartyAccountId ||
    snapshotRow.ignored !== current.ignored ||
    snapshotRow.createdAt !== current.createdAt ||
    labels(snapshotRow) !== labels(current)
  )
}

/** Show the editable amount with Indian grouping while not focused: 125000.5 → 1,25,000.5. */
export function groupEditorAmount(text: string): string {
  const match = /^(\d+)(\.\d*)?$/.exec(text.replace(/[,\s]/g, ''))
  return match ? groupIndian(match[1].replace(/^0+(?=\d)/, '')) + (match[2] ?? '') : text
}
