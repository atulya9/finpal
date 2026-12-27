# AGENTS.md — Finpal

Guidance for coding agents (and humans) working in this repository.

## Product

**Finpal** is a private, **on-device** finance toolkit for Indian taxpayers and planners.

- **Website** (`finpal.site`): planning calculators only. No SMS/ledger UI on the web.
- **Mobile** (`apps/mobile/`): Expo React Native app — tracker-first expense tracker with an on-device SQLite ledger and bank-message capture (see `apps/mobile/AGENTS.md`).
- Calculations and the ledger stay on the user’s device. No backend for user financial data.
- Optional website persistence is **localStorage on this device** — never invent a server API for tax/loan/FIRE inputs.
- Estimates only — not tax, legal, or lending advice. UI copy should stay modest (planning sketches, not bank quotes).
- Tax rules and examples are aimed at **tax year 2026–27** (1 Apr 2026 – 31 Mar 2027), the first year under the Income-tax Act, 2025, unless the task says otherwise. The 2025 Act replaced "previous year" / "assessment year" with "tax year".
- Production website: **https://finpal.site** (Cloudflare Worker with static assets, Workers Builds; config in root `wrangler.toml`).

## Stack

| Layer           | Choice                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| Website         | Vite 8, React 19, TypeScript                                                                             |
| Mobile          | Expo (React Native) under `apps/mobile/` — tracker-first, on-device ledger (see `apps/mobile/AGENTS.md`) |
| Website routing | React Router (`BrowserRouter` in `apps/web/src/App.tsx`)                                                 |
| Website UI      | Tailwind CSS v4, shadcn-style primitives under `apps/web/src/components/ui/`                             |
| Forms           | React Hook Form + Zod (`@hookform/resolvers`)                                                            |
| State           | Zustand for UI prefs; tool inputs usually RHF + localStorage                                             |
| Charts          | Recharts (FIRE, step-up SIP, loan EMI, …)                                                                |
| Lint / test     | `oxlint`, `vitest` (website)                                                                             |
| Path alias      | `@/*` → `apps/web/src/*` (website)                                                                       |
| Shared          | `@finpal/shared` (`packages/shared`): pure TS used by both apps — no DOM, no React Native                |
| Workspaces      | npm workspaces, one root `package-lock.json`                                                             |

Do **not** wrap the website in Capacitor/WebView. Mobile UI is a separate app; pure TS both apps need (tax concepts, tax-year utilities, later the handoff format) goes in `packages/shared`.

### Commands

All from the repo root (npm workspaces: `apps/web`, `apps/mobile`, `packages/shared`):

```bash
npm install               # every workspace; one root package-lock.json
npm run dev               # local website (apps/web)
npm run build             # tsc -b && vite build in apps/web (required before deploy) → apps/web/dist
npm run test              # vitest: packages/shared + apps/web
npm run lint              # oxlint, whole repo
npm run preview           # serve apps/web/dist
npm run test:mobile       # vitest: apps/mobile
npm run typecheck:mobile  # tsc --noEmit: apps/mobile
```

Mobile (native simulators, not Expo Go):

```bash
cd apps/mobile
npm run ios       # expo run:ios
npm run android   # expo run:android (JAVA_HOME = JDK 21)
```

Root scripts don't forward extra arguments. While iterating, call the workspace: `npm run test -w apps/web -- <path>`, `npm run test -w packages/shared`, `npm run test -w apps/mobile -- <path>`.

Add a dependency to the workspace that uses it: `npm install <pkg> -w apps/web` (or `-w apps/mobile`, using `npx expo install` from `apps/mobile` for Expo-managed packages).

## Repository layout

```
package.json             # npm workspaces root: scripts + repo-wide tooling (oxlint, prettier, vitest)
wrangler.toml            # Cloudflare static assets from apps/web/dist
packages/shared/         # @finpal/shared: pure TS for both apps (no DOM, no React Native)
  src/                   # tax concepts, tax-year utilities (+ tests)
apps/web/                # Website: index.html, public/, vite.config.ts, tsconfig*.json
  src/
    <domain>/            # Pure calculation engines (no React); move to packages/shared only if mobile needs one
      compute.ts
      compute.test.ts
      types.ts
      index.ts
    components/
      <tool>/            # Form + schema (+ charts)
      tools/             # Shared ResultHero, HandoffCallout, …
      ui/                # Design-system primitives
      layout/
    pages/tools/         # Route pages that wire form ↔ compute ↔ storage
    lib/                 # format, storage, tool-transfer, chart-format
    tools/catalog.ts     # Tool index metadata
    App.tsx              # Website routes
apps/mobile/             # Expo React Native app (on-device tracker)
```

**Rule of thumb:** business math lives in `apps/web/src/<domain>/` (or `packages/shared` when both apps need it), not in page components. Pages compose UI, call `compute*`, and persist form values.

### Adding a new tool (checklist)

Paths below are relative to `apps/web/`.

1. **Engine** — `src/<domain>/{types,compute,index}.ts` + unit tests in `compute.test.ts`.
2. **Form + page** — `src/components/<tool>/{schema,Form}.tsx` + `src/pages/tools/<Tool>Page.tsx` (use shared chrome: `ToolPageHeader`, `ResultHero`, `createFormStorage`).
3. **Storage** — `src/lib/<tool>-storage.ts` via `createFormStorage` (+ `prepare` migrate if needed). Add **migration tests** when `prepare` is non-trivial.
4. **Register once** — add `ToolId` + meta in `src/tools/registry.ts` (include `seoTitle` + `seoDescription`), icon in `src/tools/catalog.ts`, lazy page in `src/tools/routes.tsx`, storage clear/has in `src/lib/tool-storage-registry.ts`, and explainer/FAQ copy in `src/tools/content.ts` (rendered via `ToolExplainer` and build-time prerender). Routes, Settings, titles, catalog, client head tags (`src/lib/seo.ts`), FAQ JSON-LD, `sitemap.xml`, prerendered `dist/tools/<id>/index.html`, and agent files (`llms.txt`, `llms-full.txt`, `tools.json` via `src/lib/agent-files.ts`) derive from the registry + content. No separate sitemap/prerender/llms path list is required.
5. **README** — tools table (+ handoffs table if relevant).
6. **Handoffs** (optional) — builders/apply under `src/lib/tool-transfer/`; use `HandoffCallout` / `TransferAppliedBanner`.

Mirror an existing tool of similar complexity (e.g. `loan-emi`, `step-up-sip`, `fire`) rather than inventing a new pattern.

## Domain rules

### Pure compute modules

- Deterministic, side-effect free; no `localStorage`, no React.
- Prefer rupee rounding at display boundaries / per-instalment steps as existing engines do (`Math.round` where money is shown).
- Export a small public surface from `index.ts`.
- Cover formulas and edge cases with Vitest (zero rate, empty inputs, caps, prepayment maps, etc.).

### Forms and schemas

- Zod schemas live next to the form (`schema.ts`).
- Map form values → engine input via an explicit `to*Input` helper.
- Currency fields: use `CurrencyInput` / shared money helpers in `src/lib/format.ts` (Indian grouping).
- Defaults should not silently change results in surprising ways (e.g. empty prepay rows with amount `0` that are filtered out of compute).

### Storage

- Keys are `finpal-*` (legacy `taxpal-*` may still be read for migration — don’t break that without reason).
- Use `createFormStorage` (`src/lib/form-storage.ts`); always `safeParse` on load; fall back to defaults on failure.
- Settings clears each tool via `tool-storage-registry` (derived from registry order).
- Non-trivial `prepare` / migrate hooks require unit tests (see `fire-storage.test.ts`, `loan-emi-storage.test.ts`, `capital-gains-storage.test.ts`).

### Cross-tool handoffs

- One-shot payload in localStorage (`TOOL_TRANSFER_STORAGE_KEY` under `src/lib/tool-transfer/`).
- Source builds a transfer; target consumes once and shows a banner.
- **Do not** upload handoff data anywhere. Keep payloads small and typed.
- When adding a handoff: extend builders/apply in `tool-transfer/`; `ToolId` comes from `src/tools/registry.ts`.

### UI consistency

- Tool pages use the shared shell, muted “All tools” back link, section headers with badge + uppercase title + hairline.
- Primary numbers go through `ResultHero` where possible.
- Interactive controls should feel clickable (`cursor-pointer` on buttons).
- Charts: prefer tokens / colors from `src/lib/chart-format.ts` and existing tool charts.
- Prefer accessible labels (`Label`, `aria-*`) over unlabeled icon-only actions.

### Privacy and copy

- Never add analytics that track users across sites or send form values/financial inputs off-device. Cookieless Cloudflare Web Analytics on the website (`VITE_CF_WEB_ANALYTICS_TOKEN`, production build only) is owner-approved for aggregate page-view counts (#181).
- Disclaimers: estimates, tax-year scope, not professional advice. Every result shows an "Estimate, not … advice" line linking to `/methodology`: `ResultHero` renders it from its required `toolId` prop (add the tool to `RESULT_DISCLAIMER` in `apps/web/src/lib/methodology.ts`); a result without `ResultHero` uses `ResultDisclaimer`. Assumptions and out-of-scope items for all tools live on `/methodology` (same file).
- Prefer plain Indian-finance language (EMI, LTCG, §80C, metro HRA) over vague global jargon.
- Body copy says "tax year 2026–27", not FY / AY. SEO titles and meta descriptions (`seoTitle`, `seoDescription`, `SITE_DESCRIPTION`, `index.html`) keep "FY 2026–27" and familiar section numbers because that is what people search.
- Cite sections as the old number with the new one: `§80C (now s.123)`, `(§74, now s.111)`; a repeat in the same string can be plain `§80C`. The map lives in `ACT_1961_TO_2025` (`packages/shared/src/taxSections.ts`), checked against the official Act text; `apps/web/src/lib/tax-sections.test.ts` fails on a pair that disagrees with it. Never guess a new number: add it to the map from the official text first.

## Git and PR workflow

**Default:** feature branch → PR → merge. Do **not** push feature work straight to `main` unless the user explicitly asks to ship on `main`.

```bash
git checkout -b feat/<short-name>
# … work …
git push -u origin HEAD
gh pr create   # fill title/body from actual diff
```

### Commits

- [Conventional Commits](https://www.conventionalcommits.org/): `feat(tools): …`, `fix(…)`, `test(…)`, `docs(…)`, `chore(…)`.
- Prefer one logical change per commit when practical; PRs can still group related commits.

### Before commit / PR

- Run tests for touched modules (`npm run test -w <workspace> -- <path>`).
- Run `npm run build` if types or routes changed (CI-equivalent local check).
- Do not commit secrets, `.env` with keys, or large unrelated `dist/` churn unless deploy workflow requires it (usually Cloudflare builds from source).

### Review-before-stage (owner preference)

If the user has asked agents to **stop before staging** so they can review first, do that: show the plan/diff, wait for explicit go-ahead, then stage/commit/push/PR.

### Issues

- Link GitHub issues in PR body (`Closes #N` when the PR fully ships the issue).
- Verify production only after deploy (e.g. finpal.site bundle/route), then close issues with a short note.

## What not to do

- Don’t move calculation logic into React components or storage helpers.
- Don’t add a backend, auth, or cloud sync for calculator inputs without an explicit request.
- Don’t force-push `main` or rewrite published history.
- Don’t invent tax law “improvements” that contradict existing engines without tests and clear tax-year assumptions.
- Don’t leave handoffs or storage keys half-wired (catalog without route, route without clear-in-settings, etc.).

## Quick reference — current tools

| Path                   | Engine folder                                                | Notes                           |
| ---------------------- | ------------------------------------------------------------ | ------------------------------- |
| `/tools/income-tax`    | `tax-engine`, `itr-recommender` · UI `components/income-tax` | Old/new regime, Chapter VI-A    |
| `/tools/take-home`     | `take-home`                                                  | CTC → in-hand                   |
| `/tools/hra`           | `hra`                                                        | §10(13A) (now Sch. III (11))    |
| `/tools/capital-gains` | `capital-gains`                                              | Asset-class CG                  |
| `/tools/fire`          | `fire`                                                       | Multi-line investments/expenses |
| `/tools/step-up-sip`   | `step-up-sip`                                                | SIP + step-up; handoff → FIRE   |
| `/tools/loan-emi`      | `loan-emi`                                                   | EMI + prepays; handoff → FIRE   |
| `/tools/advance-tax`   | `advance-tax`                                                | Instalments + 234B/C sketch     |

When unsure, **copy the nearest existing tool end-to-end** and delete what you don’t need.
