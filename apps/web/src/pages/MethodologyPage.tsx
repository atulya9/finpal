import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import {
  METHODOLOGY_INTRO,
  METHODOLOGY_REPORT_TEXT,
  METHODOLOGY_REPORT_URL,
  METHODOLOGY_SECTIONS,
  METHODOLOGY_UPDATED,
  RULE_CHANGELOG,
  WHO_BUILDS_FINPAL,
  type MethodologySection,
} from '@/lib/methodology'

/** /methodology: assumptions and out-of-scope list behind every result (#253). */
export function MethodologyPage() {
  const { hash } = useLocation()

  // Reached from disclaimers/guides via /methodology#assumptions or #changelog; React Router
  // does not auto-scroll hashes, so scroll the target element into view after mount.
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView()
      return
    }
    window.scrollTo(0, 0)
  }, [hash])

  return (
    <article className="max-w-3xl space-y-8">
      <ToolPageHeader
        title="How Finpal estimates"
        description={`Assumptions and limits · last updated ${METHODOLOGY_UPDATED}`}
      />
      <p className="text-sm leading-relaxed text-muted-foreground">{METHODOLOGY_INTRO}</p>

      {METHODOLOGY_SECTIONS.map((section) => (
        <Section key={section.id} section={section} />
      ))}

      {WHO_BUILDS_FINPAL ? <Section section={WHO_BUILDS_FINPAL} /> : null}

      <section id="changelog" className="scroll-mt-20 space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Rule-change changelog</h2>
        <ul className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
          {RULE_CHANGELOG.map((entry) => (
            <li key={entry.date} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
              <span className="shrink-0 font-mono text-xs font-medium text-foreground sm:pt-0.5">
                {entry.date}
              </span>
              <span>{entry.summary}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="report" className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Found a mistake?</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {METHODOLOGY_REPORT_TEXT}{' '}
          <a
            href={METHODOLOGY_REPORT_URL}
            className="font-medium text-primary underline underline-offset-4"
          >
            Open an issue
          </a>
          .
        </p>
      </section>
    </article>
  )
}

function Section({ section }: { section: MethodologySection }) {
  return (
    <section id={section.id} className="scroll-mt-20 space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
        {section.paragraphs?.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {section.bullets ? (
          <ul className="list-disc space-y-1.5 pl-5">
            {section.bullets.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        {section.links && section.links.length > 0 ? (
          <ul className="space-y-1 pt-1">
            {section.links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline underline-offset-4"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}
