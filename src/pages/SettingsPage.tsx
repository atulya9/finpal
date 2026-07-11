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

export function SettingsPage() {
  const { theme, resolved } = useTheme()
  const [hasCalculatorData, setHasCalculatorData] = useState(() => hasSavedCalculatorValues())
  const [clearedMessage, setClearedMessage] = useState<string | null>(null)

  const handleClearCalculator = useCallback(() => {
    clearCalculatorValues()
    clearCalculatorUiState()
    setHasCalculatorData(false)
    setClearedMessage(
      'Saved income tax inputs and section open/closed prefs were cleared. Open the calculator again to start from defaults.',
    )
  }, [])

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
            Income tax calculator inputs are saved automatically on this device so they survive a
            page refresh. Nothing is uploaded to a server.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Status:{' '}
            <span className="font-medium text-foreground">
              {hasCalculatorData ? 'Saved calculator inputs found' : 'No saved calculator inputs'}
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={!hasCalculatorData}
            onClick={handleClearCalculator}
          >
            <Trash2 className="size-3.5" />
            Clear saved calculator inputs
          </Button>
          {clearedMessage ? (
            <p className="text-xs text-muted-foreground">{clearedMessage}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
