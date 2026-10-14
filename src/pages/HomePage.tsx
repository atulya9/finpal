import { ToolCatalog } from '@/components/tools/ToolCatalog'

export function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Tax, salary, and loan calculators for India.
      </h1>
      <p className="mt-3 max-w-xl text-base text-muted-foreground sm:text-lg">
        A private sketch of tax, pay, a loan, or savings goals. All data stays on device.
      </p>
      <ToolCatalog />
      <p className="mt-6 text-sm text-muted-foreground">
        Estimates only. Not tax, legal, or lending advice.
      </p>
    </div>
  )
}
