import { ToolCatalog } from '@/components/tools/ToolCatalog'

export function ToolsIndexPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <h1 className="text-3xl font-semibold tracking-tight">Finance tools</h1>
      <p className="mt-2 text-muted-foreground">
        Estimates for tax year 2026–27. A result can pre-fill another calculator on this device.
      </p>
      <ToolCatalog />
    </div>
  )
}
