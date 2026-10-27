import { describe, expect, it } from 'vitest'
import { SMS_TEMPLATES } from '../sms/templates'
import { wrapErrorUtils, wrapHandleException } from './hooks'
import {
  DEBUG_LOG_LIMIT,
  appendDebugEntry,
  debugEntryFromError,
  emptyDebugLog,
  parseDebugLogFile,
  scrubDebugText,
  scrubStack,
  type DebugEntry,
  type DebugLogFile,
} from './log'
import { createDebugLog } from './session'

const SMS = 'Rs.500.00 debited from A/c XX1111 to swiggy@ybl. UPI Ref 123456789012.'

describe('scrubDebugText', () => {
  it('drops a bank message instead of keeping amounts, accounts, or the address', () => {
    expect(scrubDebugText(SMS)).toBe('[bank text removed]')
    expect(scrubDebugText(`Parse failed: ${SMS}`)).toBe('[bank text removed]')
  })

  it('removes amounts, account masks, addresses, and long text', () => {
    const scrubbed = scrubDebugText(
      'Save failed for ₹1,23,456.78 and 75,000.00. mail user@example.com via cafe@okaxis. merchant: Swiggy India, XX1111 ref 123456, note: "swiggyok more"',
    )
    expect(scrubbed).not.toContain('1,23,456')
    expect(scrubbed).not.toContain('75,000')
    expect(scrubbed).not.toContain('user@example.com')
    expect(scrubbed).not.toContain('cafe@okaxis')
    expect(scrubbed).not.toContain('Swiggy')
    expect(scrubbed).not.toContain('1111')
    expect(scrubbed).not.toContain('123456')
    expect(scrubbed).not.toContain('swiggyok')
    expect(scrubbed).toContain('[amount]')
    expect(scrubbed).toContain('[email]')
    expect(scrubbed).toContain('[vpa]')
    expect(scrubbed).toContain('merchant=[redacted]')
    expect(scrubbed).toContain('note=[redacted]')
    expect(scrubbed).toContain('[account]')
    expect(scrubbed).toContain('[n]')
  })

  it('redacts the whole value after a sensitive key', () => {
    expect(scrubDebugText('merchant: Swiggy India')).toBe('merchant=[redacted]')
    expect(scrubDebugText('merchant: Swiggy India, note: hello there')).toBe(
      'merchant=[redacted], note=[redacted]',
    )
  })

  it('masks short numbers and every decimal, and keeps an app version', () => {
    expect(scrubDebugText('code 412')).toBe('code [n]')
    expect(scrubDebugText('ratio 1.5')).toBe('ratio [amount]')
    expect(scrubDebugText('pin 12')).toBe('pin 12')
    expect(scrubDebugText('build 0.1.1 ratio 1.5')).toBe('build 0.1.1 ratio [amount]')
  })

  it('redacts a short quoted value and keeps a shorter one', () => {
    expect(scrubDebugText('saw "swiggyok" beside "swiggyo"')).toBe('saw "[text]" beside "swiggyo"')
  })

  it.each([
    'spent 20',
    'debit card',
    'txn id',
    'Avbl cash',
    'bal 10',
    'credit limit',
    'card no 1',
    'card ending 1',
    'Dear customer',
    'ref no 1',
    'paid 1',
    'received 1',
    'sent 1',
    'upi id',
    'vpa id',
    'rtgs id',
  ])('drops bank wording (%s)', (text) => {
    expect(scrubDebugText(text)).toBe('[bank text removed]')
  })

  it('drops every template bank text', () => {
    const bodies = SMS_TEMPLATES.flatMap((template) =>
      template.examples.map((example) => example.body),
    )
    expect(bodies.length).toBeGreaterThan(0)
    for (const body of bodies) {
      expect(scrubDebugText(body)).toBe('[bank text removed]')
      expect(scrubDebugText(`Parse failed: ${body}`)).toBe('[bank text removed]')
    }
  })

  it('keeps a stack location and drops the home directory', () => {
    const line = 'at save (/Users/atulya/personal/finpal/mobile/src/db/transactions.ts:120:8)'
    const scrubbed = scrubDebugText(line)
    expect(scrubbed).toContain('transactions.ts:120:8')
    expect(scrubbed).not.toContain('atulya')
    expect(scrubbed).not.toContain('/Users')
  })

  it('keeps a bundle offset that is not an account number', () => {
    expect(scrubDebugText('at anonymous (index.android.bundle:1:2345678)')).toContain(
      'index.android.bundle:1:2345678',
    )
  })

  it('does not stringify an object, and is stable when run again', () => {
    const once = scrubDebugText('Could not save merchant preference')
    expect(once).toBe('Could not save merchant preference')
    expect(scrubDebugText(once)).toBe(once)
    expect(scrubDebugText(scrubDebugText(SMS))).toBe('[bank text removed]')
  })

  it('limits a very long line', () => {
    expect(scrubDebugText(`x${'y'.repeat(5000)}`).length).toBeLessThanOrEqual(400)
  })
})

describe('debug entries', () => {
  const now = new Date('2026-10-21T03:04:05.000Z')

  it('records an error name and stack without a thrown object’s fields', () => {
    const entry = debugEntryFromError(
      Object.assign(new Error('Could not upgrade its database.'), {
        stack:
          'Error: Could not upgrade its database.\n    at migrate (/Users/atulya/app/client.ts:10:2)',
      }),
      'fatal',
      'boot',
      now,
    )
    expect(entry).toMatchObject({
      at: '2026-10-21T03:04:05.000Z',
      level: 'fatal',
      where: 'boot',
      name: 'Error',
      message: 'Could not upgrade its database.',
    })
    expect(entry.stack).toContain('client.ts:10:2')
    expect(entry.stack).not.toContain('atulya')
    expect(entry.frames).toEqual([
      { filename: 'client.ts', function: 'migrate', lineno: 10, colno: 2 },
    ])
  })

  it('keeps a screen component stack past the javascript frames', () => {
    const js = Array.from(
      { length: 20 },
      (_item, index) => `    at frame${index} (file.ts:${index + 1}:1)`,
    ).join('\n')
    const component = Array.from(
      { length: 30 },
      (_item, index) => `    in Row${index} (at Screen.tsx:${100 + index})`,
    ).join('\n')
    const error = new Error('render failed')
    error.stack = `${error.name}: ${error.message}\n${js}\nThis error is located at:\n${component}`
    ;(error as Error & { componentStack?: string }).componentStack = component
    const entry = debugEntryFromError(error, 'error', 'js', now)
    expect(entry.stack).toContain('file.ts:1:1')
    expect(entry.stack).not.toContain('frame19')
    expect(entry.stack).toContain('This error is located at:')
    expect(entry.stack).toContain('in Row0')
    expect(entry.stack).toContain('Screen.tsx:100')
    expect(entry.stack).not.toContain('in Row29')
    const parsed = parseDebugLogFile(JSON.stringify({ enabled: true, entries: [entry] }))
    expect(parsed.entries[0]?.stack).toContain('in Row0')
    expect(parsed.entries[0]?.stack).toContain('Screen.tsx:100')
  })

  it('refuses to copy fields off a plain object', () => {
    const entry = debugEntryFromError(
      { amount: 50000, merchant: 'Swiggy', body: SMS },
      'error',
      'rejection',
      now,
    )
    expect(entry.message).toBe('Unknown error')
    expect(JSON.stringify(entry)).not.toContain('Swiggy')
    expect(JSON.stringify(entry)).not.toContain('500')
  })

  it('caps the ring and ignores writes while off', () => {
    let file: DebugLogFile = { enabled: true, entries: [] }
    for (let i = 0; i < DEBUG_LOG_LIMIT + 5; i += 1) {
      file = appendDebugEntry(file, debugEntryFromError(new Error(`n${i}`), 'error', 'js', now))
    }
    expect(file.entries).toHaveLength(DEBUG_LOG_LIMIT)
    expect(file.entries[0]?.message).toBe('n5')
    expect(file.entries.at(-1)?.message).toBe(`n${DEBUG_LOG_LIMIT + 4}`)
    expect(appendDebugEntry(emptyDebugLog(), file.entries[0]!)).toEqual(emptyDebugLog())
  })

  it('parses only enabled boolean flags and scrubs stored text', () => {
    expect(parseDebugLogFile('nope')).toEqual(emptyDebugLog())
    const parsed = parseDebugLogFile(
      JSON.stringify({
        enabled: 'yes',
        entries: [
          {
            at: '2026-10-21T03:04:05.000Z',
            level: 'error',
            where: 'js',
            name: 'Error',
            message: '₹500.00 left',
            stack: '',
          },
        ],
      }),
    )
    expect(parsed.enabled).toBe(false)
    expect(parsed.entries[0]?.message).toBe('[amount] left')
    expect(parsed.entries[0]?.sent).toBeUndefined()
    const sent = parseDebugLogFile(
      JSON.stringify({
        enabled: true,
        entries: [
          {
            at: '2026-10-21T03:04:05.000Z',
            level: 'error',
            where: 'js',
            name: 'Error',
            message: 'closed',
            stack: '',
            sent: true,
          },
        ],
      }),
    )
    expect(sent.entries[0]?.sent).toBe(true)
    const ignored = parseDebugLogFile(
      JSON.stringify({
        enabled: true,
        entries: [
          {
            at: '2026-10-21T03:04:05.000Z',
            level: 'error',
            where: 'js',
            name: 'Error',
            message: 'closed',
            stack: '',
            sent: 'yes',
          },
        ],
      }),
    )
    expect(ignored.entries[0]?.sent).toBeUndefined()
    expect(
      parseDebugLogFile(
        JSON.stringify({
          enabled: true,
          entries: [
            {
              at: '2026-10-21T03:04:05.000Z',
              level: 'fatal',
              where: 'boot',
              name: 'SchemaError',
              message: 'closed',
              stack: '',
            },
          ],
        }),
      ).enabled,
    ).toBe(true)
  })
})

describe('scrubStack', () => {
  it('keeps the first frames and drops a bank line', () => {
    const lines = Array.from(
      { length: 20 },
      (_item, index) => `at frame${index} (file.ts:${index + 1}:1)`,
    )
    lines[2] = `at pay (${SMS})`
    const stack = scrubStack(lines.join('\n'))
    expect(stack.split('\n')).toHaveLength(12)
    expect(stack).toContain('[bank text removed]')
    expect(stack).toContain('file.ts:1:1')
    expect(stack).not.toContain('frame19')
  })
})

describe('createDebugLog', () => {
  function harness(
    initial?: DebugLogFile,
    onRecord?: (entry: DebugEntry) => void,
    onStop?: () => void,
  ) {
    let disk: DebugLogFile | null = initial ?? null
    let handler: ((error: unknown, isFatal: boolean) => void) | null = null
    let onunhandled: ((error: unknown) => void) | null = null
    let installs = 0
    let tick = 0
    const log = createDebugLog({
      read: () => disk ?? emptyDebugLog(),
      write: (file) => {
        disk = {
          enabled: file.enabled,
          entries: file.entries.map((entry) => ({ ...entry })),
        }
      },
      remove: () => {
        disk = null
      },
      now: () => new Date(Date.UTC(2026, 9, 21, 0, 0, tick++)),
      installHandler: (onException) => {
        installs += 1
        handler = onException
        return () => {
          handler = null
        }
      },
      installRejections: (onUnhandled) => {
        onunhandled = onUnhandled
        return () => {
          onunhandled = null
        }
      },
      onRecord,
      onStop,
    })
    return {
      log,
      disk: () => disk,
      installs: () => installs,
      fire: (error: unknown, isFatal = false) => handler?.(error, isFatal),
      reject: (error: unknown) => onunhandled?.(error),
      handlerOn: () => handler != null,
    }
  }

  it('stays off and records nothing until turned on', () => {
    const rig = harness()
    rig.log.boot()
    rig.log.recordError(new Error('closed'), 'boot', 'fatal')
    expect(rig.disk()).toBeNull()
    expect(rig.log.snapshot().enabled).toBe(false)
    expect(rig.handlerOn()).toBe(false)
  })

  it('keeps a scrubbed ring, then deletes it when turned off', () => {
    const rig = harness()
    rig.log.setEnabled(true)
    rig.log.setEnabled(true)
    expect(rig.installs()).toBe(1)
    rig.log.recordError(new Error(SMS), 'boot', 'fatal')
    rig.fire(new Error('render failed'), true)
    rig.reject(new Error('unhandled'))
    const snapshot = rig.log.snapshot()
    expect(snapshot.enabled).toBe(true)
    expect(snapshot.entries.map((entry) => entry.where)).toEqual(['boot', 'js', 'rejection'])
    expect(snapshot.entries[0]?.level).toBe('fatal')
    expect(snapshot.entries[0]?.message).toBe('[bank text removed]')
    expect(snapshot.entries).toHaveLength(3)

    rig.log.setEnabled(false)
    expect(rig.disk()).toBeNull()
    expect(rig.handlerOn()).toBe(false)
    rig.log.recordError(new Error('later'), 'js')
    expect(rig.log.snapshot().entries).toEqual([])
  })

  it('resumes a log that was already on disk', () => {
    const existing: DebugLogFile = {
      enabled: true,
      entries: [
        debugEntryFromError(
          new Error('earlier'),
          'error',
          'js',
          new Date('2026-10-21T00:00:00.000Z'),
        ),
      ],
    }
    const rig = harness(existing)
    rig.log.boot()
    expect(rig.handlerOn()).toBe(true)
    rig.log.recordError(new Error('again'), 'js')
    expect(rig.log.snapshot().entries.map((entry) => entry.message)).toEqual(['earlier', 'again'])
  })

  it('stays up when the reporter cannot be installed', () => {
    const log = createDebugLog({
      read: () => emptyDebugLog(),
      write: () => {},
      remove: () => {},
      now: () => new Date('2026-10-21T00:00:00.000Z'),
      installHandler: () => {
        throw new Error('no reporter')
      },
      installRejections: () => {
        throw new Error('no tracker')
      },
    })
    expect(() => log.setEnabled(true)).not.toThrow()
    log.recordError(new Error('kept'), 'js')
    expect(log.snapshot().entries[0]?.message).toBe('kept')
  })

  it('reports a scrubbed entry and does not replay one already sent', async () => {
    const seen: string[] = []
    const rig = harness(undefined, (entry) => {
      seen.push(entry.message)
    })
    rig.log.setEnabled(true)
    rig.log.recordError(new Error(SMS), 'js')
    expect(seen).toEqual(['[bank text removed]'])
    const saved = rig.log.snapshot().entries[0]
    expect(saved).toBeDefined()
    expect(rig.disk()?.entries[0]?.sent).toBeUndefined()
    rig.log.acknowledge(saved!)
    await Promise.resolve()
    expect(rig.disk()?.entries[0]?.sent).toBe(true)

    const again = harness(rig.disk() ?? undefined, (entry) => {
      seen.push(`replay:${entry.message}`)
    })
    again.log.boot()
    expect(seen).toEqual(['[bank text removed]'])
  })

  it('replays an unsent entry from disk and keeps it when reporting throws', () => {
    const seen: string[] = []
    const pending = debugEntryFromError(
      new Error('pending'),
      'error',
      'js',
      new Date('2026-10-21T00:00:01.000Z'),
    )
    const sent = {
      ...debugEntryFromError(new Error('old'), 'error', 'js', new Date('2026-10-21T00:00:00.000Z')),
      sent: true as const,
    }
    const rig = harness({ enabled: true, entries: [sent, pending] }, (entry) => {
      seen.push(entry.message)
      throw new Error('sentry down')
    })
    rig.log.boot()
    expect(seen).toEqual(['pending'])
    expect(rig.log.snapshot().entries.map((entry) => entry.message)).toEqual(['old', 'pending'])
    expect(() => rig.log.recordError(new Error('kept'), 'js')).not.toThrow()
    expect(rig.log.snapshot().entries.at(-1)?.message).toBe('kept')
  })

  it('tells the reporter to stop when turned off', () => {
    let stops = 0
    const rig = harness(undefined, undefined, () => {
      stops += 1
    })
    rig.log.setEnabled(true)
    rig.log.setEnabled(false)
    expect(stops).toBe(1)
  })

  it('does not throw when saving fails, and keeps a sent bit the sender already took', async () => {
    const log = createDebugLog({
      read: () => emptyDebugLog(),
      write: () => {
        throw new Error('disk full')
      },
      remove: () => {
        throw new Error('disk full')
      },
      now: () => new Date('2026-10-21T00:00:00.000Z'),
      installHandler: () => () => {},
      installRejections: () => () => {},
    })
    expect(() => log.setEnabled(true)).not.toThrow()
    expect(() => log.recordError(new Error('still here'), 'js')).not.toThrow()
    const kept = log.snapshot().entries[0]
    expect(kept?.message).toBe('still here')
    log.acknowledge(kept!)
    await Promise.resolve()
    expect(kept?.sent).toBe(true)
    expect(() => log.setEnabled(false)).not.toThrow()
  })

  it('hands the original error to the sender and stores a scrubbed stack', () => {
    const error = new Error('boom')
    error.stack =
      'Error: boom\n    at save (http://10.0.2.2:8081/index.bundle?platform=android&dev=true:120:4)'
    let source: unknown
    const disk: { current: DebugLogFile | null } = { current: null }
    const log = createDebugLog({
      read: () => disk.current ?? emptyDebugLog(),
      write: (file) => {
        disk.current = {
          enabled: file.enabled,
          entries: file.entries.map((entry) => ({ ...entry })),
        }
      },
      remove: () => {
        disk.current = null
      },
      now: () => new Date('2026-10-21T00:00:00.000Z'),
      installHandler: () => () => {},
      installRejections: () => () => {},
      onRecord: (_entry, seen) => {
        source = seen
        return true
      },
    })
    log.setEnabled(true)
    log.recordError(error, 'js')
    expect(source).toBe(error)
    expect(disk.current?.entries[0]?.stack).not.toContain('http://')
    expect(JSON.stringify(disk.current)).not.toContain('10.0.2.2')
    expect(disk.current?.entries[0]?.frames).toEqual([
      { filename: 'index.bundle', function: 'save', lineno: 120, colno: 4 },
    ])
  })

  it('writes a handed-over entry once, already marked sent', () => {
    let writes = 0
    const disk: { current: DebugLogFile | null } = { current: null }
    const log = createDebugLog({
      read: () => disk.current ?? emptyDebugLog(),
      write: (file) => {
        writes += 1
        disk.current = {
          enabled: file.enabled,
          entries: file.entries.map((entry) => ({ ...entry })),
        }
      },
      remove: () => {
        disk.current = null
      },
      now: () => new Date('2026-10-21T00:00:00.000Z'),
      installHandler: () => () => {},
      installRejections: () => () => {},
      onRecord: () => true,
    })
    log.setEnabled(true)
    expect(writes).toBe(1)
    log.recordError(new Error('boom'), 'js')
    expect(writes).toBe(2)
    expect(disk.current?.entries).toEqual([
      expect.objectContaining({ message: 'boom', sent: true }),
    ])
  })

  it('marks replayed entries sent in one write', () => {
    const pending = debugEntryFromError(
      new Error('pending'),
      'error',
      'js',
      new Date('2026-10-21T00:00:01.000Z'),
    )
    const sent = {
      ...debugEntryFromError(new Error('old'), 'error', 'js', new Date('2026-10-21T00:00:00.000Z')),
      sent: true as const,
    }
    let writes = 0
    let disk: DebugLogFile = { enabled: true, entries: [sent, pending] }
    const seen: string[] = []
    const log = createDebugLog({
      read: () => ({ enabled: disk.enabled, entries: disk.entries.map((entry) => ({ ...entry })) }),
      write: (file) => {
        writes += 1
        disk = { enabled: file.enabled, entries: file.entries.map((entry) => ({ ...entry })) }
      },
      remove: () => {},
      now: () => new Date('2026-10-21T00:00:02.000Z'),
      installHandler: () => () => {},
      installRejections: () => () => {},
      onRecord: (entry) => {
        seen.push(entry.message)
        return true
      },
    })
    log.boot()
    expect(seen).toEqual(['pending'])
    expect(writes).toBe(1)
    expect(disk.entries.map((entry) => entry.sent)).toEqual([true, true])
  })

  it('coalesces sent-bit writes into one', async () => {
    let writes = 0
    const disk: { current: DebugLogFile | null } = { current: null }
    const log = createDebugLog({
      read: () => disk.current ?? emptyDebugLog(),
      write: (file) => {
        writes += 1
        disk.current = {
          enabled: file.enabled,
          entries: file.entries.map((entry) => ({ ...entry })),
        }
      },
      remove: () => {
        disk.current = null
      },
      now: () => new Date('2026-10-21T00:00:00.000Z'),
      installHandler: () => () => {},
      installRejections: () => () => {},
    })
    log.setEnabled(true)
    log.recordError(new Error('one'), 'js')
    log.recordError(new Error('two'), 'js')
    const saved = log.snapshot().entries
    writes = 0
    log.acknowledge(saved[0]!)
    log.acknowledge(saved[1]!)
    await Promise.resolve()
    expect(writes).toBe(1)
    expect(disk.current?.entries.map((entry) => entry.sent)).toEqual([true, true])
  })

  it('does not recreate the file when opt-out beats the sent-bit write', async () => {
    const disk: { current: DebugLogFile | null } = { current: null }
    const log = createDebugLog({
      read: () => disk.current ?? emptyDebugLog(),
      write: (file) => {
        disk.current = {
          enabled: file.enabled,
          entries: file.entries.map((entry) => ({ ...entry })),
        }
      },
      remove: () => {
        disk.current = null
      },
      now: () => new Date('2026-10-21T00:00:00.000Z'),
      installHandler: () => () => {},
      installRejections: () => () => {},
    })
    log.setEnabled(true)
    log.recordError(new Error('one'), 'js')
    const saved = log.snapshot().entries[0]
    log.acknowledge(saved!)
    log.setEnabled(false)
    await Promise.resolve()
    expect(disk.current).toBeNull()
  })
})

describe('exception hooks', () => {
  it('reports after a recording failure and ignores re-entry', () => {
    const seen: string[] = []
    const manager = {
      handleException: (error: unknown) => {
        seen.push(error instanceof Error ? error.message : 'unknown')
      },
    }
    let depth = 0
    const restore = wrapHandleException(manager, () => {
      depth += 1
      if (depth === 1) manager.handleException(new Error('nested'))
      throw new Error('recorder failed')
    })
    manager.handleException(new Error('outer'))
    expect(seen).toEqual(['nested', 'outer'])
    restore()
    manager.handleException(new Error('after'))
    expect(seen).toEqual(['nested', 'outer', 'after'])
  })

  it('calls the previous global handler', () => {
    const previous: string[] = []
    let current: (error: unknown, isFatal?: boolean) => void = (error) => {
      previous.push(error instanceof Error ? error.message : 'unknown')
    }
    const utils = {
      getGlobalHandler: () => current,
      setGlobalHandler: (handler: typeof current) => {
        current = handler
      },
    }
    const seen: string[] = []
    const restore = wrapErrorUtils(utils, (error) => {
      seen.push(error instanceof Error ? error.message : 'unknown')
    })
    current(new Error('fatal'), true)
    expect(seen).toEqual(['fatal'])
    expect(previous).toEqual(['fatal'])
    restore()
    current(new Error('next'), false)
    expect(seen).toEqual(['fatal'])
    expect(previous).toEqual(['fatal', 'next'])
  })
})
