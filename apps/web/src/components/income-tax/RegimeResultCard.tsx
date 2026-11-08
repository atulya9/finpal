import { Trophy } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatInr, formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { TaxResult } from '@/tax-engine'

interface RegimeResultCardProps {
  title: string
  subtitle?: string
  result: TaxResult
  highlighted?: boolean
  /** When both regimes yield the same total tax. */
  tie?: boolean
  showBreakdown?: boolean
}

export function RegimeResultCard({
  title,
  subtitle,
  result,
  highlighted = false,
  tie = false,
  showBreakdown = true,
}: RegimeResultCardProps) {
  return (
    <Card
      className={cn(
        'relative overflow-hidden transition-all duration-200',
        highlighted
          ? 'border-2 border-primary bg-gradient-to-b from-primary/10 via-card to-card shadow-lg shadow-primary/15 ring-2 ring-primary/20'
          : 'border-border/70 opacity-90 hover:opacity-100',
      )}
    >
      {highlighted && (
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary/80 to-primary/40" />
      )}
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className={cn('text-base', highlighted && 'text-primary')}>
              {title}
            </CardTitle>
            <CardDescription className="mt-1">
              {subtitle ?? `Taxable income ${formatInr(result.taxableIncome)}`}
            </CardDescription>
          </div>
          {highlighted && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground shadow-sm">
              <Trophy className="size-3" />
              {tie ? 'Same tax' : 'Better deal'}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div
          className={cn(
            'flex items-center justify-between gap-4 rounded-xl border px-3 py-3',
            highlighted ? 'border-primary/30 bg-primary/10' : 'border-border/60 bg-muted/30',
          )}
        >
          <span
            className={cn(
              'text-sm font-medium leading-none',
              highlighted ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            Total tax
          </span>
          <span
            className={cn(
              'text-2xl font-bold tracking-tight tabular-nums',
              highlighted && 'text-primary',
            )}
          >
            {formatInr(result.totalTax)}
          </span>
        </div>

        <div className="space-y-1.5">
          <Row label="Gross ordinary income" value={formatInr(result.grossOrdinaryIncome)} />
          {result.capitalGainsIncome > 0 && (
            <Row
              label="Capital gains (special rates)"
              value={formatInr(result.capitalGainsIncome)}
            />
          )}
          {result.salaryExemptionsApplied > 0 && (
            <Row
              label="Salary exemptions (HRA/LTA…)"
              value={`− ${formatInr(result.salaryExemptionsApplied)}`}
            />
          )}
          <Row
            label="Standard deduction"
            value={`− ${formatInr(result.standardDeductionApplied)}`}
          />
          {result.chapterViaApplied > 0 && (
            <Row
              label="Chapter VI-A (now Chapter VIII)"
              value={`− ${formatInr(result.chapterViaApplied)}`}
            />
          )}
          {result.section80Ccd2Applied > 0 && (
            <Row
              label="Employer NPS (§80CCD(2), now s.124(1))"
              value={`− ${formatInr(result.section80Ccd2Applied)}`}
            />
          )}
          <Row
            label="Ordinary taxable income"
            value={formatInr(result.ordinaryTaxableIncome)}
            strong
          />
          <Row label="Tax on ordinary income" value={formatInr(result.taxOnOrdinaryIncome)} />
          {result.taxOnCapitalGains > 0 && (
            <Row label="Tax on capital gains" value={formatInr(result.taxOnCapitalGains)} />
          )}
          {result.rebate87A > 0 && (
            <Row label="Rebate §87A (now s.156)" value={`− ${formatInr(result.rebate87A)}`} />
          )}
          {result.surcharge > 0 && <Row label="Surcharge" value={formatInr(result.surcharge)} />}
          <Row label="Cess (4%)" value={formatInr(result.cess)} />
        </div>

        {showBreakdown && result.slabBreakdown.some((s) => s.taxableInSlab > 0) && (
          <div className="border-t pt-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Slab breakdown (ordinary income)
            </p>
            <ul className="space-y-1.5">
              {result.slabBreakdown
                .filter((s) => s.taxableInSlab > 0)
                .map((slab) => (
                  <li
                    key={`${slab.from}-${slab.to ?? 'inf'}-${slab.rate}`}
                    className="flex justify-between gap-3 text-xs text-muted-foreground"
                  >
                    <span>
                      {formatInr(slab.from)}
                      {slab.to != null ? ` – ${formatInr(slab.to)}` : '+'} @{' '}
                      {formatPercent(slab.rate)}
                    </span>
                    <span className="tabular-nums text-foreground">
                      {formatInr(slab.taxInSlab)}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}

        {result.notes.length > 0 && (
          <ul className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
            {result.notes.map((note) => (
              <li key={note}>• {note}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={cn(
        'flex justify-between gap-4',
        strong ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
    >
      <span>{label}</span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  )
}
