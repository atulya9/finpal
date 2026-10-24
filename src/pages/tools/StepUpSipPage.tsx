import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import {
  StepUpSipFormProvider,
  StepUpSipInputsCard,
} from '@/components/step-up-sip/StepUpSipForm'
import {
  StepUpSipResultDetails,
  StepUpSipResultSummary,
} from '@/components/step-up-sip/StepUpSipResults'
import {
  toStepUpSipInput,
  type StepUpSipFormValues,
} from '@/components/step-up-sip/schema'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import {
  loadStepUpSipValues,
  saveStepUpSipValues,
} from '@/lib/step-up-sip-storage'
import { formatInr } from '@/lib/format'
import { computeStepUpSip } from '@/step-up-sip'

export function StepUpSipPage() {
  const [initialValues] = useState(() => loadStepUpSipValues())
  const [values, setValues] = useState<StepUpSipFormValues>(initialValues)

  const saveDebounced = useDebouncedSave(saveStepUpSipValues)

  const handleChange = useCallback((next: StepUpSipFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeStepUpSip(toStepUpSipInput(values)), [values])
  const hasAmounts = values.monthlySip > 0 || values.initialCorpus > 0
  const hasTenure = values.years != null && values.years > 0
  const hasPlan = hasAmounts && hasTenure
  const showReal =
    values.showInflationAdjusted &&
    values.inflationPercent != null &&
    values.inflationPercent > 0

  const canSendToFire = hasAmounts

  return (
    <StepUpSipFormProvider initialValues={initialValues} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-40 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Step-up SIP</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Project corpus growth when your monthly SIP increases once a year. Assumed constant
            returns — not a guarantee. For multi-goal planning see the{' '}
            <Link
              to="/tools/fire"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              FIRE calculator
            </Link>
            .
          </p>
        </div>

        <ToolSplit
          inputs={<StepUpSipInputsCard />}
          result={
            <StepUpSipResultSummary
              result={result}
              values={values}
              hasPlan={hasPlan}
              hasAmounts={hasAmounts}
              hasTenure={hasTenure}
              showReal={showReal}
              canSendToFire={canSendToFire}
            />
          }
        />

        {hasPlan ? <StepUpSipResultDetails result={result} showReal={showReal} /> : null}

        <ToolExplainer toolId="step-up-sip" />
        <ToolDock
          label={showReal ? 'Maturity in today’s ₹' : 'Maturity'}
          amount={formatInr(showReal ? result.maturityValueReal : result.maturityValue)}
          shares={
            hasPlan
              ? [
                  {
                    id: 'invested',
                    name: 'Invested',
                    amount: formatInr(showReal ? result.totalOutlayReal : result.totalOutlay),
                    weight: Math.max(0, showReal ? result.totalOutlayReal : result.totalOutlay),
                  },
                  {
                    id: 'gains',
                    name:
                      (showReal ? result.estimatedGainsReal : result.estimatedGains) < 0
                        ? 'Shortfall'
                        : 'Gains',
                    amount: formatInr(
                      Math.abs(showReal ? result.estimatedGainsReal : result.estimatedGains),
                    ),
                    weight: Math.max(
                      0,
                      showReal ? result.estimatedGainsReal : result.estimatedGains,
                    ),
                  },
                ]
              : undefined
          }
        />
      </div>
    </StepUpSipFormProvider>
  )
}
