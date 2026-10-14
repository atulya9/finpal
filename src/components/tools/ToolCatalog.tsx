import { Link } from 'react-router-dom'
import { getToolMeta, type ToolId } from '@/tools/registry'

const GROUPS: { label: string; ids: ToolId[] }[] = [
  { label: 'Tax', ids: ['income-tax', 'advance-tax'] },
  { label: 'Pay', ids: ['take-home', 'hra', 'loan-emi'] },
  { label: 'Investing', ids: ['capital-gains', 'fire', 'step-up-sip'] },
]

const BLURB: Record<ToolId, string> = {
  'income-tax': 'Compare old and new regimes, and see which form to file.',
  'advance-tax': 'Quarterly tax to pay, and interest if a date is missed.',
  'take-home': 'Yearly CTC to monthly pay in hand.',
  hra: 'House rent allowance you can exempt from tax.',
  'loan-emi': 'EMI, interest, and pre-payment calculation.',
  'capital-gains': 'Tax on a sale of shares, property, or gold.',
  fire: 'Corpus, spending, and withdrawal rates',
  'step-up-sip': 'Amount invested and gain on SIP increasing annually.',
}

export function ToolCatalog() {
  return (
    <div className="flex flex-col">
      {GROUPS.map((group) => (
        <section key={group.label}>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted-foreground">{group.label}</h2>
          <ul>
            {group.ids.map((id) => {
              const tool = getToolMeta(id)
              return (
                <li key={id} className="border-b border-border">
                  <Link
                    to={tool.path}
                    className="flex items-baseline justify-between gap-4 py-3.5 text-foreground"
                  >
                    <span className="text-lg font-semibold tracking-tight">{tool.shortName}</span>
                    <span className="text-right text-sm text-muted-foreground">{BLURB[id]}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
