/**
 * Activity's cards (#115): what can sit above the transaction list, and the
 * layout a user has not changed. Pure: the stored layout is in
 * `db/activityCards.ts`.
 */

export const ACTIVITY_CARD_TYPES = ['totals', 'budgets', 'bills', 'monthDetail'] as const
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
}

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
  },
}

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
  return ACTIVITY_CARD_TYPES.map((type) => newActivityCard(type, `default:${type}`))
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

/**
 * A layout Activity can draw: a second card of a single-instance type and
 * repeated ids are dropped, a pin on a card that cannot pin is cleared, and a
 * missing required card is put back at the top.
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
    layout.push(def.pinnable || !card.pinned ? card : { ...card, pinned: false })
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
