const express = require('express');
const router = express.Router();
const multer = require('multer');
const db = require('../db/database');

const upload = multer({ storage: multer.memoryStorage() });

function calculatePnL(type, entryPrice, exitPrice, quantity) {
  if (!exitPrice) return null;
  return type === 'buy'
    ? (exitPrice - entryPrice) * quantity
    : (entryPrice - exitPrice) * quantity;
}

// Get all trades (with optional filters)
router.get('/', (req, res) => {
  const { account_id, account_type, status, symbol, strategy } = req.query;
  let query = 'SELECT t.*, a.name as account_name, a.account_type as account_type FROM trades t JOIN accounts a ON t.account_id = a.id WHERE 1=1';
  const params = [];

  if (account_id) { query += ' AND t.account_id = ?'; params.push(account_id); }
  if (account_type && account_type !== 'all') { query += ' AND a.account_type = ?'; params.push(account_type); }
  if (status) { query += ' AND t.status = ?'; params.push(status); }
  if (symbol) { query += ' AND t.symbol LIKE ?'; params.push(`%${symbol}%`); }
  if (strategy) { query += ' AND t.strategy = ?'; params.push(strategy); }

  query += ' ORDER BY t.entry_date DESC';
  const trades = db.prepare(query).all(...params);
  res.json(trades.map(t => ({
    ...t,
    emotions: t.emotions ? t.emotions.split(',').filter(Boolean) : [],
    off_plan_reasons: (() => { try { return JSON.parse(t.off_plan_reasons || '[]'); } catch { return []; } })(),
  })));
});

// Get single trade
router.get('/:id', (req, res) => {
  const trade = db.prepare(
    'SELECT t.*, a.name as account_name, a.account_type as account_type FROM trades t JOIN accounts a ON t.account_id = a.id WHERE t.id = ?'
  ).get(req.params.id);
  if (!trade) return res.status(404).json({ error: 'Trade not found' });
  trade.emotions = trade.emotions ? trade.emotions.split(',').filter(Boolean) : [];
  try { trade.off_plan_reasons = JSON.parse(trade.off_plan_reasons || '[]'); } catch { trade.off_plan_reasons = []; }
  res.json(trade);
});

// Create trade
router.post('/', (req, res) => {
  const { account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, strategy, notes, emotions, status, stop_loss, take_profit, off_plan_reasons } = req.body;

  if (!account_id || !symbol || !type || !entry_price || !quantity || !entry_date) {
    return res.status(400).json({ error: 'Missing required fields: account_id, symbol, type, entry_price, quantity, entry_date' });
  }

  const profit_loss = calculatePnL(type, entry_price, exit_price, quantity);

  const tradeStatus = exit_price ? 'closed' : (status || 'open');
  const emotionsStr = Array.isArray(emotions) ? emotions.join(',') : (emotions || '');
  const offPlanReasonsStr = Array.isArray(off_plan_reasons) ? JSON.stringify(off_plan_reasons) : (off_plan_reasons || '[]');

  const result = db.prepare(
    `INSERT INTO trades (account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, profit_loss, strategy, notes, emotions, status, stop_loss, take_profit, off_plan_reasons)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(account_id, symbol, type, entry_price, exit_price || null, quantity, entry_date, exit_date || null, profit_loss, strategy || '', notes || '', emotionsStr, tradeStatus, stop_loss || null, take_profit || null, offPlanReasonsStr);

  const trade = db.prepare(
    'SELECT t.*, a.name as account_name, a.account_type as account_type FROM trades t JOIN accounts a ON t.account_id = a.id WHERE t.id = ?'
  ).get(result.lastInsertRowid);
  trade.emotions = trade.emotions ? trade.emotions.split(',').filter(Boolean) : [];
  try { trade.off_plan_reasons = JSON.parse(trade.off_plan_reasons || '[]'); } catch { trade.off_plan_reasons = []; }
  res.status(201).json(trade);
});

// Update trade
router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM trades WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Trade not found' });

  const { account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, strategy, notes, emotions, status } = req.body;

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

  // Honor an explicitly provided P&L (e.g. from the journal/close flow or test
  // harness); fall back to the price-delta estimate when the client omits it.
  const profit_loss = req.body.profit_loss !== undefined
    ? req.body.profit_loss
    : calculatePnL(newType, newEntryPrice, newExitPrice, newQuantity);

  const newStatus = newExitPrice ? 'closed' : (status || existing.status);

  db.prepare(
    `UPDATE trades SET account_id=?, symbol=?, type=?, entry_price=?, exit_price=?, quantity=?, entry_date=?, exit_date=?, profit_loss=?, strategy=?, notes=?, emotions=?, status=? WHERE id=?`
  ).run(newAccountId, newSymbol, newType, newEntryPrice, newExitPrice, newQuantity, newEntryDate, newExitDate, profit_loss, newStrategy, newNotes, newEmotions, newStatus, req.params.id);

  const trade = db.prepare(
    'SELECT t.*, a.name as account_name, a.account_type as account_type FROM trades t JOIN accounts a ON t.account_id = a.id WHERE t.id = ?'
  ).get(req.params.id);
  trade.emotions = trade.emotions ? trade.emotions.split(',').filter(Boolean) : [];
  try { trade.off_plan_reasons = JSON.parse(trade.off_plan_reasons || '[]'); } catch { trade.off_plan_reasons = []; }
  res.json(trade);
});

// Delete trade
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM trades WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Trade not found' });

  db.prepare('DELETE FROM trades WHERE id = ?').run(req.params.id);
  res.json({ message: 'Trade deleted' });
});

// Parse CSV line respecting quoted fields
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

// Preset formats for common CSV exports
const CSV_PRESETS = {
  tradingview_orders: {
    label: 'TradingView Orders / Trade History',
    delimiter: ',',
    dateFormat: 'ISO',
    numberFormat: 'US',
    mapping: {
      symbol: ['Symbol'],
      type: ['Side'],
      entryPrice: ['Price'],
      exitPrice: ['Close Price', 'Exit Price'],
      quantity: ['Volume', 'Qty', 'Quantity', 'Size'],
      entryDate: ['Time', 'Date', 'Date/Time'],
      exitDate: ['Close Time', 'Exit Time'],
      profitLoss: ['Profit', 'P&L', 'PnL'],
    },
  },
  tradingview_strategy: {
    label: 'TradingView Strategy Report',
    delimiter: ',',
    dateFormat: 'ISO',
    numberFormat: 'US',
    mapping: {
      symbol: ['Symbol'],
      type: ['Type', 'Side'],
      entryPrice: ['Entry Price', 'Price'],
      exitPrice: ['Exit Price', 'Close Price'],
      quantity: ['Contracts', 'Size', 'Quantity'],
      entryDate: ['Date', 'Entry Date', 'Time'],
      exitDate: ['Exit Date', 'Close Date'],
      profitLoss: ['Profit', 'P&L', 'PnL'],
    },
  },
  mt4_history: {
    label: 'MetaTrader 4/5 History Center',
    delimiter: ',',
    dateFormat: 'YYYY.MM.DD HH:mm:ss',
    numberFormat: 'US',
    mapping: {
      symbol: ['Item', 'Symbol'],
      type: ['Type'],
      entryPrice: ['Price'],
      exitPrice: ['Close Price', 'Price'], // MT history has separate open/close rows; best-effort
      quantity: ['Size', 'Lots', 'Volume'],
      entryDate: ['Time', 'Open Time', 'Date'],
      exitDate: ['Close Time'],
      profitLoss: ['Profit'],
    },
  },
  mt5_detailed: {
    label: 'MetaTrader 5 Detailed Statement',
    delimiter: ',',
    dateFormat: 'YYYY.MM.DD HH:mm:ss',
    numberFormat: 'US',
    mapping: {
      symbol: ['Symbol', 'Item'],
      type: ['Type', 'Action'],
      entryPrice: ['Price'],
      exitPrice: ['Price'], // MT detailed has single price per row; close handled separately
      quantity: ['Volume', 'Lots', 'Size'],
      entryDate: ['Time', 'Open Time'],
      exitDate: ['Close Time'],
      profitLoss: ['Profit'],
    },
  },
  custom: {
    label: 'Custom / Auto-detect',
    delimiter: 'auto',
    dateFormat: 'auto',
    numberFormat: 'US',
    mapping: {},
  },
};

// Build a column index map from headers and a mapping spec
function buildColumnMap(headers, mapping) {
  const normalizedHeaders = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findIndex = (candidates) => {
    if (!candidates || candidates.length === 0) return -1;
    const normalizedCandidates = candidates.map(c => c.toLowerCase().replace(/[^a-z0-9]/g, ''));

    // Prefer exact matches first
    for (let i = 0; i < normalizedHeaders.length; i++) {
      if (normalizedCandidates.includes(normalizedHeaders[i])) return i;
    }
    // Fallback to partial matches
    for (let i = 0; i < normalizedHeaders.length; i++) {
      const h = normalizedHeaders[i];
      if (normalizedCandidates.some(c => h.includes(c))) return i;
    }
    return -1;
  };

  const map = {};
  for (const key of Object.keys(mapping)) {
    const candidates = Array.isArray(mapping[key]) ? mapping[key] : [mapping[key]];
    map[key] = findIndex(candidates);
  }
  return map;
}

// Detect CSV format and map columns (legacy auto-detect)
function detectCSVFormat(headers) {
  const lowerHeaders = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findIndex = (candidates) => {
    for (let i = 0; i < lowerHeaders.length; i++) {
      const h = lowerHeaders[i];
      if (candidates.some(c => h.includes(c))) return i;
    }
    return -1;
  };

  return {
    symbol: findIndex(['symbol', 'ticker', 'instrument', 'pair']),
    type: findIndex(['type', 'side', 'direction', 'action']),
    entryPrice: findIndex(['entryprice', 'entry', 'openprice', 'open', 'price']),
    exitPrice: findIndex(['exitprice', 'closeprice', 'close', 'exit']),
    quantity: findIndex(['quantity', 'qty', 'size', 'lots', 'volume', 'units']),
    entryDate: findIndex(['entrydate', 'date', 'opendate', 'time', 'datetime', 'opened']),
    exitDate: findIndex(['exitdate', 'closedate', 'closed']),
    profitLoss: findIndex(['profitloss', 'pnl', 'profit', 'gain', 'pl']),
  };
}

function parseCSVDate(value, format = 'auto') {
  if (!value) return null;
  const cleaned = String(value).trim();
  if (!cleaned) return null;

  // ISO / common formats
  if (format === 'ISO' || format === 'auto') {
    const date = new Date(cleaned);
    if (!isNaN(date.getTime())) {
      return date.toISOString().slice(0, 19).replace('T', ' ');
    }
  }

  // MetaTrader format: YYYY.MM.DD HH:mm:ss
  if (format === 'YYYY.MM.DD HH:mm:ss' || format === 'auto') {
    const mtMatch = cleaned.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})\s*(\d{1,2}:\d{2}:\d{2})?$/);
    if (mtMatch) {
      const timePart = mtMatch[4] ? ' ' + mtMatch[4] : ' 00:00:00';
      const d = new Date(`${mtMatch[1]}-${mtMatch[2]}-${mtMatch[3]}${timePart}`);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 19).replace('T', ' ');
    }
  }

  // US format: MM/DD/YYYY HH:MM
  if (format === 'MM/DD/YYYY' || format === 'auto') {
    const usMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(.*)$/);
    if (usMatch) {
      const d = new Date(`${usMatch[2]}/${usMatch[1]}/${usMatch[3]} ${usMatch[4] || ''}`);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 19).replace('T', ' ');
    }
  }

  // European format: DD.MM.YYYY HH:MM
  if (format === 'DD.MM.YYYY' || format === 'auto') {
    const euMatch = cleaned.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s*(.*)$/);
    if (euMatch) {
      const d = new Date(`${euMatch[2]}.${euMatch[1]}.${euMatch[3]} ${euMatch[4] || ''}`);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 19).replace('T', ' ');
    }
  }

  return null;
}

function parseFinancialNumber(value, format = 'US') {
  if (value === undefined || value === null || value === '') return null;
  let str = String(value).trim();
  if (!str) return null;

  // Parentheses for negative numbers: (1,000.50) -> -1000.50
  if (str.startsWith('(') && str.endsWith(')')) {
    str = '-' + str.slice(1, -1);
  }

  // Strip currency symbols and whitespace
  str = str.replace(/[^\d.,\-]/g, '');

  if (!str) return null;

  if (format === 'EU') {
    // EU: 1.000,50 -> 1000.50
    str = str.replace(/\./g, '').replace(',', '.');
  } else {
    // US: 1,000.50 -> 1000.50
    str = str.replace(/,/g, '');
  }

  const num = parseFloat(str);
  return isNaN(num) ? null : num;
}

function normalizeType(value) {
  if (!value) return 'buy';
  const v = value.toString().toLowerCase();
  if (v.includes('sell') || v.includes('short') || v.includes('predaj') || v.includes('prodej')) return 'sell';
  return 'buy';
}

// Import trades from CSV
router.post('/import-csv', upload.single('file'), (req, res) => {
  const { account_id, config: configRaw } = req.body;
  if (!req.file) return res.status(400).json({ error: 'CSV file is required' });
  if (!account_id) return res.status(400).json({ error: 'account_id is required' });

  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(account_id);
  if (!account) return res.status(404).json({ error: 'Account not found' });

  let config = {};
  try {
    config = configRaw ? JSON.parse(configRaw) : {};
  } catch (err) {
    return res.status(400).json({ error: 'Invalid config JSON' });
  }

  const presetKey = config.preset || 'custom';
  const preset = CSV_PRESETS[presetKey] || CSV_PRESETS.custom;
  const numberFormat = config.numberFormat || preset.numberFormat || 'US';
  const dateFormat = config.dateFormat || preset.dateFormat || 'auto';
  const customMapping = config.mapping || {};

  const content = req.file.buffer.toString('utf8');
  const lines = content.split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) return res.status(400).json({ error: 'CSV file is empty or invalid' });

  const headers = parseCSVLine(lines[0]);

  // Build format map from preset + custom overrides
  let format;
  if (presetKey === 'custom') {
    format = detectCSVFormat(headers);
    // Apply custom mapping overrides by header name
    const lowerHeaders = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
    for (const key of Object.keys(customMapping)) {
      const headerName = String(customMapping[key]).toLowerCase().replace(/[^a-z0-9]/g, '');
      const idx = lowerHeaders.findIndex(h => h === headerName || h.includes(headerName));
      if (idx !== -1) format[key] = idx;
    }
  } else {
    format = buildColumnMap(headers, preset.mapping);
  }

  if (format.symbol === -1 || format.entryPrice === -1 || format.quantity === -1) {
    return res.status(400).json({ error: 'CSV must contain symbol, entry price, and quantity columns' });
  }

  const insert = db.prepare(
    `INSERT INTO trades (account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, profit_loss, strategy, notes, emotions, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const imported = [];
  const errors = [];

  const insertTrade = db.transaction((rows) => {
    for (const row of rows) {
      insert.run(row.account_id, row.symbol, row.type, row.entry_price, row.exit_price, row.quantity, row.entry_date, row.exit_date, row.profit_loss, row.strategy, row.notes, row.emotions, row.status);
    }
  });

  const rowsToInsert = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    if (values.every(v => !v)) continue;

    const symbol = values[format.symbol];
    const type = normalizeType(format.type >= 0 ? values[format.type] : 'buy');
    const entryPrice = parseFinancialNumber(values[format.entryPrice], numberFormat);
    const quantity = parseFinancialNumber(values[format.quantity], numberFormat);

    if (!symbol || entryPrice === null || quantity === null) {
      errors.push({ line: i + 1, reason: 'Missing required fields' });
      continue;
    }

    const exitPrice = format.exitPrice >= 0 ? parseFinancialNumber(values[format.exitPrice], numberFormat) : null;
    const entryDate = parseCSVDate(values[format.entryDate >= 0 ? format.entryDate : 0], dateFormat) || new Date().toISOString().slice(0, 19).replace('T', ' ');
    const exitDate = format.exitDate >= 0 ? parseCSVDate(values[format.exitDate], dateFormat) : (exitPrice ? entryDate : null);
    const profitLoss = format.profitLoss >= 0 ? parseFinancialNumber(values[format.profitLoss], numberFormat) : calculatePnL(type, entryPrice, exitPrice, quantity);
    const status = exitPrice ? 'closed' : 'open';

    rowsToInsert.push({
      account_id: parseInt(account_id, 10),
      symbol,
      type,
      entry_price: entryPrice,
      exit_price: exitPrice,
      quantity,
      entry_date: entryDate,
      exit_date: exitDate,
      profit_loss: profitLoss,
      strategy: '',
      notes: `Imported from CSV`,
      emotions: '',
      status,
    });

    imported.push({ line: i + 1, symbol, type, entry_price: entryPrice, quantity });
  }

  try {
    insertTrade(rowsToInsert);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to import trades', details: err.message });
  }

  res.json({ imported: imported.length, errors, account });
});

// Export all trades as JSON or CSV
router.get('/export', (req, res) => {
  const { format = 'json' } = req.query;
  const trades = db.prepare(
    'SELECT t.*, a.name as account_name, a.account_type FROM trades t JOIN accounts a ON t.account_id = a.id ORDER BY t.entry_date DESC'
  ).all();

  if (format === 'csv') {
    const headers = ['id', 'symbol', 'type', 'entry_price', 'exit_price', 'quantity', 'entry_date', 'exit_date', 'profit_loss', 'strategy', 'notes', 'emotions', 'status', 'account_name', 'account_type'];
    const rows = trades.map(t => headers.map(h => {
      const val = t[h];
      if (val === null || val === undefined) return '';
      const str = String(val).replace(/"/g, '""');
      return str.includes(',') ? `"${str}"` : str;
    }).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="trades-export.csv"');
    return res.send(csv);
  }

  res.json({ trades: trades.map(t => ({ ...t, emotions: t.emotions ? t.emotions.split(',').filter(Boolean) : [] })) });
});

module.exports = router;
