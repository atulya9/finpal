import {
  HandoffError,
  MAX_HANDOFF_FILE_BYTES,
  SUPPORTED_TAX_YEARS,
  compareTaxYears,
  conceptsForTaxYear,
  isAct1961Section,
  openHandoffFile,
  sectionRef,
  type HandoffPayload,
  type HandoffProfile,
  type TaxConcept,
  type TaxYear,
} from '@finpal/shared'

/**
 * Pure helpers for the /import page (#245): read a `.finpal-handoff` file, describe it for
 * the preview, and compare it with what is already stored. Nothing here touches the network.
 */

export const IMPORT_PATH = '/import'

/** Reads a picked or dropped file, refusing anything over the size limit before reading it. */
export async function readHandoffFile(file: Blob): Promise<HandoffPayload> {
  if (file.size > MAX_HANDOFF_FILE_BYTES) throw new HandoffError('too-large', 'picked file')
  return openHandoffFile(new Uint8Array(await file.arrayBuffer()))
}

/** The message to show for any failure; unexpected errors get a generic line. */
export function importErrorMessage(error: unknown): string {
  if (error instanceof HandoffError) return error.message
  return 'Could not read this file. Export a new one from the app and try again.'
}

/** `2026-27` → `2026–27`, as body copy writes tax years. */
export function taxYearLabel(year: string): string {
  return year.replace('-', '–')
}

export type ConceptRow = {
  id: string
  name: string
  /** `§80C (now s.123)`, or empty for plain income. */
  section: string
  group: TaxConcept['group'] | 'other'
  mapped: boolean
  totalPaise: number
  manualPaise: number
  transactionCount: number
}

function sectionLabel(concept: TaxConcept): string {
  const { act1961, act2025 } = concept.sections
  if (!act1961) return ''
  if (isAct1961Section(act1961)) return sectionRef(act1961)
  if (!act2025) return `§${act1961}`
  return `§${act1961} (now ${/^\d/.test(act2025) ? `s.${act2025}` : act2025})`
}

export type HandoffPreview = {
  taxYear: string
  createdAt: string
  appVersion: string
  include: HandoffPayload['include']
  profile: HandoffProfile
  concepts: ConceptRow[]
  mappedCount: number
  transactionCount: number
  months: number
}

/** The year's concepts, or the newest list for a later year this site does not know yet (as the app does). */
function conceptsFor(taxYear: TaxYear): readonly TaxConcept[] {
  const own = conceptsForTaxYear(taxYear)
  if (own.length > 0) return own
  const newest = SUPPORTED_TAX_YEARS[SUPPORTED_TAX_YEARS.length - 1]
  return newest && compareTaxYears(taxYear, newest) > 0 ? conceptsForTaxYear(newest) : []
}

export function previewHandoff(payload: HandoffPayload): HandoffPreview {
  const known = new Map(conceptsFor(payload.taxYear).map((c) => [c.id as string, c]))
  const concepts = payload.concepts.map((c): ConceptRow => {
    const concept = known.get(c.id)
    return {
      id: c.id,
      name: concept?.name ?? c.id,
      section: concept ? sectionLabel(concept) : '',
      group: concept?.group ?? 'other',
      mapped: c.mapped,
      totalPaise: c.totalPaise,
      manualPaise: c.manualPaise,
      transactionCount: c.transactionCount,
    }
  })
  return {
    taxYear: payload.taxYear,
    createdAt: payload.createdAt,
    appVersion: payload.app.version,
    include: payload.include,
    profile: payload.profile,
    concepts,
    mappedCount: payload.concepts.filter((c) => c.mapped || c.totalPaise > 0).length,
    transactionCount: payload.transactions.length,
    months: payload.monthlySpend?.length ?? 0,
  }
}

const AGE_LABELS: Record<HandoffProfile['ageBand'], string> = {
  under60: 'Under 60',
  '60to80': '60 to 79',
  over80: '80 or older',
}
const PARENTS_LABELS: Record<HandoffProfile['parentsAgeBand'], string> = {
  none: 'Not covered',
  under60: 'Under 60',
  over60: '60 or older',
}
const REGIME_LABELS: Record<HandoffProfile['regimeIntent'], string> = {
  new: 'New regime',
  old: 'Old regime',
  undecided: 'Not decided',
}

/** The tax profile as label/value pairs for the preview. */
export function profileRows(profile: HandoffProfile): { label: string; value: string }[] {
  return [
    { label: 'Your age', value: AGE_LABELS[profile.ageBand] },
    { label: 'Parents (health insurance)', value: PARENTS_LABELS[profile.parentsAgeBand] },
    {
      label: 'Rent in a metro city',
      value: profile.metro === null ? 'Not answered' : profile.metro ? 'Yes' : 'No',
    },
    { label: 'Regime you expect', value: REGIME_LABELS[profile.regimeIntent] },
  ]
}

export type ImportChange =
  | { kind: 'concept'; id: string; name: string; beforePaise: number; afterPaise: number }
  | { kind: 'profile'; label: string; before: string; after: string }
  | { kind: 'conceptDetail'; id: string; name: string }
  | { kind: 'transactions'; before: number; after: number }
  | { kind: 'monthlySpend'; before: number; after: number }
  | { kind: 'include'; before: HandoffPayload['include']; after: HandoffPayload['include'] }

/** What replacing `before` with `after` (the same tax year) would change. Empty when nothing. */
export function diffHandoffs(before: HandoffPayload, after: HandoffPayload): ImportChange[] {
  const changes: ImportChange[] = []
  const names = new Map(previewHandoff(after).concepts.map((c) => [c.id, c.name]))
  for (const c of previewHandoff(before).concepts) if (!names.has(c.id)) names.set(c.id, c.name)
  const byId = (p: HandoffPayload) => new Map(p.concepts.map((c) => [c.id, c]))
  const was = byId(before)
  const now = byId(after)
  for (const id of new Set([...now.keys(), ...was.keys()])) {
    const old = was.get(id)
    const next = now.get(id)
    const name = names.get(id) ?? id
    const beforePaise = old?.totalPaise ?? 0
    const afterPaise = next?.totalPaise ?? 0
    if (beforePaise !== afterPaise) {
      changes.push({ kind: 'concept', id, name, beforePaise, afterPaise })
    } else if (
      !old ||
      !next ||
      old.manualPaise !== next.manualPaise ||
      old.mapped !== next.mapped ||
      (old.manualNote ?? '') !== (next.manualNote ?? '')
    ) {
      changes.push({ kind: 'conceptDetail', id, name })
    }
  }
  const oldProfile = profileRows(before.profile)
  profileRows(after.profile).forEach((row, i) => {
    const prior = oldProfile[i]!
    if (prior.value !== row.value) {
      changes.push({ kind: 'profile', label: row.label, before: prior.value, after: row.value })
    }
  })
  if (before.include !== after.include) {
    changes.push({ kind: 'include', before: before.include, after: after.include })
  }
  if (JSON.stringify(before.transactions) !== JSON.stringify(after.transactions)) {
    changes.push({
      kind: 'transactions',
      before: before.transactions.length,
      after: after.transactions.length,
    })
  }
  if (JSON.stringify(before.monthlySpend ?? []) !== JSON.stringify(after.monthlySpend ?? [])) {
    changes.push({
      kind: 'monthlySpend',
      before: before.monthlySpend?.length ?? 0,
      after: after.monthlySpend?.length ?? 0,
    })
  }
  return changes
}
