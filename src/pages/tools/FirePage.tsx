import { useCallback, useMemo, useState } from 'react'
import { useDebouncedSave } from '@/hooks/useDebouncedSave'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { FireFormProvider, FireInputsCard } from '@/components/fire/FireForm'
import { FireResultDetails, FireResultSummary } from '@/components/fire/FireResults'
import { toFireInput, type FireFormValues } from '@/components/fire/schema'
import { ToolDock } from '@/components/tools/ToolDock'
import { ToolExplainer } from '@/components/tools/ToolExplainer'
import { ToolSplit } from '@/components/tools/ToolSplit'
import { TransferAppliedBanner } from '@/components/tools/TransferAppliedBanner'
import { loadFireValues, saveFireValues } from '@/lib/fire-storage'
import {
  applyFireTransfer,
  consumeToolTransfer,
  toConsumedNotice,
  type ConsumedTransfer,
} from '@/lib/tool-transfer'
import { computeFire } from '@/fire'

function loadWithTransfer(): {
  values: FireFormValues
  notice: ConsumedTransfer | null
} {
  const base = loadFireValues()
  const transfer = consumeToolTransfer('fire')
  if (!transfer) return { values: base, notice: null }
  const values = applyFireTransfer(base, transfer)
  saveFireValues(values)
  return { values, notice: toConsumedNotice(transfer) }
}

export function FirePage() {
  const [boot] = useState(loadWithTransfer)
  const [values, setValues] = useState<FireFormValues>(boot.values)
  const [transferNotice, setTransferNotice] = useState<ConsumedTransfer | null>(boot.notice)

  const saveDebounced = useDebouncedSave(saveFireValues)

  const handleChange = useCallback((next: FireFormValues) => {
    setValues(next)
    saveDebounced(next)
  }, [saveDebounced])

  const result = useMemo(() => computeFire(toFireInput(values)), [values])
  const hasPlan = values.expenses.length > 0 && values.withdrawalRates.length > 0
  return (
    <FireFormProvider initialValues={boot.values} onChange={handleChange}>
      <div className="flex min-w-0 flex-col gap-10 pb-40 lg:pb-0">
        <div>
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            All tools
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">FIRE calculator</h1>
          <p className="mt-1.5 max-w-2xl text-muted-foreground">
            Model recurring and one-time expenses and investments, optional end dates, multiple
            withdrawal-rate targets, and a growth chart. All figures in today&apos;s rupees —
            planning sketch only, not advice.
          </p>
        </div>

        {transferNotice ? (
          <TransferAppliedBanner
            notice={transferNotice}
            onDismiss={() => setTransferNotice(null)}
          />
        ) : null}

        <ToolSplit
          layout="stack"
          inputs={<FireInputsCard />}
          result={<FireResultSummary result={result} hasPlan={hasPlan} />}
        />

        {hasPlan ? <FireResultDetails result={result} /> : null}

        <ToolExplainer toolId="fire" />
        <ToolDock
          label="FIRE"
          amount={hasPlan ? undefined : '—'}
          figures={
            hasPlan
              ? result.targets.map((target) => {
                  const age =
                    target.yearsToReach != null
                      ? result.currentAge + target.yearsToReach
                      : null
                  const name = target.label.trim()
                    ? `${target.label.trim()} · ${target.ratePercent}%`
                    : `${target.ratePercent}%`
                  return {
                    id: target.id,
                    name,
                    value: age != null ? `Age ${age}` : '—',
                    quiet: age == null,
                  }
                })
              : undefined
          }
        />
      </div>
    </FireFormProvider>
  )
}


