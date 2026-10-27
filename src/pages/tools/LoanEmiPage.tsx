import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { LoanEmiFormProvider, LoanEmiInputsCard } from '@/components/loan-emi/LoanEmiForm'
import { LoanEmiResultDetails, LoanEmiResultSummary } from '@/components/loan-emi/LoanEmiResults'
import {
  tenureMonthsFromForm,
  toLoanEmiInput,
  type LoanEmiFormValues,
} from '@/components/loan-emi/schema'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { loadLoanEmiValues, saveLoanEmiValues } from '@/lib/loan-emi-storage'
import { formatInr } from '@/lib/format'
import { computeLoanEmi } from '@/loan-emi'

export function LoanEmiPage() {
  const [initialValues] = useState(() => loadLoanEmiValues())
  const [values, setValues] = useState<LoanEmiFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveLoanEmiValues)

  const handleChange = useCallback(
    (next: LoanEmiFormValues) => {
      setValues(next)
      saveDebounced(next)
    },
    [saveDebounced],
  )

  const result = useMemo(() => computeLoanEmi(toLoanEmiInput(values)), [values])
  const months = tenureMonthsFromForm(values)
  const hasPrincipal = values.principal > 0
  const hasTenure = months > 0
  const hasPlan = hasPrincipal && hasTenure

  const showRevisedEmi =
    result.prepaymentImpact === 'reduceEmi' &&
    result.totalPrepayments > 0 &&
    result.revisedEmi < result.emi

  return (
    <LoanEmiFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-[5.5rem] lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Loan EMI</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Estimate monthly EMI, total interest, and a year-wise amortization sketch for a fixed
            reducing-balance loan. Planning only — not a bank quote. Compare monthly outflow with
            the{' '}
            <Link
              to="/tools/take-home"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              take-home salary
            </Link>{' '}
            tool.
          </p>
        </div>

        <ToolSplit
          inputs={<LoanEmiInputsCard />}
          result={
            <LoanEmiResultSummary
              result={result}
              values={values}
              hasPlan={hasPlan}
              hasPrincipal={hasPrincipal}
              hasTenure={hasTenure}
              showRevisedEmi={showRevisedEmi}
            />
          }
        />

        {hasPlan ? <LoanEmiResultDetails result={result} /> : null}

        <ToolExplainer toolId="loan-emi" />
        <ToolDock
          label={showRevisedEmi ? 'Revised EMI' : 'Monthly EMI'}
          amount={formatInr(showRevisedEmi ? result.revisedEmi : result.emi)}
        />
      </div>
    </LoanEmiFormProvider>
  )
}
