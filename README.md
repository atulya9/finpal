# Finpal

Private, **on-device** finance toolkit for Indian taxpayers. Calculations run in the browser; inputs can be saved locally on this device only.

## Tools (FY 2026–27)

| Tool                                  | Description                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Income tax](/tools/income-tax)       | Old vs new regime, Chapter VI-A deductions, ITR form suggestion                                 |
| [Take-home salary](/tools/take-home)  | CTC → monthly in-hand (PF, ESI, professional tax, new-regime TDS)                               |
| [HRA exemption](/tools/hra)           | §10(13A) / Rule 2A for metro and non-metro cities                                               |
| [Capital gains](/tools/capital-gains) | Asset-class holding periods, §111A/§112A, loss set-off, grandfathering guidance                 |
| [FIRE calculator](/tools/fire)        | Multi-line investments & expenses (optional end dates), multiple withdrawal rates, growth chart |
| [Step-up SIP](/tools/step-up-sip)     | Monthly SIP with annual step-up, maturity projection, year-by-year table                        |
| [Loan EMI](/tools/loan-emi)           | Fixed EMI, total interest, principal vs interest, year-wise schedule                            |
| [Advance tax](/tools/advance-tax)     | Quarterly instalments with §234B / §234C interest sketch                                        |

## Stack

- **Website** (`/`): Vite + React 19 + TypeScript, Tailwind CSS v4, React Router, calculators on Cloudflare Pages
- **Mobile** (`mobile/`): Expo (React Native) — native app, described below; not a WebView of the site
- Pure calculation engines under `src/*` (shared with mobile later)

## Mobile app

[`mobile/`](mobile/README.md) is a **tracker-first, on-device expense tracker** (Expo React Native):

- SQLite ledger (`expo-sqlite`) with amounts stored as **integer paise**
- Add / Activity / Settings tabs; categories, labels, accounts, and budgets
- On-device bank message capture — Android via a local native module (`mobile/modules/finpal-sms`), iOS via Apple Shortcuts — parsed on device by `mobile/src/sms/parseSms.ts` (bank wordings in `mobile/src/sms/templates.ts`)

**No financial data leaves the device.** See [`mobile/README.md`](mobile/README.md) for setup and commands.

## Scripts

Website (repo root):

```bash
npm install
npm run dev      # local website
npm run build    # typecheck + production build
npm run test     # vitest
npm run lint     # oxlint
```

Mobile (real simulators — **not** Expo Go):

```bash
cd mobile
npm install
npm run ios       # build + install on iOS Simulator
npm run android   # build + install on Android emulator (use JDK 21)
```

See [`mobile/README.md`](mobile/README.md).
CI (GitHub Actions) runs website `lint`, `test`, and `build` when website files change, and mobile tests/typecheck when `mobile/` changes.

## Deploy (Cloudflare)

No custom domain required — you get a free `*.pages.dev` / workers.dev URL. **Private GitHub repos work.**

Config lives in `wrangler.toml`: static assets from `./dist`, with
`not_found_handling = "single-page-application"` so React Router paths work on refresh,
and `html_handling = "drop-trailing-slash"` so prerendered `/tools/foo` URLs match
the sitemap and canonicals (no 307 to `/tools/foo/`).

### Option A — Dashboard (Git)

1. [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create**.
2. Prefer **Pages** → **Connect to Git** → select **finpal** (private is fine).
3. Build settings:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `/`
4. Deploy. You should get a URL like `https://finpal.pages.dev`.

Workers Git integration builds on every push by default, including mobile-only commits. To skip those, in the **finpal** Worker go to **Settings → Build → Build watch paths**:

- **Include:** `*`
- **Exclude:** `mobile/*`

That is a dashboard setting (not `ci.yml`). GitHub Actions already skip the website job when only `mobile/` changes.

If the project is treated as a **Worker** with assets, ensure `wrangler.toml` has:

```toml
[assets]
directory = "./dist"
not_found_handling = "single-page-application"
html_handling = "drop-trailing-slash"
```

### Option B — CLI

```bash
npm run build
npx wrangler deploy
```

(Requires `npx wrangler login` once.)

Production builds run TypeScript check + Vite (`npm run build`). Pushes to the production branch trigger redeploys when Git is connected.

## SEO / search discovery

Crawl and social baseline (Phase A):

| Asset                                                 | How it is produced                                                                                    |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `https://finpal.site/robots.txt`                      | Static file in `public/robots.txt`                                                                    |
| `https://finpal.site/sitemap.xml`                     | Generated at build (and in dev) from `TOOL_META` via the `seoAssetsPlugin` in `vite.config.ts`        |
| Homepage OG / Twitter / canonical                     | Tags in root `index.html` + `public/og-image.png`                                                     |
| Per-route HTML (Phase D)                              | `seoAssetsPlugin` prerenders home, `/tools`, and each tool into `dist/**/index.html` after Vite build |
| `llms.txt` / `llms-full.txt` / `tools.json` (Phase E) | Generated at build (and in dev) from `TOOL_META` + content via `src/lib/agent-files.ts`               |

Constants and builders live in `src/lib/site.ts`, `src/lib/sitemap.ts`, `src/lib/seo*.ts`, `src/lib/prerender.ts`, and `src/lib/agent-files.ts`. Adding a tool in the registry automatically includes it in the next build’s sitemap, prerendered HTML, and agent discovery files.

The share image is designed in `scripts/og-image.html` (logo, title, tagline). Regenerate the PNG after edits:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu --hide-scrollbars \
  --window-size=1200,630 \
  --screenshot=public/og-image.png \
  "file://$(pwd)/scripts/og-image.html"
```

### After deploy (manual)

1. [Google Search Console](https://search.google.com/search-console) — add the `finpal.site` property if needed, then **Sitemaps** → submit `https://finpal.site/sitemap.xml`.
2. [Bing Webmaster Tools](https://www.bing.com/webmasters) — same sitemap URL (optional but useful).
3. Use URL inspection / “Request indexing” for the homepage after the first deploy of these assets.

**Per-route head (Phase B):** after React mounts, `useDocumentSeo` applies title, description, canonical, Open Graph / Twitter tags, and JSON-LD from `TOOL_META.seoTitle` / `seoDescription` (and static routes in `src/lib/seo.ts`). Settings is `noindex`.

**Tool explainers (Phase C):** each tool page ends with crawlable about + FAQ copy from `src/tools/content.ts` (`ToolExplainer`). FAQ answers also feed `FAQPage` JSON-LD.

**Prerender (Phase D):** `npm run build` writes unique static HTML per public URL under `dist/` (meta + explainer/FAQ in `#root`). The SPA still bootstraps from the same shell; React replaces `#root` on load. Cloudflare serves real files when present and falls back to SPA for other paths.

**Agent discovery (Phase E):** after build, open:

- `https://finpal.site/llms.txt` — short site + tool list
- `https://finpal.site/llms-full.txt` — longer per-tool notes
- `https://finpal.site/tools.json` — structured catalog

A quiet “For agents” link in the app footer points at `/llms.txt`.

```bash
# After build, first-byte HTML should name the tool (no JS required):
grep -o '<title>[^<]*</title>' dist/tools/income-tax/index.html
# Agent files:
head -20 dist/llms.txt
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

Estimates only — not tax advice. Rules are simplified sketches for FY 2026–27 (assessment year 2027–28). Always verify with a qualified professional or the Income Tax Department.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, branch/commit conventions, privacy rules, and how to add a bank SMS template.

## License

Copyright (C) 2026 Atulya Tibrewal

Finpal is free software under the GNU Affero General Public License v3.0 only (AGPL-3.0-only). See [LICENSE](LICENSE).
