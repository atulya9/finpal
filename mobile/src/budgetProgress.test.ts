import { describe, expect, it } from 'vitest'
import { progressFromSpend } from './budgetProgress'

describe('progressFromSpend', () => {
  it('computes remaining and fill ratio', () => {
    expect(progressFromSpend(800_000, 380_000)).toEqual({
      spentPaise: 380_000,
      remainingPaise: 420_000,
      over: false,
      ratio: 380_000 / 800_000,
    })
  })

  it('marks overspend and clamps the bar to 100%', () => {
    expect(progressFromSpend(100_000, 150_000)).toEqual({
      spentPaise: 150_000,
      remainingPaise: -50_000,
      over: true,
      ratio: 1,
    })
  })

  it('treats a zero limit with spend as full', () => {
    expect(progressFromSpend(0, 50)).toMatchObject({ over: true, ratio: 1 })
  })
})
