import { describe, expect, it } from 'vitest'
import { parseSms } from './parseSms'
import { SMS_TEMPLATES } from './templates'

describe('SMS templates', () => {
  it('gives every template at least one real wording', () => {
    for (const template of SMS_TEMPLATES) {
      expect(template.examples.length).toBeGreaterThan(0)
      expect(template.senderPrefixes.length).toBeGreaterThan(0)
    }
  })

  it.each(
    SMS_TEMPLATES.flatMap((template) =>
      template.examples.map(
        (example) => [template.id, example.sender, example.body, template.direction] as const,
      ),
    ),
  )('%s reads %s', (_id, sender, body, direction) => {
    const parsed = parseSms({ sender, body })
    expect(parsed.outcome).toBe('movement')
    if (parsed.outcome !== 'movement') return
    expect(parsed.direction).toBe(direction)
    expect(parsed.amountPaise).toBeGreaterThan(0)
  })
})
