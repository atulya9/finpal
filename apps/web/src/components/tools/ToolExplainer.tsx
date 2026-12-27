import { Link } from 'react-router-dom'
import { getGuideMetasForTool } from '@/guides/meta'
import { METHODOLOGY_PATH } from '@/lib/methodology'
import { getToolContent } from '@/tools/content'
import type { ToolId } from '@/tools/registry'

/**
 * Crawlable about + FAQ block for a tool page (SEO Phase C).
 * Content lives in `src/tools/content.ts` for reuse (JSON-LD, future prerender).
 */
export function ToolExplainer({ toolId }: { toolId: ToolId }) {
  const content = getToolContent(toolId)
  const relatedGuides = getGuideMetasForTool(toolId)
  const headingId = `about-${toolId}`
  const faqHeadingId = `faq-${toolId}`

  return (
    <section className="space-y-8 border-t border-border/80 pt-10" aria-labelledby={headingId}>
      <div className="max-w-3xl space-y-4">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          {content.aboutTitle}
        </h2>
        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          {content.paragraphs.map((p) => (
            <p key={p.slice(0, 48)}>{p}</p>
          ))}
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">What it covers</h3>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              {content.covers.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">What it does not</h3>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              {content.doesNotCover.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="max-w-3xl space-y-3" aria-labelledby={faqHeadingId}>
        <h2 id={faqHeadingId} className="text-lg font-semibold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="divide-y rounded-xl border bg-card">
          {content.faqs.map((faq) => (
            <details key={faq.question} className="group px-4 py-1">
              <summary className="cursor-pointer list-none py-3 text-sm font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                <span className="flex items-start justify-between gap-3">
                  <span>{faq.question}</span>
                  <span
                    className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-45"
                    aria-hidden
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="pb-3 pr-8 text-sm leading-relaxed text-muted-foreground">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </div>

      <div className="max-w-3xl space-y-4">
        {relatedGuides.length > 0 ? (
          <div className="space-y-2 pb-2">
            <h3 className="text-sm font-semibold text-foreground">Related guides</h3>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              {relatedGuides.map((g) => (
                <li key={g.slug}>
                  <Link
                    to={g.path}
                    className="font-medium text-foreground/85 underline underline-offset-4 hover:text-primary"
                  >
                    {g.shortTitle}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            Rules last reviewed:{' '}
            <span className="font-medium text-foreground">{content.rulesLastReviewed}</span>
            {' · '}
            <Link
              to={`${METHODOLOGY_PATH}#changelog`}
              className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
            >
              Rule-change log
            </Link>
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Primary sources</h3>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {content.sources.map((src) => (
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

        <p className="text-xs text-muted-foreground">
          {content.disclaimer}{' '}
          <Link
            to={METHODOLOGY_PATH}
            className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
          >
            Assumptions and limits
          </Link>
        </p>
      </div>
    </section>
  )
}
