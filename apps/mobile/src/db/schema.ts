export const DB_NAME = 'finpal.db'
/**
 * v20 is the baseline: SCHEMA_SQL creates it for a new database. Later changes
 * go into the ordered MIGRATIONS list in client.ts. SCHEMA_VERSION is the
 * version this build opens (the baseline plus those steps).
 *
 * v21 stores each budget's scope in budgets.filter_json. budgets.category_id and
 * budget_labels stay so upgraded rows still satisfy the v20 foreign keys, but
 * they are legacy and not read. New and updated budgets write category_id NULL
 * and no budget_labels rows. Saved activity filters live in saved_filters
 * (MIGRATION_21_SQL). SCHEMA_SQL itself stays the frozen v20 baseline.
 *
 * v22 adds budgets.pin_order (MIGRATION_22_SQL). NULL means not pinned; a lower
 * number is earlier, with no cap. display_order is legacy: the v20 check still
 * only allows NULL, 1, 2, or 3, and the column cannot be dropped without a
 * table rebuild (upgrade tests require seeded columns to survive). It is never
 * read. New writes leave it NULL. The unique index budgets_display_order is
 * dropped so more than one budget can be pinned.
 *
 * v23 adds budgets.name (MIGRATION_23_SQL), an optional user title; NULL shows
 * the budget's scope instead.
 *
 * v24 adds merchant_preference_revisions.fields_json (MIGRATION_24_SQL): a JSON
 * array of the fields a revision remembers (name, category, labels, kind,
 * ignored). NULL means every field, as all revisions before v24 did.
 *
 * v25 adds sms_rules.applies_from (MIGRATION_25_SQL): epoch milliseconds.
 * NULL matches every text, which is how rules stored before v25 behave.
 * A value matches only texts received at or after that time ("only new texts").
 *
 * v26 adds sms_rules.applies_until (MIGRATION_26_SQL): epoch milliseconds,
 * exclusive. NULL means the rule has no end. A value matches only texts
 * received before that time. An edited rule kept for past texts uses it.
 *
 * v27 adds sms_events.deleted_at (MIGRATION_27_SQL): ISO-8601 text. Set when the
 * person deletes the transaction a text booked, so a reload does not book it again.
 *
 * v28 adds sms_enrichments.manual_edit_json (MIGRATION_28_SQL): what a person changed
 * on an SMS row beyond the other overrides (date, amount, confirmation), plus the row
 * itself, so a reload keeps it even when the text no longer books. See db/manualEdits.ts.
 *
 * v29 adds tax_mappings and tax_profile (MIGRATION_29_SQL, #119 §2–3). A mapping points a
 * tax concept for one tax year at a saved filter (ON DELETE SET NULL: deleting the filter
 * leaves the mapping "not mapped") plus a manual amount. tax_profile is a one-row table
 * (id = 1, seeded by the migration) holding age bands, metro and regime intent, and
 * rollover_year: the newest tax year mappings were rolled into; setup_year: the newest
 * tax year that has had mappings, the floor for the next rollover's source
 * (src/db/taxMappings.ts). manual_amount_paise is capped at ₹1,000 crore.
 *
 * Timestamps: ledger tables (categories, labels, accounts, transactions, budgets,
 * saved_filters, sms_rules, merchant_preference_revisions.created_at,
 * sms_enrichments.updated_at) store ISO-8601 text. SMS tables
 * (sms_events.received_at), merchant_preference_revisions.applies_from, and
 * sms_rules.applies_from and sms_rules.applies_until store epoch milliseconds.
 */
export const SCHEMA_VERSION = 32
/** Oldest user_version this build can open or restore. Older ones are pre-release dev databases. */
export const BASELINE_SCHEMA_VERSION = 20

export const SEED_CATEGORIES: {
  id: string
  name: string
  emoji: string
  kind: 'spend' | 'either'
}[] = [
  { id: 'cat:shopping', name: 'shopping', emoji: '🛍️', kind: 'spend' },
  { id: 'cat:groceries', name: 'groceries', emoji: '🛒', kind: 'spend' },
  { id: 'cat:travel', name: 'travel', emoji: '🚕', kind: 'spend' },
  { id: 'cat:food', name: 'food', emoji: '🍽️', kind: 'spend' },
  { id: 'cat:bills', name: 'bills', emoji: '📄', kind: 'spend' },
  // Investing is booked as a transfer, so this category applies to either direction.
  { id: 'cat:investments', name: 'investments', emoji: '📈', kind: 'either' },
]

export const SEED_CASH_ACCOUNT = {
  id: 'acct:cash',
  name: 'Cash',
  type: 'cash' as const,
  icon_key: 'cash',
  emoji: '💵',
}

/** Run inside a transaction on an empty database; client.ts sets WAL first. */
export const SCHEMA_SQL = `
CREATE TABLE categories (
  id           TEXT PRIMARY KEY NOT NULL,
  name         TEXT NOT NULL,
  emoji        TEXT,
  kind         TEXT NOT NULL CHECK (kind IN ('spend', 'income', 'either'))
                 DEFAULT 'spend',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  archived_at  DATETIME,
  created_at   DATETIME NOT NULL,
  updated_at   DATETIME NOT NULL,
  UNIQUE (name)
);

CREATE TABLE labels (
  id           TEXT PRIMARY KEY NOT NULL,
  name         TEXT NOT NULL,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   DATETIME NOT NULL,
  updated_at   DATETIME NOT NULL,
  UNIQUE (name)
);

CREATE TABLE accounts (
  id             TEXT PRIMARY KEY NOT NULL,
  name           TEXT NOT NULL,
  type           TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'credit_card', 'wallet', 'other')),
  institution    TEXT,
  last4          TEXT,
  icon_key       TEXT,
  emoji          TEXT,
  archived_at    DATETIME,
  merged_into_id TEXT,
  created_at     DATETIME NOT NULL,
  updated_at     DATETIME NOT NULL
);

-- The Android LedgerWriter updates ignored_at, confirmed_at and updated_at
-- directly, filtering on origin and received_at.
CREATE TABLE transactions (
  id                      TEXT PRIMARY KEY NOT NULL,
  amount_paise            INTEGER NOT NULL CHECK (amount_paise >= 0),
  direction               TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  kind                    TEXT NOT NULL CHECK (kind IN ('spend', 'income', 'transfer', 'unknown'))
                            DEFAULT 'unknown',
  origin                  TEXT NOT NULL CHECK (origin IN ('manual', 'sms')) DEFAULT 'manual',
  origin_ref              TEXT,
  received_at             DATETIME NOT NULL,
  created_at              DATETIME NOT NULL,
  updated_at              DATETIME NOT NULL,
  account_id              TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  counterparty_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  category_id             TEXT REFERENCES categories(id) ON DELETE SET NULL,
  merchant                TEXT,
  note                    TEXT,
  instrument              TEXT CHECK (instrument IN ('upi', 'card', 'neft', 'imps', 'cash', 'other')),
  upi_ref                 TEXT,
  account_last4           TEXT,
  counterparty_last4      TEXT,
  balance_after_paise     INTEGER CHECK (balance_after_paise IS NULL OR balance_after_paise >= 0),
  confidence              TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low'))
                            DEFAULT 'high',
  confirmed_at            DATETIME,
  ignored_at              DATETIME
);
CREATE INDEX transactions_received_at ON transactions (received_at DESC);
CREATE INDEX transactions_category ON transactions (category_id);
CREATE INDEX transactions_account ON transactions (account_id);
CREATE INDEX transactions_unconfirmed ON transactions (confirmed_at)
  WHERE confirmed_at IS NULL AND ignored_at IS NULL;
CREATE UNIQUE INDEX transactions_upi_ref ON transactions (upi_ref) WHERE upi_ref IS NOT NULL;
CREATE UNIQUE INDEX transactions_origin_ref ON transactions (origin_ref) WHERE origin_ref IS NOT NULL;

CREATE TABLE transaction_labels (
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  label_id       TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (transaction_id, label_id)
);

CREATE TABLE budgets (
  id            TEXT PRIMARY KEY NOT NULL,
  category_id   TEXT REFERENCES categories(id) ON DELETE SET NULL,
  amount_paise  INTEGER NOT NULL CHECK (amount_paise >= 0),
  starts_at     DATETIME NOT NULL,
  ends_at       DATETIME NOT NULL,
  repeats       INTEGER NOT NULL CHECK (repeats IN (0, 1)),
  every         TEXT NOT NULL CHECK (every IN ('week', 'month', 'year', 'span')),
  active_from   DATETIME,
  until_at      DATETIME,
  color         TEXT NOT NULL,
  display_order INTEGER CHECK (display_order IS NULL OR display_order IN (1, 2, 3)),
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL
);
CREATE UNIQUE INDEX budgets_display_order ON budgets (display_order) WHERE display_order IS NOT NULL;

CREATE TABLE budget_labels (
  budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  label_id  TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (budget_id, label_id)
);

-- User SMS rules. Shipped merchant names stay in code.
CREATE TABLE sms_rules (
  id         TEXT PRIMARY KEY NOT NULL,
  position   INTEGER NOT NULL,
  when_json  TEXT NOT NULL,
  then_json  TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE INDEX sms_rules_position ON sms_rules (position);

-- Every captured bank text, and the only store of its sender/body/time.
-- Source events survive deletion and rebuilding of the derived ledger.
CREATE TABLE sms_events (
  message_id     TEXT PRIMARY KEY NOT NULL,
  sender         TEXT NOT NULL,
  body           TEXT NOT NULL,
  received_at    INTEGER NOT NULL,
  source         TEXT NOT NULL CHECK (source IN ('live', 'inbox', 'saved', 'shortcut')),
  outcome        TEXT NOT NULL,
  parsed_json    TEXT,
  parser_version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX sms_events_received ON sms_events (received_at);
CREATE INDEX sms_events_identity ON sms_events (sender, received_at);

-- Which bank texts (legs) a ledger row was booked from.
CREATE TABLE sms_messages (
  message_id     TEXT PRIMARY KEY NOT NULL REFERENCES sms_events(message_id),
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE
);
CREATE INDEX sms_messages_transaction ON sms_messages (transaction_id);

CREATE TABLE sms_reversal_links (
  event_id              TEXT PRIMARY KEY NOT NULL REFERENCES sms_events(message_id),
  transaction_id        TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  amount_paise          INTEGER NOT NULL CHECK (amount_paise > 0),
  original_amount_paise INTEGER NOT NULL CHECK (original_amount_paise > 0)
);

-- Enrichment is a replaceable projection; per-message edits survive ledger rebuilds.
CREATE TABLE merchant_category_mappings (
  category_key TEXT PRIMARY KEY NOT NULL,
  category_id  TEXT REFERENCES categories(id) ON DELETE SET NULL
);
CREATE TABLE sms_enrichments (
  message_id           TEXT PRIMARY KEY NOT NULL REFERENCES sms_events(message_id),
  merchant_id          TEXT,
  merchant_key         TEXT,
  catalogue_version    INTEGER NOT NULL DEFAULT 0,
  result_json          TEXT NOT NULL DEFAULT '{}',
  applied_note         TEXT,
  applied_category_id  TEXT REFERENCES categories(id) ON DELETE SET NULL,
  applied_label        TEXT,
  override_name        TEXT,
  name_set             INTEGER NOT NULL DEFAULT 0 CHECK (name_set IN (0, 1)),
  override_category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  category_set         INTEGER NOT NULL DEFAULT 0 CHECK (category_set IN (0, 1)),
  override_labels_json TEXT,
  override_kind        TEXT CHECK (override_kind IN ('spend','income','transfer')),
  override_ignored     INTEGER CHECK (override_ignored IN (0,1)),
  base_kind            TEXT CHECK (base_kind IN ('spend','income','transfer','unknown')),
  base_ignored_at      TEXT,
  updated_at           TEXT NOT NULL
);
CREATE INDEX sms_enrichments_merchant ON sms_enrichments (merchant_key);

-- A remembered merchant is one with at least one revision. Effective dates keep
-- older choices when a newer preference is future-only.
CREATE TABLE merchant_preference_revisions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_key TEXT NOT NULL,
  direction    TEXT CHECK (direction IN ('debit','credit')),
  applies_from INTEGER NOT NULL,
  display_name TEXT,
  category_id  TEXT REFERENCES categories(id) ON DELETE SET NULL,
  kind         TEXT CHECK (kind IN ('spend','income','transfer')),
  ignored      INTEGER CHECK (ignored IN (0,1)),
  created_at   TEXT NOT NULL
);
CREATE INDEX merchant_preference_revisions_lookup ON merchant_preference_revisions (merchant_key, id DESC);
CREATE TABLE merchant_preference_revision_labels (
  revision_id INTEGER NOT NULL REFERENCES merchant_preference_revisions(id) ON DELETE CASCADE,
  label_id    TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (revision_id, label_id)
);
`

/**
 * v21 DDL, applied by MIGRATIONS[0] after the v20 baseline. Not part of SCHEMA_SQL.
 */
export const MIGRATION_21_SQL = `
ALTER TABLE budgets ADD COLUMN filter_json TEXT;

CREATE TABLE saved_filters (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  filter_json TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL,
  updated_at  DATETIME NOT NULL
);
CREATE INDEX saved_filters_position ON saved_filters (position);
`

/**
 * v22 DDL, applied by MIGRATIONS[1] after v21. Not part of SCHEMA_SQL.
 * Copies display_order into pin_order, then drops the 3-slot unique index.
 * display_order remains as a legacy column and is not read.
 */
export const MIGRATION_22_SQL = `
ALTER TABLE budgets ADD COLUMN pin_order INTEGER;
UPDATE budgets SET pin_order = display_order;
DROP INDEX IF EXISTS budgets_display_order;
`

export const MIGRATION_23_SQL = `
ALTER TABLE budgets ADD COLUMN name TEXT;
`

export const MIGRATION_24_SQL = `
ALTER TABLE merchant_preference_revisions ADD COLUMN fields_json TEXT;
`

/** v25: a rule can start at a received-at time instead of matching every past text. */
export const MIGRATION_25_SQL = `
ALTER TABLE sms_rules ADD COLUMN applies_from INTEGER;
`

/** v26: a rule can stop matching texts received at or after a time. */
export const MIGRATION_26_SQL = `
ALTER TABLE sms_rules ADD COLUMN applies_until INTEGER;
`

/** v27: a text whose transaction the person deleted stays out of the ledger. */
export const MIGRATION_27_SQL = `
ALTER TABLE sms_events ADD COLUMN deleted_at TEXT;
`

/** v28: manual date, amount and confirmation survive an SMS reload. */
export const MIGRATION_28_SQL = `
ALTER TABLE sms_enrichments ADD COLUMN manual_edit_json TEXT;
`

/** v29: tax concept mappings and the one-row tax profile (#119 §2–3). */
export const MIGRATION_29_SQL = `
CREATE TABLE tax_mappings (
  concept_id          TEXT NOT NULL,
  tax_year            TEXT NOT NULL,
  saved_filter_id     TEXT REFERENCES saved_filters(id) ON DELETE SET NULL,
  manual_amount_paise INTEGER NOT NULL DEFAULT 0
                      CHECK (manual_amount_paise BETWEEN 0 AND 1000000000000),
  manual_note         TEXT,
  updated_at          TEXT NOT NULL,
  PRIMARY KEY (concept_id, tax_year)
);
CREATE INDEX tax_mappings_saved_filter ON tax_mappings (saved_filter_id);
CREATE TABLE tax_profile (
  id               INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  age_band         TEXT NOT NULL DEFAULT 'under60'
                   CHECK (age_band IN ('under60', '60to80', 'over80')),
  parents_age_band TEXT NOT NULL DEFAULT 'none'
                   CHECK (parents_age_band IN ('none', 'under60', 'over60')),
  metro            INTEGER CHECK (metro IN (0, 1)),
  regime_intent    TEXT NOT NULL DEFAULT 'undecided'
                   CHECK (regime_intent IN ('new', 'old', 'undecided')),
  rollover_year    TEXT,
  setup_year       TEXT,
  updated_at       TEXT NOT NULL
);
INSERT INTO tax_profile (id, updated_at) VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
`

/**
 * v30 DDL, applied by MIGRATIONS[9] after v29. Not part of SCHEMA_SQL.
 * Recurring series. Which transactions paid a cycle is derived on read; only the
 * user's overrides are stored. SMS rows are referenced as `sms:<message_id>` so the
 * overrides survive an SMS reload, which rebuilds transaction ids.
 */
export const MIGRATION_30_SQL = `
CREATE TABLE recurring_series (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL,
  merchant_key  TEXT,
  direction     TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  kind          TEXT NOT NULL CHECK (kind IN ('spend', 'income', 'transfer')),
  account_id    TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  category_id   TEXT REFERENCES categories(id) ON DELETE SET NULL,
  cadence       TEXT NOT NULL CHECK (cadence IN ('week', 'month', 'year')),
  every         INTEGER NOT NULL DEFAULT 1 CHECK (every BETWEEN 1 AND 52),
  starts_on     TEXT NOT NULL,
  ends_on       TEXT,
  amount_mode   TEXT NOT NULL CHECK (amount_mode IN ('fixed', 'variable')),
  amount_paise  INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0),
  status        TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('suggested', 'active', 'paused', 'ended', 'dismissed')),
  source        TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'detected', 'bill_text')),
  remind_days_json TEXT NOT NULL DEFAULT '[]',
  -- Changes the user chose to keep as is, e.g. ["amount:64900"], so the card stays away.
  kept_changes_json TEXT NOT NULL DEFAULT '[]',
  -- A bill counts in bill totals; an investment (SIP, RD, NPS) is tracked the same way but kept apart.
  role          TEXT NOT NULL DEFAULT 'bill' CHECK (role IN ('bill', 'investment')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX recurring_series_status ON recurring_series (status);
CREATE TABLE recurring_marks (
  series_id    TEXT NOT NULL REFERENCES recurring_series(id) ON DELETE CASCADE,
  due_on       TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('paid', 'skipped')),
  created_at   TEXT NOT NULL,
  PRIMARY KEY (series_id, due_on)
);
CREATE TABLE recurring_links (
  series_id    TEXT NOT NULL REFERENCES recurring_series(id) ON DELETE CASCADE,
  ref          TEXT NOT NULL,
  linked       INTEGER NOT NULL CHECK (linked IN (0, 1)),
  created_at   TEXT NOT NULL,
  PRIMARY KEY (series_id, ref)
);
`

/**
 * v31 DDL, applied by MIGRATIONS[10] after v30. Not part of SCHEMA_SQL.
 * Opening balance: what the account held (a card: what was owed) at
 * opening_balance_at. Every transaction at or after that instant moves it.
 * Signed, so an overdraft or a card in credit fits. credit_limit_paise lets a
 * card's "available limit" texts be checked against the amount owed.
 */
export const MIGRATION_31_SQL = `
ALTER TABLE accounts ADD COLUMN opening_balance_paise INTEGER;
ALTER TABLE accounts ADD COLUMN opening_balance_at TEXT;
ALTER TABLE accounts ADD COLUMN credit_limit_paise INTEGER
  CHECK (credit_limit_paise IS NULL OR credit_limit_paise >= 0);
`

/**
 * v32: Activity's cards (#115), in the ledger so a backup carries the layout.
 * No rows means the default layout. type and period are not CHECKed: a backup
 * from a newer build may hold kinds this one skips. A deleted saved filter
 * leaves the card on Activity's own filters.
 */
export const MIGRATION_32_SQL = `
CREATE TABLE activity_cards (
  id              TEXT PRIMARY KEY NOT NULL,
  type            TEXT NOT NULL,
  position        INTEGER NOT NULL DEFAULT 0,
  pinned          INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  saved_filter_id TEXT REFERENCES saved_filters(id) ON DELETE SET NULL,
  period          TEXT NOT NULL DEFAULT 'screen',
  options_json    TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX activity_cards_position ON activity_cards (position);
`

/** Frozen v20 baseline plus every later migration's DDL. Tests that need the schema this build opens exec this. */
export const CURRENT_SCHEMA_SQL = `${SCHEMA_SQL}
${MIGRATION_21_SQL}
${MIGRATION_22_SQL}
${MIGRATION_23_SQL}
${MIGRATION_24_SQL}
${MIGRATION_25_SQL}
${MIGRATION_26_SQL}
${MIGRATION_27_SQL}
${MIGRATION_28_SQL}
${MIGRATION_29_SQL}
${MIGRATION_30_SQL}
${MIGRATION_31_SQL}
${MIGRATION_32_SQL}`
