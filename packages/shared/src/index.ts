/**
 * @finpal/shared — pure TypeScript used by both apps/web and apps/mobile.
 *
 * Rules: no DOM, no React, no React Native, no Node built-ins. Deterministic and
 * side-effect free, so the website (Vite) and the app (Metro) bundle the same source.
 */
export const SHARED_PACKAGE_NAME = '@finpal/shared'

export * from './taxYear'
export * from './taxConcepts'
export * from './taxSections'
export * from './handoff'
