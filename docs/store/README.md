# Store console answers

Hand-copy these into the store consoles (store forms are manual; nothing is
generated from the codebase).

| File | For | Expected outcome |
| --- | --- | --- |
| [`play-data-safety.md`](./play-data-safety.md) | Google Play — **Data safety**, **SMS and Call Log permissions**, and **Foreground service permissions** | "No user data collected or shared"; request the "SMS-based money management" exception (approval is up to Play) |
| [`app-store-privacy.md`](./app-store-privacy.md) | App Store Connect — **App Privacy** questionnaire | "Data Not Collected" |

Shared premise (checked against `mobile/` code on 2026-10-19): no user-data upload or
analytics/crash/ad SDKs were found. Finpal makes no network request; data leaves the
device only when the user exports a `.finpal` backup through the OS share sheet to a
place they choose, or when their own OS backup copies it to their account.
Full SMS text is retained locally, including after transaction deletion. Local
processing is not "collection" under either platform's definition.

**Before submission:** the privacy policy must be deployed and live at
https://finpal.site/privacy. Resolve each file's **Open questions for the
maintainer**: backup decision, accurate retention/disclosure and explicit SMS
consent, demo video (Privacy switch and Reload messages), and release manifest /
Console checks. These docs do not implement those changes.
