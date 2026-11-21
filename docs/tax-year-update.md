# Yearly Tax Rule Update Checklist

Run this checklist every year after the Union Budget (1 February) so Finpal's calculators, shared tax concepts, golden tests, and SEO pages stay accurate for the upcoming tax year — while keeping the previous tax year available through return-filing season.

## Timing & Keeping the Previous Year Available

| Window                                    | Goal                                                                                                                                                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1 Feb (Budget Day)**                    | Read the Finance Bill & Explanatory Memorandum; open a tracking issue and draft branch with the delta list.                                                                                                                               |
| **Feb–Mar (before Finance Act assent)**   | Implement new-year rules, concepts, and golden tests. If shipping a preview before assent, label it clearly as _proposed under Finance Bill_.                                                                                             |
| **Late Mar (before 1 Apr)**               | Verify against the enacted Finance Act and CBDT notifications; ship the new tax year as the default for planning calculators before 1 April.                                                                                              |
| **Apr–Jul (ITR filing season)**           | **Keep the previous tax year's rules intact and selectable.** Taxpayers filing returns in June and July (and importing a previous-year `.finpal-handoff` file from the mobile app) still need exact calculations for the year just ended. |
| **After 31 Jul (or 31 Dec belated date)** | Decide whether to keep or retire the older year from UI selectors; never remove a year while mobile handoffs for it are still in active filing use.                                                                                       |

---

## 1. Read the Finance Bill / Finance Act & List Changes

Use primary sources only — never copy unverified rates from third-party blogs:

- Finance Bill & Memorandum Explaining the Provisions (`indiabudget.gov.in`)
- Union Budget Speech (Annex to Part B) & PIB / CBDT Budget FAQs (`pib.gov.in`, `incometaxindia.gov.in`)
- Enacted Finance Act & consolidated Income-tax Act, 2025 text (`incometaxindia.gov.in`)
- Amendments to the Income-tax Rules, 2026 (e.g., Rule 279 HRA metro list)

Record every change (and explicitly confirm "no change" where untouched) in the PR / issue:

- [ ] **New-regime slabs** (`§115BAC`, now `s.202`)
- [ ] **Old-regime slabs** (below 60, senior 60–79, super senior 80+)
- [ ] **Standard deduction** (old vs. new regime)
- [ ] **Rebate & marginal relief** (`§87A`, now `s.156` — threshold, cap, special-rate exclusions)
- [ ] **Surcharge brackets, caps & marginal relief** (old vs. new max cap, 15% cap on capital gains)
- [ ] **Health & Education Cess** rate
- [ ] **Chapter VIII (formerly Chapter VI-A) caps** (`§80C` / `s.123`, `§80CCD(1B)` / `s.124(3)`, `§80CCD(2)` / `s.124(1)` with `s.124(2)` for the new-regime 14% cap, `§80D` / `s.126`, `§80TTA` & `§80TTB` / `s.153`)
- [ ] **Salary exemptions** (HRA `§10(13A)` / `Sch. III (11)` & Rule 279 metro cities, professional tax `§16(iii)` / `s.19(1)`, LTA `§10(5)` / `Sch. III (8)`)
- [ ] **Capital gains** (`§111A` / `s.196`, `§112` / `s.197`, `§112A` / `s.198` rates, annual exemption, holding periods, loss set-off `§70` / `s.108` & `§74` / `s.111`, grandfathering `§55(2)(ac)` / `s.90(7)`)
- [ ] **Advance tax** (`§208` / `s.404` threshold, instalment percentages & due dates, `§234B` / `s.424` and `§234C` / `s.425` safe harbours & rates)
- [ ] **Section numbers** — verify whether any Income-tax Act, 2025 section numbers changed or new sections were introduced

---

## 2. Update `@finpal/shared` (`packages/shared/src/`) & Mobile

- [ ] **`taxSections.ts`** — add or update any 1961 → 2025 section mappings verified against the official consolidated Act text (never guess a section number). Extend `packages/shared/src/taxSections.test.ts` to verify concept lists across all `SUPPORTED_TAX_YEARS` (not just `2026-27`), and confirm `apps/web/src/lib/tax-sections.test.ts` passes.
- [ ] **`taxConcepts/<new-year>.ts`** — add the new tax year's concept definitions, caps, and statutory section refs.
- [ ] **`taxConcepts/index.ts`** — register `<new-year>` in `BY_YEAR` and append it to `SUPPORTED_TAX_YEARS` (oldest first). **Keep the previous year's file and entry in `BY_YEAR`** so mobile tagging and June–July `.finpal-handoff` imports for the prior year keep working.
- [ ] **`taxConcepts/taxConcepts.test.ts`** — add assertions covering the new year's concepts and caps alongside the previous year.
- [ ] **`taxYear.ts` & `handoff/payload.ts`** — verify tax-year parsing (`isTaxYear`, `taxYearOfLocalDay`) and handoff payload validation accept both the previous and new tax years, and confirm `apps/web/src/lib/import-handoff.ts` resolves `<prev-year>` concepts from `packages/shared`.
- [ ] **Mobile app (`apps/mobile/`)** — `apps/mobile/src/tax/overview.ts` defaults to the newest entry in `SUPPORTED_TAX_YEARS`; verify both `<prev-year>` and `<new-year>` views and `.finpal-handoff` exports work before cutting a mobile release.

---

## 3. Update Calculation Engines (`apps/web/src/`)

Keep both the previous and new tax years runnable side-by-side:

- [ ] **`tax-engine/`**
  - Add `apps/web/src/tax-engine/fy<new-year>/rules.ts` with primary-source URLs in `sources`.
  - **Keep `fy<prev-year>/rules.ts` untouched** for return filing in June and July.
  - Lift `getRules(financialYear)` and `SUPPORTED_FINANCIAL_YEARS` into a shared `apps/web/src/tax-engine/rules.ts` registry supporting both `<prev-year>` and `<new-year>` (defaulting to `<new-year>`), and update the re-exports in `apps/web/src/tax-engine/index.ts`.
  - Update the default fallback in `apps/web/src/tax-engine/compute.ts` (`input.financialYear ?? '<new-year>'`, or delegate the default to `getRules()`) — `take-home/compute.ts` relies on this default.
  - If any deduction cap in `tax-engine/deductions.ts` changes between years, make the cap year-aware (driven by `FinancialYearRules` or a year-keyed cap table) rather than overwriting the previous year's limit.
- [ ] **`advance-tax/`**
  - Add `<new-year>` to `FY_META` in `apps/web/src/advance-tax/compute.ts` (with the new year's 15 Jun / 15 Sep / 15 Dec / 15 Mar due-date labels) and widen `FinancialYearId` in `apps/web/src/advance-tax/types.ts`. **Keep `<prev-year>` in `FY_META`.**
  - Widen `advanceTaxFormSchema.financialYear` in `apps/web/src/components/advance-tax/schema.ts` from a single `z.literal(...)` to `z.enum([...])` (with a storage migration test so saved prior-year `localStorage` inputs do not fail `safeParse`), and update hardcoded due-date labels in `apps/web/src/components/advance-tax/AdvanceTaxForm.tsx`.
- [ ] **`capital-gains/`, `hra/`, `take-home/`, `itr-recommender/`**
  - Switch `apps/web/src/capital-gains/compute.ts` off its direct `FY_2026_27` import (read from `getRules()` or parameterise by tax year) so cess, `§112A` exemption/rate, and metadata stay in sync.
  - Update rates, exemptions, holding periods, or `apps/web/src/lib/metro-cities.ts` if changed; parameterise by tax year if rules diverge between the previous and new year.
- [ ] **Previous-year UI selector for June–July filing**
  - Add / wire a tax-year selector on `/tools/income-tax` (updating `apps/web/src/components/income-tax/schema.ts`, which currently defaults to a single year) and `/tools/advance-tax` so June–July filers can switch between `<prev-year>` and `<new-year>`.
  - Verify `/import` (`apps/web/src/lib/import-handoff.ts`) previews and transfers `<prev-year>` `.finpal-handoff` files against `<prev-year>` concepts.

---

## 4. Update Golden Tests & Verify

- [ ] **Pin previous-year tests** — pass `financialYear: '<prev-year>'` explicitly on prior-year tests so June–July return-filing calculations cannot silently regress.
- [ ] **Add / update new-year golden tests** (see `#252` for the golden test suites alongside `compute.test.ts`, `deductions.test.ts`, and `grandfathering.test.ts`), citing official sources in comments:
  - `apps/web/src/tax-engine/golden.test.ts` (slabs both regimes, `§87A` rebate & marginal relief, surcharge & marginal relief, Chapter VIII caps)
  - `apps/web/src/hra/golden.test.ts` (`§10(13A)` / Rule 279)
  - `apps/web/src/advance-tax/golden.test.ts` (instalments, `§234B` / `§234C`)
  - `apps/web/src/capital-gains/golden.test.ts` (`§111A`, `§112`, `§112A`, `§70`/`§74`, grandfathering)
- [ ] Run the full verification suite from the repo root:
  ```bash
  npm run test
  npm run test:mobile
  npm run typecheck:mobile
  npm run lint
  npm run build
  ```

---

## 5. Update Copy, Methodology & SEO Pages

Follow the `AGENTS.md` terminology rule: body copy uses `"tax year <year>"`, while SEO titles and meta descriptions keep `"FY <year>"` and familiar section numbers for search.

- [ ] **Methodology & disclaimers** — update tax-year scope, assumptions, and rule-review date in `apps/web/src/lib/methodology.ts`.
- [ ] **Tool copy & forms** — update year labels and hints in:
  - `apps/web/src/tools/content.ts`
  - `apps/web/src/components/income-tax/` (`schema.ts`, `section80-info.ts`)
  - `apps/web/src/components/hra/HraForm.tsx`
  - `apps/web/src/components/capital-gains/CapitalGainsForm.tsx`
  - `apps/web/src/components/advance-tax/` (`schema.ts`, `AdvanceTaxForm.tsx`)
  - `apps/web/src/pages/HomePage.tsx`, `pages/tools/ToolsIndexPage.tsx`, `pages/tools/TakeHomePage.tsx`
- [ ] **SEO metadata & generated files** — update year strings in:
  - `apps/web/src/tools/registry.ts`
  - `apps/web/src/lib/site.ts`
  - `apps/web/index.html`
  - `apps/web/src/lib/seo-route.ts`
  - `apps/web/src/lib/prerender.ts`
  - `apps/web/src/lib/agent-files.ts`
  - Verify prerendered HTML, `sitemap.xml`, `llms.txt`, `llms-full.txt`, and `tools.json` (`apps/web/src/lib/prerender.test.ts`, `agent-files.test.ts`, `seo.test.ts`).
- [ ] **Guides & computed salary pages** (if present) — refresh worked examples, slab tables, and tax-year labels so no page quotes stale figures.
- [ ] **Repo docs** — update the default tax-year notes in `AGENTS.md` and `README.md` once the new tax year is live.

---

## 6. Release Notes & Post-Deploy Check

- [ ] **Write release notes** in the PR body (and GitHub release / methodology changelog):
  - List every rule that changed (with Finance Act / CBDT citations)
  - Explicitly call out what stayed unchanged
  - Note that the previous tax year remains available for June–July ITR filing
- [ ] **Deploy & verify production** (`https://finpal.site`):
  - Confirm Cloudflare Workers Builds deployed cleanly from `main`
  - Spot-check `/tools/income-tax`, `/tools/advance-tax`, `/tools/hra`, `/tools/capital-gains`, `/methodology`, `/sitemap.xml`, and `/llms.txt`
  - Close the yearly tax-update tracking issue with a short verification note
