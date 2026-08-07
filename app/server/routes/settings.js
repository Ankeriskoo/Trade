const express = require('express');
const router = express.Router();
const db = require('../db/database');
const { generateDemoData } = require('../scripts/seed-demo');

// GET /api/settings/:key — retrieve a setting value
router.get('/:key', (req, res) => {
  try {
    const row = db.prepare('SELECT key, value, updated_at FROM app_settings WHERE key = ?').get(req.params.key);
    if (!row) return res.status(404).json({ error: 'Setting not found' });
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: 'Failed to read setting' });
  }
});

// POST /api/settings — save a setting
router.post('/', (req, res) => {
  try {
    const { key, value } = req.body;
    if (!key || value === undefined) return res.status(400).json({ error: 'key and value are required' });
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).run(key, value);
    res.json({ key, saved: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save setting' });
  }
});

// POST /api/settings/demo-data — replace all local data with the demo dataset
router.post('/demo-data', (req, res) => {
  try {
    const summary = generateDemoData();
    res.json({ ok: true, ...summary });
  } catch (err) {
    console.error('[settings] demo-data failed:', err.message);
    res.status(500).json({ error: 'Failed to load demo data' });
  }
});

// POST /api/settings/clear-data — permanently delete all user data (keep app settings)
router.post('/clear-data', (req, res) => {
  try {
    db.prepare('DELETE FROM journal_entries').run();
    db.prepare('DELETE FROM trades').run();
    db.prepare('DELETE FROM accounts').run();
    db.prepare('DELETE FROM strategies').run();
    db.prepare('DELETE FROM chat_messages').run();
    db.prepare(
      `UPDATE guardrail_state SET current_mindset='neutral', risk_multiplier=1.0, consecutive_losses=0,
       locked_until=NULL, last_emotion='', last_emotion_at=NULL, ai_advice='', survival_odds=NULL WHERE id=1`
    ).run();
    db.prepare(
      `INSERT OR REPLACE INTO trading_plans (id, max_risk_per_trade, max_daily_drawdown, max_daily_trades, trading_hours, checklist, notes, updated_at)
       VALUES (1, 0, 0, 0, '{"start":"","end":"","enabledDays":[]}', '[]', '', datetime('now'))`
    ).run();
    db.prepare('INSERT OR REPLACE INTO user_profile (id, display_name, email, avatar) VALUES (1, ?, ?, ?)')
      .run('', '', '');
    res.json({ ok: true, cleared: true });
  } catch (err) {
    console.error('[settings] clear-data failed:', err.message);
    res.status(500).json({ error: 'Failed to clear data' });
  }
});

module.exports = router;
