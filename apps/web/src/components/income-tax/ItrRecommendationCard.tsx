import { FileText, Info } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { FORM_LABELS, type ItrForm, type ItrRecommendation } from '@/itr-recommender'

const FORM_BLURBS: Record<ItrForm, string> = {
  'ITR-1': 'Salary, ≤2 house properties, other sources, LTCG under §112A (now s.198) ≤ ₹1.25L',
  'ITR-2': 'No business income — capital gains, foreign assets, high income, etc.',
  'ITR-3': 'Business/profession (regular books) or complex cases',
  'ITR-4': 'Presumptive business under §44AD / §44ADA / §44AE (now s.58) within limits',
}

interface ItrRecommendationCardProps {
  recommendation: ItrRecommendation
  provisional?: boolean
  ascertainabilityNote?: string
}

export function ItrRecommendationCard({
  recommendation,
  provisional = false,
  ascertainabilityNote,
}: ItrRecommendationCardProps) {
  const { recommended, formLabel, summary, reasons, disqualifications, eligibleForms, notes } =
    recommendation

  return (
    <Card className="overflow-hidden border-primary/30 shadow-md shadow-primary/5">
      <div className="bg-gradient-to-r from-primary via-primary/90 to-primary/70 px-5 py-4 text-primary-foreground sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
              <FileText className="size-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary-foreground/75">
                {provisional ? 'Likely form' : 'File with'}
              </p>
              <p className="mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">{formLabel}</p>
              <p className="mt-1 text-sm text-primary-foreground/85">{summary}</p>
            </div>
          </div>
          <div className="rounded-xl bg-white/15 px-4 py-3 text-sm backdrop-blur-sm sm:max-w-xs">
            <p className="text-xs font-medium text-primary-foreground/70">What it covers</p>
            <p className="mt-0.5 leading-snug text-primary-foreground/95">
              {FORM_BLURBS[recommended]}
            </p>
          </div>
        </div>
      </div>

      <CardHeader className="pb-2 pt-5">
        <CardTitle className="text-base">How we chose this</CardTitle>
        <CardDescription>
          Based on the income profile and situations you entered above.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {provisional && (
          <div className="flex gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
            <p>
              Use the <strong className="text-foreground">Additional information</strong> section
              above if you have capital gains, business income, more than two house properties,
              foreign assets, or are a company director — that can change this suggestion.
            </p>
          </div>
        )}

        {ascertainabilityNote && !provisional && (
          <p className="text-sm text-muted-foreground">{ascertainabilityNote}</p>
        )}

        <div>
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Form ladder
          </p>
          <div className="flex flex-wrap gap-2">
            {(['ITR-1', 'ITR-4', 'ITR-2', 'ITR-3'] as ItrForm[]).map((form) => {
              const eligible = eligibleForms.includes(form)
              const isRec = form === recommended
              return (
                <span
                  key={form}
                  className={cn(
                    'inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                    isRec &&
                      'border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/30',
                    !isRec && eligible && 'border-primary/25 bg-primary/5 text-foreground',
                    !isRec &&
                      !eligible &&
                      'border-transparent bg-muted text-muted-foreground line-through opacity-50',
                  )}
                >
                  {FORM_LABELS[form]}
                </span>
              )
            })}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Why this form
            </p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {reasons.map((reason) => (
                <li key={reason} className="flex gap-2.5">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          {disqualifications.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Simpler forms blocked by
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {disqualifications.map((d) => (
                  <li key={d.code} className="flex gap-2.5">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive/80" />
                    <span>
                      {d.message}{' '}
                      <span className="text-xs opacity-80">({d.blocks.join(', ')})</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <div className="space-y-1">
            {notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
