import { useEffect } from 'react'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import {
  METHODOLOGY_INTRO,
  METHODOLOGY_REPORT_TEXT,
  METHODOLOGY_REPORT_URL,
  METHODOLOGY_SECTIONS,
  METHODOLOGY_UPDATED,
  WHO_BUILDS_FINPAL,
  type MethodologySection,
} from '@/lib/methodology'

/** /methodology: assumptions and out-of-scope list behind every result (#253). */
export function MethodologyPage() {
  // Reached from the disclaimer under a result, usually far down a tool page; the app
  // keeps scroll position across routes, so start at the top unless a #section is targeted.
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [])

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

      {/* Who builds Finpal (#181): set WHO_BUILDS_FINPAL in lib/methodology.ts. */}
      {WHO_BUILDS_FINPAL ? <Section section={WHO_BUILDS_FINPAL} /> : null}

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
      </div>
    </section>
  )
}
