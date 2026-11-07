import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { HraFormProvider, HraInputsCard } from '@/components/hra/HraForm'
import { toHraInput, type HraFormValues } from '@/components/hra/schema'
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
import { loadHraValues, saveHraValues } from '@/lib/hra-storage'
import { formatInr } from '@/lib/format'
import { buildHraToIncomeTaxTransfer } from '@/lib/tool-transfer'
import { computeHraExemption } from '@/hra'

const LIMIT_LABELS = {
  actualHra: 'Actual HRA received',
  rentMinus10: 'Rent paid − 10% of salary',
  percentOfSalary: 'City % of salary',
} as const

export function HraPage() {
  const [initialValues] = useState(() => loadHraValues())
  const [values, setValues] = useState<HraFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveHraValues)

  const handleChange = useCallback(
    (next: HraFormValues) => {
      setValues(next)
      saveDebounced(next)
    },
    [saveDebounced],
  )

  const result = useMemo(() => computeHraExemption(toHraInput(values)), [values])
  const hasInputs =
    values.basicAnnual > 0 || values.hraReceivedAnnual > 0 || values.rentPaidAnnual > 0

  return (
    <HraFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex flex-col gap-10 pb-[5.5rem] lg:pb-0">
        <ToolPageHeader
          title="HRA exemption"
          description={
            <>
              Calculate house rent allowance exemption under §10(13A) (now Sch. III (11)) and Rule
              2A (now Rule 279) (old tax regime). For full tax liability, use the{' '}
              <Link
                to="/tools/income-tax"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                income tax calculator
              </Link>
              .
            </>
          }
        />

        <ToolSplit
          inputs={<HraInputsCard />}
          result={
            <section className="space-y-4">
              <ResultSectionHeader title="Exemption result" />

              {hasInputs ? (
                <ResultHero
                  toolId="hra"
                  badge="Estimate"
                  badgeIcon={Building2}
                  label="Exempt HRA (annual)"
                  amount={formatInr(result.exemptHra)}
                  subtitle={
                    <>
                      Taxable HRA {formatInr(result.taxableHra)} ·{' '}
                      {result.cityType === 'metro' ? 'Metro 50%' : 'Non-metro 40%'}
                    </>
                  }
                  stats={[
                    { label: 'Salary (Rule 279)', value: formatInr(result.salaryForHra) },
                    { label: 'HRA received', value: formatInr(result.hraReceived) },
                  ]}
                >
                  <HandoffCallout
                    target="income-tax"
                    title="Next: full tax estimate"
                    description="Carry HRA, rent, and basic into the income tax calculator"
                    buttonLabel="Open income tax"
                    buildTransfer={() => buildHraToIncomeTaxTransfer(values)}
                  />
                </ResultHero>
              ) : (
                <EmptyResult>Enter basic, HRA, and rent above to see the exemption.</EmptyResult>
              )}
            </section>
          }
        />

        {hasInputs ? (
          <section className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Three-leg comparison</CardTitle>
                  <CardDescription>
                    Exemption is the least of these (Rule 279, formerly Rule 2A)
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  <DetailRow
                    label="1. Actual HRA received"
                    value={formatInr(result.actualHra)}
                    highlight={result.limitingFactors.includes('actualHra')}
                  />
                  <DetailRow
                    label="2. Rent − 10% of salary"
                    value={formatInr(result.rentMinus10PercentSalary)}
                    highlight={result.limitingFactors.includes('rentMinus10')}
                  />
                  <DetailRow
                    label={
                      result.cityType === 'metro'
                        ? '3. 50% of salary (8 metros)'
                        : '3. 40% of salary (non-metro)'
                    }
                    value={formatInr(result.percentOfSalary)}
                    highlight={result.limitingFactors.includes('percentOfSalary')}
                  />
                  <DetailRow label="Exempt HRA" value={formatInr(result.exemptHra)} strong />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Summary</CardTitle>
                  <CardDescription>What stays taxable from HRA</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  <DetailRow label="HRA received" value={formatInr(result.hraReceived)} />
                  <DetailRow
                    label="Exempt under §10(13A)"
                    value={`− ${formatInr(result.exemptHra)}`}
                  />
                  <DetailRow label="Taxable HRA" value={formatInr(result.taxableHra)} strong />
                  <DetailRow label="Rent paid" value={formatInr(result.rentPaid)} />
                  {result.limitingFactors.length > 0 && (
                    <p className="pt-2 text-xs text-muted-foreground">
                      Limited by: {result.limitingFactors.map((f) => LIMIT_LABELS[f]).join(' · ')}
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
          </section>
        ) : null}

        <ToolExplainer toolId="hra" />
        <ToolDock label="HRA exemption" amount={formatInr(result.exemptHra)} />
      </div>
    </HraFormProvider>
  )
}
