export type LastBackup = { at: string; destination: 'drive' | 'file' }

export type BackupStatus =
  | { tone: 'checking' }
  | { tone: 'unreachable' }
  | { tone: 'none' }
  | { tone: 'ok' | 'warn'; title: string; destination: 'drive' | 'file'; at: string }

/** A backup older than this many local calendar days is shown as stale. */
export const BACKUP_STALE_DAYS = 14

const JUST_NOW_MS = 2 * 60 * 1000
const DAY_MS = 86_400_000

function parsedTime(at: string | null | undefined): number | null {
  if (!at) return null
  const time = new Date(at).getTime()
  return Number.isNaN(time) ? null : time
}

/** Local calendar-day distance. UTC day numbers so a DST shift does not change the count. */
function calendarDaysBetween(from: Date, to: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((day(to) - day(from)) / DAY_MS)
}

function formatClock(date: Date): string {
  return date
    .toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replaceAll('\u202f', ' ')
    .replaceAll('\u00a0', ' ')
}

function describeAge(at: string, now: Date): { title: string; stale: boolean } {
  const time = parsedTime(at)
  if (time === null) return { title: 'Backed up', stale: false }
  const date = new Date(time)
  const elapsed = now.getTime() - time
  if (elapsed >= 0 && elapsed < JUST_NOW_MS) return { title: 'Backed up just now', stale: false }
  const days = calendarDaysBetween(date, now)
  if (days <= 0) return { title: `Backed up today, ${formatClock(date)}`, stale: false }
  if (days === 1) return { title: `Backed up yesterday, ${formatClock(date)}`, stale: false }
  if (days > BACKUP_STALE_DAYS) return { title: `Last backup ${days} days ago`, stale: true }
  return { title: `Backed up ${days} days ago`, stale: false }
}

/**
 * The locally remembered backup that may count toward status. A remembered Drive backup may be
 * another account's: once the live Drive list is loaded it wins, and without a Drive connection
 * only file backups count.
 */
export function rememberedBackup(
  local: LastBackup | null,
  drive: { linked: boolean; listLoaded: boolean },
): LastBackup | null {
  if (local?.destination !== 'drive') return local
  return drive.linked && !drive.listLoaded ? local : null
}

/** Later ISO time wins. Equal times prefer Drive. Invalid times are ignored. */
export function newestBackup(drive: string | null, local: LastBackup | null): LastBackup | null {
  const driveTime = parsedTime(drive)
  const localTime = local ? parsedTime(local.at) : null
  const localOk = local && localTime !== null ? local : null
  if (driveTime !== null && (localTime === null || driveTime >= localTime)) {
    return { at: drive as string, destination: 'drive' }
  }
  if (localOk && localTime !== null) return { at: localOk.at, destination: localOk.destination }
  return null
}

/**
 * `checking` only wins when nothing is known yet.
 * `unreachable` wins even when a backup is known — Drive could not be checked.
 */
export function backupStatus(input: {
  now: Date
  checking: boolean
  unreachable: boolean
  newest: LastBackup | null
}): BackupStatus {
  if (input.unreachable) return { tone: 'unreachable' }
  if (!input.newest) return input.checking ? { tone: 'checking' } : { tone: 'none' }
  const age = describeAge(input.newest.at, input.now)
  return {
    tone: age.stale ? 'warn' : 'ok',
    title: age.title,
    destination: input.newest.destination,
    at: input.newest.at,
  }
}

/** "Backed up just now", "Backed up today, 6:09 pm", "Last backup 16 days ago", or "Backed up". */
export function backupAgeTitle(at: string, now: Date): string {
  return describeAge(at, now).title
}
