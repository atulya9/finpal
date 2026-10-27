import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import {
  CapitalGainsFormProvider,
  CapitalGainsInputsCard,
} from '@/components/capital-gains/CapitalGainsForm'
import {
  CapitalGainsResultDetails,
  CapitalGainsResultSummary,
} from '@/components/capital-gains/CapitalGainsResults'
import { toCapitalGainsInput, type CapitalGainsFormValues } from '@/components/capital-gains/schema'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { loadCapitalGainsValues, saveCapitalGainsValues } from '@/lib/capital-gains-storage'
import { formatInr } from '@/lib/format'
import { computeCapitalGains } from '@/capital-gains'

export function CapitalGainsPage() {
  const [initialValues] = useState(() => loadCapitalGainsValues())
  const [values, setValues] = useState<CapitalGainsFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveCapitalGainsValues)

  const handleChange = useCallback(
    (next: CapitalGainsFormValues) => {
      setValues(next)
      saveDebounced(next)
    },
    [saveDebounced],
  )

  const result = useMemo(() => computeCapitalGains(toCapitalGainsInput(values)), [values])
  const hasActivity =
    values.lines.some(
      (l) => l.saleValue > 0 || l.costOfAcquisition > 0 || l.transferExpenses > 0,
    ) ||
    values.otherEquityLtcgThisYear > 0 ||
    values.broughtForwardStcl > 0 ||
    values.broughtForwardLtcl > 0

  return (
    <CapitalGainsFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-40 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Capital gains</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Estimate tax on disposals for FY {result.financialYear} (AY {result.assessmentYear}).
            Choose the asset class so holding periods match the law: more than 12 months for listed
            equity / equity MF, more than 24 months for unlisted shares, property, and gold/bonds;
            debt MF bought on/after 1 Apr 2023 is always short-term. Equity bought before 1 Feb 2018
            may need tax COA (grandfathering) in Cost — see per-sale hints. For full return tax
            (incl. salary), use the{' '}
            <Link
              to="/tools/income-tax"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              income tax calculator
            </Link>
            .
          </p>
        </div>

        <ToolSplit
          layout="stack"
          inputs={<CapitalGainsInputsCard />}
          result={<CapitalGainsResultSummary result={result} hasActivity={hasActivity} />}
        />

        {hasActivity ? <CapitalGainsResultDetails result={result} values={values} /> : null}

        <ToolExplainer toolId="capital-gains" />
        <ToolDock
          label="Tax to pay"
          amount={formatInr(result.totalTax)}
          shares={
            hasActivity
              ? [
                  {
                    id: 'stcg',
                    name: 'Short-term',
                    amount: formatInr(result.taxEquityStcg + result.taxOtherStcg),
                    weight: Math.max(0, result.taxEquityStcg + result.taxOtherStcg),
                  },
                  {
                    id: 'ltcg',
                    name: 'Long-term',
                    amount: formatInr(result.taxEquityLtcg + result.taxOtherLtcg),
                    weight: Math.max(0, result.taxEquityLtcg + result.taxOtherLtcg),
                  },
                ]
              : undefined
          }
          hint={
            hasActivity && result.cess > 0 ? `Includes ${formatInr(result.cess)} cess` : undefined
          }
        />
      </div>
    </CapitalGainsFormProvider>
  )
}
