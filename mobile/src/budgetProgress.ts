export type SpendProgress = {
  spentPaise: number
  remainingPaise: number
  over: boolean
  /** 0–1, clamped. */
  ratio: number
}

export function progressFromSpend(
  limitPaise: number,
  spentPaise: number,
): SpendProgress {
  const spent = Math.max(0, Math.trunc(spentPaise))
  const limit = Math.max(0, Math.trunc(limitPaise))
  const remainingPaise = limit - spent
  return {
    spentPaise: spent,
    remainingPaise,
    over: remainingPaise < 0,
    ratio: limit === 0 ? (spent > 0 ? 1 : 0) : Math.min(1, spent / limit),
  }
}
