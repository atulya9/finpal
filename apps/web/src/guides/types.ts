// Relative imports: also loaded from vite.config (no `@/*` alias).
import type { ToolId } from '../tools/registry'

export type GuideCategory = 'tax' | 'compliance' | 'investing' | 'reference'

export const GUIDE_CATEGORY_LABELS: Record<GuideCategory, string> = {
  reference: 'Reference',
  tax: 'Income tax',
  compliance: 'Compliance',
  investing: 'Investing & FIRE',
}

export type GuideBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'callout'; tone?: 'info' | 'tip' | 'warn'; title: string; text: string }
  | {
      type: 'table'
      caption?: string
      headers: string[]
      rows: string[][]
      /** When true, UI renders a quick filter input on the guide page. */
      searchable?: boolean
    }

export type GuideSection = {
  id: string
  heading: string
  blocks: GuideBlock[]
}

export type GuideFaq = {
  question: string
  answer: string
}

export type GuideSource = {
  label: string
  url: string
}

export type GuideCsvExport = {
  filename: string
  label: string
  buildCsv: () => string
}

export type GuideEntry = {
  slug: string
  path: string
  title: string
  shortTitle: string
  description: string
  seoTitle: string
  seoDescription: string
  category: GuideCategory
  publishedAt: string
  updatedAt: string
  readingMinutes: number
  relatedTools: ToolId[]
  relatedGuides: string[]
  intro: string[]
  sections: GuideSection[]
  faqs: GuideFaq[]
  sources: GuideSource[]
  disclaimer: string
  csvExport?: GuideCsvExport
}
