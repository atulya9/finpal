import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { GUIDE_META } from '@/guides/meta'
import { GUIDE_CATEGORY_LABELS } from '@/guides/types'
import { METHODOLOGY_PATH } from '@/lib/methodology'

export function GuidesIndexPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Guides &amp; references</h1>
        <p className="text-muted-foreground">
          Worked examples and statutory references for tax year 2026–27 under the Income-tax Act,
          2025 — paired directly with Finpal’s on-device calculators.
        </p>
      </div>

      <Link
        to="/salary"
        className="group flex items-start justify-between gap-4 rounded-2xl border border-primary/25 bg-accent/40 p-5 transition-colors hover:border-primary/50 hover:bg-accent/60"
      >
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            Salary tax tables
          </p>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Income tax by salary (₹5 lakh – ₹1 crore)
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            26 computed old vs new regime breakdowns, slab tables, and downloadable break-even CSV
            for tax year 2026–27.
          </p>
        </div>
        <ArrowUpRight
          className="mt-1 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
          aria-hidden="true"
        />
      </Link>

      <div className="grid gap-4">
        {GUIDE_META.map((guide) => (
          <Link
            key={guide.slug}
            to={guide.path}
            className="group flex items-start justify-between gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-accent/40"
          >
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-full border border-primary/20 bg-accent px-2.5 py-0.5 font-medium text-primary">
                  {GUIDE_CATEGORY_LABELS[guide.category]}
                </span>
                <span>Updated {guide.updatedAt}</span>
                <span>·</span>
                <span>{guide.readingMinutes} min read</span>
              </div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {guide.title}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{guide.description}</p>
            </div>
            <ArrowUpRight
              className="mt-1 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        Estimates and educational sketches only — not tax or investment advice.{' '}
        <Link
          to={METHODOLOGY_PATH}
          className="font-medium text-primary underline underline-offset-4"
        >
          How Finpal estimates
        </Link>
        .
      </p>
    </div>
  )
}
