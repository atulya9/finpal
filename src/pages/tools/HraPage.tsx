import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Building2 } from 'lucide-react'
import { HraFormProvider, HraInputsCard } from '@/components/hra/HraForm'
import { toHraInput, type HraFormValues } from '@/components/hra/schema'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { loadHraValues, saveHraValues } from '@/lib/hra-storage'
import { formatInr } from '@/lib/format'
import { computeHraExemption } from '@/hra'
import { HRA_METRO_CITIES_LABEL } from '@/lib/metro-cities'
import { cn } from '@/lib/utils'

const LIMIT_LABELS = {
  actualHra: 'Actual HRA received',
  rentMinus10: 'Rent paid − 10% of salary',
  percentOfSalary: 'City % of salary',
} as const

export function HraPage() {
  const [initialValues] = useState(() => loadHraValues())
  const [values, setValues] = useState<HraFormValues>(initialValues)

  const handleChange = useCallback((next: HraFormValues) => {
    setValues(next)
    saveHraValues(next)
  }, [])

  const result = useMemo(() => computeHraExemption(toHraInput(values)), [values])
  const hasInputs =
    values.basicAnnual > 0 || values.hraReceivedAnnual > 0 || values.rentPaidAnnual > 0

  return (
    <HraFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex flex-col gap-10">
        <div>
          <Link
            to="/tools"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">HRA exemption</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Calculate house rent allowance exemption under Section 10(13A) and Rule 2A (old tax
            regime). For full tax liability, use the{' '}
            <Link
              to="/tools/income-tax"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              income tax calculator
            </Link>
            .
          </p>
        </div>

        <HraInputsCard />

        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              ≈
            </span>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Exemption result
            </h2>
            <span className="h-px flex-1 bg-border" />
          </div>

          {hasInputs ? (
            <>
              <Card className="overflow-hidden border-primary/30">
                <div className="bg-gradient-to-r from-primary to-primary/80 px-5 py-5 text-primary-foreground sm:px-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                        <Building2 className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                          Exempt HRA (annual)
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                          {formatInr(result.exemptHra)}
                        </p>
                        <p className="mt-1 text-sm text-primary-foreground/85">
                          Taxable HRA {formatInr(result.taxableHra)} ·{' '}
                          {result.cityType === 'metro' ? 'Metro 50%' : 'Non-metro 40%'}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:min-w-[14rem]">
                      <MiniStat label="Salary (Rule 2A)" value={formatInr(result.salaryForHra)} />
                      <MiniStat label="HRA received" value={formatInr(result.hraReceived)} />
                    </div>
                  </div>
                </div>
              </Card>

              <div className="grid gap-4 sm:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Three-leg comparison</CardTitle>
                    <CardDescription>
                      Exemption is the least of these (Section 10(13A) / Rule 2A)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row
                      label="1. Actual HRA received"
                      value={formatInr(result.actualHra)}
                      highlight={result.limitingFactors.includes('actualHra')}
                    />
                    <Row
                      label="2. Rent − 10% of salary"
                      value={formatInr(result.rentMinus10PercentSalary)}
                      highlight={result.limitingFactors.includes('rentMinus10')}
                    />
                    <Row
                      label={
                        result.cityType === 'metro'
                          ? '3. 50% of salary (8 metros)'
                          : '3. 40% of salary (non-metro)'
                      }
                      value={formatInr(result.percentOfSalary)}
                      highlight={result.limitingFactors.includes('percentOfSalary')}
                    />
                    <Row label="Exempt HRA" value={formatInr(result.exemptHra)} strong />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Summary</CardTitle>
                    <CardDescription>What stays taxable from HRA</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row label="HRA received" value={formatInr(result.hraReceived)} />
                    <Row label="Exempt under 10(13A)" value={`− ${formatInr(result.exemptHra)}`} />
                    <Row label="Taxable HRA" value={formatInr(result.taxableHra)} strong />
                    <Row label="Rent paid" value={formatInr(result.rentPaid)} />
                    {result.limitingFactors.length > 0 && (
                      <p className="pt-2 text-xs text-muted-foreground">
                        Limited by:{' '}
                        {result.limitingFactors.map((f) => LIMIT_LABELS[f]).join(' · ')}
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {result.notes.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-dashed bg-muted/30 px-5 py-8 text-center text-sm text-muted-foreground">
              Enter basic, HRA, and rent above to see the exemption.
            </div>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          Estimates only — not tax advice. For FY 2026–27, metro cities for HRA (50% of salary) are{' '}
          {HRA_METRO_CITIES_LABEL}. Landlord PAN may be required when annual rent exceeds the
          statutory threshold. Your inputs stay on this device.
        </p>
      </div>
    </HraFormProvider>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/15 px-2.5 py-2 text-center backdrop-blur-sm">
      <p className="text-[10px] font-medium text-primary-foreground/75">{label}</p>
      <p className="mt-0.5 text-xs font-semibold tabular-nums sm:text-sm">{value}</p>
    </div>
  )
}

function Row({
  label,
  value,
  strong,
  highlight,
}: {
  label: string
  value: string
  strong?: boolean
  highlight?: boolean
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-4 rounded-md px-1 py-0.5',
        strong ? 'font-medium text-foreground' : 'text-muted-foreground',
        highlight && !strong && 'bg-primary/10 text-foreground',
      )}
    >
      <span>
        {label}
        {highlight && !strong ? (
          <span className="ml-1 text-[10px] font-semibold uppercase text-primary">least</span>
        ) : null}
      </span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  )
}
