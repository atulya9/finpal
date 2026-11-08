# Finpal

Private, **on-device** finance toolkit for Indian taxpayers. Calculations run in the browser; inputs can be saved locally on this device only.

## Tools (tax year 2026–27)

| Tool                                  | Description                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Income tax](/tools/income-tax)       | Old vs new regime, Chapter VI-A deductions, ITR form suggestion                                 |
| [Take-home salary](/tools/take-home)  | CTC → monthly in-hand (PF, ESI, professional tax, new-regime TDS)                               |
| [HRA exemption](/tools/hra)           | §10(13A) (now Sch. III (11)) / Rule 279 for metro and non-metro cities                          |
| [Capital gains](/tools/capital-gains) | Asset-class holding periods, §111A/§112A, loss set-off, grandfathering guidance                 |
| [FIRE calculator](/tools/fire)        | Multi-line investments & expenses (optional end dates), multiple withdrawal rates, growth chart |
| [Step-up SIP](/tools/step-up-sip)     | Monthly SIP with annual step-up, maturity projection, year-by-year table                        |
| [Loan EMI](/tools/loan-emi)           | Fixed EMI, total interest, principal vs interest, year-wise schedule                            |
| [Advance tax](/tools/advance-tax)     | Quarterly instalments with §234B / §234C interest sketch                                        |

## Stack

- **Website** (`apps/web/`): Vite + React 19 + TypeScript, Tailwind CSS v4, React Router, calculators on Cloudflare (Worker with static assets)
- **Mobile** (`apps/mobile/`): Expo (React Native) — native app, described below; not a WebView of the site
- Pure calculation engines under `apps/web/src/*`; pure TypeScript shared by both apps (tax concepts, tax-year utilities) in `packages/shared` (`@finpal/shared`)
- npm workspaces: one `package-lock.json` at the repo root; run `npm install` there

## Mobile app

[`apps/mobile/`](apps/mobile/README.md) is a **tracker-first, on-device expense tracker** (Expo React Native):

- SQLite ledger (`expo-sqlite`) with amounts stored as **integer paise**
- Add / Activity / Settings tabs; categories, labels, accounts, and budgets
- On-device bank message capture — Android via a local native module (`apps/mobile/modules/finpal-sms`), iOS via Apple Shortcuts — parsed on device by `apps/mobile/src/sms/parseSms.ts` (bank wordings in `apps/mobile/src/sms/templates.ts`)

**No financial data leaves the device.** See [`apps/mobile/README.md`](apps/mobile/README.md) for setup and commands.

## Scripts

From the repo root (npm workspaces):

```bash
npm install                # all workspaces
npm run dev                # local website (apps/web)
npm run build              # typecheck + production build → apps/web/dist
npm run test               # vitest: packages/shared + apps/web
npm run lint               # oxlint, whole repo
npm run test:mobile        # vitest: apps/mobile
npm run typecheck:mobile   # tsc: apps/mobile
```

Root scripts don't forward extra arguments; use the workspace directly, e.g. `npm run test -w apps/web -- --run src/fire`.

Mobile (real simulators — **not** Expo Go):

```bash
cd apps/mobile
npm run ios       # build + install on iOS Simulator
npm run android   # build + install on Android emulator (use JDK 21)
```

See [`apps/mobile/README.md`](apps/mobile/README.md).
CI (GitHub Actions) runs website `lint`, `test`, and `build` when `apps/web/` or `packages/shared/` change, and mobile tests/typecheck when `apps/mobile/` or `packages/shared/` change.

## Deploy (Cloudflare)

The site is a **Cloudflare Worker with static assets**, built by Workers Builds (Git integration). Private GitHub repos work.

Config lives in the repo-root `wrangler.toml`: static assets from `./apps/web/dist` (built by the root `npm run build`), with
`not_found_handling = "single-page-application"` so React Router paths work on refresh,
and `html_handling = "drop-trailing-slash"` so prerendered `/tools/foo` URLs match
the sitemap and canonicals (no 307 to `/tools/foo/`).

### Dashboard (Git)

**Workers & Pages** → **finpal** → **Settings** → **Build**:

- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Version command** (non-production branches): `npx wrangler versions upload`
- **Root directory:** `/`
- **Build watch paths:** include `*`; optionally exclude `apps/mobile/*` so app-only pushes don't redeploy the site. GitHub Actions already skip the website job when only `apps/mobile/` changes.

The output folder is not a dashboard setting for Workers; it comes from `[assets] directory` in `wrangler.toml`.

### CLI

```bash
npm run build
npx wrangler deploy
```

(Requires `npx wrangler login` once.)

Production builds run TypeScript check + Vite (`npm run build`). Pushes to the production branch trigger redeploys when Git is connected.

## SEO / search discovery

Crawl and social baseline (Phase A):

| Asset                                                 | How it is produced                                                                                             |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `https://finpal.site/robots.txt`                      | Static file in `apps/web/public/robots.txt`                                                                    |
| `https://finpal.site/sitemap.xml`                     | Generated at build (and in dev) from `TOOL_META` via the `seoAssetsPlugin` in `apps/web/vite.config.ts`        |
| Homepage OG / Twitter / canonical                     | Tags in `apps/web/index.html` + `apps/web/public/og-image.png`                                                 |
| Per-route HTML (Phase D)                              | `seoAssetsPlugin` prerenders home, `/tools`, and each tool into `apps/web/dist/**/index.html` after Vite build |
| `llms.txt` / `llms-full.txt` / `tools.json` (Phase E) | Generated at build (and in dev) from `TOOL_META` + content via `apps/web/src/lib/agent-files.ts`               |

Constants and builders live in `apps/web/src/lib/` (`site.ts`, `sitemap.ts`, `seo*.ts`, `prerender.ts`, `agent-files.ts`). Adding a tool in the registry automatically includes it in the next build’s sitemap, prerendered HTML, and agent discovery files.

The share image is designed in `apps/web/scripts/og-image.html` (logo, title, tagline). Regenerate the PNG after edits:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --hide-scrollbars \
  --window-size=1200,630 \
  --screenshot=apps/web/public/og-image.png \
  "file://$(pwd)/apps/web/scripts/og-image.html"
```

### After deploy (manual)

1. [Google Search Console](https://search.google.com/search-console) — add the `finpal.site` property if needed, then **Sitemaps** → submit `https://finpal.site/sitemap.xml`.
2. [Bing Webmaster Tools](https://www.bing.com/webmasters) — same sitemap URL (optional but useful).
3. Use URL inspection / “Request indexing” for the homepage after the first deploy of these assets.

**Per-route head (Phase B):** after React mounts, `useDocumentSeo` applies title, description, canonical, Open Graph / Twitter tags, and JSON-LD from `TOOL_META.seoTitle` / `seoDescription` (and static routes in `apps/web/src/lib/seo.ts`). Settings is `noindex`.

**Tool explainers (Phase C):** each tool page ends with crawlable about + FAQ copy from `apps/web/src/tools/content.ts` (`ToolExplainer`). FAQ answers also feed `FAQPage` JSON-LD.

**Prerender (Phase D):** `npm run build` writes unique static HTML per public URL under `apps/web/dist/` (meta + explainer/FAQ in `#root`). The SPA still bootstraps from the same shell; React replaces `#root` on load. Cloudflare serves real files when present and falls back to SPA for other paths.

**Agent discovery (Phase E):** after build, open:

- `https://finpal.site/llms.txt` — short site + tool list
- `https://finpal.site/llms-full.txt` — longer per-tool notes
- `https://finpal.site/tools.json` — structured catalog

A quiet “For agents” link in the app footer points at `/llms.txt`.

```bash
# After build, first-byte HTML should name the tool (no JS required):
grep -o '<title>[^<]*</title>' apps/web/dist/tools/income-tax/index.html
# Agent files:
head -20 apps/web/dist/llms.txt
```

## Cross-tool handoffs

Some tools can pass results into another without re-typing (all on this device):

| From             | To          | What moves                                                    |
| ---------------- | ----------- | ------------------------------------------------------------- |
| Income tax       | Advance tax | Recommended regime **total tax** → estimated annual tax       |
| HRA exemption    | Income tax  | HRA received, rent, basic+DA, metro flag → salary exemptions  |
| Capital gains    | Income tax  | Equity LTCG (after set-off) + other CG buckets                |
| Take-home salary | Income tax  | CTC as salary, age, professional tax, employer NPS (80CCD(2)) |
| Step-up SIP      | FIRE        | Monthly SIP (+ optional corpus) appended as investment lines  |
| Loan EMI         | FIRE        | Monthly EMI until loan close + prepayments as expense lines   |

On the main result card, use the **Next step** callout (e.g. “Open income tax”). The target shows a one-time banner and pre-fills fields; you can edit or ignore. Nothing is uploaded.

## Privacy

No server-side storage of user tax data. Optional local persistence uses **localStorage** on this device only. Clear it anytime from **Settings**.

## Disclaimer

Estimates only — not tax advice. Rules are simplified sketches for tax year 2026–27 under the Income-tax Act, 2025. Always verify with a qualified professional or the Income Tax Department.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, branch/commit conventions, privacy rules, and how to add a bank SMS template.

## License

Copyright (C) 2026 Atulya Tibrewal

Finpal is free software under the GNU Affero General Public License v3.0 only (AGPL-3.0-only). See [LICENSE](LICENSE).
