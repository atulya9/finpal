import { describe, expect, it } from 'vitest'
import {
  gettingStartedTour,
  scanDoneLabel,
  scanFraction,
  scanResult,
  scanStripLabel,
} from './gettingStarted'

describe('onboarding scan', () => {
  it('labels reading, any other phase, and the opening moment', () => {
    expect(scanStripLabel({ phase: 'reading', done: 1240, total: 2967 })).toBe(
      'Reading texts… 1,240 / 2,967',
    )
    expect(scanStripLabel({ phase: 'booking', done: 10, total: 20 })).toBe(
      'Adding transactions… 10 / 20',
    )
    expect(scanStripLabel({ phase: 'linking', done: 30, total: 20 })).toBe(
      'Adding transactions… 20 / 20',
    )
    expect(scanStripLabel({ done: 0, total: 0 })).toBe('Opening your texts…')
  })

  it('clamps the bar', () => {
    expect(scanFraction({ done: 5, total: 0 })).toBe(0)
    expect(scanFraction({ done: 5, total: 10 })).toBe(0.5)
    expect(scanFraction({ done: 15, total: 10 })).toBe(1)
  })

  it('counts booked rows apart from reviews', () => {
    const result = scanResult({
      messages: 2967,
      kept: 900,
      skipped: 2000,
      spend: 700,
      income: 100,
      transfer: 39,
      review: 14,
      ignored: 3,
    })
    expect(result).toEqual({ added: 839, review: 14 })
    expect(scanDoneLabel(result)).toBe('Added 839 from texts · 14 need review')
    expect(scanDoneLabel({ added: 5, review: 1 })).toBe('Added 5 from texts · 1 needs review')
    expect(scanDoneLabel({ added: 5, review: 0 })).toBe('Added 5 from texts')
    expect(scanDoneLabel({ added: 0, review: 0 })).toBe('No transactions found in your texts')
  })

  it('picks the Getting started variant', () => {
    expect(gettingStartedTour('manual', { status: 'idle' })).toBe('getting-started')
    expect(gettingStartedTour('sms', { status: 'running', done: 1, total: 2 })).toBeNull()
    expect(
      gettingStartedTour('sms', { status: 'done', added: 3, review: 2, reviewMonth: '2026-10' }),
    ).toBe('getting-started-sms')
    expect(
      gettingStartedTour('sms', { status: 'done', added: 3, review: 0, reviewMonth: null }),
    ).toBe('getting-started-sms-done')
    expect(gettingStartedTour('sms', { status: 'failed' })).toBe('none')
  })

  it('shows Activity while the scan runs, before the result', () => {
    const running = { status: 'running', done: 1, total: 2 } as const
    expect(gettingStartedTour('sms', running, false)).toBe('getting-started-sms-intro')
    expect(gettingStartedTour('sms', { status: 'idle' }, false)).toBe('getting-started-sms-intro')
    expect(gettingStartedTour('sms', running, true)).toBeNull()
    expect(gettingStartedTour('manual', running, false)).toBe('getting-started')
  })
})
