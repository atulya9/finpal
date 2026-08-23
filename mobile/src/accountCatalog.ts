import type { AccountIconKey, AccountType } from './db/types'

export type AccountCatalogItem = {
  icon_key: AccountIconKey
  name: string
  institution: string
}

type CatalogMark = {
  initials: string
  color: string
  textColor: string
}

const INK = '#ffffff'

/** Brand-color marks. Not official logos — initials on a tile. */
export const ACCOUNT_MARKS: Record<AccountIconKey, CatalogMark> = {
  cash: { initials: '₹', color: '#15803d', textColor: INK },
  hdfc: { initials: 'H', color: '#004c8f', textColor: INK },
  sbi: { initials: 'SBI', color: '#22409a', textColor: INK },
  icici: { initials: 'I', color: '#f26a21', textColor: INK },
  axis: { initials: 'A', color: '#97144d', textColor: INK },
  kotak: { initials: 'K', color: '#ed1c24', textColor: INK },
  yesbank: { initials: 'YES', color: '#0054a6', textColor: INK },
  idfc: { initials: 'IDFC', color: '#9d1d26', textColor: INK },
  indusind: { initials: 'II', color: '#981f36', textColor: INK },
  bob: { initials: 'BoB', color: '#f15a22', textColor: INK },
  pnb: { initials: 'PNB', color: '#9e1b32', textColor: INK },
  canara: { initials: 'CN', color: '#0f4c81', textColor: INK },
  union: { initials: 'UBI', color: '#0066b3', textColor: INK },
  boi: { initials: 'BoI', color: '#e31937', textColor: INK },
  indianbank: { initials: 'IB', color: '#1b4f9c', textColor: INK },
  federal: { initials: 'FB', color: '#5c2d91', textColor: INK },
  hsbc: { initials: 'HS', color: '#db0011', textColor: INK },
  stanchart: { initials: 'SC', color: '#0072aa', textColor: INK },
  citi: { initials: 'C', color: '#003b70', textColor: INK },
  dbs: { initials: 'DBS', color: '#ff3333', textColor: INK },
  rbl: { initials: 'RBL', color: '#6b2d5b', textColor: INK },
  amex: { initials: 'AX', color: '#006fcf', textColor: INK },
  onecard: { initials: '1', color: '#111111', textColor: INK },
  gpay: { initials: 'G', color: '#1a73e8', textColor: INK },
  phonepe: { initials: 'Pe', color: '#5f259f', textColor: INK },
  paytm: { initials: 'Pay', color: '#00baf2', textColor: INK },
  amazonpay: { initials: 'a', color: '#ff9900', textColor: '#111111' },
  cred: { initials: 'C', color: '#0a0a0a', textColor: INK },
  bhim: { initials: 'B', color: '#0b5cab', textColor: INK },
  mobikwik: { initials: 'Mk', color: '#e31e24', textColor: INK },
  whatsapp: { initials: 'W', color: '#25d366', textColor: INK },
}

const CASH: AccountCatalogItem[] = [
  { icon_key: 'cash', name: 'Cash', institution: 'Cash' },
]

const BANKS: AccountCatalogItem[] = [
  { icon_key: 'hdfc', name: 'HDFC Bank', institution: 'HDFC' },
  { icon_key: 'sbi', name: 'State Bank of India', institution: 'SBI' },
  { icon_key: 'icici', name: 'ICICI Bank', institution: 'ICICI' },
  { icon_key: 'axis', name: 'Axis Bank', institution: 'Axis' },
  { icon_key: 'kotak', name: 'Kotak Mahindra', institution: 'Kotak' },
  { icon_key: 'yesbank', name: 'Yes Bank', institution: 'Yes Bank' },
  { icon_key: 'idfc', name: 'IDFC FIRST', institution: 'IDFC FIRST' },
  { icon_key: 'indusind', name: 'IndusInd Bank', institution: 'IndusInd' },
  { icon_key: 'bob', name: 'Bank of Baroda', institution: 'Bank of Baroda' },
  { icon_key: 'pnb', name: 'Punjab National Bank', institution: 'PNB' },
  { icon_key: 'canara', name: 'Canara Bank', institution: 'Canara' },
  { icon_key: 'union', name: 'Union Bank', institution: 'Union Bank' },
  { icon_key: 'boi', name: 'Bank of India', institution: 'Bank of India' },
  { icon_key: 'indianbank', name: 'Indian Bank', institution: 'Indian Bank' },
  { icon_key: 'federal', name: 'Federal Bank', institution: 'Federal Bank' },
  { icon_key: 'rbl', name: 'RBL Bank', institution: 'RBL' },
  { icon_key: 'hsbc', name: 'HSBC', institution: 'HSBC' },
  { icon_key: 'stanchart', name: 'Standard Chartered', institution: 'Standard Chartered' },
  { icon_key: 'citi', name: 'Citibank', institution: 'Citi' },
  { icon_key: 'dbs', name: 'DBS Bank', institution: 'DBS' },
]

const CARDS: AccountCatalogItem[] = [
  { icon_key: 'hdfc', name: 'HDFC', institution: 'HDFC' },
  { icon_key: 'sbi', name: 'SBI Card', institution: 'SBI' },
  { icon_key: 'icici', name: 'ICICI', institution: 'ICICI' },
  { icon_key: 'axis', name: 'Axis', institution: 'Axis' },
  { icon_key: 'kotak', name: 'Kotak', institution: 'Kotak' },
  { icon_key: 'indusind', name: 'IndusInd', institution: 'IndusInd' },
  { icon_key: 'yesbank', name: 'Yes Bank', institution: 'Yes Bank' },
  { icon_key: 'amex', name: 'American Express', institution: 'American Express' },
  { icon_key: 'onecard', name: 'OneCard', institution: 'OneCard' },
  { icon_key: 'hsbc', name: 'HSBC', institution: 'HSBC' },
  { icon_key: 'stanchart', name: 'Standard Chartered', institution: 'Standard Chartered' },
  { icon_key: 'citi', name: 'Citi', institution: 'Citi' },
]

const WALLETS: AccountCatalogItem[] = [
  { icon_key: 'phonepe', name: 'PhonePe', institution: 'PhonePe' },
  { icon_key: 'paytm', name: 'Paytm', institution: 'Paytm' },
  { icon_key: 'amazonpay', name: 'Amazon Pay', institution: 'Amazon Pay' },
  { icon_key: 'mobikwik', name: 'Mobikwik', institution: 'Mobikwik' },
  { icon_key: 'cred', name: 'CRED', institution: 'CRED' },
]

const BY_TYPE: Record<AccountType, AccountCatalogItem[]> = {
  cash: CASH,
  bank: BANKS,
  credit_card: CARDS,
  wallet: WALLETS,
  other: [],
}

export function catalogForType(type: AccountType): AccountCatalogItem[] {
  return BY_TYPE[type]
}

export function findCatalogItem(
  type: AccountType,
  iconKey: string | null,
): AccountCatalogItem | null {
  if (!iconKey) return null
  return catalogForType(type).find((item) => item.icon_key === iconKey) ?? null
}

export function accountMark(
  iconKey: string | null | undefined,
): CatalogMark | null {
  if (!iconKey) return null
  return iconKey in ACCOUNT_MARKS
    ? ACCOUNT_MARKS[iconKey as AccountIconKey]
    : null
}

export function catalogPickerTitle(type: AccountType): string {
  if (type === 'credit_card') return 'Card'
  if (type === 'wallet') return 'Wallet'
  if (type === 'cash') return 'Cash'
  return 'Bank'
}

/** Bank, card, and wallet lists can fall back to a typed name (type emoji mark). */
export function catalogAllowsCustom(type: AccountType): boolean {
  return type === 'bank' || type === 'credit_card' || type === 'wallet'
}

export function catalogCustomLabel(type: AccountType): string {
  if (type === 'credit_card') return 'Other card'
  if (type === 'wallet') return 'Other wallet'
  return 'Other bank'
}

export function catalogCustomPlaceholder(type: AccountType): string {
  if (type === 'credit_card') return 'e.g. Slice'
  if (type === 'wallet') return 'e.g. Jupiter'
  if (type === 'other') return 'e.g. Office cash box'
  return 'e.g. Bandhan Bank'
}
