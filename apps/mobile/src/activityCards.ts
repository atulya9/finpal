/**
 * Activity's cards (#115): what can sit above the transaction list, and the
 * layout a user has not changed. Pure: the stored layout is in
 * `db/activityCards.ts`.
 */

export const ACTIVITY_CARD_TYPES = [
  'totals',
  'budgets',
  'bills',
  'monthDetail',
  'cashFlow',
  'breakdown',
  'trend',
  'balances',
  'list',
] as const
export type ActivityCardType = (typeof ACTIVITY_CARD_TYPES)[number]

/** The window a card reads. `screen` follows the month or range Activity is showing. */
export const ACTIVITY_CARD_PERIODS = ['screen', 'month', 'lastMonth', 'year'] as const
export type ActivityCardPeriod = (typeof ACTIVITY_CARD_PERIODS)[number]

export type ActivityCardOptions = Record<string, string | number | boolean | null>

export type ActivityCard = {
  id: string
  type: ActivityCardType
  /** Stays in view while the list scrolls. */
  pinned: boolean
  /** A saved filter narrowing the card, or null for Activity's own filters. */
  savedFilterId: string | null
  period: ActivityCardPeriod
  /** Per-type display options. Unknown keys are kept, so a newer build's survive. */
  options: ActivityCardOptions
}

/** A display choice the cards screen offers for a card type. Stored in `options` under `key`. */
export type ActivityCardOptionDef = {
  key: string
  label: string
  /** The first choice is the default. */
  choices: readonly { value: string | number; label: string }[]
}

export type ActivityCardDef = {
  type: ActivityCardType
  title: string
  description: string
  /** False for a card Activity cannot do without. */
  removable: boolean
  pinnable: boolean
  /** More than one may be on the layout, each with its own filter and period. */
  multiple: boolean
  /** Only drawn while Activity shows a single month. */
  monthOnly: boolean
  pinnedByDefault: boolean
  /** Can be narrowed by a saved list. */
  takesList: boolean
  /** Draws nothing without a saved list. */
  needsList: boolean
  /** Can read a window other than the one Activity shows. */
  takesPeriod: boolean
  options: readonly ActivityCardOptionDef[]
}

const PLAIN = { takesList: false, needsList: false, takesPeriod: false, options: [] } as const

export const ACTIVITY_CARD_DEFS: Record<ActivityCardType, ActivityCardDef> = {
  totals: {
    type: 'totals',
    title: 'Totals',
    description: 'Month, spent and received',
    removable: false,
    pinnable: true,
    multiple: false,
    monthOnly: false,
    pinnedByDefault: true,
    ...PLAIN,
  },
  budgets: {
    type: 'budgets',
    title: 'Budgets',
    description: 'Progress on your budgets',
    removable: true,
    pinnable: true,
    multiple: false,
    monthOnly: false,
    pinnedByDefault: false,
    ...PLAIN,
  },
  bills: {
    type: 'bills',
    title: 'Recurring bills',
    description: 'Bills due and paid this month',
    removable: true,
    pinnable: false,
    multiple: false,
    monthOnly: true,
    pinnedByDefault: false,
    ...PLAIN,
  },
  monthDetail: {
    type: 'monthDetail',
    title: 'Month in detail',
    description: 'Link to the month’s breakdown',
    removable: true,
    pinnable: false,
    multiple: false,
    monthOnly: true,
    pinnedByDefault: false,
    ...PLAIN,
  },
  cashFlow: {
    type: 'cashFlow',
    title: 'Net cash flow',
    description: 'Money in against money out',
    removable: true,
    pinnable: false,
    multiple: true,
    monthOnly: false,
    pinnedByDefault: false,
    takesList: true,
    needsList: false,
    takesPeriod: true,
    options: [],
  },
  breakdown: {
    type: 'breakdown',
    title: 'Spend breakdown',
    description: 'A donut of where the money went',
    removable: true,
    pinnable: false,
    multiple: true,
    monthOnly: false,
    pinnedByDefault: false,
    takesList: true,
    needsList: false,
    takesPeriod: true,
    options: [
      {
        key: 'by',
        label: 'Split by',
        choices: [
          { value: 'category', label: 'Category' },
          { value: 'label', label: 'Label' },
          { value: 'account', label: 'Account' },
        ],
      },
    ],
  },
  trend: {
    type: 'trend',
    title: 'Month trend',
    description: 'Spend month by month',
    removable: true,
    pinnable: false,
    multiple: true,
    monthOnly: false,
    pinnedByDefault: false,
    takesList: true,
    needsList: false,
    takesPeriod: false,
    options: [
      {
        key: 'months',
        label: 'Months',
        choices: [
          { value: 6, label: '6' },
          { value: 3, label: '3' },
          { value: 12, label: '12' },
        ],
      },
    ],
  },
  balances: {
    type: 'balances',
    title: 'Account balances',
    description: 'What each account holds now',
    removable: true,
    pinnable: false,
    multiple: false,
    monthOnly: false,
    pinnedByDefault: false,
    ...PLAIN,
  },
  list: {
    type: 'list',
    title: 'Saved list',
    description: 'Totals for one of your lists',
    removable: true,
    pinnable: false,
    multiple: true,
    monthOnly: false,
    pinnedByDefault: false,
    takesList: true,
    needsList: true,
    takesPeriod: true,
    options: [],
  },
}

/** The cards an unchanged ledger shows, in order. */
export const DEFAULT_CARD_TYPES: readonly ActivityCardType[] = [
  'totals',
  'budgets',
  'bills',
  'monthDetail',
]

export function isActivityCardType(value: unknown): value is ActivityCardType {
  return typeof value === 'string' && (ACTIVITY_CARD_TYPES as readonly string[]).includes(value)
}

export function parseCardPeriod(value: unknown): ActivityCardPeriod {
  return typeof value === 'string' && (ACTIVITY_CARD_PERIODS as readonly string[]).includes(value)
    ? (value as ActivityCardPeriod)
    : 'screen'
}

/** Flat options only. Anything that is not a plain object of scalars becomes `{}` or loses the key. */
export function parseCardOptions(value: unknown): ActivityCardOptions {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  const options: ActivityCardOptions = {}
  for (const [key, entry] of Object.entries(value)) {
    if (
      entry === null ||
      typeof entry === 'string' ||
      typeof entry === 'boolean' ||
      (typeof entry === 'number' && Number.isFinite(entry))
    ) {
      options[key] = entry
    }
  }
  return options
}

export function newActivityCard(type: ActivityCardType, id: string): ActivityCard {
  return {
    id,
    type,
    pinned: ACTIVITY_CARD_DEFS[type].pinnedByDefault,
    savedFilterId: null,
    period: 'screen',
    options: {},
  }
}

/** Today's Activity screen: totals pinned, then budgets, the bills line and the month link. */
export function defaultActivityLayout(): ActivityCard[] {
  return DEFAULT_CARD_TYPES.map((type) => newActivityCard(type, `default:${type}`))
}

/** True when `cards` draws the same screen as the default: same types, order and settings. */
export function isDefaultActivityLayout(cards: readonly ActivityCard[]): boolean {
  const shape = (list: readonly ActivityCard[]) =>
    JSON.stringify(
      list.map((card) => [
        card.type,
        card.pinned,
        card.savedFilterId,
        card.period,
        Object.entries(card.options).sort(([a], [b]) => a.localeCompare(b)),
      ]),
    )
  return shape(cards) === shape(defaultActivityLayout())
}

/** A card with what its type cannot use cleared: a pin, a list, a period. */
function tidyCard(card: ActivityCard, def: ActivityCardDef): ActivityCard {
  const pinned = def.pinnable && card.pinned
  const savedFilterId = def.takesList ? card.savedFilterId : null
  const period = def.takesPeriod ? card.period : 'screen'
  if (pinned === card.pinned && savedFilterId === card.savedFilterId && period === card.period) {
    return card
  }
  return { ...card, pinned, savedFilterId, period }
}

/** The value a card shows for one of its type's options: the stored one if it is a choice, else the default. */
export function cardOption(card: ActivityCard, key: string): string | number {
  const def = ACTIVITY_CARD_DEFS[card.type].options.find((option) => option.key === key)
  if (!def) return ''
  const stored = card.options[key]
  const hit = def.choices.find((choice) => choice.value === stored)
  return (hit ?? def.choices[0]!).value
}

export const CARD_PERIOD_LABELS: Record<ActivityCardPeriod, string> = {
  screen: 'Follows Activity',
  month: 'This month',
  lastMonth: 'Last month',
  year: 'This year',
}

/** True when the totals collapse into a bar that stays in view. */
export function totalsPinned(cards: readonly ActivityCard[]): boolean {
  return cards.find((card) => card.type === 'totals')?.pinned ?? true
}

/** True when budget progress stays in view while the list scrolls. */
export function budgetsPinned(cards: readonly ActivityCard[]): boolean {
  return cards.some((card) => card.type === 'budgets' && card.pinned)
}

/**
 * A layout Activity can draw: a second card of a single-instance type and
 * repeated ids are dropped, a pin, list or period on a card that cannot use it
 * is cleared, and a missing required card is put back at the top.
 */
export function normalizeActivityLayout(cards: readonly ActivityCard[]): ActivityCard[] {
  const ids = new Set<string>()
  const types = new Set<ActivityCardType>()
  const layout: ActivityCard[] = []
  for (const card of cards) {
    const def = ACTIVITY_CARD_DEFS[card.type]
    if (!def || ids.has(card.id)) continue
    if (!def.multiple && types.has(card.type)) continue
    ids.add(card.id)
    types.add(card.type)
    layout.push(tidyCard(card, def))
  }
  const missing = ACTIVITY_CARD_TYPES.filter(
    (type) => !ACTIVITY_CARD_DEFS[type].removable && !types.has(type),
  ).map((type) => newActivityCard(type, `default:${type}`))
  return [...missing, ...layout]
}

/** Card types the user can still add to `cards`. */
export function addableCardTypes(cards: readonly ActivityCard[]): ActivityCardType[] {
  const present = new Set(cards.map((card) => card.type))
  return ACTIVITY_CARD_TYPES.filter(
    (type) => ACTIVITY_CARD_DEFS[type].multiple || !present.has(type),
  )
}

/**
 * The cards drawn in the list header, in order. Totals is the hero over the
 * list, not a header block, and month-only cards drop out of a range view.
 */
export function headerCards(cards: readonly ActivityCard[], monthMode: boolean): ActivityCard[] {
  return cards.filter(
    (card) => card.type !== 'totals' && (monthMode || !ACTIVITY_CARD_DEFS[card.type].monthOnly),
  )
}

/** True when `type` is drawn directly before `after` in the header. */
export function cardDirectlyBefore(
  cards: readonly ActivityCard[],
  type: ActivityCardType,
  after: ActivityCardType,
): boolean {
  const at = cards.findIndex((card) => card.type === after)
  return at > 0 && cards[at - 1]!.type === type
}

/** True when `type` is drawn somewhere before `before` in the header. */
export function cardPrecedes(
  cards: readonly ActivityCard[],
  type: ActivityCardType,
  before: ActivityCardType,
): boolean {
  const at = cards.findIndex((card) => card.type === type)
  const end = cards.findIndex((card) => card.type === before)
  return at !== -1 && end !== -1 && at < end
}
