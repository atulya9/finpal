import type { ToolId } from '@/tools/registry'

export const CATALOG_GROUPS: { label: string; ids: ToolId[] }[] = [
  { label: 'Tax', ids: ['income-tax', 'advance-tax'] },
  { label: 'Pay', ids: ['take-home', 'hra', 'loan-emi'] },
  { label: 'Investing', ids: ['capital-gains', 'fire', 'step-up-sip'] },
]

export const CATALOG_BLURB: Record<ToolId, string> = {
  'income-tax': 'Compare old and new regimes, and see which form to file.',
  'advance-tax': 'Quarterly tax to pay, and interest if a date is missed.',
  'take-home': 'Yearly CTC to monthly pay in hand.',
  hra: 'House rent allowance you can exempt from tax.',
  'loan-emi': 'EMI, interest, and pre-payment calculation.',
  'capital-gains': 'Tax on a sale of shares, property, or gold.',
  fire: 'Corpus, spending, and withdrawal rates',
  'step-up-sip': 'Amount invested and gain on SIP increasing annually.',
}
