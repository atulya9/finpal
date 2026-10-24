type CashflowKind = 'every' | 'once'

export function indicesOfKind(
  lines: Array<{ frequency?: string } | undefined> | undefined,
  kind: CashflowKind,
): number[] {
  if (!lines) return []
  const out: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i]?.frequency ?? 'every') === kind) out.push(i)
  }
  return out
}
