/**
 * localStorage read/write for one-shot tool transfers.
 */

import type { ConsumedTransfer, ToolTransfer } from './types'
import { TOOL_LABELS, TOOL_TRANSFER_STORAGE_KEY } from './types'
import { parseToolTransfer } from './parse'

export function writeToolTransfer(transfer: ToolTransfer): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(TOOL_TRANSFER_STORAGE_KEY, JSON.stringify(transfer))
  } catch {
    // Quota / private mode — ignore
  }
}

/**
 * Read and remove a pending transfer for `target`.
 * Returns null if missing, corrupt, or for a different target.
 */
export function consumeToolTransfer(
  target: 'advance-tax',
): Extract<ToolTransfer, { target: 'advance-tax' }> | null
export function consumeToolTransfer(
  target: 'income-tax',
): Extract<ToolTransfer, { target: 'income-tax' }> | null
export function consumeToolTransfer(
  target: 'fire',
): Extract<ToolTransfer, { target: 'fire' }> | null
export function consumeToolTransfer(
  target: ToolTransfer['target'],
): ToolTransfer | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(TOOL_TRANSFER_STORAGE_KEY)
    if (!raw) return null
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      localStorage.removeItem(TOOL_TRANSFER_STORAGE_KEY)
      return null
    }
    const transfer = parseToolTransfer(parsed)
    // Always clear so a stale/wrong-target payload does not stick forever
    localStorage.removeItem(TOOL_TRANSFER_STORAGE_KEY)
    if (!transfer || transfer.target !== target) return null
    return transfer
  } catch {
    return null
  }
}

export function clearToolTransfer(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(TOOL_TRANSFER_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function hasPendingToolTransfer(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(TOOL_TRANSFER_STORAGE_KEY) != null
}

export function toConsumedNotice(transfer: ToolTransfer): ConsumedTransfer {
  return {
    source: transfer.source,
    sourceLabel: TOOL_LABELS[transfer.source],
    summary: transfer.summary,
  }
}
