import { useEffect, useState } from 'react'
import type { AccountBalance } from './accountBalance'
import type { CardWindow } from './activityCardData'
import { createRowsCache } from './cardRowsCache'
import {
  loadAccountBalances,
  loadAccountRecords,
  loadTransactions,
  type AccountRecord,
} from './storage'
import type { ManualTransaction } from './types'

/** Windows kept at once: a few cards on the month in view and its two neighbours. */
const ROWS_CACHE_LIMIT = 12

const rowsCache = createRowsCache<ManualTransaction>(
  (window) => loadTransactions({ from: new Date(window.from), to: new Date(window.to) }),
  ROWS_CACHE_LIMIT,
)

/**
 * The ledger's rows in `window`, shared between cards (and the neighbour-month
 * previews) that read the same one. Null while first loading, or when `window`
 * is null. Read again whenever `refreshKey` changes, keeping the last rows meanwhile.
 */
export function useLedgerRows(
  window: CardWindow | null,
  refreshKey: number,
): readonly ManualTransaction[] | null {
  const from = window?.from ?? null
  const to = window?.to ?? null
  const [state, setState] = useState<{
    window: string
    refreshKey: number
    rows: ManualTransaction[]
  } | null>(null)
  const windowKey = from === null || to === null ? null : `${from}:${to}`
  useEffect(() => {
    if (from === null || to === null) return
    let active = true
    const entry = rowsCache.read({ from, to }, refreshKey)
    void entry.pending.then(() => {
      if (active && entry.rows) setState({ window: `${from}:${to}`, refreshKey, rows: entry.rows })
    })
    return () => {
      active = false
    }
  }, [from, refreshKey, to])
  if (from === null || to === null || windowKey === null) return null
  if (state?.window === windowKey && state.refreshKey === refreshKey) return state.rows
  // Already loaded by another card or an earlier mount: no empty frame.
  const cached = rowsCache.peek({ from, to }, refreshKey)
  if (cached) return cached
  // A refresh of the same window keeps the last rows on screen until it lands.
  return state?.window === windowKey ? state.rows : null
}

export type AccountBalanceRow = { account: AccountRecord; balance: AccountBalance | null }

let balancesCache: { refreshKey: number; rows: AccountBalanceRow[] } | null = null

/** Every visible account with its balance now. Null until the first read. */
export function useAccountBalanceRows(
  enabled: boolean,
  refreshKey: number,
): readonly AccountBalanceRow[] | null {
  const [rows, setRows] = useState<AccountBalanceRow[] | null>(balancesCache?.rows ?? null)
  useEffect(() => {
    if (!enabled) return
    if (balancesCache?.refreshKey === refreshKey) {
      setRows(balancesCache.rows)
      return
    }
    let active = true
    void Promise.all([loadAccountRecords(), loadAccountBalances()])
      .then(([accounts, balances]) => {
        const next = accounts.map((account) => ({
          account,
          balance: balances.get(account.id) ?? null,
        }))
        if (!active) return
        balancesCache = { refreshKey, rows: next }
        setRows(next)
      })
      .catch(() => {
        // Keep what is shown.
      })
    return () => {
      active = false
    }
  }, [enabled, refreshKey])
  return enabled ? rows : null
}
