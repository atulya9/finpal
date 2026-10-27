import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

type FinpalGoogleNative = {
  getGoogleAccessTokenNoUi: (email: string, scope: string, forceRefresh: boolean) => Promise<string>
}

/**
 * Android: a token call that never opens Google's consent screen (modules/finpal-sms
 * GoogleAccessToken.kt). Null on iOS, where the SDK's getTokens never shows UI, and on a build
 * without the native function.
 */
export function noUiTokenSource(): FinpalGoogleNative['getGoogleAccessTokenNoUi'] | null {
  if (Platform.OS !== 'android') return null
  const native = requireOptionalNativeModule<Partial<FinpalGoogleNative>>('FinpalSms')
  return typeof native?.getGoogleAccessTokenNoUi === 'function'
    ? native.getGoogleAccessTokenNoUi.bind(native)
    : null
}
