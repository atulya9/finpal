import { defineConfig } from 'vitest/config'

/** Root Vitest config for mobile tests (website `vite.config.ts` excludes them). */
export default defineConfig({
  test: {
    include: ['mobile/**/*.{test,spec}.ts'],
  },
})
