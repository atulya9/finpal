/** On-device debug log. Best-effort scrubbing before an entry is saved or sent. */

export const DEBUG_LOG_LIMIT = 80
const MAX_MESSAGE = 400
const MAX_STACK_LINES = 12
const MAX_COMPONENT_LINES = 24
const MAX_INPUT = 8_000
const QUOTED_TEXT_MIN = 8

export type DebugLevel = 'error' | 'fatal'
export type DebugWhere = 'js' | 'rejection' | 'boot'

/** A JavaScript frame kept so a later send can still be parsed. */
export type DebugFrame = {
  filename: string
  function?: string
  lineno: number
  colno: number
}

export type DebugEntry = {
  at: string
  level: DebugLevel
  where: DebugWhere
  name: string
  message: string
  /** Scrubbed text. Metro URLs in here are no longer frames. */
  stack: string
  /** Parseable frames. Present when the raw stack had file, line, and column. */
  frames?: DebugFrame[]
  /** True after a report was accepted for delivery. Absent on entries not yet sent. */
  sent?: boolean
}

export type DebugLogFile = {
  enabled: boolean
  entries: DebugEntry[]
}

const WHERE: ReadonlySet<string> = new Set(['js', 'rejection', 'boot'])

// Whole message, not /g: a global test() would skip every other call via lastIndex.
const BANK_TEXT =
  /\b(?:debit(?:ed|s)?|credit(?:ed|s)?|spent|paid|received|sent|txn|avl|avbl|bal(?:ance)?s?|limits?|upi|vpa|rtgs|otp|neft|imps)\b|\ba\/c\b|\bacct\b|\bcard\s+no\b|\bcard\s+ending\b|\bdear\s+customer\b|\bref(?:erence)?\.?\s+no\b|\bavail(?:able)?\s+bal/i

const FRAME =
  /(?:[^\s()]*[/\\])?([\w.+@~-]+\.(?:tsx?|jsx?|mjs|cjs|js|kt|swift|m|mm|bundle)):(\d+)(?::(\d+))?/g

const VERSION = /\b\d+\.\d+\.\d+\b/g

const SENSITIVE_KEY =
  /\b(merchant|payee|sender|body|sms|text|narration|note|description|counterparty|account|vpa|upi|name|balance|amount|paise|otp|cvv|pan)\b\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\n,;]+)/gi

const QUOTED_DOUBLE = new RegExp(`"[^"]{${QUOTED_TEXT_MIN},}"`, 'g')
const QUOTED_SINGLE = new RegExp(`'[^']{${QUOTED_TEXT_MIN},}'`, 'g')
const COMPONENT_MARK = /this error is located at:/i

export function emptyDebugLog(): DebugLogFile {
  return { enabled: false, entries: [] }
}

export function scrubDebugText(raw: string): string {
  if (typeof raw !== 'string' || raw.length === 0) return ''
  let text = raw.length > MAX_INPUT ? raw.slice(0, MAX_INPUT) : raw
  if (BANK_TEXT.test(text)) return '[bank text removed]'

  const tokens: string[] = []
  const hold = (value: string) => {
    const token = `\u0000${tokens.length}\u0000`
    tokens.push(value)
    return token
  }

  FRAME.lastIndex = 0
  VERSION.lastIndex = 0
  SENSITIVE_KEY.lastIndex = 0
  QUOTED_DOUBLE.lastIndex = 0
  QUOTED_SINGLE.lastIndex = 0
  text = text.replace(FRAME, (_match, file: string, line: string, col?: string) =>
    hold(col ? `${file}:${line}:${col}` : `${file}:${line}`),
  )
  // App versions are dotted decimals. Hold them so the header stays readable.
  text = text.replace(VERSION, (match) => hold(match))

  text = text
    .replace(/(?:file:\/\/)?(?:[/\\][\w.+@~-]+){2,}/g, '[path]')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\b/g, '[vpa]')
    .replace(/(?:₹|Rs\.?|INR)\s*-?\d[\d,]*(?:\.\d+)?/gi, '[amount]')
    .replace(/\b\d{1,3}(?:,\d{2})*,\d{3}(?:\.\d+)?\b/g, '[amount]')
    .replace(/\b\d+\.\d+\b/g, '[amount]')
    .replace(SENSITIVE_KEY, '$1=[redacted]')
    .replace(QUOTED_DOUBLE, '"[text]"')
    .replace(QUOTED_SINGLE, "'[text]'")
    .replace(/X{2,}\d{2,}/gi, '[account]')
    .replace(/\d{3,}/g, '[n]')

  text = text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => tokens[Number(index)] ?? '')
  text = text.replace(/[ \t]{2,}/g, ' ').trim()
  return text.length > MAX_MESSAGE ? text.slice(0, MAX_MESSAGE) : text
}

function scrubLines(lines: string[], limit: number): string[] {
  return lines
    .slice(0, limit)
    .map((line) => scrubDebugText(line))
    .filter((line) => line.length > 0)
}

/** Keeps the first JS frames and, after the component marker, a separate budget. */
export function scrubStack(stack: string): string {
  if (!stack) return ''
  const mark = COMPONENT_MARK.exec(stack)
  const js = mark?.index == null ? stack : stack.slice(0, mark.index)
  const component = mark?.index == null ? '' : stack.slice(mark.index)
  return [
    ...scrubLines(js.split('\n'), MAX_STACK_LINES),
    ...scrubLines(component.split('\n'), MAX_COMPONENT_LINES),
  ].join('\n')
}

const FRAME_FILE = /^[\w.+@~-]+\.(?:tsx?|jsx?|mjs|cjs|js|kt|swift|m|mm|bundle)$/

function asWhere(value: unknown): DebugWhere {
  return typeof value === 'string' && WHERE.has(value) ? (value as DebugWhere) : 'js'
}

function frameFunction(name: string): string | undefined {
  const cleaned = name.replace(/^async\s+/, '').trim()
  if (!cleaned || cleaned === '<anonymous>' || cleaned === 'anonymous') return undefined
  if (cleaned.length > 80 || BANK_TEXT.test(cleaned)) return undefined
  return cleaned
}

function frameLocation(location: string): Pick<DebugFrame, 'filename' | 'lineno' | 'colno'> | null {
  const loc = /^(.*):(\d+):(\d+)$/.exec(location.trim())
  if (!loc) return null
  const lineno = Number(loc[2])
  const colno = Number(loc[3])
  if (!Number.isSafeInteger(lineno) || !Number.isSafeInteger(colno) || lineno < 0 || colno < 0)
    return null
  let file = loc[1]
  const query = file.indexOf('?')
  if (query >= 0) file = file.slice(0, query)
  file = file.replace(/^https?:\/\/[^/]+\//, '').replace(/^file:\/\//, '')
  const base = file
    .split(/[/\\]/)
    .filter(Boolean)
    .reverse()
    .map((part) => part.split('&')[0])
    .find((part) => FRAME_FILE.test(part))
  if (!base) return null
  return { filename: base, lineno, colno }
}

function frameFromLine(line: string): DebugFrame | null {
  const trimmed = line.trim()
  if (!trimmed || COMPONENT_MARK.test(trimmed)) return null
  let body = trimmed.startsWith('at ') ? trimmed.slice(3).trim() : trimmed
  body = body.replace(/^async\s+/, '')
  let fn = ''
  let location = ''
  const wrapped = /^(.*?)\s+\((?:address at\s+)?(.*)\)$/.exec(body)
  if (wrapped) {
    fn = wrapped[1]
    location = wrapped[2]
  } else {
    const hermes = /^(.*?)@(.*:\d+:\d+)$/.exec(body)
    if (hermes) {
      fn = hermes[1]
      location = hermes[2]
    } else if (/:\d+:\d+$/.test(body)) {
      location = body.replace(/^address at\s+/, '')
    } else {
      return null
    }
  }
  const placed = frameLocation(location)
  if (!placed) return null
  const functionName = frameFunction(fn)
  return functionName ? { ...placed, function: functionName } : placed
}

/** Pulls file:line:column frames out of a raw or already scrubbed stack. */
export function reportFramesFromStack(stack: string): DebugFrame[] {
  if (!stack) return []
  const mark = COMPONENT_MARK.exec(stack)
  const js = mark?.index == null ? stack : stack.slice(0, mark.index)
  const frames: DebugFrame[] = []
  for (const line of js.split('\n')) {
    if (frames.length >= MAX_STACK_LINES) break
    if (BANK_TEXT.test(line)) continue
    const frame = frameFromLine(line)
    if (frame) frames.push(frame)
  }
  return frames
}

export function renderReportStack(entry: Pick<DebugEntry, 'frames' | 'stack'>): string {
  const frames = entry.frames?.length ? entry.frames : reportFramesFromStack(entry.stack)
  if (!frames.length) return ''
  return frames
    .map(
      (frame) =>
        `    at ${frame.function ?? '<anonymous>'} (${frame.filename}:${frame.lineno}:${frame.colno})`,
    )
    .join('\n')
}

function parseStoredFrames(value: unknown): DebugFrame[] | undefined {
  if (!Array.isArray(value)) return undefined
  const frames: DebugFrame[] = []
  for (const item of value) {
    if (frames.length >= MAX_STACK_LINES) break
    if (!item || typeof item !== 'object') continue
    const frame = item as Partial<DebugFrame>
    if (typeof frame.filename !== 'string' || !FRAME_FILE.test(frame.filename)) continue
    if (typeof frame.lineno !== 'number' || !Number.isSafeInteger(frame.lineno) || frame.lineno < 0)
      continue
    if (typeof frame.colno !== 'number' || !Number.isSafeInteger(frame.colno) || frame.colno < 0)
      continue
    const functionName =
      typeof frame.function === 'string' ? frameFunction(frame.function) : undefined
    frames.push(
      functionName
        ? {
            filename: frame.filename,
            function: functionName,
            lineno: frame.lineno,
            colno: frame.colno,
          }
        : { filename: frame.filename, lineno: frame.lineno, colno: frame.colno },
    )
  }
  return frames.length ? frames : undefined
}

function componentStackOf(error: Error): string {
  if (!('componentStack' in error)) return ''
  const value = (error as Error & { componentStack?: unknown }).componentStack
  return typeof value === 'string' ? value : ''
}

export function debugEntryFromError(
  error: unknown,
  level: DebugLevel,
  where: DebugWhere,
  now: Date,
): DebugEntry {
  let name = 'Error'
  let message = 'Unknown error'
  let stack = ''
  if (error instanceof Error) {
    name = error.name || 'Error'
    message = error.message || name
    const raw = error.stack ?? ''
    const mark = COMPONENT_MARK.exec(raw)
    const js = mark?.index == null ? raw : raw.slice(0, mark.index)
    let component = mark?.index == null ? '' : raw.slice(mark.index)
    const extra = componentStackOf(error).trim()
    if (extra && !component.includes(extra)) {
      component = component
        ? `${component.replace(/\s*$/, '')}\n${extra}`
        : `This error is located at:\n${extra}`
    }
    stack = [js, component].filter(Boolean).join('\n')
  } else if (typeof error === 'string') {
    message = error
  }
  const scrubbedName = scrubDebugText(name).slice(0, 40)
  const jsStack = stack.split(COMPONENT_MARK)[0] ?? stack
  const frames = reportFramesFromStack(jsStack)
  const parsed: DebugEntry = {
    at: now.toISOString(),
    level,
    where,
    name: scrubbedName || 'Error',
    message: scrubDebugText(message),
    stack: scrubStack(stack),
  }
  if (frames.length > 0) parsed.frames = frames
  return parsed
}

export function appendDebugEntry(file: DebugLogFile, entry: DebugEntry): DebugLogFile {
  if (!file.enabled) return file
  const entries =
    file.entries.length < DEBUG_LOG_LIMIT
      ? [...file.entries, entry]
      : [...file.entries.slice(file.entries.length - DEBUG_LOG_LIMIT + 1), entry]
  return { enabled: true, entries }
}

function parseEntry(raw: unknown): DebugEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const entry = raw as Partial<DebugEntry>
  if (entry.level !== 'error' && entry.level !== 'fatal') return null
  if (typeof entry.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(entry.at)) return null
  const name = scrubDebugText(typeof entry.name === 'string' ? entry.name : 'Error').slice(0, 40)
  const stack = scrubStack(typeof entry.stack === 'string' ? entry.stack : '')
  const parsed: DebugEntry = {
    at: entry.at.slice(0, 40),
    level: entry.level,
    where: asWhere(entry.where),
    name: name || 'Error',
    message: scrubDebugText(typeof entry.message === 'string' ? entry.message : ''),
    stack,
  }
  const frames = parseStoredFrames(entry.frames) ?? reportFramesFromStack(stack)
  if (frames.length > 0) parsed.frames = frames
  if (entry.sent === true) parsed.sent = true
  return parsed
}

export function parseDebugLogFile(raw: string): DebugLogFile {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return emptyDebugLog()
    const record = parsed as { enabled?: unknown; entries?: unknown }
    const entries = Array.isArray(record.entries)
      ? record.entries.flatMap((entry) => {
          const parsedEntry = parseEntry(entry)
          return parsedEntry ? [parsedEntry] : []
        })
      : []
    return {
      enabled: record.enabled === true,
      entries: entries.slice(-DEBUG_LOG_LIMIT),
    }
  } catch {
    return emptyDebugLog()
  }
}
