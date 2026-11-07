# @finpal/shared

Pure TypeScript shared by the website (`apps/web`) and the app (`apps/mobile`):
tax concepts, tax-year utilities, and later the handoff payload format (#119 §7).

- No DOM, no React, no React Native, no Node built-ins (`tsconfig.json` sets `lib: ES2022` and `types: []` to enforce it).
- Consumed as TypeScript source (`exports` points at `src/index.ts`); Vite and Metro transpile it. There is no build step.

## Contents

- `taxYear.ts` — tax-year labels (`2026-27`), 1 Apr–31 Mar local windows, the tax year for a date. Tax year per Income-tax Act, 2025, s.3(1).
- `taxConcepts/` — the `TaxConcept` type and one list per tax year (`2026-27.ts`). Ids are meanings (`deduction.investments`), never section numbers; sections for both Acts are display only. Each concept cites the provision it was checked against, and anything not confirmed is listed in its `unverified` field (plus `TAX_YEAR_2026_27_UNVERIFIED` for the whole year). `capFor(concept, profile, regime)` resolves the limit for an age band and regime.

### Adding a tax year

Copy the latest list to `taxConcepts/<year>.ts`, keep every id that still means the same thing, re-check every section, cap and regime rule against the Act as amended by that year's Finance Act, update `sources` / `unverified`, and register it in `taxConcepts/index.ts` (`SUPPORTED_TAX_YEARS`). See #254.

```bash
npm run test -w packages/shared
npm run typecheck -w packages/shared
```
