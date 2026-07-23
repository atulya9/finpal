# Finpal

Private, **on-device** finance toolkit for Indian taxpayers. Calculations run in the browser; inputs can be saved locally on this device only.

## Tools (FY 2026–27)

| Tool | Description |
|------|-------------|
| [Income tax](/tools/income-tax) | Old vs new regime, Chapter VI-A deductions, ITR form suggestion |
| [Take-home salary](/tools/take-home) | CTC → monthly in-hand (PF, ESI, professional tax, new-regime TDS) |
| [HRA exemption](/tools/hra) | §10(13A) / Rule 2A for metro and non-metro cities |
| [Capital gains](/tools/capital-gains) | Asset-class holding periods, §111A/§112A, loss set-off, grandfathering guidance |
| [FIRE calculator](/tools/fire) | Multi-line investments, goals, multiple withdrawal rates, growth chart |
| [Advance tax](/tools/advance-tax) | Quarterly instalments with §234B / §234C interest sketch |

## Stack

- Vite + React 19 + TypeScript
- Tailwind CSS v4 + shadcn-style UI
- React Router, Zustand, React Hook Form + Zod
- Pure calculation modules (`tax-engine`, `itr-recommender`, `capital-gains`, etc.)

## Scripts

```bash
npm install
npm run dev      # local app
npm run build    # typecheck + production build
npm run test     # vitest
npm run lint     # oxlint
```

## Deploy (Cloudflare Pages)

No custom domain required — you get a free `*.pages.dev` URL. **Private GitHub repos work.**

1. Sign in at [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Authorize GitHub and select the **finpal** repository (can stay private).
3. Build settings:
   - **Framework preset:** Vite (or None)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `/` (default)
4. Environment: none required (client-only app).
5. **Save and Deploy.** After a few minutes you’ll get something like `https://finpal-xxxx.pages.dev`.
6. Optional: **Custom domains** later under the project’s **Custom domains** tab.

`public/_redirects` sends all paths to `index.html` so React Router URLs (`/tools/fire`, etc.) work on refresh.

Production builds run TypeScript check + Vite (`npm run build`). Every push to the production branch (usually `main`) triggers a new deploy.

## Privacy

No server-side storage of user tax data. Optional local persistence uses **localStorage** on this device only. Clear it anytime from **Settings**.

## Disclaimer

Estimates only — not tax advice. Rules are simplified sketches for FY 2026–27 (assessment year 2027–28). Always verify with a qualified professional or the Income Tax Department.
