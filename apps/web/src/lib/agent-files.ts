/**
 * Machine-readable discovery files for agentic search (SEO Phase E):
 * llms.txt, llms-full.txt, tools.json — generated from TOOL_META / content.
 */

// Relative imports: also loaded from vite.config (no `@/*` alias).
import { GUIDES } from '../guides/registry'
import { SALARY_LEVELS } from '../salary/levels'
import { getAllSalaryEntries } from '../salary/registry'
import { getToolContent } from '../tools/content'
import { TOOL_META, TOOL_ORDER, type ToolId, type ToolMeta } from '../tools/registry'
import { formatInr } from './format'
import { METHODOLOGY_PATH } from './methodology'
import { SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN, absoluteUrl } from './site'

export type ToolsJsonTool = {
  id: ToolId
  name: string
  shortName: string
  path: string
  url: string
  description: string
  seoDescription: string
  category: ToolMeta['category']
  highlights?: string[]
}

export type ToolsJsonCatalog = {
  name: string
  url: string
  description: string
  financialYear: string
  privacy: string
  disclaimer: string
  tools: ToolsJsonTool[]
}

const TAX_YEAR_NOTE =
  'Tax year 2026–27 (1 Apr 2026 – 31 Mar 2027, the first year under the Income-tax Act, 2025; formerly called FY 2026–27 / AY 2027–28) unless a tool page says otherwise.'
const PRIVACY_NOTE =
  'All calculations run in the browser. Finpal does not upload user financial inputs to a server; optional saves use localStorage on this device only.'
const DISCLAIMER_NOTE =
  'Estimates and planning sketches only — not tax, legal, investment, or lending advice. Verify with a qualified professional or official sources.'

function toolLine(meta: ToolMeta): string {
  return `- [${meta.name}](${absoluteUrl(meta.path)}): ${meta.description}`
}

/** Short llms.txt (site summary + tool links + guides). */
export function buildLlmsTxt(): string {
  const tools = TOOL_ORDER.map((id) => toolLine(TOOL_META[id])).join('\n')
  const guides = GUIDES.map((g) => `- [${g.title}](${absoluteUrl(g.path)}): ${g.description}`).join(
    '\n',
  )

  return `# ${SITE_NAME}

> ${SITE_DESCRIPTION}

${SITE_NAME} is a private, on-device finance toolkit for Indian taxpayers and planners.
Production: ${SITE_ORIGIN}/

## Tools

${tools}

## Guides & references

${guides}

## Tax by salary (₹5 lakh – ₹1 crore)

- [Income tax by salary (tax year 2026–27)](${absoluteUrl('/salary')}): Computed old vs new regime comparison and break-even deductions across ${SALARY_LEVELS.length} salary levels.

## Further reading

- Full tool blurbs: ${absoluteUrl('/llms-full.txt')}
- Structured catalog: ${absoluteUrl('/tools.json')}
- HTML sitemap: ${absoluteUrl('/sitemap.xml')}
- Human tool index: ${absoluteUrl('/tools')}
- Guides index: ${absoluteUrl('/guides')}
- Salary tax index: ${absoluteUrl('/salary')}
- Assumptions and out-of-scope list: ${absoluteUrl(METHODOLOGY_PATH)}

## Scope and limits

- ${TAX_YEAR_NOTE}
- ${DISCLAIMER_NOTE}
- ${PRIVACY_NOTE}
- No account required. No cloud sync of calculator inputs.
`
}

/** Longer llms-full.txt with Phase C intro paragraphs per tool. */
export function buildLlmsFullTxt(): string {
  const sections = TOOL_ORDER.map((id) => {
    const meta = TOOL_META[id]
    const content = getToolContent(id)
    const body = content.paragraphs.map((p) => p).join('\n\n')
    const covers = content.covers.map((c) => `  - ${c}`).join('\n')
    const notCovered = content.doesNotCover.map((c) => `  - ${c}`).join('\n')
    return `## ${meta.name}

URL: ${absoluteUrl(meta.path)}

${body}

Covers:
${covers}

Does not cover:
${notCovered}

${content.disclaimer}
`
  }).join('\n')

  const guideSections = GUIDES.map((g) => {
    const intro = g.intro.join('\n\n')
    return `## ${g.title}\n\nURL: ${absoluteUrl(g.path)}\n\n${intro}\n\n${g.disclaimer}\n`
  }).join('\n')

  const salarySummary = [
    '## Income tax by salary (tax year 2026–27)',
    '',
    `URL: ${absoluteUrl('/salary')}`,
    '',
    ...getAllSalaryEntries().map(
      (s) =>
        `- [${s.level.label}](${absoluteUrl(s.level.path)}): New ${formatInr(s.newRegime.totalTax)} · Old (no extra ded.) ${formatInr(s.oldRegimeNoDeductions.totalTax)} · Break-even ded. ${formatInr(s.breakEvenExtraDeductions)}`,
    ),
    '',
  ].join('\n')

  return `# ${SITE_NAME} — full tool notes

> ${SITE_DESCRIPTION}

Production: ${SITE_ORIGIN}/

${PRIVACY_NOTE}

${DISCLAIMER_NOTE}

${TAX_YEAR_NOTE}

${sections}
${guideSections}
${salarySummary}
## Related files

- Short summary: ${absoluteUrl('/llms.txt')}
- Assumptions and out-of-scope list: ${absoluteUrl(METHODOLOGY_PATH)}
- JSON catalog: ${absoluteUrl('/tools.json')}
`
}

export function buildToolsCatalog(): ToolsJsonCatalog {
  return {
    name: SITE_NAME,
    url: `${SITE_ORIGIN}/`,
    description: SITE_DESCRIPTION,
    financialYear: '2026-27',
    privacy: PRIVACY_NOTE,
    disclaimer: DISCLAIMER_NOTE,
    tools: TOOL_ORDER.map((id) => {
      const t = TOOL_META[id]
      return {
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        path: t.path,
        url: absoluteUrl(t.path),
        description: t.description,
        seoDescription: t.seoDescription,
        category: t.category,
        ...(t.highlights ? { highlights: [...t.highlights] } : {}),
      }
    }),
  }
}

/** Pretty-printed tools.json for agents and integrators. */
export function buildToolsJson(): string {
  return `${JSON.stringify(buildToolsCatalog(), null, 2)}\n`
}
