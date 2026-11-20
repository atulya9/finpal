import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Landmark,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CATALOG_BLURB, CATALOG_GROUPS } from '@/components/tools/catalog'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { getToolMeta } from '@/tools/registry'

const GROUP_DETAILS: Record<string, { description: string; icon: typeof Landmark }> = {
  Tax: { description: 'Plan what you owe.', icon: Landmark },
  Pay: { description: 'Make sense of your money.', icon: Wallet },
  Investing: { description: 'Put your future into numbers.', icon: TrendingUp },
}

export function HomePage() {
  return (
    <div className="pb-2">
      <div className="grid gap-10 pt-2 pb-12 sm:pt-4 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-12 lg:pb-14">
        <section aria-labelledby="home-heading" className="min-w-0">
          <p className="mb-5 flex items-center gap-2.5 text-xs font-semibold tracking-[0.12em] text-primary uppercase">
            <span className="h-px w-7 bg-primary/60" aria-hidden="true" />A little clarity for your
            money
          </p>
          <h1
            id="home-heading"
            className="max-w-[16ch] text-[2.5rem] leading-[1.08] font-semibold tracking-[-0.045em] text-balance sm:text-5xl xl:text-[3.5rem]"
          >
            Tax, salary, and loan calculators for India.
          </h1>
          <p className="mt-5 max-w-[29rem] text-base leading-relaxed text-muted-foreground sm:text-lg">
            A private sketch of tax, pay, a loan, or savings goals. All data stays on device.
          </p>
          <a href="#calculators" className={cn(buttonVariants({ size: 'lg' }), 'mt-7 gap-3 px-5')}>
            Browse calculators
            <ArrowDown className="size-4" aria-hidden="true" />
          </a>
        </section>

        <section
          aria-labelledby="tracker-heading"
          className="relative isolate grid min-w-0 grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-center gap-4 rounded-[1.75rem] border border-primary/15 bg-accent/40 p-4 sm:gap-6 sm:p-6"
        >
          <div className="min-w-0 py-1">
            <p className="mb-3 inline-flex rounded-full border border-primary/15 bg-background px-3 py-1 text-[10px] font-semibold whitespace-nowrap text-primary shadow-sm sm:text-[11px]">
              Coming soon
            </p>
            <p className="text-[10px] font-semibold tracking-[0.14em] text-primary uppercase sm:text-[11px]">
              Finpal mobile
            </p>
            <h2
              id="tracker-heading"
              className="mt-3 text-[1.4rem] leading-[1.18] font-semibold tracking-tight sm:text-[1.75rem]"
            >
              Everyday expenses.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              A separate phone app for spending, accounts, and budgets.
            </p>
            <p className="mt-5 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              On-device &amp; private
            </p>
          </div>

          <figure className="w-full max-w-[14rem] justify-self-end">
            <img
              src="/tracker-activity-light.png"
              alt="Finpal expense tracker with spending, accounts, labels, and budgets"
              width={1206}
              height={2622}
              className="w-full rounded-[1.3rem] border border-foreground/10 shadow-[0_14px_30px_-12px_rgba(0,0,0,0.35)] dark:hidden"
            />
            <img
              src="/tracker-activity-dark.png"
              alt="Finpal expense tracker with spending, accounts, labels, and budgets"
              width={1206}
              height={2622}
              className="hidden w-full rounded-[1.3rem] border border-foreground/10 shadow-[0_14px_30px_-12px_rgba(0,0,0,0.6)] dark:block"
            />
          </figure>
        </section>
      </div>

      <section aria-labelledby="calculators" className="border-t border-border pt-8 sm:pt-9">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div>
            <h2
              id="calculators"
              className="scroll-mt-24 text-2xl font-semibold tracking-tight sm:text-[1.75rem]"
            >
              The calculators
            </h2>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              Eight calculators, ready when you are.
            </p>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-[11px] font-medium whitespace-nowrap text-muted-foreground">
            Tax year 2026–27 · estimates
          </span>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          {CATALOG_GROUPS.map((group) => {
            const details = GROUP_DETAILS[group.label]
            const Icon = details.icon
            return (
              <div
                key={group.label}
                className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                    <Icon className="size-[19px]" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-base font-semibold tracking-tight">{group.label}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{details.description}</p>
                  </div>
                </div>
                <ul className="mt-5 divide-y divide-border">
                  {group.ids.map((id) => {
                    const tool = getToolMeta(id)
                    return (
                      <li key={id}>
                        <Link
                          to={tool.path}
                          className="group -mx-2 flex min-h-[5.5rem] items-center justify-between gap-4 rounded-lg px-2 py-4 transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">{tool.shortName}</span>
                            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                              {CATALOG_BLURB[id]}
                            </span>
                          </span>
                          <ArrowUpRight
                            className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Estimates only. Not tax, legal, or lending advice.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link
              to="/salary"
              className="inline-flex items-center gap-2 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Tax by salary
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              to="/guides"
              className="inline-flex items-center gap-2 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Tax &amp; finance guides
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              to="/tools"
              className="inline-flex items-center gap-2 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              All calculators
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
