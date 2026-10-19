import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import {
  PRIVACY_CONTACT_URL,
  PRIVACY_EFFECTIVE_DATE,
  PRIVACY_INTRO,
  PRIVACY_SECTIONS,
} from '@/lib/privacy-policy'

export function PrivacyPage() {
  return (
    <article className="max-w-3xl space-y-8">
      <ToolPageHeader
        title="Privacy policy"
        description={`Effective date: ${PRIVACY_EFFECTIVE_DATE}`}
      />
      <p className="text-sm leading-relaxed text-muted-foreground">{PRIVACY_INTRO}</p>

      {PRIVACY_SECTIONS.map((section) => (
        <section key={section.title} className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
          <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
      ))}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Contact</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          For privacy questions, open an issue on{' '}
          <a
            href={PRIVACY_CONTACT_URL}
            className="font-medium text-primary underline underline-offset-4"
          >
            Finpal’s GitHub repository
          </a>
          . Issues are public; do not include bank texts or other private financial details.
        </p>
      </section>
    </article>
  )
}
