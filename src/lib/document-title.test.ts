import { describe, expect, it } from 'vitest'
import { TOOL_META } from '@/tools/registry'
import { SITE_TITLE } from '@/lib/site'
import { documentTitleForPath } from './document-title'

describe('documentTitleForPath', () => {
  it('uses site title on home', () => {
    expect(documentTitleForPath('/')).toBe(SITE_TITLE)
  })

  it('names tools and settings pages from SEO fields', () => {
    expect(documentTitleForPath('/tools')).toBe('All finance tools · Finpal')
    expect(documentTitleForPath('/settings')).toBe('Settings · Finpal')
    expect(documentTitleForPath('/tools/income-tax')).toBe(
      TOOL_META['income-tax'].seoTitle,
    )
    expect(documentTitleForPath('/tools/capital-gains')).toBe(
      TOOL_META['capital-gains'].seoTitle,
    )
    expect(documentTitleForPath('/tools/take-home')).toBe(
      TOOL_META['take-home'].seoTitle,
    )
    expect(documentTitleForPath('/tools/fire')).toBe(TOOL_META.fire.seoTitle)
    expect(documentTitleForPath('/tools/step-up-sip')).toBe(
      TOOL_META['step-up-sip'].seoTitle,
    )
    expect(documentTitleForPath('/tools/loan-emi')).toBe(
      TOOL_META['loan-emi'].seoTitle,
    )
    expect(documentTitleForPath('/tools/hra')).toBe(TOOL_META.hra.seoTitle)
    expect(documentTitleForPath('/tools/advance-tax')).toBe(
      TOOL_META['advance-tax'].seoTitle,
    )
  })

  it('ignores trailing slashes', () => {
    expect(documentTitleForPath('/tools/')).toBe('All finance tools · Finpal')
  })
})
