import {
  HANDOFF_FILE_EXTENSION,
  createHandoffFile,
  generateHandoffCode,
  handoffFileName,
  taxYearRange,
  type TaxYear,
} from '@finpal/shared'
import * as Crypto from 'expo-crypto'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import app from '../../app.json'
import { loadSavedFilters } from '../db/savedFilters'
import { SCHEMA_VERSION } from '../db/schema'
import { loadTaxMappings, loadTaxProfile } from '../db/taxMappings'
import { loadTransactions } from '../db/transactions'
import { computeTaxOverview } from '../tax/overview'
import { buildAppHandoff, type HandoffExportOptions } from './build'

export type HandoffExport = {
  /** Six digits, shown once on screen; never stored. */
  code: string
  uri: string
  name: string
  transactionCount: number
}

const randomBytes = (n: number) => Crypto.getRandomBytes(n)

/** Builds the payload from the ledger, encrypts it with a fresh code and writes it to the cache. */
export async function exportHandoffFile(
  taxYear: TaxYear,
  options: HandoffExportOptions,
  onProgress?: (fraction: number) => void,
): Promise<HandoffExport> {
  const [profile, mappings, savedFilters, transactions] = await Promise.all([
    loadTaxProfile(),
    loadTaxMappings(taxYear),
    loadSavedFilters(),
    loadTransactions(taxYearRange(taxYear)),
  ])
  const overview = computeTaxOverview({ taxYear, profile, mappings, savedFilters, transactions })
  const payload = buildAppHandoff({
    overview,
    profile,
    transactions,
    options,
    appVersion: app.expo.version,
    schemaVersion: SCHEMA_VERSION,
    now: new Date(),
  })
  const code = generateHandoffCode(randomBytes)
  const started = Date.now()
  const bytes = await createHandoffFile({ payload, code, randomBytes, onProgress })
  if (__DEV__) {
    // Re-tune DEFAULT_HANDOFF_KDF in packages/shared from real phones (target 1–2 s).
    console.info(`[handoff] encrypted ${bytes.length} bytes in ${Date.now() - started} ms`)
  }
  cleanupHandoffFiles()
  const name = handoffFileName(taxYear)
  const file = new File(Paths.cache, name)
  try {
    if (file.exists) file.delete()
    file.create()
    file.write(bytes)
  } finally {
    bytes.fill(0)
  }
  return { code, uri: file.uri, name, transactionCount: payload.transactions.length }
}

export async function shareHandoffFile(uri: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available.')
  await Sharing.shareAsync(uri, {
    mimeType: 'application/octet-stream',
    dialogTitle: 'Send to finpal.site',
    UTI: 'public.data',
  })
}

/** Removes exported handoff files from the app's cache. Best-effort. */
export function cleanupHandoffFiles(): void {
  try {
    for (const entry of Paths.cache.list()) {
      if (entry instanceof File && entry.name.endsWith(HANDOFF_FILE_EXTENSION)) {
        try {
          entry.delete()
        } catch {
          // The OS may already have removed it.
        }
      }
    }
  } catch {
    // Cache cleanup is best-effort.
  }
}
