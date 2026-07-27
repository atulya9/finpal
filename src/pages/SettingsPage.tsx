import { useCallback, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTheme } from '@/hooks/useTheme'
import {
  clearCalculatorValues,
  hasSavedCalculatorValues,
} from '@/lib/calculator-storage'
import { clearCalculatorUiState } from '@/lib/calculator-ui-storage'
import {
  clearTakeHomeValues,
  hasSavedTakeHomeValues,
} from '@/lib/take-home-storage'
import { clearHraValues, hasSavedHraValues } from '@/lib/hra-storage'
import {
  clearAdvanceTaxValues,
  hasSavedAdvanceTaxValues,
} from '@/lib/advance-tax-storage'
import {
  clearCapitalGainsValues,
  hasSavedCapitalGainsValues,
} from '@/lib/capital-gains-storage'
import { clearFireValues, hasSavedFireValues } from '@/lib/fire-storage'
import {
  clearStepUpSipValues,
  hasSavedStepUpSipValues,
} from '@/lib/step-up-sip-storage'
import {
  clearLoanEmiValues,
  hasSavedLoanEmiValues,
} from '@/lib/loan-emi-storage'
import { clearToolTransfer } from '@/lib/tool-transfer'

export function SettingsPage() {
  const { theme, resolved } = useTheme()
  const [hasCalculatorData, setHasCalculatorData] = useState(() => hasSavedCalculatorValues())
  const [hasTakeHomeData, setHasTakeHomeData] = useState(() => hasSavedTakeHomeValues())
  const [hasHraData, setHasHraData] = useState(() => hasSavedHraValues())
  const [hasAdvanceTaxData, setHasAdvanceTaxData] = useState(() => hasSavedAdvanceTaxValues())
  const [hasCapitalGainsData, setHasCapitalGainsData] = useState(() =>
    hasSavedCapitalGainsValues(),
  )
  const [hasFireData, setHasFireData] = useState(() => hasSavedFireValues())
  const [hasStepUpSipData, setHasStepUpSipData] = useState(() => hasSavedStepUpSipValues())
  const [hasLoanEmiData, setHasLoanEmiData] = useState(() => hasSavedLoanEmiValues())
  const [clearedMessage, setClearedMessage] = useState<string | null>(null)

  const handleClearAll = useCallback(() => {
    clearCalculatorValues()
    clearCalculatorUiState()
    clearTakeHomeValues()
    clearHraValues()
    clearAdvanceTaxValues()
    clearCapitalGainsValues()
    clearFireValues()
    clearStepUpSipValues()
    clearLoanEmiValues()
    clearToolTransfer()
    setHasCalculatorData(false)
    setHasTakeHomeData(false)
    setHasHraData(false)
    setHasAdvanceTaxData(false)
    setHasCapitalGainsData(false)
    setHasFireData(false)
    setHasStepUpSipData(false)
    setHasLoanEmiData(false)
    setClearedMessage(
      'All saved calculator inputs were cleared. Reopen a tool to start from defaults.',
    )
  }, [])

  const hasAny =
    hasCalculatorData ||
    hasTakeHomeData ||
    hasHraData ||
    hasAdvanceTaxData ||
    hasCapitalGainsData ||
    hasFireData ||
    hasStepUpSipData ||
    hasLoanEmiData

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Manage appearance and on-device data. Everything stays in this browser.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Choose light, dark, or match your system. Preference is saved on this device
            (localStorage).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Current: <span className="font-medium text-foreground">{theme}</span>
            {theme === 'system' ? <span> (resolved to {resolved})</span> : null}
          </p>
          <ThemeToggle variant="segmented" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data & privacy</CardTitle>
          <CardDescription>
            Tool inputs are saved automatically on this device so they survive a page refresh.
            Nothing is uploaded to a server.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>
              Income tax:{' '}
              <span className="font-medium text-foreground">
                {hasCalculatorData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              Take-home salary:{' '}
              <span className="font-medium text-foreground">
                {hasTakeHomeData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              HRA exemption:{' '}
              <span className="font-medium text-foreground">
                {hasHraData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              Advance tax:{' '}
              <span className="font-medium text-foreground">
                {hasAdvanceTaxData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              Capital gains:{' '}
              <span className="font-medium text-foreground">
                {hasCapitalGainsData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              FIRE:{' '}
              <span className="font-medium text-foreground">
                {hasFireData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              Step-up SIP:{' '}
              <span className="font-medium text-foreground">
                {hasStepUpSipData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
            <li>
              Loan EMI:{' '}
              <span className="font-medium text-foreground">
                {hasLoanEmiData ? 'saved inputs found' : 'no saved inputs'}
              </span>
            </li>
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={!hasAny}
            onClick={handleClearAll}
          >
            <Trash2 className="size-3.5" />
            Clear all saved calculator data
          </Button>
          {clearedMessage ? (
            <p className="text-xs text-muted-foreground">{clearedMessage}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
