import {
  ACTIVITY_CARD_TYPES,
  defaultActivityLayout,
  isActivityCardType,
  normalizeActivityLayout,
  parseCardOptions,
  parseCardPeriod,
  type ActivityCard,
} from '../activityCards'
import { getDb } from './client'
import { nowIso } from './util'

type ActivityCardRow = {
  id: string
  type: string
  pinned: number
  saved_filter_id: string | null
  period: string
  options_json: string
}

function parseOptionsJson(raw: string) {
  try {
    return parseCardOptions(JSON.parse(raw))
  } catch {
    return {}
  }
}

/**
 * Writes run one at a time, in the order they were asked for: two quick changes
 * on the cards screen must not overlap, and the last one must be what is stored.
 */
let writes: Promise<unknown> = Promise.resolve()

function queueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writes.then(task, task)
  writes = run.catch(() => {})
  return run
}

const KNOWN_TYPES_SQL = ACTIVITY_CARD_TYPES.map((type) => `'${type}'`).join(', ')

/**
 * Activity's cards in order. An empty table is a layout nobody has changed, so
 * it reads as the default. A card type this build does not know (a backup from
 * a newer one) is skipped, and a save keeps its row, so that build finds it again.
 */
export async function loadActivityLayout(): Promise<ActivityCard[]> {
  const db = await getDb()
  const rows = await db.getAllAsync<ActivityCardRow>(
    `SELECT id, type, pinned, saved_filter_id, period, options_json
     FROM activity_cards
     ORDER BY position ASC, created_at ASC, id ASC`,
  )
  if (rows.length === 0) return defaultActivityLayout()
  const cards: ActivityCard[] = []
  for (const row of rows) {
    if (!isActivityCardType(row.type)) continue
    cards.push({
      id: row.id,
      type: row.type,
      pinned: row.pinned === 1,
      savedFilterId: row.saved_filter_id,
      period: parseCardPeriod(row.period),
      options: parseOptionsJson(row.options_json),
    })
  }
  return normalizeActivityLayout(cards)
}

/**
 * Replace the layout with `cards`, in that order. Returns what was stored: the
 * normalized layout, with a saved filter that no longer exists cleared.
 */
export function saveActivityLayout(cards: readonly ActivityCard[]): Promise<ActivityCard[]> {
  return queueWrite(() => writeActivityLayout(cards))
}

async function writeActivityLayout(cards: readonly ActivityCard[]): Promise<ActivityCard[]> {
  const layout = normalizeActivityLayout(cards)
  const db = await getDb()
  const now = nowIso()
  const stored: ActivityCard[] = []
  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getAllAsync<{ id: string; created_at: string }>(
      'SELECT id, created_at FROM activity_cards',
    )
    const createdAt = new Map(existing.map((row) => [row.id, row.created_at]))
    const filters = await txn.getAllAsync<{ id: string }>('SELECT id FROM saved_filters')
    const filterIds = new Set(filters.map((row) => row.id))
    await txn.runAsync(`DELETE FROM activity_cards WHERE type IN (${KNOWN_TYPES_SQL})`)
    for (const [position, card] of layout.entries()) {
      const savedFilterId =
        card.savedFilterId !== null && filterIds.has(card.savedFilterId) ? card.savedFilterId : null
      await txn.runAsync(
        `INSERT INTO activity_cards
          (id, type, position, pinned, saved_filter_id, period, options_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        card.id,
        card.type,
        position,
        card.pinned ? 1 : 0,
        savedFilterId,
        card.period,
        JSON.stringify(card.options),
        createdAt.get(card.id) ?? now,
        now,
      )
      stored.push({ ...card, savedFilterId })
    }
  })
  return stored
}

/** Back to the default layout. */
export function resetActivityLayout(): Promise<void> {
  return queueWrite(async () => {
    const db = await getDb()
    await db.runAsync('DELETE FROM activity_cards')
  })
}
