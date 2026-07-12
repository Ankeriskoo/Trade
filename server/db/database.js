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

module.exports = db;
