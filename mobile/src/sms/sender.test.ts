/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canBook, classifySender } from './sender'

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
