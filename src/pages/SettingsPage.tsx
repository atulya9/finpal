import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTheme } from '@/hooks/useTheme'

export function SettingsPage() {
  const { theme, resolved } = useTheme()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Manage appearance. Everything stays in this browser.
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
            Calculator inputs live in memory for this session only — refreshing clears them. Theme
            preference is stored locally. Saved profiles and calculation history are not wired up
            yet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No tax data is uploaded to a server. Export / import and on-device save are planned.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
