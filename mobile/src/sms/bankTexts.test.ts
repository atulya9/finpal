import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { bankTextRows } from './bankTexts'
import { smsIdentity } from './identity'
import {
  SHORTCUT_ACTION_TITLE,
  SHORTCUT_MESSAGE_CONTAINS,
  describeShortcutStatus,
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
  const steps = shortcutSetupSteps()
  const text = steps.map((s) => `${s.title}\n${s.body}`).join('\n')
  const misses = shortcutMisses().join('\n')
  expect(steps).toHaveLength(5)
  expect(text).toContain(SHORTCUT_ACTION_TITLE)
  expect(text).toContain('Shortcut Input')
  expect(text).toContain('Run Immediately')
  expect(text).toContain('Run After Confirmation')
  expect(text).toContain(SHORTCUT_MESSAGE_CONTAINS)
  expect(misses).toContain('Run After Confirmation')
  expect(misses).toContain(SHORTCUT_MESSAGE_CONTAINS)
})

it('describes one automation, not one per keyword', () => {
  const text = shortcutSetupSteps()
    .map((s) => s.body)
    .join('\n')
  expect(text).not.toMatch(/one automation for each/i)
  expect(text).not.toMatch(/debited|credited|salary/)
})

it('reports whether a Shortcut text has arrived', () => {
  const fmt = () => 'Yesterday at 4:30 pm'
  expect(describeShortcutStatus(null, fmt)).toBe('Waiting for your first bank text.')
  expect(describeShortcutStatus(0, fmt)).toBe('Waiting for your first bank text.')
  expect(describeShortcutStatus(1_700_000_000_000, fmt)).toBe(
    'Working: last text received yesterday at 4:30 pm.',
  )
  expect(describeShortcutStatus(1_700_000_000_000, () => '12 Oct at 4:30 pm')).toBe(
    'Working: last text received 12 Oct at 4:30 pm.',
  )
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
