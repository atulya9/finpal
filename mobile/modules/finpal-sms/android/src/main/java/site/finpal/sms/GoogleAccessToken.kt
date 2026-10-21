package site.finpal.sms

import android.accounts.Account
import android.content.Context
import com.google.android.gms.auth.GoogleAuthException
import com.google.android.gms.auth.GoogleAuthUtil
import com.google.android.gms.auth.UserRecoverableAuthException
import expo.modules.kotlin.exception.CodedException
import java.io.IOException

/**
 * Access token for automatic backups that never opens UI. The Google Sign-In SDK's getTokens
 * always launches Google's consent screen when the grant needs it; this reports that instead.
 * Must run off the main thread (Expo AsyncFunction does).
 */
internal object GoogleAccessToken {
  fun get(context: Context, email: String, scope: String, forceRefresh: Boolean): String {
    val account = Account(email, "com.google")
    val scopes = "oauth2:$scope"
    try {
      if (forceRefresh) GoogleAuthUtil.clearToken(context, GoogleAuthUtil.getToken(context, account, scopes))
      return GoogleAuthUtil.getToken(context, account, scopes)
    } catch (e: UserRecoverableAuthException) {
      throw CodedException("ERR_GOOGLE_CONSENT", "Google needs the user to sign in again.", null)
    } catch (e: GoogleAuthException) {
      throw CodedException("ERR_GOOGLE_AUTH", "Google refused the token request.", null)
    } catch (e: IOException) {
      throw CodedException("ERR_GOOGLE_NETWORK", "Could not reach Google.", null)
    }
  }
}
