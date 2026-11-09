import { cycleOwedPaise, seriesCycles } from './cycles'
import { addDays, daysBetween, periodDays, shortDay, splitDay } from './schedule'
import type { Cycle, Day, RecurringData, RecurringSeries } from './types'

/** "Remind me tomorrow" from a notification: show this cycle again on `until`. */
export type BillSnooze = { seriesId: string; dueOn: Day; until: Day }

export type BillReminder = {
  series: RecurringSeries
  cycle: Cycle
  /** Days until due: 0 today, 1 tomorrow, -1 due yesterday. */
  daysLeft: number
}

/** Longest lead the editor offers, plus the day-after overdue alert. */
const MAX_LEAD = 7
const OVERDUE_AFTER = 1

/** The due day a bill text gave, else the schedule's. */
export function billDue(cycle: Cycle): Day {
  return cycle.bill?.dueOn ?? cycle.dueOn
}

function open(cycle: Cycle): boolean {
  return cycle.status === 'due' || cycle.status === 'partial' || cycle.status === 'overdue'
}

/**
 * Days in [from, to] on which each unpaid cycle reminds: its lead days before the due day,
 * one overdue alert the day after, and any snooze. A series with no lead days stays quiet.
 */
function reminderEvents(
  data: RecurringData,
  from: Day,
  to: Day,
  today: Day,
  snoozes: readonly BillSnooze[],
): { day: Day; reminder: BillReminder }[] {
  const events: { day: Day; reminder: BillReminder }[] = []
  for (const series of data.series) {
    if (series.status !== 'active' || series.direction !== 'debit') continue
    if (series.remindDays.length === 0) continue
    // A snoozed cycle can be older than the overdue alert window.
    // A bill text can move a due day up to half a cycle later than the schedule.
    let start = addDays(from, -OVERDUE_AFTER - Math.ceil(periodDays(series) / 2))
    for (const snooze of snoozes) {
      if (snooze.seriesId === series.id && snooze.dueOn < start) start = snooze.dueOn
    }
    const cycles = seriesCycles(
      series,
      data.txns,
      data.marks,
      data.links,
      start,
      addDays(to, MAX_LEAD),
      today,
      data.bills,
    )
    for (const cycle of cycles) {
      if (!open(cycle)) continue
      // A statement or pre-debit text gives the real due day.
      const due = billDue(cycle)
      const days = new Set<Day>()
      for (const lead of series.remindDays) days.add(addDays(due, -lead))
      days.add(addDays(due, OVERDUE_AFTER))
      for (const snooze of snoozes) {
        if (snooze.seriesId === series.id && snooze.dueOn === cycle.dueOn) days.add(snooze.until)
      }
      for (const day of days) {
        if (day < from || day > to) continue
        events.push({ day, reminder: { series, cycle, daysLeft: daysBetween(day, due) } })
      }
    }
  }
  return events
}

/** What to send on `day`, earliest due first. */
export function remindersOn(
  data: RecurringData,
  day: Day,
  today: Day,
  snoozes: readonly BillSnooze[] = [],
): BillReminder[] {
  return reminderEvents(data, day, day, today, snoozes)
    .map((event) => event.reminder)
    .sort(
      (a, b) =>
        a.cycle.dueOn.localeCompare(b.cycle.dueOn) || a.series.name.localeCompare(b.series.name),
    )
}

/** The first day on or after `from` with something to send, within `horizon` days. */
export function nextReminderDay(
  data: RecurringData,
  from: Day,
  today: Day,
  snoozes: readonly BillSnooze[] = [],
  horizon = 62,
): Day | null {
  let next: Day | null = null
  for (const event of reminderEvents(data, from, addDays(from, horizon), today, snoozes)) {
    if (next == null || event.day < next) next = event.day
  }
  return next
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function weekdayOf(day: Day): string {
  const { year, month, date } = splitDay(day)
  return WEEKDAYS[new Date(year, month, date).getDay()]!
}

/**
 * Shade copy. Amounts appear only for a bill with a fixed amount, and never when hidden.
 * `formatAmount` is the app's rupee formatter.
 */
export function reminderCopy(
  reminder: BillReminder,
  hideAmounts: boolean,
  formatAmount: (paise: number) => string,
): { title: string; body: string } {
  const { series, cycle, daysLeft } = reminder
  const owed = cycleOwedPaise(cycle)
  const amount = !hideAmounts && owed > 0 ? formatAmount(owed) : null
  const left = cycle.status === 'partial' && amount ? `${amount} left` : amount
  const min =
    !hideAmounts && cycle.bill?.minDuePaise && cycle.paidPaise < cycle.bill.minDuePaise
      ? `min ${formatAmount(cycle.bill.minDuePaise - cycle.paidPaise)}`
      : null
  const date = `${weekdayOf(billDue(cycle))} ${shortDay(billDue(cycle))}`
  if (daysLeft < 0) {
    const ago = daysLeft === -1 ? 'yesterday' : `on ${date}`
    return {
      title: `${series.name} is overdue`,
      body: [left, min, `Due ${ago}, no payment seen yet`].filter(Boolean).join(' · '),
    }
  }
  const when = daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`
  return {
    title: `${series.name} due ${when}`,
    body: [left, min, daysLeft === 0 ? null : date].filter(Boolean).join(' · ') || 'Due today',
  }
}

/** Android notification id for one cycle. Its own range, so it never meets transaction ids. */
export function reminderNotificationId(seriesId: string, dueOn: Day): number {
  const key = `${seriesId}|${dueOn}`
  let hash = 0
  for (let i = 0; i < key.length; i++) hash = (Math.imul(hash, 31) + key.charCodeAt(i)) | 0
  const positive = hash === -2147483648 ? 0 : Math.abs(hash)
  return 5_000_000 + (positive % 1_000_000)
}

/** Drop snoozes that are over, and any for a cycle no longer open. */
export function liveSnoozes(snoozes: readonly BillSnooze[], today: Day): BillSnooze[] {
  return snoozes.filter((snooze) => snooze.until >= today)
}
