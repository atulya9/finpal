import { describe, expect, it } from 'vitest'
import { isTaxYear } from '../taxYear'
import {
  SUPPORTED_TAX_YEARS,
  TAX_CONCEPTS_2026_27,
  TAX_YEAR_2026_27_UNVERIFIED,
  capFor,
  conceptsForTaxYear,
  findConcept,
  type AgeBand,
  type CapProfile,
  type ConceptId,
  type ParentsAgeBand,
  type TaxConcept,
} from './index'

const LAKH = 100_000 * 100 // paise

const ALL_IDS: ConceptId[] = [
  'deduction.investments',
  'deduction.nps-extra',
  'deduction.health-self',
  'deduction.health-parents',
  'deduction.education-loan',
  'deduction.donations',
  'exemption.hra-rent',
  'loan.home-interest',
  'income.salary',
  'income.savings-interest',
  'income.fd-interest',
  'income.freelance',
  'income.dividends',
]

const AGE_BANDS: AgeBand[] = ['under60', '60to80', 'over80']
const PARENT_BANDS: ParentsAgeBand[] = ['none', 'under60', 'over60']
const PROFILES: CapProfile[] = AGE_BANDS.flatMap((ageBand) =>
  PARENT_BANDS.map((parentsAgeBand) => ({ ageBand, parentsAgeBand })),
)
const YOUNG: CapProfile = { ageBand: 'under60', parentsAgeBand: 'none' }
const SENIOR: CapProfile = { ageBand: '60to80', parentsAgeBand: 'none' }
const VERY_SENIOR: CapProfile = { ageBand: 'over80', parentsAgeBand: 'none' }

function concept(id: ConceptId): TaxConcept {
  const found = findConcept('2026-27', id)
  if (!found) throw new Error(`missing ${id}`)
  return found
}

describe('2026-27 concept list', () => {
  it('has exactly the starter set from #119, once each, in order', () => {
    expect(TAX_CONCEPTS_2026_27.map((c) => c.id)).toEqual(ALL_IDS)
  })

  it('ids are meanings (group prefix), never section numbers', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      expect(c.id.startsWith(`${c.group}.`)).toBe(true)
      expect(c.id).not.toMatch(/\d/)
    }
  })

  it('every concept is for 2026-27 and has copy, regimes, feeds and a source', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      expect(c.taxYear).toBe('2026-27')
      expect(isTaxYear(c.taxYear)).toBe(true)
      expect(c.name.trim()).not.toBe('')
      expect(c.help.trim()).not.toBe('')
      expect(c.regimes.length).toBeGreaterThan(0)
      expect(c.feeds.length).toBeGreaterThan(0)
      expect(c.sources.length).toBeGreaterThan(0)
      expect(new Set(c.regimes).size).toBe(c.regimes.length)
      expect(new Set(c.feeds).size).toBe(c.feeds.length)
    }
  })

  it('shows both Act numbers wherever a section applies', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      if (c.cap) {
        expect(c.sections.act1961, c.id).toBeTruthy()
        expect(c.sections.act2025, c.id).toBeTruthy()
      }
    }
    expect(concept('deduction.investments').sections).toEqual({ act1961: '80C', act2025: '123' })
    expect(concept('deduction.nps-extra').sections).toEqual({
      act1961: '80CCD(1B)',
      act2025: '124(3)',
    })
    expect(concept('deduction.health-self').sections.act2025).toBe('126')
    expect(concept('deduction.education-loan').sections).toEqual({ act1961: '80E', act2025: '129' })
    expect(concept('deduction.donations').sections).toEqual({ act1961: '80G', act2025: '133' })
    expect(concept('loan.home-interest').sections).toEqual({
      act1961: '24(b)',
      act2025: '22(1)(b)',
    })
    expect(concept('income.savings-interest').sections.act2025).toBe('153')
  })

  it('outflow for payments, inflow for income', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      expect(c.flow).toBe(c.group === 'income' ? 'inflow' : 'outflow')
    }
  })

  it('deductions, exemptions and home-loan interest count only in the old regime (s.202(2))', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      if (c.group === 'income') {
        expect(c.regimes, c.id).toEqual(['old', 'new'])
      } else {
        expect(c.regimes, c.id).toEqual(['old'])
      }
      if (c.cap) expect(c.cap.regimes, c.id).toEqual(['old'])
    }
  })

  it('HRA rent feeds the HRA calculator', () => {
    expect(concept('exemption.hra-rent').feeds).toContain('hra')
  })

  it('cap amounts are whole rupees in paise', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      const limits = [c.cap?.default, ...(c.cap?.byProfile ?? []).map((r) => r.limit)]
      for (const limit of limits) {
        if (limit?.kind === 'amount') {
          expect(Number.isInteger(limit.paise)).toBe(true)
          expect(limit.paise % 100).toBe(0)
          expect(limit.paise).toBeGreaterThan(0)
        }
      }
    }
  })

  it('a shared group always means the same limit', () => {
    const groups = new Map<string, number>()
    for (const c of TAX_CONCEPTS_2026_27) {
      for (const limit of [c.cap?.default, ...(c.cap?.byProfile ?? []).map((r) => r.limit)]) {
        if (limit?.kind !== 'amount' || !limit.sharedGroup) continue
        const seen = groups.get(limit.sharedGroup)
        if (seen !== undefined) expect(limit.paise).toBe(seen)
        groups.set(limit.sharedGroup, limit.paise)
      }
    }
    expect(groups.get('deposit-interest-senior')).toBe(0.5 * LAKH)
  })

  it('has no open verification gaps after the Finance Act / Rules 2026 recheck', () => {
    expect(TAX_YEAR_2026_27_UNVERIFIED).toEqual([])
    const hra = concept('exemption.hra-rent')
    expect(hra.unverified).toEqual([])
    expect(hra.sources.some((s) => s.doc === 'rules-2026' && s.ref.startsWith('Rule 279'))).toBe(
      true,
    )
  })
})

describe('conceptsForTaxYear / findConcept', () => {
  it('lists supported years', () => {
    expect(SUPPORTED_TAX_YEARS).toEqual(['2026-27'])
    expect(conceptsForTaxYear('2026-27')).toBe(TAX_CONCEPTS_2026_27)
  })

  it('returns nothing for a year without a list', () => {
    expect(conceptsForTaxYear('2025-26')).toEqual([])
    expect(findConcept('2027-28', 'deduction.investments')).toBeUndefined()
  })
})

describe('capFor', () => {
  it('returns null for plain income in either regime', () => {
    for (const id of ['income.salary', 'income.freelance', 'income.dividends'] as const) {
      expect(capFor(concept(id), YOUNG, 'old')).toBeNull()
      expect(capFor(concept(id), YOUNG, 'new')).toBeNull()
    }
  })

  it('gives nothing in the new regime for every capped concept', () => {
    for (const c of TAX_CONCEPTS_2026_27) {
      if (!c.cap) continue
      for (const profile of PROFILES) {
        expect(capFor(c, profile, 'new'), c.id).toEqual({ kind: 'none' })
      }
    }
  })

  it('investments: ₹1.5L for everyone', () => {
    for (const profile of PROFILES) {
      expect(capFor(concept('deduction.investments'), profile, 'old')).toEqual({
        kind: 'amount',
        paise: 1.5 * LAKH,
      })
    }
  })

  it('extra NPS: ₹50k', () => {
    expect(capFor(concept('deduction.nps-extra'), SENIOR, 'old')).toEqual({
      kind: 'amount',
      paise: 0.5 * LAKH,
    })
  })

  it('health, self: ₹25k below 60, ₹50k at 60+', () => {
    const c = concept('deduction.health-self')
    expect(capFor(c, YOUNG, 'old')).toEqual({ kind: 'amount', paise: 0.25 * LAKH })
    expect(capFor(c, SENIOR, 'old')).toEqual({ kind: 'amount', paise: 0.5 * LAKH })
    expect(capFor(c, VERY_SENIOR, 'old')).toEqual({ kind: 'amount', paise: 0.5 * LAKH })
  })

  it('health, parents: depends on parents only', () => {
    const c = concept('deduction.health-parents')
    for (const ageBand of AGE_BANDS) {
      expect(capFor(c, { ageBand, parentsAgeBand: 'none' }, 'old')).toEqual({ kind: 'none' })
      expect(capFor(c, { ageBand, parentsAgeBand: 'under60' }, 'old')).toEqual({
        kind: 'amount',
        paise: 0.25 * LAKH,
      })
      expect(capFor(c, { ageBand, parentsAgeBand: 'over60' }, 'old')).toEqual({
        kind: 'amount',
        paise: 0.5 * LAKH,
      })
    }
  })

  it('education loan unlimited, donations varies, HRA computed', () => {
    expect(capFor(concept('deduction.education-loan'), YOUNG, 'old')).toEqual({
      kind: 'unlimited',
    })
    expect(capFor(concept('deduction.donations'), YOUNG, 'old')).toEqual({ kind: 'varies' })
    expect(capFor(concept('exemption.hra-rent'), YOUNG, 'old')).toEqual({ kind: 'computed' })
  })

  it('home-loan interest: ₹2L', () => {
    expect(capFor(concept('loan.home-interest'), YOUNG, 'old')).toEqual({
      kind: 'amount',
      paise: 2 * LAKH,
    })
  })

  it('deposit interest: ₹10k savings below 60; ₹50k shared savings + FD at 60+', () => {
    const savings = concept('income.savings-interest')
    const fd = concept('income.fd-interest')
    expect(capFor(savings, YOUNG, 'old')).toEqual({ kind: 'amount', paise: 0.1 * LAKH })
    expect(capFor(fd, YOUNG, 'old')).toEqual({ kind: 'none' })
    const shared = { kind: 'amount', paise: 0.5 * LAKH, sharedGroup: 'deposit-interest-senior' }
    for (const profile of [SENIOR, VERY_SENIOR]) {
      expect(capFor(savings, profile, 'old')).toEqual(shared)
      expect(capFor(fd, profile, 'old')).toEqual(shared)
    }
  })

  it('first matching rule wins and a rule needs every listed facet', () => {
    const c: TaxConcept = {
      ...concept('deduction.investments'),
      cap: {
        regimes: ['old'],
        default: { kind: 'none' },
        byProfile: [
          {
            when: { ageBand: ['60to80'], parentsAgeBand: ['over60'] },
            limit: { kind: 'unlimited' },
          },
          { when: { ageBand: ['60to80'] }, limit: { kind: 'varies' } },
          { when: { ageBand: ['60to80'] }, limit: { kind: 'computed' } },
        ],
        note: 'test',
      },
    }
    expect(capFor(c, { ageBand: '60to80', parentsAgeBand: 'over60' }, 'old')).toEqual({
      kind: 'unlimited',
    })
    expect(capFor(c, { ageBand: '60to80', parentsAgeBand: 'none' }, 'old')).toEqual({
      kind: 'varies',
    })
    expect(capFor(c, YOUNG, 'old')).toEqual({ kind: 'none' })
  })
})
