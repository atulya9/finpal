/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SCHEMA_VERSION } from './schema'

const state = vi.hoisted(() => ({ open: vi.fn() }))
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: state.open }))
vi.mock('./legacy', () => ({ importLegacyIfNeeded: async () => {} }))
vi.mock('./promote', () => ({ promoteLabelsToCategories: async () => {} }))

let directory: string
let databases: DatabaseSync[]
beforeEach(() => {
  vi.resetModules()
  directory = mkdtempSync(join(import.meta.dirname, '.restore-test-'))
  databases = []
  state.open.mockReset().mockImplementation(async () => {
    const sqlite = new DatabaseSync(join(directory, 'ledger.db'))
    databases.push(sqlite)
    return {
      execAsync: async (sql: string) => sqlite.exec(sql),
      getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
        sqlite.prepare(sql).get(...params) ?? null,
      getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
        sqlite.prepare(sql).all(...params),
      runAsync: async (sql: string, ...params: (string | number | null)[]) =>
        sqlite.prepare(sql).run(...params),
      closeAsync: vi.fn(async () => sqlite.close()),
    }
  })
})
afterEach(() => {
  vi.useRealTimers()
  for (const sqlite of databases) if (sqlite.isOpen) sqlite.close()
  rmSync(directory, { recursive: true, force: true })
})

it('closes the cached ledger and runs migrations when it next opens', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  const first = await getDb()
  expect(await getDb()).toBe(first)
  expect(state.open).toHaveBeenCalledTimes(1)

  // Stand in for an older-schema backup copied over the open ledger.
  await first.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION - 1}; ALTER TABLE accounts DROP COLUMN merged_into_id`)
  await closeDbForRestore()
  expect(first.closeAsync).toHaveBeenCalledTimes(1)
  expect(databases[0].isOpen).toBe(false)

  const reopened = await getDb()
  expect(reopened).not.toBe(first)
  expect(state.open).toHaveBeenCalledTimes(2)
  expect(await reopened.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION })
  expect(await reopened.getAllAsync<{ name: string }>('PRAGMA table_info(accounts)'))
    .toEqual(expect.arrayContaining([expect.objectContaining({ name: 'merged_into_id' })]))
  expect(await getDb()).toBe(reopened)
})

it('does not open a ledger just to close it, and can be called twice', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  await closeDbForRestore()
  expect(state.open).not.toHaveBeenCalled()
  const db = await getDb()
  await closeDbForRestore()
  await closeDbForRestore()
  expect(db.closeAsync).toHaveBeenCalledTimes(1)
  expect(state.open).toHaveBeenCalledTimes(1)
})

it('waits for a cached open and its migrations before closing', async () => {
  const { getDb, closeDbForRestore } = await import('./client')
  const opening = getDb()
  const closing = closeDbForRestore()
  const db = await opening
  await closing
  expect(db.closeAsync).toHaveBeenCalledTimes(1)
  expect(databases[0].isOpen).toBe(false)
  expect(await getDb()).not.toBe(db)
  expect(state.open).toHaveBeenCalledTimes(2)
})

it('rejects ledger access during restore, including after closing the cached ledger', async () => {
  const { getDb, beginRestore, closeDbForRestore } = await import('./client')
  const db = await getDb()
  beginRestore()
  await expect(getDb()).rejects.toThrow('Restoring backup')
  expect(() => beginRestore()).toThrow('Restoring backup')
  await closeDbForRestore()
  expect(db.closeAsync).toHaveBeenCalledTimes(1)
  await expect(getDb()).rejects.toThrow('Restoring backup')
  expect(state.open).toHaveBeenCalledTimes(1)
})

it('allows access to the cached ledger again when a failed restore is cancelled', async () => {
  const { getDb, beginRestore } = await import('./client')
  const db = await getDb()
  const cancelRestore = beginRestore()
  await expect(getDb()).rejects.toThrow('Restoring backup')
  cancelRestore()
  expect(await getDb()).toBe(db)
  expect(state.open).toHaveBeenCalledTimes(1)
})

it('does not open a new ledger while restoring', async () => {
  const { getDb, beginRestore } = await import('./client')
  beginRestore()
  await expect(getDb()).rejects.toThrow('Restoring backup')
  expect(state.open).not.toHaveBeenCalled()
})

it('returns tracked work results and resolves immediately when idle', async () => {
  const { trackDbWork, waitForDbIdle } = await import('./client')
  await expect(waitForDbIdle()).resolves.toBeUndefined()
  await expect(trackDbWork(async () => 42)).resolves.toBe(42)
  await expect(waitForDbIdle()).resolves.toBeUndefined()
})

it('waits until all tracked work has finished', async () => {
  vi.useFakeTimers()
  const { trackDbWork, waitForDbIdle } = await import('./client')
  let finishFirst!: () => void
  let finishSecond!: () => void
  const first = trackDbWork(() => new Promise<void>((resolve) => { finishFirst = resolve }))
  const second = trackDbWork(() => new Promise<void>((resolve) => { finishSecond = resolve }))
  const idle = vi.fn()
  const waiting = waitForDbIdle().then(idle)
  await vi.advanceTimersByTimeAsync(50)
  expect(idle).not.toHaveBeenCalled()
  finishFirst()
  await first
  await vi.advanceTimersByTimeAsync(50)
  expect(idle).not.toHaveBeenCalled()
  finishSecond()
  await second
  await vi.advanceTimersByTimeAsync(50)
  await waiting
  expect(idle).toHaveBeenCalledOnce()
})

it.each([undefined, 100])('times out while work is still in flight (timeout %s)', async (timeoutMs) => {
  vi.useFakeTimers()
  const { trackDbWork, waitForDbIdle } = await import('./client')
  let finish!: () => void
  const work = trackDbWork(() => new Promise<void>((resolve) => { finish = resolve }))
  const timedOut = expect(waitForDbIdle(timeoutMs)).rejects.toThrow('Finpal is busy; try again')
  await vi.advanceTimersByTimeAsync(timeoutMs ?? 5000)
  await timedOut
  finish()
  await work
  await expect(waitForDbIdle()).resolves.toBeUndefined()
})

it.each(['reject', 'throw'])('clears tracked work when its callback fails (%s)', async (failure) => {
  const { trackDbWork, waitForDbIdle } = await import('./client')
  const error = new Error('write failed')
  await expect(trackDbWork(() => {
    if (failure === 'throw') throw error
    return Promise.reject(error)
  })).rejects.toBe(error)
  await expect(waitForDbIdle()).resolves.toBeUndefined()
})
