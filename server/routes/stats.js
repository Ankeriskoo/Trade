const express = require('express');
const router = express.Router();
const db = require('../db/database');

// Get overall statistics
router.get('/', (req, res) => {
  const { account_id, account_type } = req.query;
  let whereClause = 'WHERE 1=1';
  const params = [];

  if (account_id) { whereClause += ' AND t.account_id = ?'; params.push(account_id); }
  if (account_type && account_type !== 'all') { whereClause += ' AND a.account_type = ?'; params.push(account_type); }

  // Determine starting balance for drawdown calculations
  let startingBalance = 0;
  if (account_id) {
    const account = db.prepare('SELECT starting_balance FROM accounts WHERE id = ?').get(account_id);
    if (account) startingBalance = account.starting_balance || 0;
  } else {
    const totals = db.prepare('SELECT COALESCE(SUM(starting_balance), 0) as total FROM accounts').get();
    startingBalance = totals.total || 0;
  }

  // Total trades
  const totalTrades = db.prepare(
    `SELECT COUNT(*) as total FROM trades t ${whereClause}`
  ).get(...params).total;

  // Open trades
  const openTrades = db.prepare(
    `SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'open'`
  ).get(...params).total;

  // Closed trades
  const closedTrades = db.prepare(
    `SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed'`
  ).get(...params).total;

  // Win rate
  const wins = db.prepare(
    `SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss > 0`
  ).get(...params).total;

  const losses = db.prepare(
    `SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss < 0`
  ).get(...params).total;

  const breakevens = db.prepare(
    `SELECT COUNT(*) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss = 0`
  ).get(...params).total;

  // Total P&L
  const totalPL = db.prepare(
    `SELECT COALESCE(SUM(profit_loss), 0) as total FROM trades t ${whereClause} AND t.status = 'closed'`
  ).get(...params).total;

  // Profit Factor = Gross Profit / Gross Loss
  const grossProfit = db.prepare(
    `SELECT COALESCE(SUM(profit_loss), 0) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss > 0`
  ).get(...params).total;

  const grossLoss = db.prepare(
    `SELECT COALESCE(ABS(SUM(profit_loss)), 0) as total FROM trades t ${whereClause} AND t.status = 'closed' AND t.profit_loss < 0`
  ).get(...params).total;

  const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : (grossProfit > 0 ? '∞' : '0');

  // Average Risk-Reward Ratio (RRR)
  const avgRRR = db.prepare(`
    SELECT 
      AVG(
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

  // Best and worst trade
  const bestTrade = db.prepare(
    `SELECT t.*, a.name as account_name FROM trades t JOIN accounts a ON t.account_id = a.id ${whereClause} AND t.status = 'closed' ORDER BY t.profit_loss DESC LIMIT 1`
  ).get(...params);

  const worstTrade = db.prepare(
    `SELECT t.*, a.name as account_name FROM trades t JOIN accounts a ON t.account_id = a.id ${whereClause} AND t.status = 'closed' ORDER BY t.profit_loss ASC LIMIT 1`
  ).get(...params);

  // Average P&L per trade
  const avgPL = db.prepare(
    `SELECT COALESCE(AVG(profit_loss), 0) as avg FROM trades t ${whereClause} AND t.status = 'closed'`
  ).get(...params).avg;

  // By symbol
  const bySymbol = db.prepare(
    `SELECT symbol, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl, COALESCE(AVG(profit_loss), 0) as avg_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY symbol ORDER BY total_pl DESC`
  ).all(...params);

  // By strategy
  const byStrategy = db.prepare(
    `SELECT strategy, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl, COALESCE(AVG(profit_loss), 0) as avg_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY strategy ORDER BY total_pl DESC`
  ).all(...params);

  // Monthly P&L
  const monthlyPL = db.prepare(
    `SELECT strftime('%Y-%m', entry_date) as month, COUNT(*) as trades, COALESCE(SUM(profit_loss), 0) as total_pl FROM trades t ${whereClause} AND t.status = 'closed' GROUP BY month ORDER BY month ASC`
  ).all(...params);

  // Max Drawdown - calculate from equity curve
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

  // Sharpe Ratio - simplified using closed trades P&L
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

  // Best / Worst day of week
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

  res.json({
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
    bestTrade: bestTrade || null,
    worstTrade: worstTrade || null,
    maxDrawdown: parseFloat(maxDrawdown.toFixed(2)),
    maxDrawdownPercent: parseFloat(maxDrawdownPercent.toFixed(2)),
    sharpeRatio,
    bestDay: dayOfWeekPL.length > 0 ? dayOfWeekPL[0] : null,
    worstDay: dayOfWeekPL.length > 0 ? dayOfWeekPL[dayOfWeekPL.length - 1] : null,
    bySymbol,
    byStrategy,
    monthlyPL,
  });
});

// Get Equity Curve data - cumulative P&L over time
router.get('/equity-curve', (req, res) => {
  const { account_id, account_type } = req.query;
  let whereClause = 'WHERE 1=1';
  const params = [];

  if (account_id) { whereClause += ' AND t.account_id = ?'; params.push(account_id); }
  if (account_type && account_type !== 'all') { whereClause += ' AND a.account_type = ?'; params.push(account_type); }

  // Get starting balance
  let startingBalance = 0;
  if (account_id) {
    const account = db.prepare('SELECT starting_balance FROM accounts WHERE id = ?').get(account_id);
    if (account) startingBalance = account.starting_balance || 0;
  } else {
    const totals = db.prepare('SELECT COALESCE(SUM(starting_balance), 0) as total FROM accounts').get();
    startingBalance = totals.total || 0;
  }

  // Get all closed trades ordered by exit_date (or entry_date if no exit)
  const trades = db.prepare(`
    SELECT profit_loss, exit_date, entry_date 
    FROM trades t ${whereClause} AND t.status = 'closed'
    ORDER BY COALESCE(exit_date, entry_date) ASC
  `).all(...params);

  let cumulative = startingBalance;
  const equityData = [{ date: 'Start', equity: startingBalance, trade: null }];

  trades.forEach((trade, index) => {
    cumulative += (trade.profit_loss || 0);
    equityData.push({
      date: trade.exit_date || trade.entry_date,
      equity: parseFloat(cumulative.toFixed(2)),
      trade: trade.profit_loss,
      index: index + 1
    });
  });

  res.json({
    startingBalance,
    currentEquity: parseFloat(cumulative.toFixed(2)),
    data: equityData
  });
});

module.exports = router;
