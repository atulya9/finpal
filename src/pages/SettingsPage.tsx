import { useEffect, useState } from 'react'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTheme } from '@/hooks/useTheme'
import { db } from '@/lib/db'

export function SettingsPage() {
  const { theme, resolved } = useTheme()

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
            Choose light, dark, or match your system. Preference is saved on this device.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Current: <span className="font-medium text-foreground">{theme}</span>
            {theme === 'system' ? (
              <span> (resolved to {resolved})</span>
            ) : null}
          </p>
          <ThemeToggle variant="segmented" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Local storage</CardTitle>
          <CardDescription>
            Profiles and saved calculations use IndexedDB via Dexie. Export / import will be added
            later.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StorageStats />
        </CardContent>
      </Card>
    </div>
  )
}

function StorageStats() {
  const [counts, setCounts] = useState({ profiles: 0, snapshots: 0 })

  useEffect(() => {
    void (async () => {
      const [profiles, snapshots] = await Promise.all([
        db.profiles.count(),
        db.snapshots.count(),
      ])
      setCounts({ profiles, snapshots })
    })()
  }, [])

  return (
    <ul className="space-y-1 text-sm text-muted-foreground">
      <li>
        Database: <code className="rounded bg-muted px-1.5 py-0.5 text-xs">finpal</code> (IndexedDB)
      </li>
      <li>Profiles saved: {counts.profiles}</li>
      <li>Snapshots saved: {counts.snapshots}</li>
    </ul>
  )
}
