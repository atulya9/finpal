import {
  HANDOFF_FILE_EXTENSION,
  createHandoffFile,
  handoffFileName,
  taxYearRange,
  type TaxYear,
} from '@finpal/shared'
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
  uri: string
  name: string
  transactionCount: number
}

/** Builds the payload from the ledger and writes the file to the app's cache. */
export async function exportHandoffFile(
  taxYear: TaxYear,
  options: HandoffExportOptions,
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
  const bytes = createHandoffFile(payload)
  cleanupHandoffFiles()
  const name = handoffFileName(taxYear)
  const file = new File(Paths.cache, name)
  if (file.exists) file.delete()
  file.create()
  file.write(bytes)
  return { uri: file.uri, name, transactionCount: payload.transactions.length }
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
