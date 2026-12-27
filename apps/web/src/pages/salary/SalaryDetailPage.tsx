import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpRight, Calculator } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { getGuideMetaBySlug, type GuideMeta } from '@/guides/meta'
import { formatInr } from '@/lib/format'
import { METHODOLOGY_PATH } from '@/lib/methodology'
import { cn } from '@/lib/utils'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { marginalReliefAmount } from '@/salary/compute'
import { getSalaryBySlug } from '@/salary/registry'
import type { SlabTaxBreakdown } from '@/tax-engine'

function formatSlabRange(row: SlabTaxBreakdown): string {
  if (row.to == null) return `Above ${formatInr(row.from)}`
  return `${formatInr(row.from)} – ${formatInr(row.to)}`
}

export function SalaryDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const entry = slug ? getSalaryBySlug(slug) : undefined

  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [slug])

  if (!entry) {
    return <NotFoundPage />
  }

  const prevEntry = entry.prevSlug ? getSalaryBySlug(entry.prevSlug) : undefined
  const nextEntry = entry.nextSlug ? getSalaryBySlug(entry.nextSlug) : undefined
  const newMarginalRelief = marginalReliefAmount(entry.newRegime)
  const oldNoDedMarginalRelief = marginalReliefAmount(entry.oldRegimeNoDeductions)
  const oldCommonMarginalRelief = marginalReliefAmount(entry.oldRegimeCommonDeductions)
  const showMarginalReliefRow =
    newMarginalRelief > 0 || oldNoDedMarginalRelief > 0 || oldCommonMarginalRelief > 0
  const guides = entry.relatedGuides
    .map((s) => getGuideMetaBySlug(s))
    .filter((g): g is GuideMeta => Boolean(g))

  return (
    <article className="mx-auto max-w-3xl space-y-10 pb-6">
      <header className="space-y-4">
        <Link
          to="/salary"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All salary levels
        </Link>

        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{entry.title}</h1>
        <p className="text-base leading-relaxed text-muted-foreground">{entry.description}</p>

        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            to={`/tools/income-tax?salary=${entry.level.salaryRupees}`}
            className={cn(buttonVariants({ variant: 'default' }), 'gap-2')}
          >
            <Calculator className="size-4" aria-hidden="true" />
            Customise with your deductions
          </Link>
          <Link to="/tools/take-home" className={cn(buttonVariants({ variant: 'outline' }))}>
            Estimate monthly take-home
          </Link>
        </div>
      </header>

      <section
        aria-labelledby="summary-metrics"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <h2 id="summary-metrics" className="sr-only">
          Summary figures
        </h2>
        <MetricCard
          label="New regime tax"
          value={formatInr(entry.newRegime.totalTax)}
          sub={`${entry.effectiveRateNewPercent.toFixed(1)}% effective`}
        />
        <MetricCard
          label="Old (no extra ded.)"
          value={formatInr(entry.oldRegimeNoDeductions.totalTax)}
          sub={`${entry.effectiveRateOldNoDedPercent.toFixed(1)}% effective`}
        />
        <MetricCard
          label="Break-even deductions"
          value={formatInr(entry.breakEvenExtraDeductions)}
          sub="Beyond ₹50k standard ded."
        />
        <MetricCard
          label="Monthly post-tax (new)"
          value={formatInr(entry.monthlyPostTaxNewApprox)}
          sub="Before PF, PT & ESI"
        />
      </section>

      <section aria-labelledby="regime-compare" className="space-y-3">
        <h2 id="regime-compare" className="text-xl font-semibold tracking-tight">
          Old vs new tax regime comparison
        </h2>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b bg-muted/30 text-foreground">
                <th className="px-4 py-2.5 font-semibold">Line item</th>
                <th className="px-4 py-2.5 font-semibold">New regime (§115BAC, now s.202)</th>
                <th className="px-4 py-2.5 font-semibold">Old (no extra ded.)</th>
                <th className="px-4 py-2.5 font-semibold">Old (₹2.25L ded.*)</th>
              </tr>
            </thead>
            <tbody className="divide-y text-muted-foreground">
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">Gross salary</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.level.salaryRupees)}</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.level.salaryRupees)}</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.level.salaryRupees)}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">Standard deduction</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.newRegime.standardDeductionApplied)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.standardDeductionApplied)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.standardDeductionApplied)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">Chapter VIII deductions</td>
                <td className="px-4 py-2.5 tabular-nums">₹0</td>
                <td className="px-4 py-2.5 tabular-nums">₹0</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.chapterViaApplied)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">Taxable income</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.newRegime.ordinaryTaxableIncome)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.ordinaryTaxableIncome)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.ordinaryTaxableIncome)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">Slab tax</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.newRegime.taxBeforeRebate)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.taxBeforeRebate)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.taxBeforeRebate)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">§87A rebate (now s.156)</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.newRegime.rebate87A)}</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.rebate87A)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.rebate87A)}
                </td>
              </tr>
              {showMarginalReliefRow ? (
                <tr>
                  <td className="px-4 py-2.5 font-medium text-foreground">§87A marginal relief</td>
                  <td className="px-4 py-2.5 tabular-nums">{formatInr(newMarginalRelief)}</td>
                  <td className="px-4 py-2.5 tabular-nums">{formatInr(oldNoDedMarginalRelief)}</td>
                  <td className="px-4 py-2.5 tabular-nums">{formatInr(oldCommonMarginalRelief)}</td>
                </tr>
              ) : null}
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">Surcharge</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.newRegime.surcharge)}</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.surcharge)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.surcharge)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-foreground">4% Cess</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.newRegime.cess)}</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.cess)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.cess)}
                </td>
              </tr>
              <tr className="bg-muted/20 font-semibold text-foreground">
                <td className="px-4 py-2.5">Total income tax</td>
                <td className="px-4 py-2.5 tabular-nums">{formatInr(entry.newRegime.totalTax)}</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeNoDeductions.totalTax)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {formatInr(entry.oldRegimeCommonDeductions.totalTax)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          * Illustrative scenario uses ₹1,50,000 §80C (now s.123), ₹25,000 §80D (now s.126), and
          ₹50,000 §80CCD(1B) (now s.124(3)). Your actual deductions (including HRA) may differ.
        </p>
      </section>

      <section aria-labelledby="salary-insights" className="space-y-3">
        <h2 id="salary-insights" className="text-xl font-semibold tracking-tight">
          Key takeaways at {entry.level.label}
        </h2>
        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          {entry.bandInsights.map((p) => (
            <p key={p.slice(0, 48)}>{p}</p>
          ))}
        </div>
      </section>

      <section aria-labelledby="slab-tables" className="space-y-4">
        <h2 id="slab-tables" className="text-xl font-semibold tracking-tight">
          Slab-by-slab tax breakdown
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <SlabTable
            title={`New regime slabs (${formatInr(entry.newRegime.ordinaryTaxableIncome)} taxable)`}
            rows={entry.newRegime.slabBreakdown}
          />
          <SlabTable
            title={`Old regime slabs (${formatInr(entry.oldRegimeNoDeductions.ordinaryTaxableIncome)} taxable, no extra ded.)`}
            rows={entry.oldRegimeNoDeductions.slabBreakdown}
          />
        </div>
      </section>

      <section aria-labelledby="salary-faqs" className="space-y-3 border-t pt-8">
        <h2 id="salary-faqs" className="text-lg font-semibold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="divide-y rounded-xl border bg-card">
          {entry.faqs.map((faq) => (
            <details key={faq.question} className="group px-4 py-1">
              <summary className="cursor-pointer list-none py-3 text-sm font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                <span className="flex items-start justify-between gap-3">
                  <span>{faq.question}</span>
                  <span
                    className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-45"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="pr-8 pb-3 text-sm leading-relaxed text-muted-foreground">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      <nav
        aria-label="Adjacent salary levels"
        className="flex flex-wrap items-center justify-between gap-3 border-t pt-6"
      >
        {prevEntry ? (
          <Link
            to={prevEntry.level.path}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {prevEntry.level.label} salary
          </Link>
        ) : (
          <span />
        )}
        {nextEntry ? (
          <Link
            to={nextEntry.level.path}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            {nextEntry.level.label} salary
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
      </nav>

      {guides.length > 0 ? (
        <section aria-labelledby="salary-guides" className="space-y-3 border-t pt-6">
          <h2 id="salary-guides" className="text-lg font-semibold tracking-tight">
            Related guides
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {guides.map((g) => (
              <Link
                key={g.slug}
                to={g.path}
                className="group flex items-start justify-between gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-foreground">{g.shortTitle}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{g.description}</p>
                </div>
                <ArrowUpRight
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <p className="border-t pt-6 text-xs text-muted-foreground">
        Estimate, not tax advice — assumes resident below age 60, salary income only.{' '}
        <Link
          to={METHODOLOGY_PATH}
          className="font-medium text-primary underline underline-offset-4"
        >
          How Finpal estimates
        </Link>
        .
      </p>
    </article>
  )
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-foreground">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  )
}

function SlabTable({ title, rows }: { title: string; rows: SlabTaxBreakdown[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full border-collapse text-left text-xs">
        <caption className="border-b bg-muted/40 px-3 py-2 text-left font-semibold text-foreground">
          {title}
        </caption>
        <thead>
          <tr className="border-b bg-muted/20 text-muted-foreground">
            <th className="px-3 py-2 font-medium">Slab</th>
            <th className="px-3 py-2 font-medium">Rate</th>
            <th className="px-3 py-2 text-right font-medium">Tax</th>
          </tr>
        </thead>
        <tbody className="divide-y text-muted-foreground">
          {rows.map((row) => (
            <tr key={`${row.from}-${row.to ?? 'top'}`}>
              <td className="px-3 py-2 text-foreground">{formatSlabRange(row)}</td>
              <td className="px-3 py-2 tabular-nums">{Math.round(row.rate * 100)}%</td>
              <td className="px-3 py-2 text-right tabular-nums text-foreground">
                {formatInr(row.taxInSlab)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
