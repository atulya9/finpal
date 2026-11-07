# @finpal/shared

Pure TypeScript shared by the website (`apps/web`) and the app (`apps/mobile`):
tax concepts, tax-year utilities, and later the handoff payload format (#119 §7).

- No DOM, no React, no React Native, no Node built-ins (`tsconfig.json` sets `lib: ES2022` and `types: []` to enforce it).
- Consumed as TypeScript source (`exports` points at `src/index.ts`); Vite and Metro transpile it. There is no build step.

```bash
npm run test -w packages/shared
npm run typecheck -w packages/shared
```
