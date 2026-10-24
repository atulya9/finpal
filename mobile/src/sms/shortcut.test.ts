import { expect, it } from 'vitest'
import { parseSms } from './parseSms'
import {
  automationSender,
  describeShortcutAdd,
  normalizeShortcutDelivery,
  shortcutIncoming,
} from './shortcut'
import { smsIdentity } from './identity'

const DEBIT = 'Rs.420.50 debited from A/c XX1111 at CAFE.'

it('builds a pasted text and drops a phone-number sender', () => {
  const message = shortcutIncoming(`  ${DEBIT}  `, '+91 98765 43210', 1000.2)
  expect(message).toEqual({
    id: smsIdentity('', DEBIT, 0),
    sender: '',
    body: DEBIT,
    receivedAt: 1000,
    source: 'shortcut',
  })
  expect(parseSms(message!).outcome).toBe('review')
})

it('books when the shortcut includes a bank header', () => {
  const message = shortcutIncoming(DEBIT, 'VM-HDFCBK-S', 1000)
  expect(message?.sender).toBe('VM-HDFCBK-S')
  expect(parseSms(message!).outcome).toBe('movement')
})

it('keeps a wallet sender so the parser can ignore the duplicate', () => {
  const message = shortcutIncoming(DEBIT, 'VM-PAYTM-S', 1000)
  expect(message?.sender).toBe('VM-PAYTM-S')
  expect(parseSms(message!).outcome).toBe('ignore')
})

it('gives the same pasted text the same id at any time', () => {
  const first = shortcutIncoming(DEBIT, '', 1000)
  const later = shortcutIncoming(DEBIT, '', 9_000_000)
  expect(later?.id).toBe(first?.id)
  expect(later?.receivedAt).toBe(9_000_000)
})

it('rejects an empty paste', () => {
  expect(shortcutIncoming('   ', 'VM-HDFCBK-S', 1000)).toBeNull()
})

it('keeps a phone-number sender from the automation so the parser ignores it', () => {
  const normalized = normalizeShortcutDelivery({
    id: 'sms:from-shortcut',
    sender: '9876543210',
    body: DEBIT,
    receivedAt: 5,
    source: 'live',
  })
  expect(normalized).toMatchObject({
    id: 'sms:from-shortcut',
    sender: '9876543210',
    source: 'shortcut',
  })
  expect(parseSms(normalized!)).toMatchObject({
    outcome: 'ignore',
    reason: 'untrusted_sender',
  })
})

it('describes a paste result', () => {
  expect(describeShortcutAdd('added')).toContain('Activity')
  expect(describeShortcutAdd('unchanged')).toContain('Nothing new')
  expect(describeShortcutAdd('failed')).toContain('could not be added')
})

it('keeps a bank header, phone number or promo header from the automation and blanks a contact name', () => {
  expect(automationSender(' AX-HDFCBK-S ')).toBe('AX-HDFCBK-S')
  expect(automationSender('+91 98765 43210')).toBe('+91 98765 43210')
  expect(automationSender('VM-OFFERS-P')).toBe('VM-OFFERS-P')
  expect(automationSender('HDFC Bank')).toBe('')
  expect(automationSender('')).toBe('')
})

it('reviews a bank text when the automation sends a contact name', () => {
  const normalized = normalizeShortcutDelivery({
    id: 'sms:contact',
    sender: 'HDFC Bank',
    body: DEBIT,
    receivedAt: 5,
    source: 'live',
  })
  expect(normalized?.sender).toBe('')
  expect(parseSms(normalized!).outcome).toBe('review')
})
