# Android releases

GitHub Actions builds a signed APK and AAB on its Ubuntu runner and publishes them to GitHub Releases when a `v*` tag is pushed. No EAS or third-party build service is used. Public repositories have free hosted runners; private repositories use their Actions minutes allowance.

Optional Google Drive backup (OAuth clients, Testing mode, and the Play App Signing SHA-1) is documented in [GOOGLE_DRIVE.md](./GOOGLE_DRIVE.md).

## One-time signing setup

On a trusted machine, outside this repository, create the upload keystore:

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore finpal-upload.jks -alias finpal-upload -keyalg RSA -keysize 2048 -validity 10000
```

Choose a strong password and a certificate name other than `Android Debug`. PKCS12 uses the same password for the store and key, so use that password for both password secrets below.

In the repository's **Settings → Environments**, create a GitHub Environment named `release`. Set its deployment branches and tags to **Selected branches and tags**, with only a **Tag** rule matching `v*` (no branch rules). Optionally add a required reviewer to approve builds before signing secrets are available.

Encode the file and set these four secrets in that environment, not as repository secrets. Replace `OWNER/REPO` with this repository. The password commands prompt for values; do not put passwords in shell commands or source files.

```bash
base64 < finpal-upload.jks | tr -d '\n' > finpal-upload.jks.base64
gh secret set ANDROID_UPLOAD_KEYSTORE_BASE64 --env release --repo OWNER/REPO < finpal-upload.jks.base64
gh secret set ANDROID_UPLOAD_STORE_PASSWORD --env release --repo OWNER/REPO
gh secret set ANDROID_UPLOAD_KEY_ALIAS --env release --repo OWNER/REPO --body finpal-upload
gh secret set ANDROID_UPLOAD_KEY_PASSWORD --env release --repo OWNER/REPO
```

Read the upload certificate fingerprint, then set the non-secret variable below. At the variable prompt, paste only the `SHA256` fingerprint from `keytool`, not the label. Colon-separated or plain hex and either letter case work. The workflow requires this variable and checks both the APK and AAB against it. A repository variable with the same name also works, but the release environment is preferred.

```bash
keytool -list -v -keystore finpal-upload.jks -alias finpal-upload
gh variable set ANDROID_UPLOAD_CERT_SHA256 --env release --repo OWNER/REPO
```

Keep an offline backup of the keystore, alias, and passwords outside GitHub. Keep the same signing key for every release: losing it means you cannot update the installed app. Never commit the keystore, its base64 copy, or passwords.

## Sentry

Release APKs and AABs include the debug log. It stays off until the user turns it on. The workflow refuses to build unless these two secrets are set on the `release` environment. The DSN is the Finpal project's client key. The auth token is an organization token that can upload source maps. Do not commit either value.

```bash
gh secret set EXPO_PUBLIC_SENTRY_DSN --env release --repo OWNER/REPO
gh secret set SENTRY_AUTH_TOKEN --env release --repo OWNER/REPO
```

`expo prebuild` applies `@sentry/react-native/expo` with organization `finpal` and project `finpal`, including the Android Gradle plugin so a release build can upload the ProGuard mapping. The release Gradle build then uploads source maps for `finpal@` plus `expo.version`. Debug builds do not upload. A local release build uploads when `SENTRY_AUTH_TOKEN` is set, and the upload step fails when it is not.

## R8 / ProGuard

Release builds minify Java and Kotlin with R8 and shrink unused resources. The `expo-build-properties` plugin in `app.json` sets `android.enableMinifyInReleaseBuilds` and `android.enableShrinkResourcesInReleaseBuilds`. Debug builds are not minified.

Keep rules for the SMS module live in `modules/finpal-sms/android/proguard-rules.pro` and ship as Android consumer rules (`-keep class site.finpal.sms.** { *; }`). `extraProguardRules` on that plugin also keeps `SourceFile` and `LineNumberTable` so a crash stack can be mapped back to a file and line, and keeps Expo's headless app loader: `expo-modules-core` names `RNHeadlessAppLoader` only in manifest meta-data, so without the rule R8 drops it and background tasks cannot start JS (logcat: `Cannot initialize app loader`). Expo modules, Sentry, SQLite, Reanimated, gesture-handler, screens, and Google Sign-In ship their own consumer rules.

The Sentry Android Gradle plugin uploads the R8 mapping when `SENTRY_AUTH_TOKEN` is set. Play Console reads the same mapping from the AAB. The release workflow also copies `mapping.txt` to `finpal-<version>-mapping.txt` and lists it in `SHA256SUMS.txt` for manual reference. Native symbol upload stays off.

If a crash appears only in a release build and the stack names `ClassNotFoundException` or `NoSuchMethodError`, R8 removed or renamed a class something reaches by reflection. Add a `-keep` rule for it: in the SMS module's `proguard-rules.pro` when it is ours, otherwise in `extraProguardRules`.

Reports are sent only after the user turns on the debug log. On Android the native SDK is started by the local `modules/finpal-crash` module, not by `@sentry/react-native`, so native crashes pass `CrashScrub` in `beforeSend`. It drops the install id, breadcrumbs, permissions, memory, storage, battery, locale, time zone, and network state, and keeps the stack, release, app version, device model, and OS. Sentry still derives a coarse location from the sender's IP address on its servers; keep **Prevent Storing of IP Addresses** on in the project's security settings.

## Publish a release

From `apps/mobile/`:

```bash
npm run version:bump -- 1.1.0
```

This sets the app and package versions and the `apps/mobile` entry in the root lockfile, increments `android.versionCode`, and sets `ios.buildNumber` to the same build number. It also sets `ios.version` to the numeric part of the version (`1.1.0-rc.1` → `1.1.0`), because Apple rejects prerelease or build suffixes; Android and the release tag keep the full version. It preserves `app.json` formatting. The helper also works from the repository root as `node apps/mobile/scripts/bump-version.mjs 1.1.0`.

Commit the version bump on your feature branch and merge it through the usual PR flow. From the repository root:

```bash
git add apps/mobile/app.json apps/mobile/package.json package-lock.json
git commit -m "chore(mobile): bump version to 1.1.0"
# After merging, tag the merged commit:
git tag v1.1.0
git push origin v1.1.0
```

The tag must equal `v` plus `expo.version` in `apps/mobile/app.json`. The workflow checks that the native build numbers match and that the Android code is a positive integer, runs mobile tests and typechecking, regenerates Android through Expo config plugins, and builds both files. Release builds contain native code for `arm64-v8a` only, so they install on 64-bit ARM phones but not on 32-bit-only phones or x86 emulators. It checks both signing certificate fingerprints and rejects an APK signed with the debug certificate. The release contains `finpal-1.1.0.apk`, `finpal-1.1.0.aab`, `finpal-1.1.0-mapping.txt`, and `SHA256SUMS.txt`. Versions containing `-` (for example `1.1.0-rc.1`) are marked as prereleases.

To build without publishing a release, run **Android release** manually against an existing `v*` tag, for example `gh workflow run release-android.yml --ref v1.1.0`. The environment rule blocks branch runs, including the default branch selected by the Actions tab. Manual tag runs still need the signing secrets, the Sentry secrets, and the fingerprint variable, and upload the four files as an Actions artifact instead.

Native folders are generated output; do not edit them. Local `npx expo run:android --variant release` uses debug signing when `FINPAL_UPLOAD_STORE_FILE` is unset. For local upload-key signing, set `FINPAL_UPLOAD_STORE_FILE`, `FINPAL_UPLOAD_STORE_PASSWORD`, `FINPAL_UPLOAD_KEY_ALIAS`, and `FINPAL_UPLOAD_KEY_PASSWORD` as environment variables or Gradle properties (properties take precedence).

## Verify a download

Download the APK, AAB, `finpal-<version>-mapping.txt`, and `SHA256SUMS.txt` from the same release into one directory, then run:

```bash
sha256sum --check SHA256SUMS.txt
# macOS:
shasum -a 256 --check SHA256SUMS.txt
```

Both files should report `OK`. The APK can be installed directly; the AAB is a bundle for store distribution. Checksums detect corrupted downloads, not a compromised release page.
