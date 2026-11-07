import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { bankTextRows } from './bankTexts'
import { smsIdentity } from './identity'
import {
  SHORTCUT_ACTION_TITLE,
  SHORTCUT_FILTER_WORDS,
  shortcutMisses,
  shortcutSetupSteps,
} from './shortcut'

it('offers iPhone only the bank-text actions that phone can do', () => {
  expect(bankTextRows('ios')).toEqual(['shortcuts', 'rules'])
  expect(bankTextRows('ios')).not.toContain('reload')
  expect(bankTextRows('ios')).not.toContain('sms-access')
  expect(bankTextRows('ios')).not.toContain('notifications')
})

it('keeps the Android inbox actions', () => {
  expect(bankTextRows('android')).toEqual(['sms-access', 'rules', 'notifications', 'reload'])
  expect(bankTextRows('other')).toEqual(['rules'])
})

it('documents the Shortcut setup and the ways a text is missed', () => {
  const steps = shortcutSetupSteps().join('\n')
  const misses = shortcutMisses().join('\n')
  expect(steps).toContain(SHORTCUT_ACTION_TITLE)
  expect(steps).toContain('Shortcut Input')
  expect(steps).toContain('Run Immediately')
  expect(steps).toContain('Ask Before Running')
  expect(misses).toContain('Ask Before Running')
  for (const word of SHORTCUT_FILTER_WORDS) {
    expect(steps).toContain(word)
    expect(misses).toContain(word)
  }
})

it('keeps the App Intent title and identity in the app-target Swift', () => {
  const swift = readFileSync(
    new URL('../../modules/finpal-sms/ios-app/LogBankMessageIntent.swift', import.meta.url),
    'utf8',
  )
  const queue = readFileSync(
    new URL('../../modules/finpal-sms/ios/ShortcutSmsQueue.swift', import.meta.url),
    'utf8',
  )
  expect(swift).toContain(`"${SHORTCUT_ACTION_TITLE}"`)
  expect(swift).toContain('openAppWhenRun: Bool = false')
  expect(swift).toContain('cannot read the Messages inbox')
  expect(queue).toContain(smsIdentity('VM-HDFCBK-S', 'Hello', 1000))
})
