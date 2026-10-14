import { useCallback, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTheme } from '@/hooks/useTheme'
import {
  TOOL_STORAGE_ENTRIES,
  clearAllToolStorage,
  toolStorageSavedMap,
} from '@/lib/tool-storage-registry'

export function SettingsPage() {
  const { theme, setTheme, resolved } = useTheme()
  const [savedById, setSavedById] = useState(() => toolStorageSavedMap())
  const [clearedMessage, setClearedMessage] = useState<string | null>(null)

  const handleClearAll = useCallback(() => {
    if (!window.confirm('Clear all saved calculator inputs on this device?')) return
    clearAllToolStorage()
    setSavedById(toolStorageSavedMap())
    setClearedMessage(
      'All saved calculator inputs were cleared. Reopen a tool to start from defaults.',
    )
  }, [])

  const hasAny = Object.values(savedById).some(Boolean)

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
            Light or dark. Until you choose, this follows your system. Saved on this device.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              Current:{' '}
              <span className="font-medium text-foreground">
                {theme === 'system' ? 'System' : theme === 'light' ? 'Light' : 'Dark'}
              </span>
              {theme === 'system' ? <span> ({resolved})</span> : null}
            </p>
            {theme !== 'system' ? (
              <button
                type="button"
                className="cursor-pointer text-sm font-medium text-primary underline-offset-4 hover:underline"
                onClick={() => setTheme('system')}
              >
                Use system appearance
              </button>
            ) : null}
          </div>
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
            {TOOL_STORAGE_ENTRIES.map((entry) => (
              <li key={entry.id}>
                {entry.label}:{' '}
                <span className="font-medium text-foreground">
                  {savedById[entry.id] ? 'saved inputs found' : 'no saved inputs'}
                </span>
              </li>
            ))}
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
