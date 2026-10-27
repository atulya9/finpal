# Maintenance budget

Recurring work that keeps Finpal correct and installable. This is a one-person project, so it is sized to fit a few weekends a year.

| Task                 | When                                              | Rough effort                     |
| -------------------- | ------------------------------------------------- | -------------------------------- |
| Expo SDK upgrade     | Once a year                                       | About a weekend                  |
| Tax-rule update      | After each Union Budget (1 Feb)                   | One to two weekends              |
| Dependency triage    | Weekly Dependabot PRs                             | 15–30 minutes a week             |
| Play target API bump | Each August, when Play raises the required target | Usually part of the Expo upgrade |

## Expo SDK upgrade (yearly)

The app is on Expo SDK 57. Expo ships about three SDKs a year; skipping to one upgrade a year keeps the work batched.

1. Read the SDK release notes and breaking changes for each SDK being skipped.
2. In `mobile/`: `npx expo install expo@^<new>` then `npx expo install --fix`.
3. Rebuild both platforms (`npm run ios`, `npm run android`) and run the mobile tests: `npm run test -- --config vitest.mobile.config.ts`.
4. Check the native module (`mobile/modules/finpal-sms`), SMS capture, notifications, Drive backup and the release workflow.
5. Confirm the new SDK meets Play's target API requirement before the August deadline.

Dependabot skips minor and major updates for Expo SDK packages (`.github/dependabot.yml`), so they only move during this upgrade.

## Tax-rule update (yearly, after the Union Budget)

The website's tax engines are written for one financial year at a time (currently FY 2026–27). After each Budget and Finance Act:

1. List the changes: slabs, rebate, standard deduction, surcharge, cess, Chapter VI-A limits, capital-gains rates and holding periods, advance-tax due dates and interest.
2. Update the engines under `src/` (`tax-engine`, `take-home`, `capital-gains`, `advance-tax`, `hra`) with tests for each changed rule.
3. Update the FY labels, disclaimers, explainer copy (`src/tools/content.ts`) and `AGENTS.md`.
4. Ship before the new FY starts on 1 April.

Issue #163 tracks the golden tests and the yearly process in more detail.

## Dependency triage (weekly)

Dependabot opens grouped PRs on Mondays: one for website minor and patch updates, one for mobile patches, and one for GitHub Actions. Major updates arrive as separate PRs.

- Merge grouped PRs when CI is green.
- For majors, read the changelog. Upgrade, or close the PR and note why.
- Security alerts take priority over the weekly batch.
