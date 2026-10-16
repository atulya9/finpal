export const DB_NAME = 'finpal.db'
export const SCHEMA_VERSION = 19

export const SEED_CATEGORIES: {
  id: string
  name: string
  emoji: string
  kind: 'spend'
}[] = [
  { id: 'cat:shopping', name: 'shopping', emoji: '🛍️', kind: 'spend' },
  { id: 'cat:groceries', name: 'groceries', emoji: '🛒', kind: 'spend' },
  { id: 'cat:travel', name: 'travel', emoji: '🚕', kind: 'spend' },
  { id: 'cat:food', name: 'food', emoji: '🍽️', kind: 'spend' },
  { id: 'cat:bills', name: 'bills', emoji: '📄', kind: 'spend' },
  { id: 'cat:other', name: 'other', emoji: '📦', kind: 'spend' },
]

export const SEED_CASH_ACCOUNT = {
  id: 'acct:cash',
  name: 'Cash',
  type: 'cash' as const,
  icon_key: 'cash',
  emoji: '💵',
}

export const BUDGETS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS budgets (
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
`

export const BUDGETS_INDEX_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS budgets_display_order
  ON budgets (display_order) WHERE display_order IS NOT NULL;
`

export const BUDGET_LABELS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS budget_labels (
  budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  label_id  TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (budget_id, label_id)
);
`

export const TRANSACTIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS transactions (
  id                      TEXT PRIMARY KEY NOT NULL,
  amount_paise            INTEGER NOT NULL CHECK (amount_paise >= 0),
  direction               TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  kind                    TEXT NOT NULL CHECK (kind IN ('spend', 'income', 'transfer', 'unknown'))
                            DEFAULT 'unknown',
  origin                  TEXT NOT NULL CHECK (origin IN ('manual', 'sms', 'notification', 'share'))
                            DEFAULT 'manual',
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
  sms_body                TEXT,
  balance_after_paise     INTEGER CHECK (balance_after_paise IS NULL OR balance_after_paise >= 0),
  confidence              TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low'))
                            DEFAULT 'high',
  confirmed_at            DATETIME,
  ignored_at              DATETIME
);
`

export const SMS_RULES_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS sms_rules (
  id         TEXT PRIMARY KEY NOT NULL,
  position   INTEGER NOT NULL,
  when_json  TEXT NOT NULL,
  then_json  TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS sms_rules_position ON sms_rules (position);
`

export const SMS_MESSAGES_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS sms_messages (
  message_id     TEXT PRIMARY KEY NOT NULL,
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  sender         TEXT NOT NULL,
  body           TEXT NOT NULL,
  received_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sms_messages_transaction ON sms_messages (transaction_id);
`

/** Source events survive deletion/rebuilding of the derived ledger. */
export const SMS_EVENTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS sms_events (
  message_id TEXT PRIMARY KEY NOT NULL,
  sender TEXT NOT NULL,
  body TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'legacy',
  outcome TEXT NOT NULL,
  parsed_json TEXT,
  parser_version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sms_events_received ON sms_events (received_at);
CREATE INDEX IF NOT EXISTS sms_events_identity ON sms_events (sender, received_at);
CREATE TABLE IF NOT EXISTS sms_reversal_links (
  event_id TEXT PRIMARY KEY NOT NULL REFERENCES sms_events(message_id),
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  original_amount_paise INTEGER NOT NULL CHECK (original_amount_paise > 0)
);
`

/** Enrichment is a replaceable projection; per-message edits survive ledger rebuilds. */
export const SMS_ENRICHMENT_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS merchant_category_mappings (
  category_key TEXT PRIMARY KEY NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS merchant_preferences (
  merchant_key TEXT PRIMARY KEY NOT NULL,
  display_name TEXT,
  name_set INTEGER NOT NULL DEFAULT 0 CHECK (name_set IN (0, 1)),
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  category_set INTEGER NOT NULL DEFAULT 0 CHECK (category_set IN (0, 1)),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sms_enrichments (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES sms_events(message_id),
  merchant_id TEXT,
  merchant_key TEXT,
  catalogue_version INTEGER NOT NULL DEFAULT 0,
  result_json TEXT NOT NULL DEFAULT '{}',
  applied_note TEXT,
  applied_category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  applied_label TEXT,
  override_name TEXT,
  name_set INTEGER NOT NULL DEFAULT 0 CHECK (name_set IN (0, 1)),
  override_category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  category_set INTEGER NOT NULL DEFAULT 0 CHECK (category_set IN (0, 1)),
  override_labels_json TEXT,
  override_kind TEXT CHECK (override_kind IN ('spend','income','transfer')),
  override_ignored INTEGER CHECK (override_ignored IN (0,1)),
  base_kind TEXT CHECK (base_kind IN ('spend','income','transfer','unknown')),
  base_ignored_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sms_enrichments_merchant ON sms_enrichments (merchant_key);
`

/** Remember existing label IDs so rename/delete behaviour follows the label catalogue. */
export const MERCHANT_PREFERENCE_LABELS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS merchant_preference_labels (
  merchant_key TEXT NOT NULL REFERENCES merchant_preferences(merchant_key) ON DELETE CASCADE,
  label_id TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (merchant_key, label_id)
);
`

/** Effective dates retain older choices when a new preference is future-only. */
export const MERCHANT_PREFERENCE_REVISIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS merchant_preference_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_key TEXT NOT NULL REFERENCES merchant_preferences(merchant_key) ON DELETE CASCADE,
  direction TEXT CHECK (direction IN ('debit','credit')),
  applies_from INTEGER NOT NULL,
  display_name TEXT,
  name_set INTEGER NOT NULL DEFAULT 0,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  category_set INTEGER NOT NULL DEFAULT 0,
  kind TEXT CHECK (kind IN ('spend','income','transfer')),
  ignored INTEGER CHECK (ignored IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS merchant_preference_revisions_lookup ON merchant_preference_revisions (merchant_key,id DESC);
CREATE TABLE IF NOT EXISTS merchant_preference_revision_labels (
  revision_id INTEGER NOT NULL REFERENCES merchant_preference_revisions(id) ON DELETE CASCADE,
  label_id TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (revision_id,label_id)
);
`

export const TRANSACTIONS_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS transactions_received_at
  ON transactions (received_at DESC);
CREATE INDEX IF NOT EXISTS transactions_category
  ON transactions (category_id);
CREATE INDEX IF NOT EXISTS transactions_account
  ON transactions (account_id);
CREATE INDEX IF NOT EXISTS transactions_unconfirmed
  ON transactions (confirmed_at)
  WHERE confirmed_at IS NULL AND ignored_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS transactions_upi_ref
  ON transactions (upi_ref) WHERE upi_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS transactions_origin_ref
  ON transactions (origin_ref) WHERE origin_ref IS NOT NULL;
`

export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS categories (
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

CREATE TABLE IF NOT EXISTS labels (
  id           TEXT PRIMARY KEY NOT NULL,
  name         TEXT NOT NULL,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   DATETIME NOT NULL,
  updated_at   DATETIME NOT NULL,
  UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS accounts (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'credit_card', 'wallet', 'other')),
  institution   TEXT,
  last4         TEXT,
  icon_key      TEXT,
  emoji         TEXT,
  archived_at   DATETIME,
  merged_into_id TEXT,
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL
);

${TRANSACTIONS_TABLE_SQL}

${SMS_RULES_TABLE_SQL}

CREATE TABLE IF NOT EXISTS transaction_labels (
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  label_id       TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (transaction_id, label_id)
);

${BUDGETS_TABLE_SQL}
${BUDGETS_INDEX_SQL}

CREATE TABLE IF NOT EXISTS budget_labels (
  budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  label_id  TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (budget_id, label_id)
);

${TRANSACTIONS_INDEX_SQL}

${SMS_MESSAGES_TABLE_SQL}
${SMS_EVENTS_TABLE_SQL}
${SMS_ENRICHMENT_TABLE_SQL}
${MERCHANT_PREFERENCE_LABELS_TABLE_SQL}
${MERCHANT_PREFERENCE_REVISIONS_TABLE_SQL}
`
