const MAX_SMS_TEXT = 4000

export type LinkedSms = {
  sender: string
  body: string
}

/** The bank texts kept on a row. Each one starts with its sender. */
export function linkedSmsText(
  current: string | null,
  next: { sender: string; body: string } | null,
): string | null {
  const parts = [...parseLinkedSms(current ?? ''), ...(next ? [normalize(next)] : [])]
  const unique: LinkedSms[] = []
  for (const part of parts) {
    if (!part.body) continue
    if (unique.some((item) => item.sender === part.sender && item.body === part.body)) continue
    unique.push(part)
  }
  if (unique.length === 0) return null
  return unique
    .map((part) => (part.sender ? `From ${part.sender}\n${part.body}` : part.body))
    .join('\n\n')
}

export function parseLinkedSms(stored: string): LinkedSms[] {
  const text = stored.trim()
  if (!text) return []
  return text.split(/\n\n(?=From )/).map((part) => {
    const match = /^From ([^\n]+)\n([\s\S]*)$/.exec(part)
    if (!match?.[1]) return { sender: '', body: part.trim() }
    return { sender: match[1].trim(), body: (match[2] ?? '').trim() }
  })
}

function normalize(next: { sender: string; body: string }): LinkedSms {
  return {
    sender: next.sender.trim(),
    body: next.body.trim().slice(0, MAX_SMS_TEXT),
  }
}
