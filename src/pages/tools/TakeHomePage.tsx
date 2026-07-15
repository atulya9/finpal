import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Wallet } from 'lucide-react'
import {
  TakeHomeFormProvider,
  TakeHomeInputsCard,
} from '@/components/take-home/TakeHomeForm'
import { toTakeHomeInput, type TakeHomeFormValues } from '@/components/take-home/schema'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadTakeHomeValues,
  saveTakeHomeValues,
} from '@/lib/take-home-storage'
import { formatInr } from '@/lib/format'
import { computeTakeHome } from '@/take-home'
import { cn } from '@/lib/utils'

export function TakeHomePage() {
  const [initialValues] = useState(() => loadTakeHomeValues())
  const [values, setValues] = useState<TakeHomeFormValues>(initialValues)

  const handleChange = useCallback((next: TakeHomeFormValues) => {
    setValues(next)
    saveTakeHomeValues(next)
  }, [])

  const result = useMemo(() => computeTakeHome(toTakeHomeInput(values)), [values])
  const hasCtc = values.annualCtc > 0

  return (
    <TakeHomeFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex flex-col gap-10">
        <div>
          <Link
            to="/tools"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Take-home salary</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Estimate monthly in-hand pay from annual CTC after PF, ESI, professional tax, and income
            tax (FY 2026–27). Only the new tax regime is supported for TDS right now — use the{' '}
            <Link to="/tools/income-tax" className="font-medium text-primary underline-offset-4 hover:underline">
              income tax calculator
            </Link>{' '}
            for old regime and full deductions.
          </p>
        </div>

        <TakeHomeInputsCard />

        <section className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
              ≈
            </span>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Take-home estimate
            </h2>
            <span className="h-px flex-1 bg-border" />
          </div>

          {hasCtc ? (
            <>
              <Card className="overflow-hidden border-primary/30">
                <div className="bg-gradient-to-r from-primary to-primary/80 px-5 py-5 text-primary-foreground sm:px-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                        <Wallet className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                          Monthly take-home
                        </p>
                        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                          {formatInr(result.monthlyTakeHome)}
                        </p>
                        <p className="mt-1 text-sm text-primary-foreground/85">
                          ≈ {formatInr(result.annualTakeHome)} per year · new regime TDS
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:min-w-[18rem]">
                      <MiniStat label="Gross" value={formatInr(result.monthlyGross)} />
                      <MiniStat label="CTC / mo" value={formatInr(result.monthlyCtc)} />
                      <MiniStat label="Tax / yr" value={formatInr(result.annualIncomeTax)} />
                    </div>
                  </div>
                </div>
              </Card>

              <div className="grid gap-4 sm:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Earnings (monthly)</CardTitle>
                    <CardDescription>Cash components before employee deductions</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row label="Basic" value={formatInr(result.monthlyBasic)} />
                    <Row
                      label="Other allowance"
                      value={formatInr(result.monthlyOtherAllowance)}
                    />
                    <Row label="Other income" value={formatInr(result.otherIncomeMonthly)} />
                    <Row label="Gross" value={formatInr(result.monthlyGross)} strong />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Deductions (monthly)</CardTitle>
                    <CardDescription>Employee PF, ESI, PT, TDS</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <Row label="Employee PF" value={`− ${formatInr(result.employeePfMonthly)}`} />
                    <Row label="Employee ESI" value={`− ${formatInr(result.employeeEsiMonthly)}`} />
                    <Row
                      label="Professional tax"
                      value={`− ${formatInr(result.professionalTaxMonthly)}`}
                    />
                    <Row
                      label="Income tax (TDS est.)"
                      value={`− ${formatInr(result.monthlyTds)}`}
                    />
                    <Row label="Take-home" value={formatInr(result.monthlyTakeHome)} strong />
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Non-cash CTC (monthly)</CardTitle>
                  <CardDescription>Usually in CTC, not paid as monthly cash</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm sm:max-w-md">
                  <Row label="Employer PF" value={formatInr(result.employerPfMonthly)} />
                  <Row label="Employer NPS" value={formatInr(result.employerNpsMonthly)} />
                  <Row label="Employer ESI" value={formatInr(result.employerEsiMonthly)} />
                </CardContent>
              </Card>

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
              Enter annual CTC above to see take-home estimate.
            </div>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          Estimates only — not payroll or Form 16. Only the new tax regime is supported for TDS.
          Your inputs stay on this device.
        </p>
      </div>
    </TakeHomeFormProvider>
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
}: {
  label: string
  value: string
  strong?: boolean
}) {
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
