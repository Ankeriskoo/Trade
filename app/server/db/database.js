const Database = require('better-sqlite3');
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'trading.db');
const db = new Database(dbPath);

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    account_type TEXT DEFAULT 'live' CHECK(account_type IN ('live', 'demo', 'prop-firm')),
    description TEXT DEFAULT '',
    starting_balance REAL DEFAULT 0,
    daily_loss_limit REAL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('buy', 'sell')),
    entry_price REAL NOT NULL,
    exit_price REAL,
    quantity REAL NOT NULL,
    entry_date TEXT NOT NULL,
    exit_date TEXT,
    profit_loss REAL,
    strategy TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    emotions TEXT DEFAULT '',
    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed')),
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS strategies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    display_name TEXT DEFAULT '',
    email TEXT DEFAULT '',
    avatar TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

function columnExists(table, column) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some(c => c.name === column);
}

// Migration: Add account_type column if it doesn't exist
if (!columnExists('accounts', 'account_type')) {
  db.exec(`ALTER TABLE accounts ADD COLUMN account_type TEXT DEFAULT 'live' CHECK(account_type IN ('live', 'demo', 'prop-firm'))`);
}

// Migration: Add emotions column if it doesn't exist
if (!columnExists('trades', 'emotions')) {
  db.exec(`ALTER TABLE trades ADD COLUMN emotions TEXT DEFAULT ''`);
}

// Migration: Add stop_loss and take_profit columns if they don't exist
if (!columnExists('trades', 'stop_loss')) {
  db.exec(`ALTER TABLE trades ADD COLUMN stop_loss REAL`);
}

if (!columnExists('trades', 'take_profit')) {
  db.exec(`ALTER TABLE trades ADD COLUMN take_profit REAL`);
}

// Migration: Add daily_loss_limit column if it doesn't exist
if (!columnExists('accounts', 'daily_loss_limit')) {
  db.exec(`ALTER TABLE accounts ADD COLUMN daily_loss_limit REAL DEFAULT 0`);
}

// Migration: Add off_plan_reasons column if it doesn't exist
if (!columnExists('trades', 'off_plan_reasons')) {
  db.exec(`ALTER TABLE trades ADD COLUMN off_plan_reasons TEXT DEFAULT '[]'`);
}

// Trading plans table (single-row, like user_profile)
db.exec(`
  CREATE TABLE IF NOT EXISTS trading_plans (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    max_risk_per_trade REAL DEFAULT 0,
    max_daily_drawdown REAL DEFAULT 0,
    max_daily_trades INTEGER DEFAULT 0,
    trading_hours TEXT DEFAULT '{"start":"","end":"","enabledDays":[]}',
    checklist TEXT DEFAULT '[]',
    notes TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

// Seed default trading plan row if not present
const existing = db.prepare('SELECT id FROM trading_plans WHERE id = 1').get();
if (!existing) {
  db.prepare('INSERT INTO trading_plans (id) VALUES (1)').run();
}

// --- AI & Journal tables ---

db.exec(`
  CREATE TABLE IF NOT EXISTS journal_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trade_id INTEGER,
    audio_transcript TEXT DEFAULT '',
    emotion_tag TEXT DEFAULT '',
    ai_sentiment TEXT DEFAULT '',
    tags TEXT DEFAULT '[]',
    quick_notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS ai_analysis_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cache_key TEXT NOT NULL UNIQUE,
    analysis_type TEXT NOT NULL,
    result TEXT NOT NULL,
    expires_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS guardrail_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    current_mindset TEXT DEFAULT 'neutral',
    risk_multiplier REAL DEFAULT 1.0,
    consecutive_losses INTEGER DEFAULT 0,
    locked_until TEXT,
    last_emotion TEXT DEFAULT '',
    last_emotion_at TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

// Seed default guardrail state
const gs = db.prepare('SELECT id FROM guardrail_state WHERE id = 1').get();
if (!gs) {
  db.prepare('INSERT INTO guardrail_state (id) VALUES (1)').run();
}

// Migration: Add risk_multiplier column to journal_entries (for IPC local writes)
if (!columnExists('journal_entries', 'risk_multiplier')) {
  db.exec(`ALTER TABLE journal_entries ADD COLUMN risk_multiplier REAL`);
}

// Migration: Add ai_advice column to journal_entries
if (!columnExists('journal_entries', 'ai_advice')) {
  db.exec(`ALTER TABLE journal_entries ADD COLUMN ai_advice TEXT DEFAULT ''`);
}

// Migration: Add lock_trading column to journal_entries (AI guardrail verdict)
if (!columnExists('journal_entries', 'lock_trading')) {
  db.exec(`ALTER TABLE journal_entries ADD COLUMN lock_trading INTEGER DEFAULT 0`);
}

// Migration: Add ai_advice column to guardrail_state (latest AI verdict)
if (!columnExists('guardrail_state', 'ai_advice')) {
  db.exec(`ALTER TABLE guardrail_state ADD COLUMN ai_advice TEXT DEFAULT ''`);
}

// Migration: Add survival_odds column to guardrail_state (latest AI survival estimate)
if (!columnExists('guardrail_state', 'survival_odds')) {
  db.exec(`ALTER TABLE guardrail_state ADD COLUMN survival_odds REAL`);
}

// App settings key-value store (IPC db:get-settings / db:set-setting)
db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

// Chat message history (persists AI Coach conversations across restarts)
db.exec(`
  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    text TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

module.exports = db;
