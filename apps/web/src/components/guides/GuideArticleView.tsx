import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Download, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getGuideBySlug } from '@/guides/registry'
import { GUIDE_CATEGORY_LABELS, type GuideBlock, type GuideEntry } from '@/guides/types'
import { METHODOLOGY_PATH } from '@/lib/methodology'
import { cn } from '@/lib/utils'
import { getToolMeta } from '@/tools/registry'

function downloadCsv(filename: string, contents: string) {
  const blob = new Blob([contents], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function GuideArticleView({ guide }: { guide: GuideEntry }) {
  const [tableQuery, setTableQuery] = useState('')
  const hasSearchableTable = useMemo(
    () => guide.sections.some((s) => s.blocks.some((b) => b.type === 'table' && b.searchable)),
    [guide.sections],
  )
  const relatedGuideEntries = useMemo(
    () =>
      guide.relatedGuides
        .map((slug) => getGuideBySlug(slug))
        .filter((g): g is GuideEntry => Boolean(g)),
    [guide.relatedGuides],
  )

  return (
    <article className="mx-auto max-w-3xl space-y-10 pb-6">
      <header className="space-y-4">
        <Link
          to="/guides"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All guides
        </Link>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full border border-primary/20 bg-accent px-2.5 py-0.5 font-medium text-primary">
            {GUIDE_CATEGORY_LABELS[guide.category]}
          </span>
          <span>Updated {guide.updatedAt}</span>
          <span>·</span>
          <span>{guide.readingMinutes} min read</span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{guide.title}</h1>
        <p className="text-base leading-relaxed text-muted-foreground">{guide.description}</p>

        {guide.csvExport ? (
          <div className="pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer gap-2"
              onClick={() => downloadCsv(guide.csvExport!.filename, guide.csvExport!.buildCsv())}
            >
              <Download className="size-3.5" aria-hidden="true" />
              {guide.csvExport.label}
            </Button>
          </div>
        ) : null}
      </header>

      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
        {guide.intro.map((p) => (
          <p key={p.slice(0, 48)}>{p}</p>
        ))}
      </div>

      {guide.sections.length > 2 ? (
        <nav aria-label="On this page" className="rounded-xl border bg-card/60 p-4">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            In this guide
          </p>
          <ol className="mt-2.5 space-y-1.5 text-sm">
            {guide.sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-foreground/85 underline-offset-4 hover:text-primary hover:underline"
                >
                  {section.heading}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      {hasSearchableTable ? (
        <div className="space-y-1.5">
          <label htmlFor="guide-table-filter" className="text-xs font-medium text-muted-foreground">
            Filter sections or topics (e.g. 80C, HRA, 112A, s.123)
          </label>
          <div className="relative max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="guide-table-filter"
              value={tableQuery}
              onChange={(e) => setTableQuery(e.target.value)}
              placeholder="Search section number or keyword…"
              className="pl-9"
            />
          </div>
        </div>
      ) : null}

      <div className="space-y-10">
        {guide.sections.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-20 space-y-4">
            <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>
            <div className="space-y-4">
              {section.blocks.map((block, index) => (
                <BlockRenderer key={`${section.id}-${index}`} block={block} filter={tableQuery} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {guide.faqs.length > 0 ? (
        <section aria-labelledby="guide-faqs" className="space-y-3 border-t pt-8">
          <h2 id="guide-faqs" className="text-lg font-semibold tracking-tight">
            Frequently asked questions
          </h2>
          <div className="divide-y rounded-xl border bg-card">
            {guide.faqs.map((faq) => (
              <details key={faq.question} className="group px-4 py-1">
                <summary className="cursor-pointer list-none py-3 text-sm font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                  <span className="flex items-start justify-between gap-3">
                    <span>{faq.question}</span>
                    <span
                      className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-45"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="pr-8 pb-3 text-sm leading-relaxed text-muted-foreground">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      {guide.relatedTools.length > 0 ? (
        <section aria-labelledby="related-tools" className="space-y-3 border-t pt-8">
          <h2 id="related-tools" className="text-lg font-semibold tracking-tight">
            Try the calculators
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {guide.relatedTools.map((toolId) => {
              const tool = getToolMeta(toolId)
              return (
                <Link
                  key={tool.id}
                  to={tool.path}
                  className="group flex items-start justify-between gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-foreground">{tool.name}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {tool.description}
                    </p>
                  </div>
                  <ArrowUpRight
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                    aria-hidden="true"
                  />
                </Link>
              )
            })}
          </div>
        </section>
      ) : null}

      {relatedGuideEntries.length > 0 ? (
        <section aria-labelledby="related-guides" className="space-y-3 border-t pt-8">
          <h2 id="related-guides" className="text-lg font-semibold tracking-tight">
            Related guides
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {relatedGuideEntries.map((rel) => (
              <Link
                key={rel.slug}
                to={rel.path}
                className="group flex items-start justify-between gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-foreground">{rel.shortTitle}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{rel.description}</p>
                </div>
                <ArrowUpRight
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <footer className="space-y-3 border-t pt-6 text-xs text-muted-foreground">
        {guide.sources.length > 0 ? (
          <div className="space-y-1.5">
            <p className="font-semibold text-foreground">Primary sources</p>
            <ul className="list-disc space-y-1 pl-5">
              {guide.sources.map((src) => (
                <li key={src.label}>
                  {src.url.startsWith('/') ? (
                    <Link
                      to={src.url}
                      className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
                    >
                      {src.label}
                    </Link>
                  ) : (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
                    >
                      {src.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p>
          {guide.disclaimer}{' '}
          <Link
            to={METHODOLOGY_PATH}
            className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
          >
            How Finpal estimates
          </Link>
        </p>
      </footer>
    </article>
  )
}

function BlockRenderer({ block, filter }: { block: GuideBlock; filter: string }) {
  switch (block.type) {
    case 'p':
      return <p className="text-sm leading-relaxed text-muted-foreground">{block.text}</p>
    case 'ul':
      return (
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )
    case 'ol':
      return (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      )
    case 'callout':
      return (
        <div
          className={cn(
            'rounded-xl border p-4 text-sm',
            block.tone === 'warn'
              ? 'border-amber-500/30 bg-amber-500/10'
              : 'border-primary/20 bg-accent/40',
          )}
        >
          <p className="font-semibold text-foreground">{block.title}</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">{block.text}</p>
        </div>
      )
    case 'table': {
      const q = block.searchable ? filter.trim().toLowerCase() : ''
      const rows = q
        ? block.rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(q)))
        : block.rows
      return (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            {block.caption ? (
              <caption className="border-b bg-muted/40 px-4 py-2 text-left text-xs font-medium text-muted-foreground">
                {block.caption}
              </caption>
            ) : null}
            <thead>
              <tr className="border-b bg-muted/30 text-foreground">
                {block.headers.map((header) => (
                  <th key={header} className="px-4 py-2.5 font-semibold whitespace-nowrap">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={block.headers.length}
                    className="px-4 py-4 text-center text-xs text-muted-foreground"
                  >
                    No matching entries in this table.
                  </td>
                </tr>
              ) : (
                rows.map((row, rIdx) => (
                  <tr key={`${rIdx}-${row[0]}`} className="hover:bg-accent/30">
                    {row.map((cell, cIdx) => (
                      <td
                        key={`${rIdx}-${cIdx}`}
                        className={cn(
                          'px-4 py-2.5 align-top text-muted-foreground',
                          cIdx === 0 && 'font-medium text-foreground',
                        )}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )
    }
  }
}
