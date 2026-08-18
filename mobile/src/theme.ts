/** Phone-first tokens — not the website Tailwind shell. */
export const colors = {
  background: '#f8fafc',
  surface: '#ffffff',
  border: '#e2e8f0',
  text: '#0f172a',
  textMuted: '#64748b',
  primary: '#0369a1',
  primaryMuted: '#e0f2fe',
  debit: '#b91c1c',
  debitMuted: '#fee2e2',
  debitMutedBorder: '#fecaca',
  credit: '#15803d',
  creditMuted: '#dcfce7',
  creditMutedBorder: '#bbf7d0',
  danger: '#dc2626',
  tabInactive: '#94a3b8',
} as const

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const

export const font = {
  title: 22,
  body: 16,
  small: 13,
  caption: 12,
} as const

/** Minimum comfortable touch target. */
export const touchMin = 44
