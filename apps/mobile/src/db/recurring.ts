import {
  addDays,
  cyclesPaidAtOldAmount,
  dayOf,
  daysBetween,
  detectRecurring,
  historyStart,
  isTracked,
  seriesHistory,
  rowMatchesSeries,
  seriesCycles,
  seriesRows,
  suggestFromBills,
  toDetectTxn,
  isDay,
  monthDays,
  nextDue,
  toCycleTxn,
  type AmountMode,
  type BillText,
  type Cadence,
  type Cycle,
  type CycleMark,
  type ChangeContext,
  type CycleTxn,
  type Day,
  type RecurringData,
  type RecurringSeries,
  type SeriesChange,
  type SeriesLink,
  type SeriesSource,
  type SeriesStatus,
} from '../recurring'
import type { TxDirection, TxPurpose } from '../types'
import { parseBillNotice } from '../sms/billNotice'
import { resolveMerchant } from '../sms/merchantIdentity'
import { classifySender } from '../sms/sender'
import { getDb } from './client'
import { loadRecurringCandidates, loadTransactions } from './transactions'
import { newId, nowIso } from './util'

let revision = 0

/** Bumped on every recurring write, so cached summaries know to reload. */
export function recurringRevision(): number {
  return revision
}

const changeListeners = new Set<() => void>()

/** Called after every recurring write, e.g. to re-arm bill reminders. */
export function subscribeRecurringChange(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}

function changed(): void {
  revision += 1
  for (const listener of changeListeners) listener()
}

type SeriesRow = {
  id: string
  name: string
  merchant_key: string | null
  direction: string
  kind: string
  account_id: string | null
  category_id: string | null
  cadence: string
  every: number
  starts_on: string
  ends_on: string | null
  amount_mode: string
  amount_paise: number | null
  status: string
  source: string
  remind_days_json: string
  kept_changes_json: string | null
  role: string | null
  created_at: string
  updated_at: string
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function parseRemindDays(json: string): number[] {
  try {
    const value: unknown = JSON.parse(json)
    if (!Array.isArray(value)) return []
    return value.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 60)
  } catch {
    return []
  }
}

function parseKept(json: string | null): string[] {
  try {
    const value: unknown = JSON.parse(json ?? '[]')
    return Array.isArray(value) ? value.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function seriesFromRow(row: SeriesRow): RecurringSeries | null {
  if (!isDay(row.starts_on)) return null
  return {
    id: row.id,
    name: row.name,
    merchantKey: row.merchant_key,
    direction: oneOf<TxDirection>(row.direction, ['debit', 'credit'], 'debit'),
    kind: oneOf<TxPurpose>(row.kind, ['spend', 'income', 'transfer'], 'spend'),
    accountId: row.account_id,
    categoryId: row.category_id,
    cadence: oneOf<Cadence>(row.cadence, ['week', 'month', 'year'], 'month'),
    every: Math.max(1, row.every),
    startsOn: row.starts_on,
    endsOn: row.ends_on && isDay(row.ends_on) ? row.ends_on : null,
    amountMode: oneOf<AmountMode>(row.amount_mode, ['fixed', 'variable'], 'variable'),
    amountPaise: row.amount_paise,
    status: oneOf<SeriesStatus>(
      row.status,
      ['suggested', 'active', 'paused', 'ended', 'dismissed'],
      'active',
    ),
    source: oneOf<SeriesSource>(row.source, ['manual', 'detected', 'bill_text'], 'manual'),
    remindDays: parseRemindDays(row.remind_days_json),
    keptChanges: parseKept(row.kept_changes_json),
    role: row.role === 'investment' ? 'investment' : 'bill',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function loadSeries(): Promise<RecurringSeries[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<SeriesRow>(
    'SELECT * FROM recurring_series ORDER BY name COLLATE NOCASE, id',
  )
  return rows.map(seriesFromRow).filter((series): series is RecurringSeries => series != null)
}

export async function loadSeriesById(id: string): Promise<RecurringSeries | null> {
  const db = await getDb()
  const row = await db.getFirstAsync<SeriesRow>('SELECT * FROM recurring_series WHERE id = ?', id)
  return row ? seriesFromRow(row) : null
}

export type SeriesInput = Pick<
  RecurringSeries,
  | 'name'
  | 'merchantKey'
  | 'direction'
  | 'kind'
  | 'accountId'
  | 'categoryId'
  | 'cadence'
  | 'every'
  | 'startsOn'
  | 'endsOn'
  | 'amountMode'
  | 'amountPaise'
  | 'remindDays'
  | 'role'
>

function checkInput(input: SeriesInput): void {
  if (!input.name.trim()) throw new Error('Enter a name')
  if (!isDay(input.startsOn)) throw new Error('Invalid first due date')
  if (input.endsOn != null && (!isDay(input.endsOn) || input.endsOn < input.startsOn)) {
    throw new Error('Invalid end date')
  }
  if (!Number.isInteger(input.every) || input.every < 1 || input.every > 52) {
    throw new Error('Invalid repeat')
  }
  if (input.amountMode === 'fixed') {
    if (
      input.amountPaise == null ||
      !Number.isInteger(input.amountPaise) ||
      input.amountPaise <= 0
    ) {
      throw new Error('Enter an amount')
    }
  }
}

/**
 * Moves the first due day back over earlier payments that already match, so history shows
 * them. `startsOn` from the form is any due day; it fixes the day of month or week.
 */
function sameSchedule(
  a: Pick<SeriesInput, 'cadence' | 'every'>,
  b: Pick<SeriesInput, 'cadence' | 'every'>,
): boolean {
  return a.cadence === b.cadence && a.every === b.every
}

async function withHistoryStart(input: SeriesInput, seriesId?: string): Promise<SeriesInput> {
  const db = await getDb()
  const now = today()
  const links = seriesId
    ? (
        await db.getAllAsync<{ ref: string; linked: number }>(
          'SELECT ref, linked FROM recurring_links WHERE series_id = ?',
          seriesId,
        )
      ).map((row): SeriesLink => ({ seriesId, ref: row.ref, linked: row.linked === 1 }))
    : []
  const last = input.startsOn > now ? input.startsOn : now
  const rows = await loadRecurringCandidates(
    { from: splitToDate(addDays(last, -366 * 3 - 31)), to: splitToDate(addDays(last, 1)) },
    input.merchantKey ? [input.merchantKey] : [],
    [input.name.trim()],
    links.filter((link) => link.linked).map((link) => link.ref),
  )
  const series: RecurringSeries = {
    ...input,
    id: seriesId ?? 'new',
    status: 'active',
    source: 'manual',
    keptChanges: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  }
  return { ...input, startsOn: historyStart(series, rows.map(toCycleTxn), links, now) }
}

export async function createSeries(
  input: SeriesInput,
  source: SeriesSource = 'manual',
): Promise<RecurringSeries> {
  checkInput(input)
  input = await withHistoryStart(input)
  const db = await getDb()
  const id = newId()
  const now = nowIso()
  await db.runAsync(
    `INSERT INTO recurring_series
      (id, name, merchant_key, direction, kind, account_id, category_id, cadence, every,
       starts_on, ends_on, amount_mode, amount_paise, status, source, remind_days_json, role,
       created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
    id,
    input.name.trim(),
    input.merchantKey,
    input.direction,
    input.kind,
    input.accountId,
    input.categoryId,
    input.cadence,
    input.every,
    input.startsOn,
    input.endsOn,
    input.amountMode,
    input.amountMode === 'fixed' ? input.amountPaise : null,
    source,
    JSON.stringify(input.remindDays),
    input.role,
    now,
    now,
  )
  changed()
  return (await loadSeriesById(id))!
}

export async function updateSeries(id: string, input: SeriesInput): Promise<RecurringSeries> {
  checkInput(input)
  const before = await loadSeriesById(id)
  input = await withHistoryStart(input, id)
  // The editor starts from the next due day. On the same schedule, the earlier start stays,
  // so hand-marked and overdue cycles keep their history.
  if (
    before &&
    before.startsOn < input.startsOn &&
    sameSchedule(before, input) &&
    nextDue(before, input.startsOn) === input.startsOn
  ) {
    input = { ...input, startsOn: before.startsOn }
  }
  const db = await getDb()
  await db.runAsync(
    `UPDATE recurring_series SET
       name = ?, merchant_key = ?, direction = ?, kind = ?, account_id = ?, category_id = ?,
       cadence = ?, every = ?, starts_on = ?, ends_on = ?, amount_mode = ?, amount_paise = ?,
       remind_days_json = ?, role = ?, updated_at = ?
     WHERE id = ?`,
    input.name.trim(),
    input.merchantKey,
    input.direction,
    input.kind,
    input.accountId,
    input.categoryId,
    input.cadence,
    input.every,
    input.startsOn,
    input.endsOn,
    input.amountMode,
    input.amountMode === 'fixed' ? input.amountPaise : null,
    JSON.stringify(input.remindDays),
    input.role,
    nowIso(),
    id,
  )
  changed()
  return (await loadSeriesById(id))!
}

export async function setSeriesStatus(id: string, status: SeriesStatus): Promise<void> {
  const db = await getDb()
  await db.runAsync(
    'UPDATE recurring_series SET status = ?, updated_at = ? WHERE id = ?',
    status,
    nowIso(),
    id,
  )
  changed()
}

export async function deleteSeries(id: string): Promise<void> {
  const db = await getDb()
  await db.runAsync('DELETE FROM recurring_series WHERE id = ?', id)
  changed()
}

/** Mark a cycle paid or skipped by hand; null clears the mark. */
export async function setCycleMark(
  seriesId: string,
  dueOn: Day,
  status: CycleMark['status'] | null,
): Promise<void> {
  const db = await getDb()
  if (status == null) {
    await db.runAsync(
      'DELETE FROM recurring_marks WHERE series_id = ? AND due_on = ?',
      seriesId,
      dueOn,
    )
    changed()
    return
  }
  await db.runAsync(
    `INSERT INTO recurring_marks (series_id, due_on, status, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (series_id, due_on) DO UPDATE SET status = excluded.status`,
    seriesId,
    dueOn,
    status,
    nowIso(),
  )
  changed()
}

/** Add a row to a series (true), keep it out (false), or go back to automatic matching (null). */
export async function setSeriesLink(
  seriesId: string,
  ref: string,
  linked: boolean | null,
): Promise<void> {
  const db = await getDb()
  if (linked == null) {
    await db.runAsync('DELETE FROM recurring_links WHERE series_id = ? AND ref = ?', seriesId, ref)
    changed()
    return
  }
  await db.runAsync(
    `INSERT INTO recurring_links (series_id, ref, linked, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (series_id, ref) DO UPDATE SET linked = excluded.linked`,
    seriesId,
    ref,
    linked ? 1 : 0,
    nowIso(),
  )
  changed()
}

/**
 * Series, overrides and the ledger rows needed to place cycles in [from, to]:
 * a year and a bit before (variable estimates, yearly cycles) and half a year after.
 */
export async function loadRecurringData(from: Day, to: Day): Promise<RecurringData> {
  const db = await getDb()
  const series = await loadSeries()
  const marks = (
    await db.getAllAsync<{ series_id: string; due_on: string; status: string }>(
      'SELECT series_id, due_on, status FROM recurring_marks',
    )
  ).map((row): CycleMark => ({
    seriesId: row.series_id,
    dueOn: row.due_on,
    status: row.status === 'skipped' ? 'skipped' : 'paid',
  }))
  const links = (
    await db.getAllAsync<{ series_id: string; ref: string; linked: number }>(
      'SELECT series_id, ref, linked FROM recurring_links',
    )
  ).map((row): SeriesLink => ({ seriesId: row.series_id, ref: row.ref, linked: row.linked === 1 }))
  if (series.length === 0) return { series, marks, links, txns: [], bills: [] }
  const start = splitToDate(addDays(from, -400))
  const end = splitToDate(addDays(to, 200))
  const rows = await loadRecurringCandidates(
    { from: start, to: end },
    [...new Set(series.map((item) => item.merchantKey).filter((key): key is string => !!key))],
    [...new Set(series.map((item) => item.name))],
    links.filter((link) => link.linked).map((link) => link.ref),
  )
  return { series, marks, links, txns: rows.map(toCycleTxn), bills: await loadBillTexts(from, to) }
}

/** Statements and pre-debit texts due in or near [from, to]; they arrive up to two months ahead. */
async function loadBillTexts(from: Day, to: Day): Promise<BillText[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<{
    message_id: string
    sender: string
    body: string
    received_at: number
  }>(
    `SELECT message_id, sender, body, received_at FROM sms_events
     WHERE outcome = 'ignore' AND deleted_at IS NULL AND received_at BETWEEN ? AND ?
       AND (parsed_json LIKE '%"reason":"card_bill"%' OR parsed_json LIKE '%"reason":"upcoming"%')`,
    splitToDate(addDays(from, -70)).getTime(),
    splitToDate(addDays(to, 2)).getTime(),
  )
  const out: BillText[] = []
  for (const row of rows) {
    const notice = parseBillNotice({
      sender: row.sender,
      body: row.body,
      receivedAt: row.received_at,
    })
    if (!notice) continue
    const payee = notice.merchant ? resolveMerchant(notice.merchant) : null
    out.push({
      ...notice,
      ref: `sms:${row.message_id}`,
      family: classifySender(row.sender).family,
      payeeKey: payee?.key ?? null,
      payeeName: payee?.name ?? null,
    })
  }
  return out
}

export async function loadRecurringMonth(month: string): Promise<RecurringData> {
  const { from, to } = monthDays(month)
  return loadRecurringData(from, to)
}

function splitToDate(day: Day): Date {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d)
}

export function today(now = new Date()): Day {
  return dayOf(now)
}

/** Days of ledger the detector reads. */
const DETECT_DAYS = 800

/**
 * Look for bills in the ledger and keep the suggestions as `suggested` series. New ones are
 * added; suggestions no longer detected are dropped. Tracked, paused, ended and dismissed
 * series are never suggested again.
 */
export async function refreshSuggestions(now = new Date()): Promise<RecurringSeries[]> {
  const day = today(now)
  const existing = await loadSeries()
  const rows = await loadTransactions({
    from: splitToDate(addDays(day, -DETECT_DAYS)),
    to: splitToDate(addDays(day, 1)),
  })
  const others = existing.filter((series) => series.status !== 'suggested')
  const detected = detectRecurring(rows.map(toDetectTxn), others, day)
  // A statement or autopay text can start a bill nothing has paid yet.
  const knownKeys = new Set(
    rows.map((row) => toCycleTxn(row).merchantKey).filter((key): key is string => !!key),
  )
  const fromTexts = suggestFromBills(
    await loadBillTexts(addDays(day, -45), day),
    [...others, ...detected.map((item) => ({ ...item, direction: 'debit' as const }))],
    knownKeys,
    day,
  )
  const found = [...detected, ...fromTexts]
  const sourceOf = (item: (typeof found)[number]) =>
    fromTexts.includes(item) ? 'bill_text' : 'detected'
  const db = await getDb()
  const keyOf = (series: Pick<RecurringSeries, 'merchantKey' | 'name'>) =>
    series.merchantKey ?? `name:${series.name.trim().toLocaleLowerCase()}`
  const wanted = new Set(found.map(keyOf))
  const kept = new Map(
    existing
      .filter((series) => series.status === 'suggested')
      .map((series) => [keyOf(series), series]),
  )
  let touched = false
  for (const [key, series] of kept) {
    if (!wanted.has(key)) {
      await db.runAsync(
        "DELETE FROM recurring_series WHERE id = ? AND status = 'suggested'",
        series.id,
      )
      touched = true
    }
  }
  const now_ = nowIso()
  for (const item of found) {
    const current = kept.get(keyOf(item))
    if (current) {
      // Keep the suggestion current: amounts and the last month move on.
      await db.runAsync(
        `UPDATE recurring_series SET starts_on = ?, amount_mode = ?, amount_paise = ?, updated_at = ?
         WHERE id = ? AND status = 'suggested'`,
        item.startsOn,
        item.amountPaise != null ? 'fixed' : 'variable',
        item.amountPaise,
        now_,
        current.id,
      )
      continue
    }
    await db.runAsync(
      `INSERT INTO recurring_series
        (id, name, merchant_key, direction, kind, account_id, category_id, cadence, every,
         starts_on, ends_on, amount_mode, amount_paise, status, source, remind_days_json, role,
         created_at, updated_at)
       VALUES (?, ?, ?, 'debit', ?, NULL, ?, ?, ?, ?, NULL, ?, ?, 'suggested', ?, ?, ?, ?, ?)`,
      newId(),
      item.name,
      item.merchantKey,
      item.kind,
      item.categoryId,
      item.cadence,
      item.every,
      item.startsOn,
      item.amountPaise != null ? 'fixed' : 'variable',
      item.amountPaise,
      sourceOf(item),
      JSON.stringify([1]),
      item.role,
      now_,
      now_,
    )
    touched = true
  }
  if (touched) changed()
  return (await loadSeries()).filter((series) => series.status === 'suggested')
}

/** Track a suggestion: it becomes active and its history reaches back over earlier payments. */
export async function acceptSuggestion(id: string): Promise<RecurringSeries | null> {
  const series = await loadSeriesById(id)
  if (!series || series.status !== 'suggested') return series
  const { startsOn } = await withHistoryStart(series, id)
  const db = await getDb()
  await db.runAsync(
    "UPDATE recurring_series SET status = 'active', starts_on = ?, created_at = ?, updated_at = ? WHERE id = ?",
    startsOn,
    nowIso(),
    nowIso(),
    id,
  )
  changed()
  return loadSeriesById(id)
}

/** "Keep as is" on a change card: the same change never asks again. */
export async function keepSeriesChange(id: string, key: string): Promise<void> {
  const series = await loadSeriesById(id)
  if (!series || series.keptChanges.includes(key)) return
  const db = await getDb()
  await db.runAsync(
    'UPDATE recurring_series SET kept_changes_json = ?, updated_at = ? WHERE id = ?',
    JSON.stringify([...series.keptChanges, key].slice(-20)),
    nowIso(),
    id,
  )
  changed()
}

function inputOf(series: RecurringSeries): SeriesInput {
  const { name, merchantKey, direction, kind, accountId, categoryId, cadence, every } = series
  const { startsOn, endsOn, amountMode, amountPaise, remindDays, role } = series
  return {
    name,
    merchantKey,
    direction,
    kind,
    accountId,
    categoryId,
    cadence,
    every,
    startsOn,
    endsOn,
    amountMode,
    amountPaise,
    remindDays,
    role,
  }
}

/**
 * "Update" on a change card. A new amount keeps earlier full payments showing as paid; a
 * new date or schedule moves the series; a new account or payee is recorded; a stopped
 * bill ends.
 */
export async function applySeriesChange(
  series: RecurringSeries,
  change: SeriesChange,
  cycles: readonly Cycle[],
  rows: readonly CycleTxn[] = [],
): Promise<void> {
  if (change.kind === 'missed') {
    await setSeriesStatus(series.id, 'ended')
    return
  }
  if (change.kind === 'amount') {
    // Every cycle since the start, not only the ones on screen: older full payments at the
    // old amount must not turn part paid.
    const day = today()
    const data = await loadRecurringData(series.startsOn, day)
    const all = seriesCycles(
      series,
      data.txns,
      data.marks,
      data.links,
      series.startsOn,
      day,
      day,
      data.bills,
    )
    for (const dueOn of cyclesPaidAtOldAmount(all.length > 0 ? all : cycles, change)) {
      await setCycleMark(series.id, dueOn, 'paid')
    }
    await updateSeries(series.id, { ...inputOf(series), amountPaise: change.toPaise })
    return
  }
  if (change.kind === 'account' || change.kind === 'merchant') {
    const next =
      change.kind === 'account'
        ? { ...series, accountId: change.toAccountId }
        : { ...series, merchantKey: change.merchantKey }
    // Earlier payments from the old account or payee stay on the bill's history.
    for (const row of rows) {
      if (!rowMatchesSeries(next, row)) await setSeriesLink(series.id, row.ref, true)
    }
    await updateSeries(series.id, inputOf(next))
    return
  }
  if (change.kind === 'cadence') {
    await updateSeries(series.id, {
      ...inputOf(series),
      cadence: change.cadence,
      every: change.every,
      startsOn: change.latestPaidOn,
    })
    return
  }
  await updateSeries(series.id, { ...inputOf(series), startsOn: change.latestPaidOn })
}

/**
 * Debits within five days of each of `days`, for the payee
 * change card. Each has a payee key and the title Activity shows.
 */
export async function loadNearbyDebits(
  days: readonly Day[],
): Promise<(CycleTxn & { label: string })[]> {
  if (days.length === 0) return []
  const sorted = [...days].sort()
  const rows = await loadTransactions({
    from: splitToDate(addDays(sorted[0]!, -5)),
    to: splitToDate(addDays(sorted[sorted.length - 1]!, 6)),
  })
  return rows
    .map((row) => ({ ...toCycleTxn(row), label: toDetectTxn(row).label }))
    .filter(
      (row) =>
        row.direction === 'debit' && days.some((day) => Math.abs(daysBetween(day, row.day)) <= 5),
    )
}

/** How far back "Open in Activity" and the repeat icon look for a bill's payments. */
const PAYMENT_DAYS = 366 * 3

/** The ledger rows that pay each tracked bill over the last three years, oldest day too. */
export async function loadSeriesPayments(
  now = new Date(),
): Promise<Map<string, { ids: string[]; first: Day | null }>> {
  const day = today(now)
  const data = await loadRecurringData(addDays(day, -PAYMENT_DAYS + 400), day)
  const out = new Map<string, { ids: string[]; first: Day | null }>()
  for (const series of data.series) {
    if (!isTracked(series)) continue
    const rows = seriesRows(series, data.txns, data.links)
    const first = rows.reduce<Day | null>(
      (min, row) => (min && min < row.day ? min : row.day),
      null,
    )
    out.set(series.id, { ids: rows.map((row) => row.id), first })
  }
  return out
}

/** Ledger reach for change cards: a yearly bill needs three payments to show a new schedule. */
const CHANGE_DAYS = 800

/** The data `changeContext` and change cards read, back far enough for yearly bills. */
export function loadChangeData(today: Day): Promise<RecurringData> {
  return loadRecurringData(addDays(today, -CHANGE_DAYS), addDays(today, 40))
}

/**
 * What the change cards read beyond cycles: every row that pays the series, and, after two
 * missed cycles, other debits around those due days. Pass `loadChangeData`.
 */
export async function changeContext(
  data: RecurringData,
  series: RecurringSeries,
  today: Day,
): Promise<ChangeContext> {
  const rows = seriesRows(series, data.txns, data.links)
  // Newest first. Three, since the latest can still be too recent to count as missed.
  const missed = seriesHistory(data, series, today)
    .cycles.filter((cycle) => cycle.dueOn < today)
    .slice(0, 3)
    .filter((cycle) => cycle.status === 'overdue')
  const others = data.series.filter((item) => item.id !== series.id && isTracked(item))
  // A payment another bill already counts is not this bill's new payee.
  const nearby =
    missed.length >= 2
      ? (await loadNearbyDebits(missed.map((cycle) => cycle.dueOn))).filter(
          (row) => !others.some((other) => seriesRows(other, [row], data.links).length > 0),
        )
      : []
  return { rows, nearby }
}
