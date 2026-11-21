import { describe, expect, it } from 'vitest'
import { computeCapitalGains } from './compute'

/**
 * Golden tests for the capital-gains engine — statute-derived worked examples
 * for Finance (No. 2) Act, 2024 post-23-Jul-2024 rates (§111A now s.196;
 * §112 now s.197; §112A now s.198), intra-head / brought-forward loss set-off
 * (§70 now s.108; §74 now s.111), and §55(2)(ac) (now s.90(7)) grandfathering.
 */

describe('Golden — Capital gains rates, §112A exemption & §70/§74 set-off', () => {
  // Source: Finance (No. 2) Act, 2024 — §112A (now s.198) listed equity LTCG exemption
  // raised to ₹1,25,000 and rate raised to 12.5%; §111A (now s.196) equity STCG rate
  // raised to 20% (effective 23 Jul 2024, continuing in Tax Year 2026–27).
  it('taxes listed equity LTCG above ₹1,25,000 at 12.5% and equity STCG at 20% plus 4% cess', () => {
    const r = computeCapitalGains({
      otherEquityLtcgThisYear: 0,
      lines: [
        {
          id: '1',
          label: 'Listed equity LTCG',
          assetClass: 'listedEquityStt',
          term: 'long',
          saleValue: 625_000,
          costOfAcquisition: 300_000,
          transferExpenses: 0,
        },
        {
          id: '2',
          label: 'Listed equity STCG',
          assetClass: 'listedEquityStt',
          term: 'short',
          saleValue: 250_000,
          costOfAcquisition: 150_000,
          transferExpenses: 0,
        },
      ],
    })
    // LTCG gain ₹3,25,000 − ₹1,25,000 exemption = ₹2,00,000 @ 12.5% = ₹25,000
    // STCG gain ₹1,00,000 @ 20% = ₹20,000
    // Tax before cess = ₹45,000; 4% cess = ₹1,800 → total = ₹46,800
    expect(r.equityLtcgExemptionUsed).toBe(125_000)
    expect(r.equityLtcgTaxable).toBe(200_000)
    expect(r.taxEquityLtcg).toBe(25_000)
    expect(r.taxEquityStcg).toBe(20_000)
    expect(r.taxBeforeCess).toBe(45_000)
    expect(r.cess).toBe(1_800)
    expect(r.totalTax).toBe(46_800)
  })

  // Source: Finance (No. 2) Act, 2024 — §112 (now s.197) non-equity LTCG (immovable property /
  // unlisted shares held > 24 months) is taxed at 12.5% from the first rupee with no ₹1,25,000
  // §112A exemption, plus 4% Health & Education Cess.
  it('taxes non-equity LTCG under §112 (now s.197) at 12.5% with no ₹1,25,000 exemption', () => {
    const r = computeCapitalGains({
      otherEquityLtcgThisYear: 0,
      lines: [
        {
          id: '1',
          label: 'Property LTCG',
          assetClass: 'immovableProperty',
          term: 'long',
          saleValue: 1_500_000,
          costOfAcquisition: 1_000_000,
          transferExpenses: 0,
        },
      ],
    })
    // Gain ₹5,00,000 @ 12.5% = ₹62,500; 4% cess = ₹2,500 → total = ₹65,000
    expect(r.otherLtcg).toBe(500_000)
    expect(r.equityLtcgExemptionUsed).toBe(0)
    expect(r.taxOtherLtcg).toBe(62_500)
    expect(r.cess).toBe(2_500)
    expect(r.totalTax).toBe(65_000)
  })

  // Source: §74 (now s.111) — brought-forward LTCL can be set off ONLY against LTCG
  // (never against STCG); unabsorbed LTCL remains eligible for carry-forward.
  it('restricts brought-forward LTCL set-off to LTCG only under §74 (now s.111)', () => {
    const r = computeCapitalGains({
      otherEquityLtcgThisYear: 0,
      broughtForwardLtcl: 100_000,
      lines: [
        {
          id: '1',
          label: 'Equity STCG',
          assetClass: 'listedEquityStt',
          term: 'short',
          saleValue: 300_000,
          costOfAcquisition: 200_000,
          transferExpenses: 0,
        },
        {
          id: '2',
          label: 'Property LTCG',
          assetClass: 'immovableProperty',
          term: 'long',
          saleValue: 1_060_000,
          costOfAcquisition: 1_000_000,
          transferExpenses: 0,
        },
      ],
    })
    // ₹1,00,000 LTCL absorbs ₹60,000 property LTCG; remaining ₹40,000 LTCL cannot offset STCG
    // and stays unabsorbed for carry-forward. Equity STCG ₹1,00,000 is taxed @ 20% = ₹20,000.
    expect(r.setOff.ltclUsedAgainstLtcg).toBe(60_000)
    expect(r.setOff.ltclUnabsorbed).toBe(40_000)
    expect(r.otherLtcg).toBe(0)
    expect(r.equityStcg).toBe(100_000)
    expect(r.taxEquityStcg).toBe(20_000)
    expect(r.taxOtherLtcg).toBe(0)
    expect(r.totalTax).toBe(20_800)
  })

  // Source: §70(2) (now s.108) — current-year STCL can be set off against both STCG and LTCG
  // (engine sets off STCL against STCG first, then remaining STCL against LTCG).
  it('allows current-year STCL to offset STCG then LTCG under §70 (now s.108)', () => {
    const r = computeCapitalGains({
      otherEquityLtcgThisYear: 0,
      lines: [
        {
          id: '1',
          label: 'Equity STCL',
          assetClass: 'listedEquityStt',
          term: 'short',
          saleValue: 150_000,
          costOfAcquisition: 300_000,
          transferExpenses: 0,
        },
        {
          id: '2',
          label: 'Equity STCG',
          assetClass: 'listedEquityStt',
          term: 'short',
          saleValue: 300_000,
          costOfAcquisition: 200_000,
          transferExpenses: 0,
        },
        {
          id: '3',
          label: 'Property LTCG',
          assetClass: 'immovableProperty',
          term: 'long',
          saleValue: 1_200_000,
          costOfAcquisition: 1_000_000,
          transferExpenses: 0,
        },
      ],
    })
    // ₹1,50,000 current-year STCL absorbs ₹1,00,000 equity STCG and ₹50,000 property LTCG.
    // Remaining property LTCG ₹1,50,000 @ 12.5% = ₹18,750; 4% cess = ₹750 → total = ₹19,500.
    expect(r.setOff.currentYearStcl).toBe(150_000)
    expect(r.setOff.stclUsedAgainstStcg).toBe(100_000)
    expect(r.setOff.stclUsedAgainstLtcg).toBe(50_000)
    expect(r.setOff.stclUnabsorbed).toBe(0)
    expect(r.equityStcg).toBe(0)
    expect(r.otherLtcg).toBe(150_000)
    expect(r.taxOtherLtcg).toBe(18_750)
    expect(r.cess).toBe(750)
    expect(r.totalTax).toBe(19_500)
  })

  // Source: Finance Act 2018 / CBDT FAQs on §112A & §55(2)(ac) (now s.90(7)) —
  // Listed equity acquired before 1 Feb 2018 and held long-term is flagged grandfathering-eligible;
  // equity acquired on or after 1 Feb 2018 is not.
  it('flags pre–1 Feb 2018 listed equity LTCG as grandfathering-eligible under §55(2)(ac) (now s.90(7))', () => {
    const r = computeCapitalGains({
      otherEquityLtcgThisYear: 0,
      lines: [
        {
          id: 'pre',
          label: 'Pre-2018 equity',
          assetClass: 'listedEquityStt',
          term: 'long',
          termMode: 'dates',
          buyDate: '2018-01-31',
          sellDate: '2026-06-15',
          saleValue: 500_000,
          costOfAcquisition: 300_000,
          transferExpenses: 0,
        },
        {
          id: 'post',
          label: 'Post-2018 equity',
          assetClass: 'listedEquityStt',
          term: 'long',
          termMode: 'dates',
          buyDate: '2018-02-01',
          sellDate: '2026-06-15',
          saleValue: 500_000,
          costOfAcquisition: 300_000,
          transferExpenses: 0,
        },
      ],
    })
    expect(r.lines[0].grandfatheringEligible).toBe(true)
    expect(r.lines[1].grandfatheringEligible).toBeFalsy()
  })
})
