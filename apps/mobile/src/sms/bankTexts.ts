export type BankTextPlatform = 'ios' | 'android' | 'other'

export type BankTextRow = 'shortcuts' | 'sms-access' | 'rules' | 'notifications' | 'reload'

/**
 * Customize → Bank texts.
 * Android can read the inbox, so it offers access, alerts, and reload.
 * iPhone cannot read Messages. A Shortcut hands over a new text, and
 * reload is not possible there.
 */
export function bankTextRows(platform: BankTextPlatform): readonly BankTextRow[] {
  if (platform === 'ios') return ['shortcuts', 'rules']
  if (platform === 'android') return ['sms-access', 'rules', 'notifications', 'reload']
  return ['rules']
}
