import { describe, expect, it } from 'vitest'
import { ENRICHMENT_CATEGORIES, MERCHANT_CATALOG } from './merchantCatalog'
import { merchantTokens, resolveMerchant } from './merchantIdentity'
import { enrichTemplate, type BankTemplate } from './testing/bankTemplates'
import { enrichSms } from './enrich'

type Fixture = readonly [BankTemplate, string, string, string | null]

/** Payees as card and UPI alerts printed them in a real export; numbers are invented. */
const OBSERVED: readonly Fixture[] = [
  ['axisCard', 'WWWBIGBASKE', 'BigBasket', 'groceries'],
  ['axisCard', 'INNOVATIVE', 'BigBasket', 'groceries'],
  ['iciciCard', 'INNOVATIVE RETA', 'BigBasket', 'groceries'],
  ['iciciCard', 'BIGBASKETCOM', 'BigBasket', 'groceries'],
  ['iciciCard', 'GOOGLE INDIA DI', 'Google', null],
  ['iciciCard', 'REWARD360 GLOBA', 'Reward360', null],
  ['iciciCard', 'REWARD 360 GLOB', 'Reward360', null],
  ['hdfcUpi', 'ZERODHA BROKING LIMITED', 'Zerodha', 'investments'],
  ['iciciCard', 'INDIAN RAILWAYS', 'Indian Railways', 'travel'],
  ['iciciCard', 'TITAN COMPANY L', 'Titan', 'shopping'],
  ['iciciCard', 'KALYAN JEWELLER', 'Kalyan Jewellers', 'shopping'],
  ['iciciCard', 'LIFE STYLE INTE', 'Lifestyle', 'shopping'],
  ['iciciCard', 'VIJETHA SUPER M', 'Vijetha Supermarkets', 'groceries'],
  ['iciciCard', 'RATNADEEP', 'Ratnadeep', 'groceries'],
  ['hdfcUpi', 'RATNADEEP RETAIL LIMITED', 'Ratnadeep', 'groceries'],
  ['iciciCard', 'KARACHI BAKERY', 'Karachi Bakery', 'food'],
  ['iciciCard', 'VIJAYA DIAGNOST', 'Vijaya Diagnostic', 'health'],
  ['iciciCard', 'CALIFORNIA BURR', 'California Burrito', 'food'],
  ['iciciCard', 'WESTSIDE UNIT O', 'Westside', 'shopping'],
  ['iciciCard', 'CARAT LANE', 'CaratLane', 'shopping'],
  ['iciciCard', 'CARATLANE', 'CaratLane', 'shopping'],
  ['iciciCard', 'HALDIRAM MARKET', 'Haldiram’s', 'food'],
  ['iciciCard', 'BIKANERVALA PRI', 'Bikanervala', 'food'],
  ['iciciCard', 'M S THEOBROMA F', 'Theobroma', 'food'],
  ['iciciCard', 'ONEPLUS ESC N', 'OnePlus', 'shopping'],
  ['iciciCard', 'INDIGO AIRLINE', 'IndiGo', 'travel'],
  ['axisCard', 'INDIGOAIRLINE', 'IndiGo', 'travel'],
  ['hsbcCard', 'ZEPTO MARKETPLACE PRIVATE', 'Zepto', 'groceries'],
  ['hsbcCard', 'zepto marketplace priv', 'Zepto', 'groceries'],
  ['iciciCard', 'CHHAYOS', 'Chaayos', 'food'],
  ['iciciCard', 'LAVIE', 'Lavie', 'shopping'],
  ['iciciCard', 'MINISO GAUR CIT', 'Miniso', 'shopping'],
  ['axisCard', 'INNOVATIVE COM', 'BigBasket', 'groceries'],
  ['iciciUpi', 'OpenAI LLC for', 'OpenAI', 'bills'],
]

/** Payees written the way banks print legal names and handles; all invented. */
const SYNTHETIC: readonly Fixture[] = [
  ['hdfcUpi', 'paytm-48213@ptys', 'Paytm', null],
  ['iciciUpi', 'ONE97 COMMUNICATIONS LIMITED', 'Paytm', null],
  ['hdfcUpi', 'PHONEPE PRIVATE LIMITED', 'PhonePe', null],
  ['axisCard', 'CASHFREE PAYMENTS', 'Cashfree', null],
  ['hdfcUpi', 'RAZORPAY', 'Razorpay', null],
  ['hdfcUpi', 'RAZORPAY * SWIGGY', 'Swiggy', null],
  ['hdfcUpi', 'RAZORPAY * TACO BELL', 'Taco Bell', 'food'],
  ['hdfcUpi', 'CASHFREE * AMAZON', 'Amazon', null],
  ['hdfcUpi', 'PAYU NETFLIX', 'Netflix', 'entertainment'],
  ['hdfcUpi', 'PAYU PAYMENTS', 'PayU', null],
  ['iciciUpi', 'RESILIENT INNOVATIONS PVT LTD', 'BharatPe', null],
  ['hsbcCard', 'PINE LABS', 'Pine Labs', null],
  ['iciciCard', 'CCAVENUE', 'CCAvenue', null],
  ['hdfcUpi', 'EASEBUZZ PVT LTD', 'Easebuzz', null],
  ['iciciUpi', 'ONE MOBIKWIK SYSTEMS LIMITED', 'MobiKwik', null],
  ['hdfcUpi', 'NEXTBILLION TECHNOLOGY PVT LTD', 'Groww', 'investments'],
  ['hdfcUpi', 'RKSV SECURITIES INDIA PVT LTD', 'Upstox', 'investments'],
  ['iciciUpi', 'FASHNEAR TECHNOLOGIES PRIVATE LIMITED', 'Meesho', 'shopping'],
  ['axisCard', 'ZUDIO', 'Zudio', 'shopping'],
  ['hsbcCard', 'TRENT LIMITED', 'Trent', 'shopping'],
  ['iciciCard', 'SHOPPERS STOP', 'Shoppers Stop', 'shopping'],
  ['axisCard', 'PANTALOONS', 'Pantaloons', 'shopping'],
  ['hsbcCard', 'MAX FASHION', 'Max Fashion', 'shopping'],
  ['iciciCard', 'H AND M HENNES', 'H&M', 'shopping'],
  ['axisCard', 'UNIQLO INDIA', 'Uniqlo', 'shopping'],
  ['iciciCard', 'BATA INDIA LTD', 'Bata', 'shopping'],
  ['hsbcCard', 'TANISHQ', 'Tanishq', 'shopping'],
  ['iciciUpi', 'BRAINBEES SOLUTIONS LIMITED', 'FirstCry', 'shopping'],
  ['axisCard', 'PEPPERFRY', 'Pepperfry', 'shopping'],
  ['iciciUpi', 'MORE RETAIL PVT LTD', 'More', 'groceries'],
  ['iciciCard', 'SPENCERS RETAIL', 'Spencer’s', 'groceries'],
  ['iciciUpi', 'DELIGHTFUL GOURMET PVT LTD', 'Licious', 'groceries'],
  ['hdfcUpi', 'COUNTRY DELIGHT', 'Country Delight', 'groceries'],
  ['hdfcUpi', 'SUNSHINE TEAHOUSE PVT LTD', 'Chaayos', 'food'],
  ['hsbcCard', 'THIRD WAVE COFFEE', 'Third Wave Coffee', 'food'],
  ['iciciCard', 'BARBEQUE NATION', 'Barbeque Nation', 'food'],
  ['axisCard', 'WOW MOMO', 'Wow! Momo', 'food'],
  ['iciciCard', 'BASKIN ROBBINS', 'Baskin Robbins', 'food'],
  ['iciciUpi', 'NAMMA YATRI', 'Namma Yatri', 'travel'],
  ['iciciCard', 'DR LAL PATHLABS', 'Dr Lal PathLabs', 'health'],
  ['hdfcUpi', 'THYROCARE TECHNOLOGIES LTD', 'Thyrocare', 'health'],
  ['iciciCard', 'METROPOLIS HEALTHCARE', 'Metropolis Healthcare', 'health'],
  ['axisCard', 'MEDPLUS', 'MedPlus', 'health'],
  ['hsbcCard', 'PRACTO', 'Practo', 'health'],
  ['iciciCard', 'WELLNESS FOREVER', 'Wellness Forever', 'health'],
  ['iciciCard', 'APOLLO HOSPITALS', 'Apollo Hospitals', 'health'],
  ['hdfcUpi', 'CUREFIT HEALTHCARE PVT LTD', 'cult.fit', null],
  ['axisCard', 'PRIME VIDEO', 'Prime Video', 'entertainment'],
  ['iciciCard', 'PRIMEVIDEO', 'Prime Video', 'entertainment'],
  ['iciciCard', 'YOUTUBE PREMIUM', 'YouTube', 'entertainment'],
  ['iciciCard', 'GOOGLE PLAY', 'Google Play', null],
  ['iciciCard', 'ANTHROPIC', 'Anthropic', 'bills'],
  ['hsbcCard', 'MICROSOFT INDIA', 'Microsoft', 'bills'],
  ['iciciCard', 'ADOBE SYSTEMS', 'Adobe', 'bills'],
  ['axisCard', 'GOOGLE ONE', 'Google One', 'bills'],
  ['hsbcCard', 'ZEE5', 'ZEE5', 'entertainment'],
  ['iciciCard', 'JIOSAAVN', 'JioSaavn', 'entertainment'],
  ['axisCard', 'GAANA', 'Gaana', 'entertainment'],
  ['hdfcUpi', 'BHARAT SANCHAR NIGAM LTD', 'BSNL', 'bills'],
  ['iciciUpi', 'MTNL', 'MTNL', 'bills'],
  ['iciciCard', 'TATA PLAY LIMITED', 'Tata Play', 'bills'],
  ['axisCard', 'DISH TV', 'Dish TV', 'bills'],
  ['iciciCard', 'SUN DIRECT', 'Sun Direct', 'bills'],
  ['hdfcUpi', 'ATRIA CONVERGENCE TECHNOLOGIES LTD', 'ACT Fibernet', 'bills'],
  ['iciciUpi', 'HATHWAY', 'Hathway', 'bills'],
  ['iciciUpi', 'EXCITEL BROADBAND', 'Excitel', 'bills'],
  ['hdfcUpi', 'MAHANAGAR GAS LIMITED', 'Mahanagar Gas', 'bills'],
  ['iciciUpi', 'IGL', 'Indraprastha Gas', 'bills'],
  ['hdfcUpi', 'ADANI TOTAL GAS LTD', 'Adani Total Gas', 'bills'],
  ['iciciUpi', 'GUJARAT GAS LIMITED', 'Gujarat Gas', 'bills'],
  ['hdfcUpi', 'TORRENT GAS PVT LTD', 'Torrent Gas', 'bills'],
]

/** Electricity boards: one legal-name fixture each, plus truncated and acronym forms. */
const DISCOMS: readonly Fixture[] = [
  ['hdfcUpi', 'BANGALORE ELECTRICITY SUPPLY COMPANY LTD', 'BESCOM', 'bills'],
  ['iciciUpi', 'MANGALORE ELECTRICITY SUPPLY CO', 'MESCOM', 'bills'],
  ['iciciUpi', 'HUBLI ELECTRICITY SUPPLY COMPANY', 'HESCOM', 'bills'],
  ['iciciUpi', 'GESCOM', 'GESCOM', 'bills'],
  ['hdfcUpi', 'CHAMUNDESHWARI ELECTRICITY SUPPLY CORP', 'CESC Mysore', 'bills'],
  ['hdfcUpi', 'SOUTHERN POWER DISTRIBUTION COMPANY OF TELANGANA LTD', 'TGSPDCL', 'bills'],
  ['iciciCard', 'TSSPDCL', 'TGSPDCL', 'bills'],
  ['iciciUpi', 'NORTHERN POWER DISTRIBUTION COMPANY OF TELANGANA', 'TGNPDCL', 'bills'],
  ['hdfcUpi', 'SOUTHERN POWER DISTRIBUTION COMPANY OF AP LTD', 'APSPDCL', 'bills'],
  ['iciciUpi', 'APEPDCL', 'APEPDCL', 'bills'],
  ['iciciUpi', 'CENTRAL POWER DISTRIBUTION COMPANY OF ANDHRA PRADESH', 'APCPDCL', 'bills'],
  ['hdfcUpi', 'MAHARASHTRA STATE ELECTRICITY DISTRIBUTION CO LTD', 'MSEDCL', 'bills'],
  ['iciciCard', 'MAHAVITARAN', 'MSEDCL', 'bills'],
  ['hdfcUpi', 'ADANI ELECTRICITY MUMBAI LIMITED', 'Adani Electricity', 'bills'],
  ['iciciUpi', 'TATA POWER COMPANY LIMITED', 'Tata Power', 'bills'],
  ['hdfcUpi', 'TATA POWER DELHI DISTRIBUTION LTD', 'Tata Power-DDL', 'bills'],
  ['iciciCard', 'TATA POWER DELHI', 'Tata Power-DDL', 'bills'],
  ['iciciCard', 'NOIDA POWER COM', 'Noida Power', 'bills'],
  ['hdfcUpi', 'NOIDA POWER CO LTD', 'Noida Power', 'bills'],
  ['hdfcUpi', 'ASSAM POWER DISTRIBUTION CO LTD', 'APDCL', 'bills'],
  ['hdfcUpi', 'SOUTHERN POWER DISTRIBUTION CO OF TELANGANA LTD', 'TGSPDCL', 'bills'],
  ['iciciUpi', 'BSES RAJDHANI POWER LTD', 'BSES Rajdhani', 'bills'],
  ['iciciUpi', 'BSES YAMUNA POWER LTD', 'BSES Yamuna', 'bills'],
  ['hdfcUpi', 'BRIHANMUMBAI ELECTRIC SUPPLY AND TRANSPORT', 'BEST', 'bills'],
  ['hdfcUpi', 'CESC LIMITED', 'CESC', 'bills'],
  ['hdfcUpi', 'WEST BENGAL STATE ELECTRICITY DISTRIBUTION CO', 'WBSEDCL', 'bills'],
  ['iciciUpi', 'TANGEDCO', 'TNPDCL', 'bills'],
  ['hdfcUpi', 'KERALA STATE ELECTRICITY BOARD LTD', 'KSEB', 'bills'],
  ['hdfcUpi', 'UTTAR PRADESH POWER CORPORATION LTD', 'UPPCL', 'bills'],
  ['iciciUpi', 'PASCHIMANCHAL VIDYUT VITRAN NIGAM LTD', 'PVVNL', 'bills'],
  ['iciciUpi', 'MADHYANCHAL VIDYUT VITRAN NIGAM', 'MVVNL', 'bills'],
  ['iciciUpi', 'DAKSHINANCHAL VIDYUT VITRAN NIGAM', 'DVVNL', 'bills'],
  ['iciciUpi', 'PURVANCHAL VIDYUT VITRAN NIGAM', 'PuVVNL', 'bills'],
  ['iciciUpi', 'KANPUR ELECTRICITY SUPPLY CO', 'KESCo', 'bills'],
  ['hdfcUpi', 'NOIDA POWER COMPANY LIMITED', 'Noida Power', 'bills'],
  ['iciciUpi', 'JAIPUR VIDYUT VITRAN NIGAM LTD', 'JVVNL', 'bills'],
  ['iciciUpi', 'AJMER VIDYUT VITRAN NIGAM', 'AVVNL', 'bills'],
  ['iciciUpi', 'JODHPUR VIDYUT VITRAN NIGAM', 'JdVVNL', 'bills'],
  ['iciciUpi', 'MPEZ', 'MP East Zone', 'bills'],
  ['hdfcUpi', 'MP MADHYA KSHETRA VIDYUT VITARAN CO LTD', 'MP Central Zone', 'bills'],
  ['hdfcUpi', 'MP PASCHIM KSHETRA VIDYUT VITARAN CO LTD', 'MP West Zone', 'bills'],
  ['hdfcUpi', 'PUNJAB STATE POWER CORPORATION LTD', 'PSPCL', 'bills'],
  ['iciciUpi', 'UTTAR HARYANA BIJLI VITRAN NIGAM', 'UHBVN', 'bills'],
  ['iciciUpi', 'DHBVN', 'DHBVN', 'bills'],
  ['hdfcUpi', 'TP CENTRAL ODISHA DISTRIBUTION LTD', 'TPCODL', 'bills'],
  ['iciciUpi', 'TPSODL', 'TPSODL', 'bills'],
  ['hdfcUpi', 'TP WESTERN ODISHA DISTRIBUTION LTD', 'TPWODL', 'bills'],
  ['hdfcUpi', 'TP NORTHERN ODISHA DISTRIBUTION LTD', 'TPNODL', 'bills'],
  ['hdfcUpi', 'NORTH BIHAR POWER DISTRIBUTION CO LTD', 'NBPDCL', 'bills'],
  ['hdfcUpi', 'SOUTH BIHAR POWER DISTRIBUTION CO LTD', 'SBPDCL', 'bills'],
  ['hdfcUpi', 'CHHATTISGARH STATE POWER DISTRIBUTION CO', 'CSPDCL', 'bills'],
  ['iciciUpi', 'UPCL', 'UPCL', 'bills'],
  ['hdfcUpi', 'HIMACHAL PRADESH STATE ELECTRICITY BOARD LTD', 'HPSEBL', 'bills'],
  ['hdfcUpi', 'JHARKHAND BIJLI VITRAN NIGAM LTD', 'JBVNL', 'bills'],
  ['hdfcUpi', 'ASSAM POWER DISTRIBUTION COMPANY LTD', 'APDCL', 'bills'],
  ['iciciUpi', 'TORRENT POWER LIMITED', 'Torrent Power', 'bills'],
  ['iciciUpi', 'DAKSHIN GUJARAT VIJ COMPANY LTD', 'DGVCL', 'bills'],
  ['iciciUpi', 'MADHYA GUJARAT VIJ COMPANY LTD', 'MGVCL', 'bills'],
  ['iciciUpi', 'PASCHIM GUJARAT VIJ COMPANY LTD', 'PGVCL', 'bills'],
  ['iciciUpi', 'UGVCL', 'UGVCL', 'bills'],
  ['hdfcUpi', 'NEW DELHI MUNICIPAL COUNCIL', 'NDMC', 'bills'],
  ['hdfcUpi', 'TRIPURA STATE ELECTRICITY CORPORATION LTD', 'TSECL', 'bills'],
  ['hdfcUpi', 'MEGHALAYA POWER DISTRIBUTION CORPORATION', 'MePDCL', 'bills'],
  ['hdfcUpi', 'ELECTRICITY DEPARTMENT GOA', 'Goa Electricity Department', 'bills'],
]

describe.each([
  ['observed payees (invented numbers)', OBSERVED],
  ['synthetic bank alerts (invented numbers)', SYNTHETIC],
  ['electricity boards (invented numbers)', DISCOMS],
] as const)('%s', (_, fixtures) => {
  it.each(fixtures)('%s: %s → %s', (template, payee, name, category) => {
    const result = enrichTemplate(template, payee)
    expect(result.parsedMerchant?.toUpperCase()).toBe(payee.toUpperCase())
    expect({ name: result.displayMerchant, category: result.categoryName }).toEqual({
      name,
      category,
    })
  })
})

/** Investing payments are suggested as transfers to the user's own holdings. */
const INVESTING: readonly (readonly [BankTemplate, string, string])[] = [
  ['hdfcUpi', 'Indian Clearing Corpor', 'Indian Clearing Corporation'],
  ['hdfcUpi', 'Indian Clearing Corporati', 'Indian Clearing Corporation'],
  ['hdfcUpi', 'ZERODHA BROKING LIMITED', 'Zerodha'],
  ['iciciUpi', 'ICCL ZERODHA', 'Zerodha'],
  ['hdfcUpi', 'NEXTBILLION TECHNOLOGY PVT LTD', 'Groww'],
  ['hdfcUpi', 'RKSV SECURITIES INDIA PVT LTD', 'Upstox'],
  ['iciciUpi', 'ANGEL ONE LIMITED', 'Angel One'],
  ['hdfcUpi', 'KUVERA', 'Kuvera'],
  ['iciciUpi', 'PAYTM MONEY LIMITED', 'Paytm Money'],
  ['hdfcUpi', 'FINWIZARD TECHNOLOGY PVT LTD', 'INDmoney'],
  ['iciciUpi', 'MONEYLICIOUS SECURITIES PVT LTD', 'Dhan'],
  ['hdfcUpi', 'NSE CLEARING LIMITED', 'NSE Clearing'],
  ['hdfcUpi', 'COMPUTER AGE MANAGEMENT SERVICES LTD', 'CAMS'],
  ['iciciUpi', 'KFIN TECHNOLOGIES LIMITED', 'KFintech'],
]

describe('investing (invented numbers)', () => {
  it.each(INVESTING)('%s: %s → %s as an investment transfer', (template, payee, name) => {
    const result = enrichTemplate(template, payee)
    expect(result).toMatchObject({
      displayMerchant: name,
      categoryName: 'investments',
      kind: 'transfer',
      labelName: null,
    })
    expect(result.fields?.kind?.source).toBe('catalogue')
  })

  it('suggests nothing for ordinary merchants', () => {
    expect(enrichTemplate('iciciCard', 'ZOMATO LIMITED')).not.toHaveProperty('kind')
  })

  it('leaves money coming back from a broker or registrar as income', () => {
    const result = enrichSms(
      {
        family: 'HDFC',
        header: 'HDFCBK',
        body: '',
        merchant: 'ZERODHA BROKING LIMITED',
        accountLast4: '1234',
        direction: 'credit',
        instrument: 'neft',
        amountPaise: 1200000,
        kind: 'income',
      },
      [],
    )
    expect(result.displayMerchant).toBe('Zerodha')
    expect(result).not.toHaveProperty('kind')
    expect(result.categoryName).toBeNull()
  })
})

describe('personal payees', () => {
  it.each([
    'RAMESH KUMAR',
    'PRIYA SHARMA',
    'MOHAMMED ZUBAIR',
    'BEST WISHES STORE',
    'MAX KUMAR',
    'GAS AGENCY RAJU',
    'RAJESH TATA',
    'PAYAL GUPTA',
    'MEERA SHO',
    'ANIL GROWER',
    'KALYAN',
    'INDIAN',
    'TATA',
    'POWER HOUSE GYM',
    'SANJAY ELECTRICALS',
    'SOUTHERN STORES',
    'GOOGLE',
    'SAAVNI',
    'MORE',
    'PRIME MART',
    // Whole words that open a longer merchant name, and name-plus-initial UPI payees.
    'NEW DELHI',
    'BANGALORE',
    'SUPERMARKET',
    'HINDUSTAN',
    'SUNSHINE',
    'MAHARASHTRA',
    'TAMIL NADU',
    'RESTAURANT',
    'CALIFORNIA',
    'KENTUCKY',
    'VIJETHA S',
    'SPENCER S',
    'BHARAT SAN',
    'TANISHQ SHARMA',
    'RATNADEEP KUMAR',
    'RATNADEEP S',
    'GAANA SINGH',
    'WESTSIDE MOTORS',
    // Brand words inside other businesses' names.
    'TRENT HYPERMARK',
    'ANGEL ONE SALON',
    'ADOBE INTERIORS',
    'TATA POWER SOLAR SYSTEMS',
    'ETERNAL JEWELS',
  ])('%s stays unknown', (payee) => {
    expect(resolveMerchant(payee).record).toBeNull()
  })

  it('does not match a cut-off name shared by two merchants', () => {
    expect(resolveMerchant('TATA POWER').name).toBe('Tata Power')
    expect(resolveMerchant('AIR INDIA EXPRE').name).toBe('Air India Express')
    // Electricity boards open with a place name, so they are never read as cut off.
    for (const payee of [
      'TP NORTHERN ODIS',
      'BANGALORE ELECT',
      'MAHARASHTRA STA',
      'HIMACHAL PRADES',
      'WEST BENGAL STA',
      'UTTAR PRADESH P',
      'PUNJAB STATE PO',
    ]) {
      expect(resolveMerchant(payee).record, payee).toBeNull()
    }
    expect(resolveMerchant('TP').record).toBeNull()
    // An exact short name is not read as the start of a longer one.
    expect(resolveMerchant('BHARATPE').name).toBe('BharatPe')
    expect(resolveMerchant('BHARAT PETROLE').name).toBe('Bharat Petroleum')
    // `COM` is only a web suffix after `WWW` or a dot, not the start of `COMPANY`.
    expect(resolveMerchant('INNOVATIVE COM').name).toBe('BigBasket')
    expect(resolveMerchant('INNOVATIVE COMMUNICATIONS').record).toBeNull()
    expect(resolveMerchant('WWW.BIGBASKET.COM').name).toBe('BigBasket')
  })
})

describe('catalogue invariants', () => {
  it('keeps ids unique and sources on https', () => {
    const ids = MERCHANT_CATALOG.map((record) => record.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const record of MERCHANT_CATALOG) {
      expect(record.sources.length, record.id).toBeGreaterThan(0)
      for (const source of record.sources) expect(source, record.id).toMatch(/^https:\/\//)
      if (record.category) expect(Object.keys(ENRICHMENT_CATEGORIES)).toContain(record.category)
      if (record.role === 'intermediary') expect(record.category, record.id).toBeNull()
    }
  })

  it('never lets a word alias read the same as a whole-payee-only alias', () => {
    const exact = new Set(
      MERCHANT_CATALOG.flatMap((record) =>
        record.aliases
          .filter((alias) => alias.mode === 'exact')
          .map((alias) => merchantTokens(alias.value).join(' ')),
      ),
    )
    for (const record of MERCHANT_CATALOG)
      for (const alias of record.aliases) {
        if (alias.mode === 'exact' || alias.mode === 'prefix') continue
        expect(
          exact.has(merchantTokens(alias.value).join(' ')),
          `${record.id}: ${alias.value}`,
        ).toBe(false)
      }
  })

  it('gives every alias to one record, and keeps short ones whole-payee only', () => {
    const owners = new Map<string, string>()
    for (const record of MERCHANT_CATALOG)
      for (const alias of record.aliases) {
        const key = merchantTokens(alias.value).join(' ')
        const owner = owners.get(key)
        if (owner && owner !== record.id)
          throw new Error(`${alias.value} is in ${owner} and ${record.id}`)
        owners.set(key, record.id)
        if (!alias.mode)
          expect(key.includes(' ') || key.length >= 4, `${record.id}: ${alias.value}`).toBe(true)
      }
  })
})
