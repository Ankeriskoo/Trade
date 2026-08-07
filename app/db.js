// ── IPC Database Layer ────────────────────────────────────────────────
// Exposes secure IPC handlers backed by the SAME SQLite database used by the
// bundled Express server (trading.db). Reusing the module instance from
// ./server/db/database guarantees a single connection — no dual databases.
//
// The renderer talks to these handlers via window.electronAPI.db.* (preload).
// Channel names: db:get-trades, db:add-trade, db:delete-trade, db:get-journal,
//                db:add-journal-entry, db:get-plan, db:save-plan, db:get-stats

const { ipcMain } = require('electron');

// This must be required AFTER the server has been loaded so Node's module
// cache returns the same better-sqlite3 Database instance. See main.js.
const db = require('./server/db/database');

// ── Helpers (mirror server/routes/trades.js) ─────────────────────────
function calculatePnL(type, entryPrice, exitPrice, quantity) {
  if (!exitPrice) return null;
  return type === 'buy'
    ? (exitPrice - entryPrice) * quantity
    : (entryPrice - exitPrice) * quantity;
}

function parseTrade(row) {
  if (!row) return null;
  return {
    ...row,
    emotions: row.emotions ? row.emotions.split(',').filter(Boolean) : [],
    off_plan_reasons: (() => { try { return JSON.parse(row.off_plan_reasons || '[]'); } catch { return []; } })(),
  };
}

function getTradeQuery() {
  return 'SELECT t.*, a.name as account_name, a.account_type as account_type FROM trades t JOIN accounts a ON t.account_id = a.id';
}

// ── Trades ───────────────────────────────────────────────────────────
function getTrades(filters = {}) {
  const { account_id, account_type, status, symbol, strategy } = filters;
  let query = `${getTradeQuery()} WHERE 1=1`;
  const params = [];

  if (account_id) { query += ' AND t.account_id = ?'; params.push(account_id); }
  if (account_type && account_type !== 'all') { query += ' AND a.account_type = ?'; params.push(account_type); }
  if (status) { query += ' AND t.status = ?'; params.push(status); }
  if (symbol) { query += ' AND t.symbol LIKE ?'; params.push(`%${symbol}%`); }
  if (strategy) { query += ' AND t.strategy = ?'; params.push(strategy); }

  query += ' ORDER BY t.entry_date DESC';
  return db.prepare(query).all(...params).map(parseTrade);
}

function addTrade(data) {
  const { account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, strategy, notes, emotions, status, stop_loss, take_profit, off_plan_reasons } = data || {};

  if (!account_id || !symbol || !type || !entry_price || !quantity || !entry_date) {
    const err = new Error('Missing required fields: account_id, symbol, type, entry_price, quantity, entry_date');
    err.code = 'VALIDATION';
    throw err;
  }

  const profit_loss = calculatePnL(type, entry_price, exit_price, quantity);
  const tradeStatus = exit_price ? 'closed' : (status || 'open');
  const emotionsStr = Array.isArray(emotions) ? emotions.join(',') : (emotions || '');
  const offPlanReasonsStr = Array.isArray(off_plan_reasons) ? JSON.stringify(off_plan_reasons) : (off_plan_reasons || '[]');

  const result = db.prepare(
    `INSERT INTO trades (account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, profit_loss, strategy, notes, emotions, status, stop_loss, take_profit, off_plan_reasons)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    account_id, symbol, type, entry_price, exit_price || null, quantity,
    entry_date, exit_date || null, profit_loss, strategy || '', notes || '',
    emotionsStr, tradeStatus, stop_loss || null, take_profit || null, offPlanReasonsStr
  );

  const trade = db.prepare(`${getTradeQuery()} WHERE t.id = ?`).get(result.lastInsertRowid);
  return parseTrade(trade);
}

function updateTrade(id, data) {
  const existing = db.prepare('SELECT * FROM trades WHERE id = ?').get(id);
  if (!existing) {
    const err = new Error('Trade not found');
    err.code = 'NOT_FOUND';
    throw err;
  }

  const { account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, strategy, notes, emotions, status } = data || {};

  const newAccountId = account_id !== undefined ? account_id : existing.account_id;
  const newSymbol = symbol !== undefined ? symbol : existing.symbol;
  const newType = type !== undefined ? type : existing.type;
  const newEntryPrice = entry_price !== undefined ? entry_price : existing.entry_price;
  const newExitPrice = exit_price !== undefined ? exit_price : existing.exit_price;
  const newQuantity = quantity !== undefined ? quantity : existing.quantity;
  const newEntryDate = entry_date !== undefined ? entry_date : existing.entry_date;
  const newExitDate = exit_date !== undefined ? exit_date : existing.exit_date;
  const newStrategy = strategy !== undefined ? strategy : existing.strategy;
  const newNotes = notes !== undefined ? notes : existing.notes;
  const newEmotions = emotions !== undefined ? (Array.isArray(emotions) ? emotions.join(',') : emotions) : existing.emotions;

  const profit_loss = calculatePnL(newType, newEntryPrice, newExitPrice, newQuantity);
  const newStatus = newExitPrice ? 'closed' : (status || existing.status);

  db.prepare(
    `UPDATE trades SET account_id=?, symbol=?, type=?, entry_price=?, exit_price=?, quantity=?, entry_date=?, exit_date=?, profit_loss=?, strategy=?, notes=?, emotions=?, status=? WHERE id=?`
  ).run(newAccountId, newSymbol, newType, newEntryPrice, newExitPrice, newQuantity, newEntryDate, newExitDate, profit_loss, newStrategy, newNotes, newEmotions, newStatus, id);

  const trade = db.prepare(`${getTradeQuery()} WHERE t.id = ?`).get(id);
  return parseTrade(trade);
}

function deleteTrade(id) {
  const existing = db.prepare('SELECT id FROM trades WHERE id = ?').get(id);
  if (!existing) {
    const err = new Error('Trade not found');
    err.code = 'NOT_FOUND';
    throw err;
  }
  db.prepare('DELETE FROM trades WHERE id = ?').run(id);
  return { message: 'Trade deleted' };
}

// ── Journal ──────────────────────────────────────────────────────────
function getJournal() {
  const rows = db.prepare(
    `SELECT j.*, t.symbol, t.profit_loss, t.entry_date
     FROM journal_entries j
     LEFT JOIN trades t ON j.trade_id = t.id
     ORDER BY j.created_at DESC LIMIT 50`
  ).all();

  return rows.map(e => ({
    ...e,
    tags: JSON.parse(e.tags || '[]'),
    ai_sentiment: JSON.parse(e.ai_sentiment || '{}'),
  }));
}

function addJournalEntry(data) {
  const { tradeId, rawText, emotion, riskMultiplier, aiAdvice, lockTrading } = data || {};
  if (!rawText) {
    const err = new Error('rawText is required');
    err.code = 'VALIDATION';
    throw err;
  }

  const result = db.prepare(
    `INSERT INTO journal_entries (trade_id, audio_transcript, emotion_tag, ai_sentiment, tags, quick_notes, risk_multiplier, ai_advice, lock_trading)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    tradeId || null,
    rawText,
    emotion || '',
    JSON.stringify({ primary: emotion || 'neutral', confidence: 100 }),
    JSON.stringify([]),
    rawText.substring(0, 200),
    riskMultiplier ?? null,
    aiAdvice || '',
    lockTrading ? 1 : 0
  );

  return { id: result.lastInsertRowid, ...data };
}

// ── Trading Plan ─────────────────────────────────────────────────────
function getPlan() {
  const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
  if (!plan) return null;
  plan.trading_hours = JSON.parse(plan.trading_hours || '{}');
  plan.checklist = JSON.parse(plan.checklist || '[]');
  return plan;
}

function savePlan(data) {
  const {
    max_risk_per_trade,
    max_daily_drawdown,
    max_daily_trades,
    trading_hours,
    checklist,
    notes,
  } = data || {};

  const tradingHoursJson = trading_hours !== undefined ? JSON.stringify(trading_hours) : undefined;
  const checklistJson = checklist !== undefined ? JSON.stringify(checklist) : undefined;

  const existing = db.prepare('SELECT id FROM trading_plans WHERE id = 1').get();

  if (existing) {
    const sets = [];
    const params = [];
    if (max_risk_per_trade !== undefined) { sets.push('max_risk_per_trade = ?'); params.push(max_risk_per_trade); }
    if (max_daily_drawdown !== undefined) { sets.push('max_daily_drawdown = ?'); params.push(max_daily_drawdown); }
    if (max_daily_trades !== undefined) { sets.push('max_daily_trades = ?'); params.push(max_daily_trades); }
    if (tradingHoursJson !== undefined) { sets.push('trading_hours = ?'); params.push(tradingHoursJson); }
    if (checklistJson !== undefined) { sets.push('checklist = ?'); params.push(checklistJson); }
    if (notes !== undefined) { sets.push('notes = ?'); params.push(notes); }

    if (sets.length > 0) {
      sets.push("updated_at = datetime('now')");
      params.push(1);
      db.prepare(`UPDATE trading_plans SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    }
  } else {
    db.prepare(
      `INSERT INTO trading_plans (id, max_risk_per_trade, max_daily_drawdown, max_daily_trades, trading_hours, checklist, notes)
       VALUES (1, ?, ?, ?, ?, ?, ?)`
    ).run(
      max_risk_per_trade ?? 0,
      max_daily_drawdown ?? 0,
      max_daily_trades ?? 0,
      tradingHoursJson ?? '{"start":"","end":"","enabledDays":[]}',
      checklistJson ?? '[]',
      notes ?? ''
    );
  }

  return getPlan();
}

// ── Stats (mirror server/routes/stats.js) ────────────────────────────
function getStats(filters = {}) {
  const { account_id, account_type } = filters;
  let whereClause = 'WHERE 1=1';
  const params = [];

  if (account_id) { whereClause += ' AND t.account_id = ?'; params.push(account_id); }
  if (account_type && account_type !== 'all') { whereClause += ' AND a.account_type = ?'; params.push(account_type); }

  let startingBalance = 0;
  if (account_id) {
    const account = db.prepare('SELECT starting_balance FROM accounts WHERE id = ?').get(account_id);
    if (account) startingBalance = account.starting_balance || 0;
  } else {
    const totals = db.prepare('SELECT COALESCE(SUM(starting_balance), 0) as total FROM accounts').get();
    startingBalance = totals.total || 0;
  }

  const totalTrades = db.prepare(`SELECT COUNT(*) as total FROM trades t ${whereClause}`).get(...params).total;
  const openTrades = db.prepare(`SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'open'`).get(...params).total;
  const closedTrades = db.prepare(`SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed'`).get(...params).total;

  const wins = db.prepare(`SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss > 0`).get(...params).total;
  const losses = db.prepare(`SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss < 0`).get(...params).total;
  const breakevens = db.prepare(`SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss = 0`).get(...params).total;

  const totalPL = db.prepare(`SELECT COALESCE(SUM(profit_loss), 0) as total FROM trades t ${whereClause} AND t.status = 'closed'`).get(...params).total;

  const grossProfit = db.prepare(`SELECT COALESCE(SUM(profit_loss), 0) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss > 0`).get(...params).total;
  const grossLoss = db.prepare(`SELECT COALESCE(ABS(SUM(profit_loss)), 0) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss < 0`).get(...params).total;
  const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : (grossProfit > 0 ? '∞' : '0');

  const avgRRR = db.prepare(`
    SELECT AVG(
      CASE
        WHEN type = 'buy' AND stop_loss IS NOT NULL AND stop_loss > 0 AND entry_price != stop_loss THEN
          (exit_price - entry_price) / ABS(entry_price - stop_loss)
        WHEN type = 'sell' AND stop_loss IS NOT NULL AND stop_loss > 0 AND entry_price != stop_loss THEN
          (entry_price - exit_price) / ABS(stop_loss - entry_price)
        ELSE NULL
      END
    ) as avg_rrr
    FROM trades t ${whereClause} AND t.status = 'closed' AND stop_loss IS NOT NULL AND stop_loss > 0
  `).get(...params);

  const bestTrade = db.prepare(`${getTradeQuery()} ${whereClause} AND t.status = 'closed' ORDER BY t.profit_loss DESC LIMIT 1`).get(...params);
  const worstTrade = db.prepare(`${getTradeQuery()} ${whereClause} AND t.status = 'closed' ORDER BY t.profit_loss ASC LIMIT 1`).get(...params);

  const avgPL = db.prepare(`SELECT COALESCE(AVG(profit_loss), 0) as avg FROM trades t ${whereClause} AND t.status = 'closed'`).get(...params).avg;

  const bySymbol = db.prepare(
    `SELECT symbol, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl, COALESCE(AVG(profit_loss), 0) as avg_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY symbol ORDER BY total_pl DESC`
  ).all(...params);

  const byStrategy = db.prepare(
    `SELECT strategy, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl, COALESCE(AVG(profit_loss), 0) as avg_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY strategy ORDER BY total_pl DESC`
  ).all(...params);

  const monthlyPL = db.prepare(
    `SELECT strftime('%Y-%m', entry_date) as month, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY month ORDER BY month ASC`
  ).all(...params);

  let maxDrawdown = 0;
  let maxDrawdownPercent = 0;
  let peak = startingBalance;
  const closedTradesOrdered = db.prepare(
    `SELECT profit_loss FROM trades t ${whereClause} AND t.status = 'closed' ORDER BY COALESCE(exit_date, entry_date) ASC`
  ).all(...params);
  let runningEquity = startingBalance;
  closedTradesOrdered.forEach(trade => {
    runningEquity += (trade.profit_loss || 0);
    if (runningEquity > peak) peak = runningEquity;
    const drawdown = peak - runningEquity;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    const drawdownPercent = peak > 0 ? (drawdown / peak) * 100 : 0;
    if (drawdownPercent > maxDrawdownPercent) maxDrawdownPercent = drawdownPercent;
  });

  const tradeReturns = db.prepare(
    `SELECT profit_loss FROM trades t ${whereClause} AND t.status = 'closed' AND profit_loss IS NOT NULL`
  ).all(...params).map(t => t.profit_loss);
  let sharpeRatio = 'N/A';
  if (tradeReturns.length > 1) {
    const mean = tradeReturns.reduce((a, b) => a + b, 0) / tradeReturns.length;
    const variance = tradeReturns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / (tradeReturns.length - 1);
    const stdDev = Math.sqrt(variance);
    sharpeRatio = stdDev > 0 ? (mean / stdDev).toFixed(2) : '0.00';
  }

  const dayOfWeekPL = db.prepare(
    `SELECT CASE strftime('%w', COALESCE(exit_date, entry_date))
      WHEN '0' THEN 'Sunday'
      WHEN '1' THEN 'Monday'
      WHEN '2' THEN 'Tuesday'
      WHEN '3' THEN 'Wednesday'
      WHEN '4' THEN 'Thursday'
      WHEN '5' THEN 'Friday'
      WHEN '6' THEN 'Saturday'
    END as day, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY day ORDER BY total_pl DESC`
  ).all(...params);

  return {
    totalTrades,
    openTrades,
    closedTrades,
    wins,
    losses,
    breakevens,
    winRate: closedTrades > 0 ? parseFloat(((wins / closedTrades) * 100).toFixed(2)) : 0,
    totalPL,
    avgPL: parseFloat(avgPL.toFixed(2)),
    profitFactor,
    grossProfit,
    grossLoss,
    avgRRR: avgRRR.avg_rrr ? parseFloat(avgRRR.avg_rrr).toFixed(2) : 'N/A',
    bestTrade: parseTrade(bestTrade),
    worstTrade: parseTrade(worstTrade),
    maxDrawdown: parseFloat(maxDrawdown.toFixed(2)),
    maxDrawdownPercent: parseFloat(maxDrawdownPercent.toFixed(2)),
    sharpeRatio,
    bestDay: dayOfWeekPL.length > 0 ? dayOfWeekPL[0] : null,
    worstDay: dayOfWeekPL.length > 0 ? dayOfWeekPL[dayOfWeekPL.length - 1] : null,
    bySymbol,
    byStrategy,
    monthlyPL,
  };
}

// ── IPC Handler Registration ─────────────────────────────────────────
// ── App Settings ──────────────────────────────────────────────────────
function getSetting(key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function saveSetting(key, value) {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
  return { key, saved: true };
}

// ── Chat Messages ────────────────────────────────────────────────────
function getChatMessages() {
  return db.prepare('SELECT id, role, text, created_at FROM chat_messages ORDER BY id ASC').all();
}

function addChatMessage(data) {
  const { role, text } = data || {};
  if (!role || !text) {
    const err = new Error('role and text are required');
    err.code = 'VALIDATION';
    throw err;
  }
  const result = db.prepare(
    'INSERT INTO chat_messages (role, text) VALUES (?, ?)'
  ).run(role, text);
  return { id: result.lastInsertRowid, role, text };
}

function clearChatMessages() {
  db.prepare('DELETE FROM chat_messages').run();
  return { cleared: true };
}

function registerDbHandlers() {
  ipcMain.handle('db:get-trades', (event, filters) => getTrades(filters));
  ipcMain.handle('db:add-trade', (event, data) => addTrade(data));
  ipcMain.handle('db:update-trade', (event, id, data) => updateTrade(id, data));
  ipcMain.handle('db:delete-trade', (event, id) => deleteTrade(id));

  ipcMain.handle('db:get-journal', () => getJournal());
  ipcMain.handle('db:add-journal-entry', (event, data) => addJournalEntry(data));

  ipcMain.handle('db:get-plan', () => getPlan());
  ipcMain.handle('db:save-plan', (event, data) => savePlan(data));

  ipcMain.handle('db:get-stats', (event, filters) => getStats(filters));

  ipcMain.handle('db:get-setting', (event, key) => getSetting(key));
  ipcMain.handle('db:save-setting', (event, key, value) => saveSetting(key, value));

  ipcMain.handle('db:get-chat-messages', () => getChatMessages());
  ipcMain.handle('db:add-chat-message', (event, data) => addChatMessage(data));
  ipcMain.handle('db:clear-chat-messages', () => clearChatMessages());

  console.log('[db] IPC handlers registered');
}

module.exports = { registerDbHandlers, getTrades, addTrade, updateTrade, deleteTrade, getJournal, addJournalEntry, getPlan, savePlan, getStats, getSetting, saveSetting, getChatMessages, addChatMessage, clearChatMessages };
