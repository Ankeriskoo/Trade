const express = require('express');
const router = express.Router();
const db = require('../db/database');

// Get current trading plan
router.get('/', (req, res) => {
  const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
  if (!plan) return res.status(404).json({ error: 'Trading plan not found' });

  // Parse JSON fields
  plan.trading_hours = JSON.parse(plan.trading_hours || '{}');
  plan.checklist = JSON.parse(plan.checklist || '[]');

  res.json(plan);
});

// Create or update trading plan
router.put('/', (req, res) => {
  const {
    max_risk_per_trade,
    max_daily_drawdown,
    max_daily_trades,
    trading_hours,
    checklist,
    notes,
  } = req.body;

  const tradingHoursJson = trading_hours ? JSON.stringify(trading_hours) : undefined;
  const checklistJson = checklist ? JSON.stringify(checklist) : undefined;

  // Upsert: update if exists, insert if not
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

  // Return updated plan
  const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
  plan.trading_hours = JSON.parse(plan.trading_hours || '{}');
  plan.checklist = JSON.parse(plan.checklist || '[]');

  res.json(plan);
});

module.exports = router;
