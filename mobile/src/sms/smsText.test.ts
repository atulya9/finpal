import { describe, expect, it } from 'vitest'
import { linkedSmsText, parseLinkedSms } from './smsText'

describe('linkedSmsText', () => {
  it('keeps the sender on each leg', () => {
    expect(linkedSmsText(null, { sender: ' AX-HDFCBK-S ', body: '  debited  ' })).toBe(
      'From AX-HDFCBK-S\ndebited',
    )
    expect(
      linkedSmsText('From AX-HDFCBK-S\ndebited', {
        sender: 'JX-ICICIT-S',
        body: 'credited',
      }),
    ).toBe('From AX-HDFCBK-S\ndebited\n\nFrom JX-ICICIT-S\ncredited')
  })

  it('does not repeat a leg', () => {
    const stored = 'From AX-HDFCBK-S\ndebited\n\nFrom JX-ICICIT-S\ncredited'
    expect(
      linkedSmsText(stored, { sender: 'JX-ICICIT-S', body: 'credited' }),
    ).toBe(stored)
  })

  it('stays empty when there is no text', () => {
    expect(linkedSmsText(null, { sender: 'AX-HDFCBK-S', body: '   ' })).toBeNull()
  })
})

describe('parseLinkedSms', () => {
  it('reads the sender off each block', () => {
    expect(
      parseLinkedSms('From AX-HDFCBK-S\ndebited\n\nFrom JX-ICICIT-S\ncredited'),
    ).toEqual([
      { sender: 'AX-HDFCBK-S', body: 'debited' },
      { sender: 'JX-ICICIT-S', body: 'credited' },
    ])
  })
})
