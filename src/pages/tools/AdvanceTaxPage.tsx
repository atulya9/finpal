import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import {
  AdvanceTaxFormProvider,
  AdvanceTaxInputsCard,
} from '@/components/advance-tax/AdvanceTaxForm'
import {
  AdvanceTaxResultDetails,
  AdvanceTaxResultSummary,
} from '@/components/advance-tax/AdvanceTaxResults'
import { toAdvanceTaxInput, type AdvanceTaxFormValues } from '@/components/advance-tax/schema'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import { TransferAppliedBanner } from '@/components/tools/TransferAppliedBanner'
import { loadAdvanceTaxValues, saveAdvanceTaxValues } from '@/lib/advance-tax-storage'
import { formatInr } from '@/lib/format'
import {
  applyAdvanceTaxTransfer,
  consumeToolTransfer,
  toConsumedNotice,
  type ConsumedTransfer,
} from '@/lib/tool-transfer'
import { computeAdvanceTax } from '@/advance-tax'

function loadWithTransfer(): {
  values: AdvanceTaxFormValues
  notice: ConsumedTransfer | null
} {
  const base = loadAdvanceTaxValues()
  const transfer = consumeToolTransfer('advance-tax')
  if (!transfer) return { values: base, notice: null }
  const values = applyAdvanceTaxTransfer(base, transfer)
  saveAdvanceTaxValues(values)
  return { values, notice: toConsumedNotice(transfer) }
}

export function AdvanceTaxPage() {
  const [boot] = useState(loadWithTransfer)
  const [values, setValues] = useState<AdvanceTaxFormValues>(boot.values)
  const [transferNotice, setTransferNotice] = useState<ConsumedTransfer | null>(boot.notice)

  const saveDebounced = useDebouncedSave(saveAdvanceTaxValues)

  const handleChange = useCallback(
    (next: AdvanceTaxFormValues) => {
      setValues(next)
      saveDebounced(next)
    },
    [saveDebounced],
  )

  const result = useMemo(() => computeAdvanceTax(toAdvanceTaxInput(values)), [values])
  const hasTax = values.estimatedTotalTax > 0

  return (
    <AdvanceTaxFormProvider initialValues={boot.values} onChange={handleChange}>
      <div className="flex flex-col gap-10 pb-[5.5rem] lg:pb-0">
        <ToolPageHeader
          title="Advance tax"
          description={
            <>
              Plan quarterly advance tax for FY {result.financialYear} (AY {result.assessmentYear}).
              See instalments and a line-by-line interest estimate under Sections 234B and 234C. Get
              a tax figure from the{' '}
              <Link
                to="/tools/income-tax"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                income tax calculator
              </Link>{' '}
              and use the <span className="font-medium text-foreground">Next step</span> callout
              there.
            </>
          }
        />

        {transferNotice ? (
          <TransferAppliedBanner
            notice={transferNotice}
            onDismiss={() => setTransferNotice(null)}
          />
        ) : null}

        <ToolSplit
          inputs={<AdvanceTaxInputsCard />}
          result={<AdvanceTaxResultSummary result={result} hasTax={hasTax} />}
        />

        {hasTax ? <AdvanceTaxResultDetails result={result} /> : null}

        <ToolExplainer toolId="advance-tax" />
        <ToolDock label="Advance tax" amount={formatInr(result.advanceTaxBase)} />
      </div>
    </AdvanceTaxFormProvider>
  )
}
