/**
 * Tax-year date utilities.
 *
 * Income-tax Act, 2025, s.3(1): the "tax year" is the twelve-month financial year
 * beginning on 1 April. It replaces the 1961 Act's "previous year" / "assessment
 * year" pair from 1 April 2026, so tax year 2026-27 runs 1 Apr 2026 – 31 Mar 2027.
 *
 * Every function works on the device's local calendar (like the app's ledger
 * and filters), never UTC. Labels look like `2026-27`.
 */

/** A tax-year label such as `2026-27`. Validate untrusted strings with `isTaxYear`. */
export type TaxYear = `${number}-${number}`

/** 0-based month index of 1 April, the first day of a tax year. */
const APRIL = 3

const LABEL = /^(\d{4})-(\d{2})$/
const LOCAL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const MIN_START_YEAR = 1000
const MAX_START_YEAR = 9998

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function assertStartYear(startYear: number): void {
  if (!Number.isInteger(startYear) || startYear < MIN_START_YEAR || startYear > MAX_START_YEAR) {
    throw new RangeError(`Tax year must start in a four-digit year, got ${startYear}`)
  }
}

/** `2026` → `2026-27`; `2099` → `2099-00`. */
export function taxYearFromStartYear(startYear: number): TaxYear {
  assertStartYear(startYear)
  return `${startYear}-${pad2((startYear + 1) % 100)}` as TaxYear
}

/** Calendar year in which the tax year starts (`2026-27` → 2026), or null if the label is malformed. */
export function taxYearStartYear(label: string): number | null {
  const match = LABEL.exec(label)
  if (!match) return null
  const start = Number(match[1])
  const end = Number(match[2])
  if (start < MIN_START_YEAR || start > MAX_START_YEAR) return null
  if (end !== (start + 1) % 100) return null
  return start
}

export function isTaxYear(value: unknown): value is TaxYear {
  return typeof value === 'string' && taxYearStartYear(value) !== null
}

function startYearOrThrow(label: TaxYear): number {
  const start = taxYearStartYear(label)
  if (start === null) throw new RangeError(`Not a tax year label: ${label}`)
  return start
}

/** Tax year containing a local date-time: 1 Apr–31 Mar. */
export function taxYearOfDate(date: Date): TaxYear {
  const year = date.getFullYear()
  return taxYearFromStartYear(date.getMonth() >= APRIL ? year : year - 1)
}

/** Tax year containing a local day `YYYY-MM-DD`, or null when it is not a real calendar day. */
export function taxYearOfLocalDay(day: string): TaxYear | null {
  const match = LOCAL_DAY.exec(day)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const dayOfMonth = Number(match[3])
  const date = new Date(year, month - 1, dayOfMonth)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== dayOfMonth
  ) {
    return null
  }
  return taxYearOfDate(date)
}

/** First and last local days, inclusive: `2026-27` → `2026-04-01` … `2027-03-31`. */
export function taxYearDays(label: TaxYear): { first: string; last: string } {
  const start = startYearOrThrow(label)
  return { first: `${start}-04-01`, last: `${start + 1}-03-31` }
}

/**
 * Local midnight 1 April (inclusive) to local midnight the next 1 April (exclusive),
 * the same shape as the app's filter date ranges.
 */
export function taxYearRange(label: TaxYear): { from: Date; to: Date } {
  const start = startYearOrThrow(label)
  return { from: new Date(start, APRIL, 1), to: new Date(start + 1, APRIL, 1) }
}

export function isInTaxYear(date: Date, label: TaxYear): boolean {
  return taxYearOfDate(date) === label
}

/** `shiftTaxYear('2026-27', -1)` → `2025-26`. */
export function shiftTaxYear(label: TaxYear, delta: number): TaxYear {
  if (!Number.isInteger(delta))
    throw new RangeError(`Tax year shift must be an integer, got ${delta}`)
  return taxYearFromStartYear(startYearOrThrow(label) + delta)
}

/** Order two labels: negative if `a` is earlier. */
export function compareTaxYears(a: TaxYear, b: TaxYear): number {
  return startYearOrThrow(a) - startYearOrThrow(b)
}
