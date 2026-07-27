import { describe, expect, it } from 'vitest'
import { documentTitleForPath } from './document-title'

describe('documentTitleForPath', () => {
  it('uses site title on home', () => {
    expect(documentTitleForPath('/')).toBe('Finpal — Indian finance tools')
  })

  it('names tools and settings pages', () => {
    expect(documentTitleForPath('/tools')).toBe('Tools · Finpal')
    expect(documentTitleForPath('/settings')).toBe('Settings · Finpal')
    expect(documentTitleForPath('/tools/income-tax')).toBe(
      'Income tax calculator · Finpal',
    )
    expect(documentTitleForPath('/tools/capital-gains')).toBe('Capital gains · Finpal')
    expect(documentTitleForPath('/tools/take-home')).toBe('Take-home salary · Finpal')
    expect(documentTitleForPath('/tools/fire')).toBe('FIRE calculator · Finpal')
    expect(documentTitleForPath('/tools/step-up-sip')).toBe('Step-up SIP · Finpal')
    expect(documentTitleForPath('/tools/loan-emi')).toBe('Loan EMI · Finpal')
  })

  it('ignores trailing slashes', () => {
    expect(documentTitleForPath('/tools/')).toBe('Tools · Finpal')
  })
})
