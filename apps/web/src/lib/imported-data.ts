import { parseHandoffPayload, type HandoffPayload, type TaxYear } from '@finpal/shared'

/**
 * Data imported from the Finpal app (#245), kept in IndexedDB in this browser only:
 * one record per tax year. Never uploaded. Calculators read it in #247.
 */

export type ImportedRecord = {
  taxYear: TaxYear
  /** ISO time the person confirmed the import. */
  importedAt: string
  payload: HandoffPayload
}

export const IMPORT_DB_NAME = 'finpal-imports'
const DB_VERSION = 1
const STORE = 'byTaxYear'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function factory(): IDBFactory {
  if (typeof indexedDB === 'undefined') throw new Error('This browser cannot store imported data.')
  return indexedDB
}

/**
 * Opens the database. Reads pass `create: false` so that looking for imports (for example
 * right after "Delete imported data") never leaves an empty database behind; they get null.
 */
function openDb(create: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const req = factory().open(IMPORT_DB_NAME, DB_VERSION)
    let aborted = false
    req.onupgradeneeded = (event) => {
      if (!create && event.oldVersion === 0) {
        aborted = true
        req.transaction?.abort()
        return
      }
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: 'taxYear' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = (event) => {
      if (aborted) {
        event.preventDefault()
        resolve(null)
      } else {
        reject(req.error ?? new Error('Could not open imported data'))
      }
    }
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  missing: T,
): Promise<T> {
  const db = await openDb(mode === 'readwrite')
  if (!db) return missing
  try {
    const tx = db.transaction(STORE, mode)
    const [result] = await Promise.all([request(run(tx.objectStore(STORE))), done(tx)])
    return result
  } finally {
    db.close()
  }
}

/** A stored record re-validated on read: storage is not a trust boundary we control. */
function revive(value: unknown): ImportedRecord | null {
  if (value === null || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.importedAt !== 'string' || Number.isNaN(Date.parse(record.importedAt))) {
    return null
  }
  try {
    const payload = parseHandoffPayload(record.payload)
    if (payload.taxYear !== record.taxYear) return null
    return { taxYear: payload.taxYear, importedAt: record.importedAt, payload }
  } catch {
    return null
  }
}

export async function loadImport(taxYear: TaxYear): Promise<ImportedRecord | null> {
  return revive(await withStore<unknown>('readonly', (store) => store.get(taxYear), undefined))
}

/** Every stored tax year, newest year first. Records that no longer validate are skipped. */
export async function listImports(): Promise<ImportedRecord[]> {
  const all = await withStore<unknown[]>('readonly', (store) => store.getAll(), [])
  return all
    .map(revive)
    .filter((record): record is ImportedRecord => record !== null)
    .sort((a, b) => b.taxYear.localeCompare(a.taxYear))
}

/** Stores the payload for its tax year, replacing what was there. */
export async function saveImport(
  payload: HandoffPayload,
  now = new Date(),
): Promise<ImportedRecord> {
  const record: ImportedRecord = {
    taxYear: payload.taxYear,
    importedAt: now.toISOString(),
    payload,
  }
  await withStore<IDBValidKey>('readwrite', (store) => store.put(record), taxYearKey(record))
  return record
}

function taxYearKey(record: ImportedRecord): IDBValidKey {
  return record.taxYear
}

export async function deleteImport(taxYear: TaxYear): Promise<void> {
  await withStore<undefined>('readwrite', (store) => store.delete(taxYear), undefined)
}

/** Removes the whole database, every tax year. */
export function deleteAllImports(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = factory().deleteDatabase(IMPORT_DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error ?? new Error('Could not delete imported data'))
    // Another tab holding the database open: deletion completes when it closes.
    req.onblocked = () => resolve()
  })
}
