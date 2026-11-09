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
  /** Family is for display/rules; only these exact registered headers may book. */
  prefix: string
  headers?: readonly string[]
  iconKey: AccountIconKey | null
}

/**
 * Exact headers grant booking authority. A shared brand prefix does not:
 * insurance, mutual funds, and wallets may use the same brand as a bank.
 */
const BANK_FAMILIES: readonly BankFamily[] = [
  { prefix: 'HDFC', headers: ['HDFC', 'HDFCBK', 'HDFCBANK', 'HDFCBN'], iconKey: 'hdfc' },
  {
    prefix: 'ICICI',
    headers: [
      'ICICI',
      'ICICIB',
      'ICICIBK',
      'ICICIBANK',
      'ICICIT',
      'ICICIS',
      'ICICIO',
      'ICICBK',
      'ICIBNK',
    ],
    iconKey: 'icici',
  },
  { prefix: 'ICBANK', iconKey: 'icici' },
  { prefix: 'ATMSBI', iconKey: 'sbi' },
  { prefix: 'CBSSBI', iconKey: 'sbi' },
  {
    prefix: 'SBI',
    headers: [
      'SBI',
      'SBIBK',
      'SBIBNK',
      'SBIINB',
      'SBIUPI',
      'SBIPSG',
      'SBICMP',
      'SBICRD',
      // SBI Card statements.
      'MYSBIC',
      'SBICGV',
      'SBIDGT',
      'SBIISD',
      'SBYONO',
    ],
    iconKey: 'sbi',
  },
  { prefix: 'AXIS', headers: ['AXIS', 'AXISBK', 'AXISB', 'AXISMR'], iconKey: 'axis' },
  { prefix: 'AXSFIN', iconKey: 'axis' },
  { prefix: 'KOTAK', headers: ['KOTAK', 'KOTAKB', 'KOTAKBANK'], iconKey: 'kotak' },
  { prefix: 'KTKREM', iconKey: 'kotak' },
  {
    prefix: 'IDFC',
    headers: ['IDFC', 'IDFCBK', 'IDFCFB', 'IDFCIT', 'IDFCTS', 'IDFCCM'],
    iconKey: 'idfc',
  },
  { prefix: 'YESBNK', iconKey: 'yesbank' },
  { prefix: 'YESBK', iconKey: 'yesbank' },
  { prefix: 'INDUS', headers: ['INDUS', 'INDUSA', 'INDUSB', 'INDUSO'], iconKey: 'indusind' },
  { prefix: 'PNBBNK', iconKey: 'pnb' },
  { prefix: 'PNBSMS', iconKey: 'pnb' },
  { prefix: 'PNBINB', iconKey: 'pnb' },
  // source: TRAI header list 16 Jun 2020, principal entity Punjab National Bank.
  { prefix: 'PNBCCD', iconKey: 'pnb' },
  { prefix: 'BOBSMS', iconKey: 'bob' },
  { prefix: 'BOBTXN', iconKey: 'bob' },
  { prefix: 'BOBIBK', iconKey: 'bob' },
  { prefix: 'BARB', headers: ['BARB', 'BARBSM', 'BARBNK'], iconKey: 'bob' },
  { prefix: 'CANBNK', iconKey: 'canara' },
  { prefix: 'CNRBNK', iconKey: 'canara' },
  { prefix: 'CAANBK', iconKey: 'canara' },
  { prefix: 'UNIONB', iconKey: 'union' },
  { prefix: 'UBISMS', iconKey: 'union' },
  { prefix: 'UBIN', headers: ['UBIN', 'UBINBK'], iconKey: 'union' },
  { prefix: 'BOIIND', iconKey: 'boi' },
  { prefix: 'BOIBNK', iconKey: 'boi' },
  { prefix: 'BOISMS', iconKey: 'boi' },
  { prefix: 'INDBNK', iconKey: 'indianbank' },
  { prefix: 'FEDBNK', iconKey: 'federal' },
  { prefix: 'FEDBK', iconKey: 'federal' },
  { prefix: 'HSBC', headers: ['HSBC', 'HSBCIN', 'HSBCIM', 'HSBCBK'], iconKey: 'hsbc' },
  { prefix: 'SCBANK', iconKey: 'stanchart' },
  { prefix: 'SCBLIN', iconKey: 'stanchart' },
  { prefix: 'CITIB', headers: ['CITIB', 'CITIBK'], iconKey: 'citi' },
  { prefix: 'DBSBN', headers: ['DBSBN', 'DBSBNK'], iconKey: 'dbs' },
  { prefix: 'RBLBNK', iconKey: 'rbl' },
  { prefix: 'RBLCRD', iconKey: 'rbl' },
  { prefix: 'AMEX', headers: ['AMEX', 'AMEXIN', 'AMEXBK'], iconKey: 'amex' },
  { prefix: 'ONECRD', iconKey: 'onecard' },
  { prefix: 'PAYTMB', iconKey: 'paytm' },
  { prefix: 'AUBANK', iconKey: null },
  // source: tester report, GitHub #217 (BP-SBMIND-S, CP-SBMIND-S).
  // SBMBNK: TRAI header list 16 Jun 2020, principal entity SBM Bank India Limited.
  { prefix: 'SBM', headers: ['SBMIND', 'SBMBNK'], iconKey: null },
  // Headers below are on the TRAI compiled list of 16 Jun 2020
  // (https://trai.gov.in/node/7411), each owned by the bank in sender.test.ts.
  // No catalog mark. AIRTEL stays commercial (Bharti Airtel, not AIRBNK).
  // JIOPAY is Reliance Jio Infocomm, not a payments bank.
  { prefix: 'CENTBK', iconKey: null },
  { prefix: 'CBIOTP', iconKey: null },
  { prefix: 'IOBANK', iconKey: null },
  { prefix: 'IOBBNK', iconKey: null },
  { prefix: 'IOBATM', iconKey: null },
  { prefix: 'UCOBNK', iconKey: null },
  { prefix: 'MAHABK', iconKey: null },
  { prefix: 'PSBANK', iconKey: null },
  { prefix: 'IDBIBK', iconKey: null },
  { prefix: 'BDNSMS', iconKey: null },
  { prefix: 'SIBSMS', iconKey: null },
  { prefix: 'SIBCNP', iconKey: null },
  { prefix: 'CUBANK', iconKey: null },
  { prefix: 'CUBLTD', iconKey: null },
  { prefix: 'KVBANK', iconKey: null },
  { prefix: 'KTKBNK', iconKey: null },
  { prefix: 'KBLBNK', iconKey: null },
  { prefix: 'CSBBNK', iconKey: null },
  { prefix: 'DCBBNK', iconKey: null },
  { prefix: 'DHANBK', iconKey: null },
  { prefix: 'JKBANK', iconKey: null },
  { prefix: 'EQUTAS', iconKey: null },
  { prefix: 'EQBANK', iconKey: null },
  { prefix: 'UJJIVN', iconKey: null },
  { prefix: 'UJVNBP', iconKey: null },
  { prefix: 'JANABK', iconKey: null },
  { prefix: 'JANATX', iconKey: null },
  { prefix: 'JANATR', iconKey: null },
  { prefix: 'ESAFSF', iconKey: null },
  { prefix: 'ESAFPB', iconKey: null },
  { prefix: 'SSBFNK', iconKey: null },
  { prefix: 'UTKSFB', iconKey: null },
  { prefix: 'UTKBNK', iconKey: null },
  { prefix: 'AUBMSG', iconKey: null },
  { prefix: 'AUBSMS', iconKey: null },
  { prefix: 'AIRBNK', iconKey: null },
  { prefix: 'IPBMSG', iconKey: null },
  { prefix: 'IPBOTP', iconKey: null },
  { prefix: 'FINOPB', iconKey: null },
  { prefix: 'FINOBK', iconKey: null },
  { prefix: 'NSDLPB', iconKey: null },
  { prefix: 'DEUTBK', iconKey: null },
  { prefix: 'SVCTXN', iconKey: null },
  { prefix: 'SVCINF', iconKey: null },
  { prefix: 'TJSBNK', iconKey: null },
  { prefix: 'ACBLBK', iconKey: null },
  { prefix: 'KCBANK', iconKey: null },
  // source: TRAI header list 16 Jun 2020, principal entity Garagepreneurs (Slice).
  { prefix: 'SLCEIT', iconKey: null },
  // TRAI header list 16 Jun 2020: The Cosmos Co-op Bank and The Saraswat Co-op Bank.
  // Saraswat's SBCARD is left out: it reads as SBI Card.
  { prefix: 'COSMOS', iconKey: null },
  { prefix: 'SARBNK', iconKey: null },
]

/** Every exact header that may book. The Android closed-app alert mirrors this list. */
export const BANK_HEADERS: readonly string[] = BANK_FAMILIES.flatMap(
  (family) => family.headers ?? [family.prefix],
)

const ABSENT: SenderClass = { trust: 'absent', iconKey: null, header: null, family: null }

function headerMatches(header: string, prefix: string): boolean {
  if (!header.startsWith(prefix)) return false
  const rest = header.slice(prefix.length)
  return rest.length <= 3 && /^[A-Z0-9]*$/.test(rest)
}

function familyFor(header: string): BankFamily | null {
  let best: BankFamily | null = null
  for (const family of BANK_FAMILIES) {
    if (!(family.headers ?? [family.prefix]).includes(header)) continue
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
  if (BARE_NUMBER.test(raw))
    return { trust: 'untrusted', iconKey: null, header: null, family: null }

  const upper = raw.toUpperCase()
  if (DLT_HYPHENATED.test(upper)) {
    const parts = upper.split('-')
    if (parts[2] === 'P')
      return { trust: 'untrusted', iconKey: null, header: parts[1] ?? null, family: null }
    return classifyHeader(parts[1] ?? upper)
  }

  if (DLT_HEADER_ONLY.test(upper) && upper.includes('-')) {
    const [header, suffix] = upper.split('-')
    if (suffix === 'P')
      return { trust: 'untrusted', iconKey: null, header: header ?? null, family: null }
    return classifyHeader(header ?? upper)
  }

  if (DLT_HEADER_ONLY.test(upper) && familyFor(upper)) return classifyHeader(upper)

  if (!DLT_LEGACY.test(upper))
    return { trust: 'untrusted', iconKey: null, header: null, family: null }

  const stripped = upper.slice(2)
  return familyFor(upper) ? classifyHeader(upper) : classifyHeader(stripped)
}

/** Only a bank header may create a row with no one confirming it. */
export function canBook(trust: SenderTrust): boolean {
  return trust === 'bank'
}
