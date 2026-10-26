import { expect, it } from 'vitest'
import { needsSmsDisclosure, SMS_DISCLOSURE } from './disclosure'
import type { SmsAccess } from './permissions'

function access(
  platform: SmsAccess['platform'],
  receive: boolean,
  read: boolean,
  blocked = false,
): SmsAccess {
  return { platform, receive, read, blocked }
}

it('needs disclosure on Android when access is missing or only partial', () => {
  expect(needsSmsDisclosure(access('android', true, true))).toBe(false)
  expect(needsSmsDisclosure(access('android', true, true, true))).toBe(false)
  expect(needsSmsDisclosure(access('android', true, false))).toBe(true)
  expect(needsSmsDisclosure(access('android', false, true))).toBe(true)
  expect(needsSmsDisclosure(access('android', false, false))).toBe(true)
  expect(needsSmsDisclosure(access('android', false, false, true))).toBe(true)
})

it('needs no disclosure on iOS or other platforms', () => {
  expect(needsSmsDisclosure(access('ios', false, false))).toBe(false)
  expect(needsSmsDisclosure(access('ios', true, true))).toBe(false)
  expect(needsSmsDisclosure(access('other', false, false))).toBe(false)
  expect(needsSmsDisclosure(access('other', true, true))).toBe(false)
})

it('shares the prominent-disclosure copy with the screen', () => {
  expect(SMS_DISCLOSURE).toEqual({
    title: 'Read bank texts on this phone?',
    paragraphs: [
      'Finpal reads bank transaction texts on this phone — the sender, the message text, and the time.',
      'It turns them into transactions in your Finpal ledger, including new texts as they arrive while the app is closed.',
      'Texts are processed and stored only on this phone. Finpal has no server.',
      'A copy leaves this phone only in a backup you make, such as Google Drive backup. Nothing else is uploaded.',
      'You can turn this off any time in Customize → Privacy or in Android settings.',
    ],
    agree: 'Agree and continue',
    notNow: 'Not now',
  })
})
