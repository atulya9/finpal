# AGENTS.md — Finpal

Guidance for coding agents (and humans) working in this repository.

## Product

**Finpal** is a private, **on-device** finance toolkit for Indian taxpayers and planners.

- Calculations run **in the browser only**. No backend for user financial data.
- Optional persistence is **localStorage on this device** — never invent a server API for tax/loan/FIRE inputs.
- Estimates only — not tax, legal, or lending advice. UI copy should stay modest (planning sketches, not bank quotes).
- Tax rules and examples are aimed at **FY 2026–27** (assessment year 2027–28) unless the task says otherwise.
- Production: **https://finpal.site** (Cloudflare Pages / Workers static SPA via `wrangler.toml`).

## Stack

| Layer | Choice |
|--------|--------|
| App | Vite 8, React 19, TypeScript |
| Routing | React Router (`BrowserRouter` in `src/App.tsx`) |
| UI | Tailwind CSS v4, shadcn-style primitives under `src/components/ui/` |
| Forms | React Hook Form + Zod (`@hookform/resolvers`) |
| State | Zustand for UI prefs; tool inputs usually RHF + localStorage |
| Charts | Recharts (FIRE, step-up SIP, loan EMI, …) |
| Lint / test | `oxlint`, `vitest` |
| Path alias | `@/*` → `src/*` |

### Commands

```bash
npm install
npm run dev       # local app
npm run build     # tsc -b && vite build (required before deploy)
npm run test      # vitest run
npm run lint      # oxlint
npm run preview   # serve dist
```

Prefer `npm run test -- --run <path>` while iterating on a module.

## Repository layout

```
src/
  <domain>/              # Pure calculation engines (no React)
    compute.ts
    compute.test.ts
    types.ts
    index.ts
  components/
    <tool>/              # Form + schema (+ charts)
    tools/               # Shared ResultHero, HandoffCallout, …
    ui/                  # Design-system primitives
    layout/
  pages/tools/           # Route pages that wire form ↔ compute ↔ storage
  lib/                   # format, storage, tool-transfer, chart-format
  tools/catalog.ts       # Tool index metadata
  App.tsx                # Routes
```

**Rule of thumb:** business math lives in `src/<domain>/`, not in page components. Pages compose UI, call `compute*`, and persist form values.

### Adding a new tool (checklist)

1. **Engine** — `src/<domain>/{types,compute,index}.ts` + unit tests in `compute.test.ts`.
2. **Form** — `src/components/<tool>/{schema,Form}.tsx` (Zod + RHF); charts if needed.
3. **Storage** — `src/lib/<tool>-storage.ts` (load/save/clear; safe parse + defaults).
4. **Page** — `src/pages/tools/<Tool>Page.tsx` (layout: back link, form, `ResultHero`, charts, notes, disclaimer).
5. **Route** — register in `src/App.tsx`.
6. **Catalog** — `src/tools/catalog.ts` (id, path, category, icon, highlights).
7. **Settings** — clear-storage entry if the tool persists data (`SettingsPage`).
8. **Document title** — update `src/lib/document-title.ts` (+ test) if paths are listed there.
9. **README** — tools table (+ handoffs table if relevant).
10. **Handoffs** (optional) — `src/lib/tool-transfer.ts` builders + target apply logic; use `HandoffCallout` / `TransferAppliedBanner`.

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
- Always `safeParse` on load; fall back to defaults on failure.
- Settings must be able to clear each tool’s key.

### Cross-tool handoffs

- One-shot payload in localStorage (`TOOL_TRANSFER_STORAGE_KEY` in `tool-transfer.ts`).
- Source builds a transfer; target consumes once and shows a banner.
- **Do not** upload handoff data anywhere. Keep payloads small and typed.
- When adding a handoff: extend `ToolId`, labels, paths, builder, and consumer.

### UI consistency

- Tool pages use the shared shell, muted “All tools” back link, section headers with badge + uppercase title + hairline.
- Primary numbers go through `ResultHero` where possible.
- Interactive controls should feel clickable (`cursor-pointer` on buttons).
- Charts: prefer tokens / colors from `src/lib/chart-format.ts` and existing tool charts.
- Prefer accessible labels (`Label`, `aria-*`) over unlabeled icon-only actions.

### Privacy and copy

- Never add analytics that send form values off-device without an explicit product decision.
- Disclaimers: estimates, FY scope, not professional advice.
- Prefer plain Indian-finance language (EMI, LTCG, §80C, metro HRA) over vague global jargon.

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

- Run tests for touched modules (`npm run test -- --run …`).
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
- Don’t invent tax law “improvements” that contradict existing engines without tests and clear FY assumptions.
- Don’t leave handoffs or storage keys half-wired (catalog without route, route without clear-in-settings, etc.).

## Quick reference — current tools

| Path | Engine folder | Notes |
|------|----------------|--------|
| `/tools/income-tax` | `tax-engine`, `itr-recommender` · UI `components/income-tax` | Old/new regime, Chapter VI-A |
| `/tools/take-home` | `take-home` | CTC → in-hand |
| `/tools/hra` | `hra` | §10(13A) |
| `/tools/capital-gains` | `capital-gains` | Asset-class CG |
| `/tools/fire` | `fire` | Multi-line investments/expenses |
| `/tools/step-up-sip` | `step-up-sip` | SIP + step-up; handoff → FIRE |
| `/tools/loan-emi` | `loan-emi` | EMI + prepays; handoff → FIRE |
| `/tools/advance-tax` | `advance-tax` | Instalments + 234B/C sketch |

When unsure, **copy the nearest existing tool end-to-end** and delete what you don’t need.
