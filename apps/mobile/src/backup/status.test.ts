import { describe, expect, it } from 'vitest'
import {
  BACKUP_STALE_DAYS,
  backupAgeTitle,
  backupStatus,
  newestBackup,
  rememberedBackup,
  type LastBackup,
} from './status'

describe('backupAgeTitle', () => {
  const now = new Date(2026, 9, 20, 18, 9, 0)

  it('says just now for less than two minutes, not at two minutes', () => {
    expect(backupAgeTitle(now.toISOString(), now)).toBe('Backed up just now')
    expect(backupAgeTitle(new Date(now.getTime() - (2 * 60 * 1000 - 1)).toISOString(), now)).toBe(
      'Backed up just now',
    )
    expect(backupAgeTitle(new Date(now.getTime() - 2 * 60 * 1000).toISOString(), now)).toBe(
      'Backed up today, 6:07 pm',
    )
  })

  it('prefers just now over yesterday when the backup crossed midnight', () => {
    const midnight = new Date(2026, 9, 20, 0, 0, 30)
    const justBefore = new Date(2026, 9, 19, 23, 59, 30)
    expect(backupAgeTitle(justBefore.toISOString(), midnight)).toBe('Backed up just now')
  })

  it('uses today and yesterday with en-IN time', () => {
    expect(
      backupAgeTitle(new Date(2026, 9, 20, 18, 9).toISOString(), new Date(2026, 9, 20, 18, 30)),
    ).toBe('Backed up today, 6:09 pm')
    expect(backupAgeTitle(new Date(2026, 9, 19, 9, 40).toISOString(), now)).toBe(
      'Backed up yesterday, 9:40 am',
    )
    expect(
      backupAgeTitle(new Date(2026, 8, 30, 9, 40).toISOString(), new Date(2026, 9, 1, 8, 0)),
    ).toBe('Backed up yesterday, 9:40 am')
  })

  it('counts calendar days, including across a year', () => {
    expect(backupAgeTitle(new Date(2026, 9, 17, 9, 40).toISOString(), now)).toBe(
      'Backed up 3 days ago',
    )
    expect(
      backupAgeTitle(new Date(2025, 11, 31, 12, 0).toISOString(), new Date(2026, 0, 3, 12, 0)),
    ).toBe('Backed up 3 days ago')
  })

  it('switches to a stale title after 14 calendar days', () => {
    expect(BACKUP_STALE_DAYS).toBe(14)
    // 14 calendar days, but more than 14 * 24h have elapsed.
    const withinHours = new Date(2026, 9, 20, 23, 0)
    expect(backupAgeTitle(new Date(2026, 9, 6, 1, 0).toISOString(), withinHours)).toBe(
      'Backed up 14 days ago',
    )
    // 15 calendar days, only a couple of hours past 14 * 24h.
    const justStale = new Date(2026, 9, 20, 1, 0)
    expect(backupAgeTitle(new Date(2026, 9, 5, 23, 0).toISOString(), justStale)).toBe(
      'Last backup 15 days ago',
    )
    expect(
      backupAgeTitle(new Date(2026, 9, 4, 12, 0).toISOString(), new Date(2026, 9, 20, 12, 0)),
    ).toBe('Last backup 16 days ago')
  })

  it('collapses an invalid date', () => {
    expect(backupAgeTitle('nope', now)).toBe('Backed up')
    expect(backupAgeTitle('', now)).toBe('Backed up')
    expect(backupAgeTitle('2026-13-40', now)).toBe('Backed up')
  })
})

describe('newestBackup', () => {
  const older = new Date(2026, 9, 18, 12, 0).toISOString()
  const newer = new Date(2026, 9, 20, 12, 0).toISOString()

  it('picks whichever backup is later and keeps its destination', () => {
    expect(newestBackup(newer, { at: older, destination: 'file' })).toEqual({
      at: newer,
      destination: 'drive',
    })
    expect(newestBackup(older, { at: newer, destination: 'file' })).toEqual({
      at: newer,
      destination: 'file',
    })
    expect(newestBackup(older, { at: newer, destination: 'drive' })).toEqual({
      at: newer,
      destination: 'drive',
    })
  })

  it('prefers Drive when both happened at the same instant', () => {
    expect(newestBackup(newer, { at: newer, destination: 'file' })).toEqual({
      at: newer,
      destination: 'drive',
    })
  })

  it('ignores a missing or invalid time', () => {
    expect(newestBackup(null, null)).toBeNull()
    expect(newestBackup(null, { at: newer, destination: 'file' })).toEqual({
      at: newer,
      destination: 'file',
    })
    expect(newestBackup(newer, null)).toEqual({ at: newer, destination: 'drive' })
    expect(newestBackup('not-a-date', { at: newer, destination: 'file' })).toEqual({
      at: newer,
      destination: 'file',
    })
    expect(newestBackup(newer, { at: 'not-a-date', destination: 'file' })).toEqual({
      at: newer,
      destination: 'drive',
    })
    expect(newestBackup('not-a-date', null)).toBeNull()
    expect(newestBackup(null, { at: 'not-a-date', destination: 'drive' })).toBeNull()
    expect(newestBackup('', { at: '', destination: 'file' })).toBeNull()
  })
})

describe('backupStatus', () => {
  const now = new Date(2026, 9, 20, 18, 30)
  const recent: LastBackup = {
    at: new Date(2026, 9, 20, 18, 9).toISOString(),
    destination: 'drive',
  }

  it('covers checking, unreachable, and none', () => {
    expect(backupStatus({ now, checking: true, unreachable: false, newest: null })).toEqual({
      tone: 'checking',
    })
    expect(backupStatus({ now, checking: false, unreachable: false, newest: null })).toEqual({
      tone: 'none',
    })
    expect(backupStatus({ now, checking: true, unreachable: true, newest: null })).toEqual({
      tone: 'unreachable',
    })
    expect(backupStatus({ now, checking: false, unreachable: true, newest: recent })).toEqual({
      tone: 'unreachable',
    })
  })

  it('does not let checking hide a known backup', () => {
    expect(backupStatus({ now, checking: true, unreachable: false, newest: recent })).toEqual({
      tone: 'ok',
      title: 'Backed up today, 6:09 pm',
      destination: 'drive',
      at: recent.at,
    })
  })

  it('warns on the 14-day boundary using calendar days', () => {
    const within: LastBackup = { at: new Date(2026, 9, 6, 1, 0).toISOString(), destination: 'file' }
    expect(
      backupStatus({
        now: new Date(2026, 9, 20, 23, 0),
        checking: false,
        unreachable: false,
        newest: within,
      }),
    ).toEqual({
      tone: 'ok',
      title: 'Backed up 14 days ago',
      destination: 'file',
      at: within.at,
    })

    const stale: LastBackup = {
      at: new Date(2026, 9, 5, 23, 0).toISOString(),
      destination: 'drive',
    }
    expect(
      backupStatus({
        now: new Date(2026, 9, 20, 1, 0),
        checking: false,
        unreachable: false,
        newest: stale,
      }),
    ).toEqual({
      tone: 'warn',
      title: 'Last backup 15 days ago',
      destination: 'drive',
      at: stale.at,
    })
  })

  it('keeps an invalid backup as a fresh unknown title', () => {
    const newest: LastBackup = { at: 'nope', destination: 'file' }
    expect(backupStatus({ now, checking: true, unreachable: false, newest })).toEqual({
      tone: 'ok',
      title: 'Backed up',
      destination: 'file',
      at: 'nope',
    })
  })
})

describe('rememberedBackup', () => {
  const drive = { at: '2026-10-20T12:00:00.000Z', destination: 'drive' as const }
  const file = { at: '2026-10-20T12:00:00.000Z', destination: 'file' as const }

  it('always keeps a file backup', () => {
    expect(rememberedBackup(file, { linked: false, listLoaded: false })).toBe(file)
    expect(rememberedBackup(file, { linked: true, listLoaded: true })).toBe(file)
  })

  it('uses a Drive backup only while connected and before the live list loads', () => {
    expect(rememberedBackup(drive, { linked: true, listLoaded: false })).toBe(drive)
    expect(rememberedBackup(drive, { linked: true, listLoaded: true })).toBeNull()
    expect(rememberedBackup(drive, { linked: false, listLoaded: false })).toBeNull()
  })

  it("does not show another account's backup after switching accounts with an empty list", () => {
    const local = rememberedBackup(drive, { linked: true, listLoaded: true })
    expect(newestBackup(null, local)).toBeNull()
  })
})
