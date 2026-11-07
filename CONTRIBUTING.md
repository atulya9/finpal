# Contributing to Finpal

Thanks for helping. Finpal is an **on-device** finance toolkit for Indian taxpayers: a website of planning calculators (`finpal.site`) and a tracker-first mobile app. Contributions are licensed under **[AGPL-3.0-only](LICENSE)** — see [LICENSE](LICENSE).

## Setup

Finpal is an npm workspaces repo: `apps/web` (website), `apps/mobile` (Expo app) and `packages/shared` (pure TypeScript used by both). Install once from the repo root:

```bash
npm install
```

The mobile app (`apps/mobile/`) is a native Expo app and needs Xcode (iOS) / Android Studio + JDK 21 (Android). See [`apps/mobile/README.md`](apps/mobile/README.md) for prerequisites and simulator setup:

```bash
cd apps/mobile
npm run ios       # iOS Simulator
npm run android   # Android emulator (JDK 21)
```

## Running tests and lint

From the repo root:

```bash
npm run test               # packages/shared + website (vitest)
npm run lint               # oxlint, whole repo
npm run build              # website typecheck + production build
npm run test:mobile        # mobile tests (vitest)
npm run typecheck:mobile   # mobile tsc --noEmit
```

Run the tests for the files you touch before opening a PR.

## Contributor License Agreement

Before your first pull request can be merged, sign the [CLA](CLA.md). The CLA bot comments on your PR with the sentence to reply with; you sign once. You keep the copyright in your work, and the CLA lets the maintainer keep the option to dual-license or relicense Finpal later.

## Questions and issues

- Questions and feedback: [Discussions](https://github.com/atulya9/finpal/discussions).
- Bugs, feature requests and bank texts Finpal didn't recognise: use the [issue templates](https://github.com/atulya9/finpal/issues/new/choose). Redact bank texts first.

## Branch and commit conventions

- Work on a feature branch and open a PR — don't push to `main`.
- Follow [Conventional Commits](https://www.conventionalcommits.org/): `feat(...)`, `fix(...)`, `test(...)`, `docs(...)`, `chore(...)`; one logical change per commit when practical.
- [AGENTS.md](AGENTS.md) has the full repo conventions (domain rules, storage keys, tool registration checklist).

## Privacy rules

- **No analytics tracking user data, and no backend for user financial data.** Website persistence is localStorage on this device; the mobile ledger is SQLite plus AsyncStorage on the device.
- Nothing should send form values, ledger rows, or bank-message content off the device.
- Keep copy modest: estimates, not professional advice.

## Adding a bank SMS template

Recognised bank wordings live in `apps/mobile/src/sms/templates.ts` as entries of `SMS_TEMPLATES`. Each template has:

- `id` — stable kebab-case identifier (e.g. `hdfc.verb-first-spend`)
- `senderPrefixes` — bank-family prefixes from the sender classifier (e.g. `['HDFC']`), not the full SMS header
- `pattern` — a `RegExp` with a named `amount` group that must capture the transaction amount (never a balance); the shared grammar covers generic wordings
- `direction` — `debit` or `credit`
- `instrument` — one of `upi` | `card` | `neft` | `imps` | `cash` | `other` (fallback when the shared instrument scan still says `other`)
- `examples` — one or more `{ sender, body }` fixtures proving the wording parses

To change a template, add the new wording as an `examples` entry — `apps/mobile/src/sms/templates.test.ts` runs every example through `parseSms` automatically. Add an extra case in `parseSms.test.ts` (or the relevant `apps/mobile/src/sms/*.test.ts`) when the wording needs more checking, then run the mobile tests.

**Fixtures must be synthetic — never paste a real SMS.**

- Replace card/account digits with placeholders like `XX1111`
- Use round made-up amounts and balances
- Use fake 12-digit references like `123456789012`
- Use generic merchants (`CAFE`, `SWIGGY`)
- Never include real names or phone numbers

A compliant fixture:

```ts
examples: [
  { sender: 'VM-HDFCBK-S', body: 'Rs.500.00 debited from A/c XX1111 to swiggy@ybl. UPI Ref 123456789012.' },
],
```
