# Finpal

Private, on-device **finance toolkit** for Indian taxpayers. All calculations and data stay in the browser.

## Tools

| Tool | Status |
|------|--------|
| [Income tax calculator](/tools/income-tax) | Available — old/new regime, ITR suggestion (FY 2026-27) |
| Take-home salary, HRA, capital gains, advance tax, TDS, deductions, ITR checklist | Coming soon |

## Stack

- Vite + React 19 + TypeScript
- Tailwind CSS v4 + shadcn-style UI
- React Router, Zustand, React Hook Form + Zod, Dexie
- Pure `tax-engine` and `itr-recommender` modules

## Scripts

```bash
npm run dev
npm run build
npm run test
```

## Privacy

No server-side storage of user tax data. Optional local persistence uses IndexedDB.
