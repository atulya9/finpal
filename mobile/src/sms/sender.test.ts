/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BANK_HEADERS, canBook, classifySender } from './sender'

describe('classifySender', () => {
  it.each([
    ['VM-HDFCBK-S', 'hdfc'],
    ['vm-hdfcbk-s', 'hdfc'],
    ['HDFCBK', 'hdfc'],
    ['HDFCBK-S', 'hdfc'],
    ['JD-ICICIB-T', 'icici'],
    ['AD-SBIINB-S', 'sbi'],
    ['VM-AXISBK-S', 'axis'],
    ['VK-KOTAKB-S', 'kotak'],
    ['VM-IDFCBK-S', 'idfc'],
    ['VM-YESBNK-S', 'yesbank'],
    ['VM-INDUSB-S', 'indusind'],
    ['VM-PNBSMS-S', 'pnb'],
    ['VM-BOBTXN-S', 'bob'],
    ['VM-CANBNK-S', 'canara'],
    ['VM-UNIONB-S', 'union'],
    ['VM-BOIIND-S', 'boi'],
    ['VM-INDBNK-S', 'indianbank'],
    ['VM-FEDBNK-S', 'federal'],
    ['VM-HSBCIN-S', 'hsbc'],
    ['VM-SCBLIN-S', 'stanchart'],
    ['VM-CITIBK-S', 'citi'],
    ['VM-DBSBNK-S', 'dbs'],
    ['VM-RBLBNK-S', 'rbl'],
    ['VM-AMEXIN-S', 'amex'],
    ['VM-ONECRD-S', 'onecard'],
    ['VM-PAYTMB-S', 'paytm'],
  ] as const)('reads %s as %s', (sender, iconKey) => {
    const parsed = classifySender(sender)
    expect(parsed.trust).toBe('bank')
    expect(parsed.iconKey).toBe(iconKey)
    expect(parsed.family).toBeTruthy()
    expect(canBook(parsed.trust)).toBe(true)
  })

  it('books an unlisted bank without inventing a catalog mark', () => {
    const parsed = classifySender('VM-AUBANK-S')
    expect(parsed.trust).toBe('bank')
    expect(parsed.iconKey).toBeNull()
    expect(parsed.family).toBe('AUBANK')
  })

  it.each(['BP-SBMIND-S', 'CP-SBMIND-S', 'AD-SBMIND-T', 'SBMIND'])(
    'books SBM Bank India from %s without a catalog mark',
    (sender) => {
      const parsed = classifySender(sender)
      expect(parsed.trust).toBe('bank')
      expect(parsed.iconKey).toBeNull()
      expect(parsed.header).toBe('SBMIND')
      expect(parsed.family).toBe('SBM')
      expect(canBook(parsed.trust)).toBe(true)
    },
  )

  it('exposes the bank family separately from the registered header', () => {
    const parsed = classifySender('VM-HDFCBK-S')
    expect(parsed.header).toBe('HDFCBK')
    expect(parsed.family).toBe('HDFC')
  })

  it('keeps a courier off the Federal Bank prefix', () => {
    expect(classifySender('VM-FEDEX-S').trust).toBe('commercial')
  })

  it('treats a wallet header as commercial, including Paytm the wallet', () => {
    expect(classifySender('VM-PHONEPE-S').trust).toBe('commercial')
    expect(classifySender('VM-PAYTM-S').trust).toBe('commercial')
    expect(classifySender('VM-PAYTM-S').iconKey).toBeNull()
  })

  it('keeps wallets, BNPL, and telco headers commercial', () => {
    // JIOPAY is Reliance Jio Infocomm on the TRAI list, not Jio Payments Bank.
    // AIRTEL is Bharti Airtel. AIRBNK is the payments bank and is booked below.
    for (const sender of [
      'VM-PAYTM-S',
      'VM-PHONEPE-S',
      'VM-AMAZON-S',
      'VM-MOBKWK-S',
      'VM-SIMPL-S',
      'VM-LZPAY-S',
      'VM-AIRTEL-S',
      'VM-JIOPAY-S',
    ]) {
      expect(classifySender(sender).trust).toBe('commercial')
    }
  })

  // Principal entity from the TRAI compiled SMS header list, 16 Jun 2020:
  // https://trai.gov.in/node/7411
  it.each([
    ['VM-SBMBNK-S', 'SBM', null],
    ['VM-PNBCCD-S', 'PNBCCD', 'pnb'],
    ['VM-CENTBK-S', 'CENTBK', null],
    ['VM-CBIOTP-S', 'CBIOTP', null],
    ['VM-IOBANK-S', 'IOBANK', null],
    ['VM-IOBBNK-S', 'IOBBNK', null],
    ['VM-IOBATM-S', 'IOBATM', null],
    ['VM-UCOBNK-S', 'UCOBNK', null],
    ['VM-MAHABK-S', 'MAHABK', null],
    ['VM-PSBANK-S', 'PSBANK', null],
    ['VM-IDBIBK-S', 'IDBIBK', null],
    ['VM-BDNSMS-S', 'BDNSMS', null],
    ['VM-SIBSMS-S', 'SIBSMS', null],
    ['VM-SIBCNP-S', 'SIBCNP', null],
    ['VM-CUBANK-S', 'CUBANK', null],
    ['VM-CUBLTD-S', 'CUBLTD', null],
    ['VM-KVBANK-S', 'KVBANK', null],
    ['VM-KTKBNK-S', 'KTKBNK', null],
    ['VM-KBLBNK-S', 'KBLBNK', null],
    ['VM-CSBBNK-S', 'CSBBNK', null],
    ['VM-DCBBNK-S', 'DCBBNK', null],
    ['VM-DHANBK-S', 'DHANBK', null],
    ['VM-JKBANK-S', 'JKBANK', null],
    ['VM-EQUTAS-S', 'EQUTAS', null],
    ['VM-EQBANK-S', 'EQBANK', null],
    ['VM-UJJIVN-S', 'UJJIVN', null],
    ['VM-UJVNBP-S', 'UJVNBP', null],
    ['VM-JANABK-S', 'JANABK', null],
    ['VM-JANATX-S', 'JANATX', null],
    ['VM-JANATR-S', 'JANATR', null],
    ['VM-ESAFSF-S', 'ESAFSF', null],
    ['VM-ESAFPB-S', 'ESAFPB', null],
    ['VM-SSBFNK-S', 'SSBFNK', null],
    ['VM-UTKSFB-S', 'UTKSFB', null],
    ['VM-UTKBNK-S', 'UTKBNK', null],
    ['VM-AUBMSG-S', 'AUBMSG', null],
    ['VM-AUBSMS-S', 'AUBSMS', null],
    ['VM-AIRBNK-S', 'AIRBNK', null],
    ['VM-IPBMSG-S', 'IPBMSG', null],
    ['VM-IPBOTP-S', 'IPBOTP', null],
    ['VM-FINOPB-S', 'FINOPB', null],
    ['VM-FINOBK-S', 'FINOBK', null],
    ['VM-NSDLPB-S', 'NSDLPB', null],
    ['VM-DEUTBK-S', 'DEUTBK', null],
    ['VM-SVCTXN-S', 'SVCTXN', null],
    ['VM-SVCINF-S', 'SVCINF', null],
    ['VM-TJSBNK-S', 'TJSBNK', null],
    ['VM-ACBLBK-S', 'ACBLBK', null],
    ['VM-KCBANK-S', 'KCBANK', null],
    ['VM-SLCEIT-S', 'SLCEIT', null],
    ['VM-COSMOS-S', 'COSMOS', null],
    ['VM-SARBNK-S', 'SARBNK', null],
  ] as const)('books %s as family %s', (sender, family, iconKey) => {
    const parsed = classifySender(sender)
    expect(parsed.trust).toBe('bank')
    expect(parsed.family).toBe(family)
    expect(parsed.iconKey).toBe(iconKey)
    expect(parsed.header).toBe(sender.split('-')[1])
    expect(canBook(parsed.trust)).toBe(true)
  })

  it('rejects promo suffixes and phone numbers', () => {
    expect(classifySender('VM-HDFCBK-P').trust).toBe('untrusted')
    expect(classifySender('+91 98765 43210').trust).toBe('untrusted')
    expect(classifySender('9876543210').trust).toBe('untrusted')
  })

  it('treats a missing sender as absent', () => {
    expect(classifySender(null).trust).toBe('absent')
    expect(classifySender('  ').trust).toBe('absent')
    expect(canBook('absent')).toBe(false)
    expect(canBook('commercial')).toBe(false)
  })
})

describe('native inbox sender filter', () => {
  // FinpalSmsModule.kt skips these senders before texts reach JS. It must only
  // skip senders this file already rejects, or a bank text would vanish.
  const kotlin = readFileSync(
    new URL(
      '../../modules/finpal-sms/android/src/main/java/site/finpal/sms/FinpalSmsModule.kt',
      import.meta.url,
    ),
    'utf8',
  )
  const pattern = (name: string, flags = '') => {
    const match = new RegExp(`${name} = Regex\\("((?:[^"\\\\]|\\\\.)*)"`).exec(kotlin)
    if (!match) throw new Error(`${name} not found in FinpalSmsModule.kt`)
    return new RegExp(match[1]!.replace(/\\\\/g, '\\'), flags)
  }
  const bareNumber = pattern('BARE_NUMBER')
  const promoHeader = pattern('PROMO_HEADER', 'i')
  const skipped = (sender: string) => {
    const raw = sender.trim()
    return raw !== '' && (bareNumber.test(raw) || promoHeader.test(raw))
  }

  it.each([
    '+919876543210',
    '9876543210',
    '98765 43210',
    '1800-123-4567',
    ' +91 98765-43210 ',
    'AX-SWIGGY-P',
    'SWIGGY-P',
    'vm-myntra-p',
  ])('skips %s, which the parser never books', (sender) => {
    expect(skipped(sender)).toBe(true)
    expect(classifySender(sender).trust).toBe('untrusted')
  })

  it.each([
    'VM-HDFCBK-S',
    'AD-ICICIT-S',
    'AX-SBIUPI-T',
    'HDFCBK',
    'JM-ICICIT',
    'AXISBK-S',
    'SBI',
    '',
    '57575',
    '12345-S',
    'AX-HDFCBK-G',
  ])('keeps %s', (sender) => {
    expect(skipped(sender)).toBe(false)
  })
})

describe('closed-app bank alert headers', () => {
  // BankAlert.kt posts a notification before JS runs. Its header set must be the
  // exact headers this file lets book, or a new bank stays silent when closed.
  const kotlin = readFileSync(
    new URL(
      '../../modules/finpal-sms/android/src/main/java/site/finpal/sms/BankAlert.kt',
      import.meta.url,
    ),
    'utf8',
  )
  it('matches the bank headers in sender.ts exactly', () => {
    const block = /private val headers = setOf\(([\s\S]*?)\n\s*\)/.exec(kotlin)
    if (!block) throw new Error('headers set not found in BankAlert.kt')
    const native = [...block[1]!.matchAll(/"([A-Z0-9]+)"/g)].map((match) => match[1]!)
    expect(new Set(native).size).toBe(native.length)
    expect([...native].sort()).toEqual([...BANK_HEADERS].sort())
  })

  it('books every listed header as a bank', () => {
    for (const header of BANK_HEADERS) expect(classifySender(`VM-${header}-S`).trust).toBe('bank')
  })
})
