# Security Policy

## Reporting a vulnerability

Please report security issues privately using **GitHub Private Vulnerability Reporting**:

- [Open a private security advisory](https://github.com/atulya9/finpal/security/advisories/new)

**Do not open a public issue** for a security vulnerability, and never include real bank texts, account or card numbers, PANs, UPI IDs, or backup files in any report.

## What to include

- Affected surface: website (`finpal.site`), Android app, or iOS app
- Version (app: **Customize → About**) or page URL
- Clear steps to reproduce the issue
- Synthetic or redacted example inputs only

## Scope

Finpal is an on-device finance toolkit with no backend for user financial data. High-priority reports include anything that:

- Leaks website calculator inputs, imported app data, or `.finpal-handoff` contents
- Exposes SQLite ledger records, saved bank SMS text, or backup passphrases
- Bypasses Android SMS/permission boundaries or backup encryption (`scrypt` + `AES-256-GCM`)
- Introduces script injection or unsafe parsing in the website or mobile app

## Supported versions

Security fixes apply to the current `main` deployment of `finpal.site` and the latest mobile release under `apps/mobile/`.

## Response

Finpal is maintained by a single developer on a best-effort basis. Expect an initial acknowledgement within a few days, followed by coordinated disclosure once a fix is ready.
