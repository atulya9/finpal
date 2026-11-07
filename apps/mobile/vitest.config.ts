import { defineConfig } from 'vitest/config'

/**
 * Mobile unit tests (pure TS). Vitest comes from the repo root devDependencies,
 * so the app's own dependency tree stays exactly what Expo pins.
 */
export default defineConfig({
  test: {
    include: ['**/*.{test,spec}.ts'],
    exclude: ['**/node_modules/**', 'android/**', 'ios/**'],
  },
})
