import type { AccountIconKey } from '../db/types'

/**
 * Who sent the SMS decides whether it may create a ledger row.
 *
 * Indian A2P texts use a DLT header: `VM-HDFCBK-S` is operator, registered
 * header, then a telco suffix (T transactional, S service, P promo, G government).
 * A phone number can copy a real debit word for word, so the body never promotes
 * a sender. Adapted from omoi-sms-parser (MIT, Abhiraj Sinha).
 */
export type SenderTrust = 'bank' | 'commercial' | 'untrusted' | 'absent'

export type SenderClass = {
  trust: SenderTrust
  /** Catalog mark when the header is a known bank. Null for an unlisted bank. */
  iconKey: AccountIconKey | null
  /** Registered header, e.g. HDFCBK. Null when the sender is not a DLT header. */
  header: string | null
  /** Bank-family prefix, e.g. HDFC. Templates and sender rules match this, not the full header. */
  family: string | null
}

const BARE_NUMBER = /^\+?[\d\s-]{7,}$/
const DLT_HYPHENATED = /^[A-Z]{2}-[A-Z0-9]{3,9}(?:-[STPG])?$/i
const DLT_HEADER_ONLY = /^[A-Z0-9]{3,9}(?:-[STPG])?$/i
const DLT_LEGACY = /^[A-Z]{2}[A-Z0-9]{4,7}$/

type BankFamily = {
  /** Registered prefix. The whole header may add at most 3 more characters. */
  prefix: string
  iconKey: AccountIconKey | null
}

/**
 * Longest prefix wins. Short stubs are omitted on purpose: `FED` treated
 * `VM-FEDEX-S` as a bank.
 */
const BANK_FAMILIES: readonly BankFamily[] = [
  { prefix: 'HDFC', iconKey: 'hdfc' },
  { prefix: 'PAYZAP', iconKey: 'hdfc' },
  { prefix: 'ICICI', iconKey: 'icici' },
  { prefix: 'ICBANK', iconKey: 'icici' },
  { prefix: 'ATMSBI', iconKey: 'sbi' },
  { prefix: 'CBSSBI', iconKey: 'sbi' },
  { prefix: 'SBI', iconKey: 'sbi' },
  { prefix: 'AXIS', iconKey: 'axis' },
  { prefix: 'AXSFIN', iconKey: 'axis' },
  { prefix: 'KOTAK', iconKey: 'kotak' },
  { prefix: 'KTKREM', iconKey: 'kotak' },
  { prefix: 'IDFC', iconKey: 'idfc' },
  { prefix: 'YESBNK', iconKey: 'yesbank' },
  { prefix: 'YESBK', iconKey: 'yesbank' },
  { prefix: 'INDUS', iconKey: 'indusind' },
  { prefix: 'PNBSMS', iconKey: 'pnb' },
  { prefix: 'PNBINB', iconKey: 'pnb' },
  { prefix: 'BOBSMS', iconKey: 'bob' },
  { prefix: 'BOBTXN', iconKey: 'bob' },
  { prefix: 'BOBIBK', iconKey: 'bob' },
  { prefix: 'BARB', iconKey: 'bob' },
  { prefix: 'CANBNK', iconKey: 'canara' },
  { prefix: 'CAANBK', iconKey: 'canara' },
  { prefix: 'UNIONB', iconKey: 'union' },
  { prefix: 'UBIN', iconKey: 'union' },
  { prefix: 'BOIIND', iconKey: 'boi' },
  { prefix: 'BOIBNK', iconKey: 'boi' },
  { prefix: 'BOISMS', iconKey: 'boi' },
  { prefix: 'INDBNK', iconKey: 'indianbank' },
  { prefix: 'FEDBNK', iconKey: 'federal' },
  { prefix: 'FEDBK', iconKey: 'federal' },
  { prefix: 'HSBC', iconKey: 'hsbc' },
  { prefix: 'SCBANK', iconKey: 'stanchart' },
  { prefix: 'SCBLIN', iconKey: 'stanchart' },
  { prefix: 'CITIB', iconKey: 'citi' },
  { prefix: 'DBSBN', iconKey: 'dbs' },
  { prefix: 'RBLBNK', iconKey: 'rbl' },
  { prefix: 'RBLCRD', iconKey: 'rbl' },
  { prefix: 'AMEX', iconKey: 'amex' },
  { prefix: 'ONECRD', iconKey: 'onecard' },
  { prefix: 'PAYTMB', iconKey: 'paytm' },
  { prefix: 'AUBANK', iconKey: null },
]

const ABSENT: SenderClass = { trust: 'absent', iconKey: null, header: null, family: null }

function headerMatches(header: string, prefix: string): boolean {
  if (!header.startsWith(prefix)) return false
  const rest = header.slice(prefix.length)
  return rest.length <= 3 && /^[A-Z0-9]*$/.test(rest)
}

function familyFor(header: string): BankFamily | null {
  let best: BankFamily | null = null
  for (const family of BANK_FAMILIES) {
    if (!headerMatches(header, family.prefix)) continue
    if (!best || family.prefix.length > best.prefix.length) best = family
  }
  return best
}

function classifyHeader(header: string): SenderClass {
  const family = familyFor(header)
  if (!family) return { trust: 'commercial', iconKey: null, header, family: null }
  return { trust: 'bank', iconKey: family.iconKey, header, family: family.prefix }
}

/** True when a user-typed prefix names this header or its bank family. */
export function senderMatchesPrefix(sender: SenderClass, prefix: string): boolean {
  const needle = prefix.trim().toUpperCase()
  if (!needle) return false
  if (sender.family === needle) return true
  if (sender.header && headerMatches(sender.header, needle)) return true
  if (sender.family && headerMatches(sender.family, needle)) return true
  return false
}

export function classifySender(sender?: string | null): SenderClass {
  const raw = sender?.trim() ?? ''
  if (!raw) return ABSENT
  if (BARE_NUMBER.test(raw)) return { trust: 'untrusted', iconKey: null, header: null, family: null }

  const upper = raw.toUpperCase()
  if (DLT_HYPHENATED.test(upper)) {
    const parts = upper.split('-')
    if (parts[2] === 'P') return { trust: 'untrusted', iconKey: null, header: parts[1] ?? null, family: null }
    return classifyHeader(parts[1] ?? upper)
  }

  if (DLT_HEADER_ONLY.test(upper) && upper.includes('-')) {
    const [header, suffix] = upper.split('-')
    if (suffix === 'P') return { trust: 'untrusted', iconKey: null, header: header ?? null, family: null }
    return classifyHeader(header ?? upper)
  }

  if (!DLT_LEGACY.test(upper)) return { trust: 'untrusted', iconKey: null, header: null, family: null }

  const stripped = upper.slice(2)
  return familyFor(upper) ? classifyHeader(upper) : classifyHeader(stripped)
}

/** Only a bank header may create a row with no one confirming it. */
export function canBook(trust: SenderTrust): boolean {
  return trust === 'bank'
}
