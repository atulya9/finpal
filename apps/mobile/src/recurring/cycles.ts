import {
  addDays,
  cyclesPerYear,
  dayNumber,
  dueDays,
  nthDue,
  periodDays,
  splitDay,
} from './schedule'
import type {
  BillText,
  Cycle,
  CycleBill,
  CycleMark,
  CycleStatus,
  CycleTxn,
  Day,
  RecurringSeries,
  SeriesLink,
} from './types'

/** A fixed series paid at least this share of its amount counts as paid, not partial. */
const PAID_SHARE = 0.95

function normalized(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

/** Whether a ledger row belongs to the series by its own fields (links aside). */
export function rowMatchesSeries(series: RecurringSeries, txn: CycleTxn): boolean {
  if (!txn.counts || txn.direction !== series.direction) return false
  if (
    series.accountId &&
    txn.accountId !== series.accountId &&
    txn.counterpartyAccountId !== series.accountId
  ) {
    return false
  }
  if (series.merchantKey && txn.merchantKey === series.merchantKey) return true
  const name = normalized(series.name)
  return name !== '' && normalized(txn.note) === name
}

/**
 * Whether a statement or pre-debit text is about this bill. A statement names the card;
 * a pre-debit notice names who it pays, else the account it debits.
 */
export function billMatchesSeries(
  series: Pick<RecurringSeries, 'direction' | 'name' | 'merchantKey'>,
  bill: BillText,
): boolean {
  if (series.direction !== 'debit') return false
  const name = normalized(series.name)
  const key = (series.merchantKey ?? '').toLocaleLowerCase()
  // A text may give fewer digits than the bill ("XX60" for card 0460): then the bank must match too.
  const namesLast4 = (last4: string) => {
    const groups = [...`${key} ${name}`.matchAll(/\d{2,}/g)].map((m) => m[0])
    if (last4.length >= 4) return groups.includes(last4)
    // The bank by its icon key ("yesbank") or sender family ("yesbnk"): names use either.
    const text = `${key} ${name}`
    const bank = [bill.institution, bill.family?.toLowerCase()].some(
      (word) => !!word && text.includes(word),
    )
    return bank && groups.some((group) => group.length >= last4.length && group.endsWith(last4))
  }
  if (bill.kind === 'card_bill') {
    if (bill.last4 && namesLast4(bill.last4)) return true
    // A card bill with no digits in its name or key: the bank and "card" are enough.
    return (
      !/\d{2,}/.test(`${key} ${name}`) &&
      !!bill.institution &&
      name.includes(bill.institution) &&
      /\bcard\b/.test(name)
    )
  }
  // The payee the catalogue resolved ("Curefit Healthcare" is cult.fit) settles it.
  if (bill.payeeKey && bill.payeeKey === series.merchantKey) return true
  if (bill.merchant) {
    const merchant = normalized(bill.merchant)
    if (merchant.length < 3) return false
    const compact = merchant.replace(/[^a-z0-9]/g, '')
    return (
      name.includes(merchant) ||
      (name.length >= 3 && merchant.includes(name)) ||
      (compact.length >= 3 && key.replace(/[^a-z0-9:]/g, '').includes(compact))
    )
  }
  return !!bill.last4 && namesLast4(bill.last4)
}

/** Rows that pay this series: matched by fields or linked by hand, minus rows kept out. */
export function seriesRows(
  series: RecurringSeries,
  txns: readonly CycleTxn[],
  links: readonly SeriesLink[],
): CycleTxn[] {
  const linked = new Map<string, boolean>()
  for (const link of links) if (link.seriesId === series.id) linked.set(link.ref, link.linked)
  return txns.filter((txn) => {
    const override = linked.get(txn.ref)
    if (override === false) return false
    if (override === true) return txn.counts && txn.direction === series.direction
    return rowMatchesSeries(series, txn)
  })
}

/**
 * Cycles of one series due in [from, to]. Each matching row pays the nearest due day
 * within half a cycle, so a payment a few days early or late still counts.
 * A series without a fixed amount has no expected amount: Finpal never guesses one.
 */
export function seriesCycles(
  series: RecurringSeries,
  txns: readonly CycleTxn[],
  marks: readonly CycleMark[],
  links: readonly SeriesLink[],
  from: Day,
  to: Day,
  today: Day,
  bills: readonly BillText[] = [],
): Cycle[] {
  const half = Math.max(1, Math.floor(periodDays(series) / 2))
  // Due days just outside the window keep nearby payments from landing on the wrong cycle.
  const dues = dueDays(series, addDays(from, -periodDays(series)), addDays(to, half))
  if (dues.length === 0) return []

  const rows = seriesRows(series, txns, links)
  const byDue = new Map<Day, CycleTxn[]>()
  const dueNumbers = dues.map(dayNumber)
  for (const row of rows) {
    const at = dayNumber(row.day)
    let best = -1
    let bestGap = Infinity
    for (let i = 0; i < dues.length; i += 1) {
      const gap = Math.abs(dueNumbers[i]! - at)
      // Ties go to the later due day: paying ahead is more common than paying late.
      if (gap < bestGap || (gap === bestGap && dueNumbers[i]! > at)) {
        best = i
        bestGap = gap
      }
    }
    if (best < 0 || bestGap > half) continue
    const due = dues[best]!
    const list = byDue.get(due)
    if (list) list.push(row)
    else byDue.set(due, [row])
  }

  // A statement or notice sets what its cycle costs; the latest text wins.
  const billFor = new Map<Day, BillText>()
  for (const bill of bills) {
    if (!billMatchesSeries(series, bill)) continue
    const at = dayNumber(bill.dueOn)
    let best = -1
    let bestGap = Infinity
    for (let i = 0; i < dues.length; i += 1) {
      const gap = Math.abs(dueNumbers[i]! - at)
      if (gap < bestGap) {
        best = i
        bestGap = gap
      }
    }
    if (best < 0 || bestGap > half) continue
    const due = dues[best]!
    const current = billFor.get(due)
    if (!current || current.receivedOn < bill.receivedOn) billFor.set(due, bill)
    else if (
      current.kind === 'upcoming' &&
      bill.kind === 'upcoming' &&
      current.receivedOn === bill.receivedOn &&
      current.ref !== bill.ref
    ) {
      // Each mandate sends its own notice: several SIPs on one day add up.
      billFor.set(due, { ...current, amountPaise: current.amountPaise + bill.amountPaise })
    }
  }

  // Before the series existed and before its first payment, an unpaid cycle is not overdue:
  // it just was not tracked yet. This keeps a backdated start from showing a gap.
  const created = series.createdAt.slice(0, 10)
  const firstRow = rows.reduce<Day | null>(
    (min, row) => (min && min < row.day ? min : row.day),
    null,
  )
  const firstPaid = firstRow ? addDays(firstRow, -half) : null
  const trackedFrom = firstPaid && firstPaid < created ? firstPaid : created

  const markFor = new Map<Day, CycleMark['status']>()
  for (const mark of marks) if (mark.seriesId === series.id) markFor.set(mark.dueOn, mark.status)

  const out: Cycle[] = []
  for (const due of dues) {
    if (due > to) break
    const paidRows = byDue.get(due) ?? []
    const paidPaise = paidRows.reduce((sum, row) => sum + row.amountPaise, 0)
    const paidOn = paidRows.reduce<Day | null>(
      (latest, row) => (latest && latest > row.day ? latest : row.day),
      null,
    )
    const billText = billFor.get(due)
    const bill: CycleBill | null = billText
      ? {
          totalPaise: billText.amountPaise,
          minDuePaise: billText.minDuePaise,
          dueOn: billText.dueOn,
          ref: billText.ref,
        }
      : null
    const expectedPaise = bill
      ? bill.totalPaise
      : series.amountMode === 'fixed'
        ? series.amountPaise
        : null
    const mark = markFor.get(due)
    if (!mark && paidRows.length === 0 && !bill && due < trackedFrom) continue
    let status: CycleStatus
    if (mark) status = mark
    else if (paidPaise > 0) {
      status =
        (series.amountMode === 'fixed' || bill) &&
        expectedPaise &&
        paidPaise < expectedPaise * PAID_SHARE
          ? 'partial'
          : 'paid'
      // A statement or notice can move this cycle's due day later than the schedule's.
    } else status = (bill?.dueOn ?? due) < today ? 'overdue' : 'due'
    if (due >= from) {
      out.push({
        seriesId: series.id,
        dueOn: due,
        status,
        expectedPaise,
        paidPaise,
        paidOn,
        // Oldest first, whatever order the rows were loaded in: the last is the latest.
        txnIds: [...paidRows].sort((a, b) => a.day.localeCompare(b.day)).map((row) => row.id),
        marked: mark != null,
        bill,
      })
    }
  }
  return out
}

/** Still owed on a cycle: nothing once paid or skipped. */
export function cycleOwedPaise(cycle: Cycle): number {
  if (cycle.status === 'paid' || cycle.status === 'skipped') return 0
  if (cycle.expectedPaise == null) return 0
  return Math.max(0, cycle.expectedPaise - cycle.paidPaise)
}

/** How far back a new series looks for earlier payments. */
const HISTORY_YEARS = 3

/**
 * The first due day for a series anchored on `series.startsOn`: walks back cycle by cycle
 * while payments keep matching (one missed cycle allowed between payments), so a bill added today still
 * shows the months it was already paid. Keeps the anchor's day of month where it can.
 */
export function historyStart(
  series: RecurringSeries,
  txns: readonly CycleTxn[],
  links: readonly SeriesLink[],
  today: Day,
): Day {
  const anchor = series.startsOn
  const perYear = Math.round(cyclesPerYear(series))
  const back = Math.max(1, perYear * HISTORY_YEARS)
  const probe: RecurringSeries = { ...series, startsOn: nthDue(series, -back), endsOn: null }
  const last = anchor < today ? today : anchor
  const cycles = seriesCycles(probe, txns, [], links, probe.startsOn, last, last)
    .filter((cycle) => cycle.dueOn <= last)
    .reverse()
  let earliest: Day | null = null
  let misses = 0
  for (const cycle of cycles) {
    if (cycle.paidPaise > 0) {
      earliest = cycle.dueOn
      misses = 0
    } else if (cycle.dueOn < anchor) {
      misses += 1
      // Up to three recent cycles may be unpaid (texts not read yet); then one gap at a time.
      if (misses > (earliest == null ? 3 : 1)) break
    }
  }
  if (earliest == null || earliest >= anchor) return anchor
  const { date } = splitDay(anchor)
  // A due day clamped to a short month would move the anchor; step back to one that keeps it.
  for (let n = -1; n >= -back - 12; n -= 1) {
    const due = nthDue(series, n)
    if (due <= earliest && splitDay(due).date === date) return due
  }
  return anchor
}
