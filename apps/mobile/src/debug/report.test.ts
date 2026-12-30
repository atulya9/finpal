import { afterEach, describe, expect, it } from 'vitest'
import { debugEntryFromError } from './log'
import {
  bindPendingReportSender,
  bindReportSender,
  captureDebugEntry,
  debugReportDsn,
  exceptionForReport,
  debugReportsConfigured,
  scrubReportEvent,
  startNativeCrash,
  stopDebugReports,
  type ReportEvent,
  type ReportSender,
} from './report'

afterEach(() => {
  stopDebugReports()
  delete process.env.EXPO_PUBLIC_SENTRY_DSN
})

function entry(message: string) {
  return debugEntryFromError(
    new Error(message),
    'error',
    'js',
    new Date('2026-10-21T00:00:00.000Z'),
  )
}

describe('debugReportDsn', () => {
  it('is off until a build sets a destination', () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN
    expect(debugReportDsn()).toBeNull()
    expect(debugReportsConfigured()).toBe(false)
    process.env.EXPO_PUBLIC_SENTRY_DSN = '   '
    expect(debugReportsConfigured()).toBe(false)
    process.env.EXPO_PUBLIC_SENTRY_DSN = ' https://example.ingest.sentry.io/1 '
    expect(debugReportDsn()).toBe('https://example.ingest.sentry.io/1')
    expect(debugReportsConfigured()).toBe(true)
  })
})

describe('scrubReportEvent', () => {
  it('scrubs error text and drops extra payloads', () => {
    const event: ReportEvent = {
      message: 'INR 500 debited from a/c XX1111',
      breadcrumbs: [{ message: 'otp 4242' }],
      user: { id: 'person' },
      request: { url: 'https://example.test/secret' },
      extra: { note: 'Swiggy' },
      attachments: [{ filename: 'screenshot.png' }],
      tags: { finpal_where: 'js', path: '/Users/dev/project/App.tsx' },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'merchant=Swiggy India, amount=₹20.00',
            stacktrace: {
              frames: [
                {
                  filename: '/Users/dev/project/App.tsx',
                  abs_path: '/Users/dev/project/App.tsx',
                  function: 'pay',
                  lineno: 12,
                  colno: 3,
                },
              ],
            },
            mechanism: { type: 'generic', handled: false, data: { raw: 'otp 123456' } },
          },
        ],
      },
    }
    const scrubbed = scrubReportEvent(event)
    expect(scrubbed?.message).toBe('[bank text removed]')
    expect(scrubbed?.breadcrumbs).toBeUndefined()
    expect(scrubbed?.user).toBeUndefined()
    expect(scrubbed?.request).toBeUndefined()
    expect(scrubbed?.extra).toBeUndefined()
    expect(scrubbed?.attachments).toBeUndefined()
    expect(scrubbed?.tags).toEqual({ finpal_where: 'js', path: '[path]' })
    const value = scrubbed?.exception?.values?.[0]
    expect(value?.value).toBe('merchant=[redacted], amount=[redacted]')
    expect(value?.stacktrace?.frames?.[0]?.filename).toBe('/Users/dev/project/App.tsx')
    expect(value?.stacktrace?.frames?.[0]?.abs_path).toBe('/Users/dev/project/App.tsx')
    expect(value?.stacktrace?.frames?.[0]?.lineno).toBe(12)
    expect(value?.stacktrace?.frames?.[0]?.colno).toBe(3)
    expect(value?.stacktrace?.frames?.[0]?.function).toBe('pay')
    expect(value?.mechanism).toEqual({ type: 'generic', handled: false })
    expect(JSON.stringify(scrubbed)).not.toContain('otp')
    expect(JSON.stringify(scrubbed)).not.toContain('Swiggy')
    expect(JSON.stringify(scrubbed)).not.toContain('screenshot')
  })

  it('drops the event when scrubbing throws', () => {
    const event = {}
    Object.defineProperty(event, 'message', {
      enumerable: true,
      get() {
        throw new Error('bad event')
      },
    })
    expect(scrubReportEvent(event)).toBeNull()
  })
})

describe('exceptionForReport', () => {
  it('keeps the original error so Sentry can parse its stack', () => {
    const error = new Error('boom')
    error.stack =
      'Error: boom\n    at save (http://10.0.2.2:8081/index.bundle?platform=android&dev=true:120:4)'
    const item = entry('boom')
    expect(exceptionForReport(item, error)).toBe(error)
    const { frames: _frames, ...withoutFrames } = item
    const fallback = exceptionForReport(
      { ...withoutFrames, stack: '    at save (PrivacyScreen.tsx:12:3)' },
      undefined,
    )
    expect(fallback).not.toBe(error)
    expect(fallback.stack).toContain('at save (PrivacyScreen.tsx:12:3)')
    const retried = exceptionForReport(
      {
        ...item,
        stack: 'at save ([url])',
        frames: [{ filename: 'index.android.bundle', function: 'save', lineno: 1, colno: 234567 }],
      },
      undefined,
    )
    expect(retried.stack).toContain('at save (index.android.bundle:1:234567)')
    expect(retried.stack).not.toContain('[url]')
  })
})

describe('captureDebugEntry', () => {
  function sender(): { report: ReportSender; captured: string[] } {
    const captured: string[] = []
    return {
      captured,
      report: {
        init() {},
        capture(item) {
          captured.push(item.message)
        },
        async close() {},
      },
    }
  }

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  it('captures once and lets the caller mark sent without a flush', () => {
    const fake = sender()
    bindReportSender(fake.report)
    const item = entry('boom')
    let marked = 0
    expect(
      captureDebugEntry(item, () => {
        marked += 1
      }),
    ).toBe(true)
    expect(fake.captured).toEqual(['boom'])
    expect(marked).toBe(0)
    item.sent = true
    expect(
      captureDebugEntry(item, () => {
        marked += 1
      }),
    ).toBe(true)
    expect(fake.captured).toEqual(['boom'])
    expect(marked).toBe(0)
  })

  it('does not mark when capture throws', () => {
    bindReportSender({
      init() {},
      capture() {
        throw new Error('down')
      },
      async close() {},
    })
    let marked = 0
    expect(
      captureDebugEntry(entry('boom'), () => {
        marked += 1
      }),
    ).toBe(false)
    expect(marked).toBe(0)
  })

  it('marks a deferred capture once the sender is ready', async () => {
    const captured: string[] = []
    const pending = bindPendingReportSender()
    let marked = 0
    expect(
      captureDebugEntry(entry('boom'), () => {
        marked += 1
      }),
    ).toBe(false)
    expect(captured).toEqual([])
    pending.resolve({
      init() {},
      capture(item) {
        captured.push(item.message)
      },
      async close() {},
    })
    await settle()
    expect(captured).toEqual(['boom'])
    expect(marked).toBe(1)
  })

  it('does not capture after reporting is stopped before the sender is ready', async () => {
    const captured: string[] = []
    const pending = bindPendingReportSender()
    let marked = 0
    expect(
      captureDebugEntry(entry('boom'), () => {
        marked += 1
      }),
    ).toBe(false)
    stopDebugReports()
    pending.resolve({
      init() {},
      capture(item) {
        captured.push(item.message)
      },
      async close() {},
    })
    await settle()
    expect(captured).toEqual([])
    expect(marked).toBe(0)
  })
})

describe('startNativeCrash', () => {
  const args = ['https://example.ingest.sentry.io/1', 'finpal@1.0.0', 'production'] as const

  it('lets the JS SDK start the native one where there is no module (iOS)', () => {
    expect(startNativeCrash(null, ...args)).toBe('js')
  })

  it('starts the scrubbing native SDK with the same release and environment', () => {
    const calls: unknown[][] = []
    const native = { start: (...call: unknown[]) => void calls.push(call) }
    expect(startNativeCrash(native, ...args)).toBe('module')
    expect(calls).toEqual([[...args]])
  })

  it('keeps native crashes off when the module cannot start', () => {
    const native = {
      start() {
        throw new Error('no context')
      },
    }
    expect(startNativeCrash(native, ...args)).toBe('off')
  })
})
