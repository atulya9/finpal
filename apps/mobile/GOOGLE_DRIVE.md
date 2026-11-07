# Google Drive backup — owner setup

Optional Settings → Backup & restore → Google Drive. The app does not upload until a user taps **Connect Google Drive** and signs in. Client IDs below are public identifiers, not secrets.

## Google Cloud project

Project: `finpal-512206`.

- Google Auth Platform is in **Testing** mode.
- Drive API is enabled.
- Data Access scope is only `https://www.googleapis.com/auth/drive.appdata`.
- No billing account is required for this.

## OAuth clients

| Client | ID                                                                        | Where it is used                                                    |
| ------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Web    | `12256190137-uqoghqmcr2hs4lbkmtqm1q88gv0hp4mf.apps.googleusercontent.com` | `webClientId` (required so Android Sign-In can request Drive scope) |
| iOS    | `12256190137-d1cher4nne2ag1ojf8i92rm0lqg8nvd2.apps.googleusercontent.com` | Google Sign-In for iOS                                              |

iOS URL scheme: `com.googleusercontent.apps.12256190137-d1cher4nne2ag1ojf8i92rm0lqg8nvd2`. That value is `iosUrlScheme` on the `@react-native-google-signin/google-signin` config plugin in `app.json`.

Android OAuth clients are for package `site.finpal.app`. Create them with the SHA-1 of the key that signs the build. No Android client ID goes in code; the SDK matches package name plus signing SHA-1.

- Debug: SHA-1 of `android/app/debug.keystore` (created by prebuild; alias `androiddebugkey`, store password `android`).
- Release upload key: SHA-1 of the upload keystore in [RELEASING.md](./RELEASING.md). `keytool -list -v` prints SHA-1 and SHA-256; the OAuth client needs SHA-1.

IDs in code: `src/backup/googleAuth.ts`.

## Testing mode

Only Google accounts listed as test users can sign in. Add them under Google Auth Platform → Audience.

Refresh tokens and sign-ins for test users expire after 7 days. Reconnect about once a week while the project stays in Testing.

## Before publishing

1. In Play Console → Test and release → App integrity, copy the **App signing key certificate** SHA-1 (Play App Signing, not the upload key). Add a third Android OAuth client for `site.finpal.app` with that SHA-1. Do this once, after Play has created the app signing key.
2. Move the Google Auth Platform app to **In production** and finish brand verification: app name, logo, home page https://finpal.site, privacy policy https://finpal.site/privacy, authorized domain `finpal.site`.
3. `drive.appdata` is a non-sensitive scope, so a restricted-scope security assessment is not expected. Confirm that in the console before release. Testing-mode limits (test users only, 7-day expiry) still apply until the app is in production.

## Rebuild after plugin changes

`app.json` plugins are applied at prebuild. Expo Go is not supported. From `apps/mobile/`:

```bash
npx expo prebuild --clean
npm run ios
# or
npm run android
```

## How to test

1. Sign in with a Gmail address that is on the test-user list.
2. Back up, then restore that backup onto a ledger you can afford to replace (restore replaces the on-device ledger).
3. Disconnect, and confirm Finpal asks you to connect again before the next upload.
4. To wipe files already stored: Google Drive on the web → Settings → Manage apps → Finpal → Delete hidden app data. Disconnect revokes Finpal’s access; it does not delete those files. They also go away if the user deletes them from their Google account.
