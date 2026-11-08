import { describe, expect, it } from 'vitest'
import { TAX_CONCEPTS_2026_27 } from './taxConcepts'
import {
  ACT_1961_TO_2025,
  act2025Label,
  isAct1961Section,
  sectionRef,
  type Act1961Section,
} from './taxSections'

describe('ACT_1961_TO_2025', () => {
  it('formats old and new references together', () => {
    expect(sectionRef('80C')).toBe('§80C (now s.123)')
    expect(sectionRef('80CCD(1B)')).toBe('§80CCD(1B) (now s.124(3))')
    expect(sectionRef('10(13A)')).toBe('§10(13A) (now Sch. III (11))')
    expect(act2025Label('234C')).toBe('s.425')
  })

  it('pins the sections the website cites', () => {
    const pinned: Partial<Record<Act1961Section, string>> = {
      '80C': '123',
      '80CCD(1B)': '124(3)',
      '80CCD(2)': '124(1)',
      '80D': '126',
      '80E': '129',
      '80G': '133',
      '87A': '156',
      '10(13A)': 'Sch. III (11)',
      '10(5)': 'Sch. III (8)',
      '16(iii)': '19(1)',
      '24(b)': '22(1)(b)',
      '111A': '196',
      '112A': '198',
      '115BAC': '202',
      '208': '404',
      '234B': '424',
      '234C': '425',
    }
    for (const [old, now] of Object.entries(pinned)) {
      expect(ACT_1961_TO_2025[old as Act1961Section].act2025, old).toBe(now)
    }
  })

  it('agrees with every 2026-27 concept that cites both Acts', () => {
    for (const concept of TAX_CONCEPTS_2026_27) {
      const { act1961, act2025 } = concept.sections
      if (!act1961 || !act2025) continue
      for (const old of act1961.split(' / ')) {
        expect(isAct1961Section(old), `${concept.id}: ${old} missing from map`).toBe(true)
        if (!isAct1961Section(old)) continue
        // A concept may cite a narrower sub-section, e.g. 153(2)(b) within s.153.
        expect(act2025.startsWith(ACT_1961_TO_2025[old].act2025), concept.id).toBe(true)
      }
    }
  })

  it('rejects unknown sections', () => {
    expect(isAct1961Section('80C')).toBe(true)
    expect(isAct1961Section('80Z')).toBe(false)
    expect(isAct1961Section('toString')).toBe(false)
  })
})
