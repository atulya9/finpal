import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { Wallet } from 'lucide-react'
import {
  TakeHomeFormProvider,
  TakeHomeInputsCard,
} from '@/components/take-home/TakeHomeForm'
import { toTakeHomeInput, type TakeHomeFormValues } from '@/components/take-home/schema'
import { DetailRow } from '@/components/tools/DetailRow'
import { EmptyResult } from '@/components/tools/EmptyResult'
import { HandoffCallout } from '@/components/tools/HandoffCallout'
import { ResultHero } from '@/components/tools/ResultHero'
import { ResultSectionHeader } from '@/components/tools/ResultSectionHeader'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  loadTakeHomeValues,
  saveTakeHomeValues,
} from '@/lib/take-home-storage'
import { formatInr } from '@/lib/format'
import { buildTakeHomeToIncomeTaxTransfer } from '@/lib/tool-transfer'
import { computeTakeHome } from '@/take-home'

export function TakeHomePage() {
  const [initialValues] = useState(() => loadTakeHomeValues())
  const [values, setValues] = useState<TakeHomeFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveTakeHomeValues)

  const handleChange = useCallback((next: TakeHomeFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeTakeHome(toTakeHomeInput(values)), [values])
  const hasCtc = values.annualCtc > 0

  return (
    <TakeHomeFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex flex-col gap-10 pb-[5.5rem] lg:pb-0">
        <ToolPageHeader
          title="Take-home salary"
          description={
            <>
              Estimate monthly in-hand pay from annual CTC after PF, ESI, professional tax, and income
              tax (FY 2026–27). Only the new tax regime is supported for TDS right now — use the{' '}
              <Link
                to="/tools/income-tax"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                income tax calculator
              </Link>{' '}
              for old regime and full deductions.
            </>
          }
        />

        <ToolSplit
          inputs={<TakeHomeInputsCard />}
          result={
        <section className="space-y-4">
          <ResultSectionHeader title="Take-home estimate" />

          {hasCtc ? (
              <ResultHero
                badge="Estimate"
                badgeIcon={Wallet}
                label="Monthly take-home"
                amount={formatInr(result.monthlyTakeHome)}
                subtitle={
                  <>≈ {formatInr(result.annualTakeHome)} per year · new regime TDS</>
                }
                stats={[
                  { label: 'Gross', value: formatInr(result.monthlyGross) },
                  { label: 'CTC / mo', value: formatInr(result.monthlyCtc) },
                  { label: 'Tax / yr', value: formatInr(result.annualIncomeTax) },
                ]}
              >
                <HandoffCallout
                  target="income-tax"
                  title="Next: compare old vs new regime"
                  description="Carry CTC, age, professional tax, and employer NPS into income tax"
                  buttonLabel="Open income tax"
                  buildTransfer={() => buildTakeHomeToIncomeTaxTransfer(values)}
                />
              </ResultHero>
          ) : (
            <EmptyResult>Enter annual CTC above to see take-home estimate.</EmptyResult>
          )}
        </section>
          }
        />

        {hasCtc ? (
          <section className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Earnings (monthly)</CardTitle>
                    <CardDescription>Cash components before employee deductions</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <DetailRow label="Basic" value={formatInr(result.monthlyBasic)} />
                    <DetailRow
                      label="Other allowance"
                      value={formatInr(result.monthlyOtherAllowance)}
                    />
                    <DetailRow label="Other income" value={formatInr(result.otherIncomeMonthly)} />
                    <DetailRow label="Gross" value={formatInr(result.monthlyGross)} strong />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Deductions (monthly)</CardTitle>
                    <CardDescription>Employee PF, ESI, PT, TDS</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <DetailRow
                      label="Employee PF"
                      value={`− ${formatInr(result.employeePfMonthly)}`}
                    />
                    <DetailRow
                      label="Employee ESI"
                      value={`− ${formatInr(result.employeeEsiMonthly)}`}
                    />
                    <DetailRow
                      label="Professional tax"
                      value={`− ${formatInr(result.professionalTaxMonthly)}`}
                    />
                    <DetailRow
                      label="Income tax (TDS est.)"
                      value={`− ${formatInr(result.monthlyTds)}`}
                    />
                    <DetailRow
                      label="Take-home"
                      value={formatInr(result.monthlyTakeHome)}
                      strong
                    />
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Non-cash CTC (monthly)</CardTitle>
                  <CardDescription>Usually in CTC, not paid as monthly cash</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm sm:max-w-md">
                  <DetailRow label="Employer PF" value={formatInr(result.employerPfMonthly)} />
                  <DetailRow label="Employer NPS" value={formatInr(result.employerNpsMonthly)} />
                  <DetailRow label="Employer ESI" value={formatInr(result.employerEsiMonthly)} />
                </CardContent>
              </Card>

              {result.notes.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
          </section>
        ) : null}

        <ToolExplainer toolId="take-home" />
        <ToolDock label="Monthly in-hand" amount={formatInr(result.monthlyTakeHome)} />
      </div>
    </TakeHomeFormProvider>
  )
}
