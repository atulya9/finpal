import { describe, expect, it } from 'vitest'
import { smsMatchSince } from './matchWindow'

describe('smsMatchSince', () => {
  it('ends the window at the text timestamp', () => {
    const at = Date.parse('2024-06-15T00:00:00.000Z')
    expect(smsMatchSince(at)).toBe('2024-06-01T00:00:00.000Z')
  })

  it('uses the clock when the timestamp is missing', () => {
    const now = Date.parse('2026-10-05T00:00:00.000Z')
    expect(smsMatchSince(0, now)).toBe('2026-09-21T00:00:00.000Z')
    expect(smsMatchSince(Number.NaN, now)).toBe('2026-09-21T00:00:00.000Z')
  })
})
