import { describe, expect, it } from 'vitest'
import {
  accountMark,
  catalogAllowsCustom,
  catalogCustomLabel,
  catalogCustomPlaceholder,
  catalogForType,
  catalogPickerTitle,
  findCatalogItem,
} from './accountCatalog'
import { ACCOUNT_ICON_KEYS } from './db/types'

describe('catalogForType', () => {
  it('lists banks with an icon and a name', () => {
    const banks = catalogForType('bank')
    expect(banks.length).toBeGreaterThan(5)
    expect(banks.every((item) => item.name && item.icon_key)).toBe(true)
    expect(banks.some((item) => item.icon_key === 'hdfc')).toBe(true)
  })

  it('keeps cards and wallets on their own lists', () => {
    expect(
      catalogForType('credit_card').some((item) => item.icon_key === 'amex'),
    ).toBe(true)
    const wallets = catalogForType('wallet').map((item) => item.icon_key)
    expect(wallets).toContain('paytm')
    expect(wallets).toContain('amazonpay')
    expect(wallets).toContain('mobikwik')
    expect(wallets).not.toContain('gpay')
    expect(wallets).not.toContain('bhim')
    expect(wallets).not.toContain('whatsapp')
    expect(catalogForType('other')).toEqual([])
  })

  it('has a mark for every shipped icon key', () => {
    for (const key of ACCOUNT_ICON_KEYS) {
      expect(accountMark(key), key).not.toBeNull()
    }
  })
})

describe('findCatalogItem', () => {
  it('finds an item only inside its type list', () => {
    expect(findCatalogItem('bank', 'hdfc')?.name).toBe('HDFC Bank')
    expect(findCatalogItem('credit_card', 'hdfc')?.name).toBe('HDFC')
    expect(findCatalogItem('wallet', 'hdfc')).toBeNull()
  })
})

describe('catalogPickerTitle', () => {
  it('names the list after the type', () => {
    expect(catalogPickerTitle('bank')).toBe('Bank')
    expect(catalogPickerTitle('credit_card')).toBe('Card')
    expect(catalogPickerTitle('wallet')).toBe('Wallet')
  })
})

describe('catalog custom option', () => {
  it('is available on bank, card, and wallet lists only', () => {
    expect(catalogAllowsCustom('bank')).toBe(true)
    expect(catalogAllowsCustom('credit_card')).toBe(true)
    expect(catalogAllowsCustom('wallet')).toBe(true)
    expect(catalogAllowsCustom('cash')).toBe(false)
    expect(catalogAllowsCustom('other')).toBe(false)
  })

  it('names the fallback after the type', () => {
    expect(catalogCustomLabel('bank')).toBe('Other bank')
    expect(catalogCustomLabel('credit_card')).toBe('Other card')
    expect(catalogCustomLabel('wallet')).toBe('Other wallet')
  })

  it('suggests a name for an unlisted institution', () => {
    expect(catalogCustomPlaceholder('bank')).toBe('e.g. Bandhan Bank')
    expect(catalogCustomPlaceholder('credit_card')).toBe('e.g. Slice')
    expect(catalogCustomPlaceholder('wallet')).toBe('e.g. Jupiter')
    expect(catalogCustomPlaceholder('other')).toBe('e.g. Office cash box')
  })
})
