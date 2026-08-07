const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');

// Use in-memory SQLite + random free port
process.env.DB_PATH = ':memory:';
process.env.PORT = '0';

const { server } = require('../index');
const db = require('../db/database');

// The Cloudflare Worker is not reachable inside the test environment. Stub
// fetch so journal analysis deterministically exercises the LOCAL keyword
// fallback (offline-safe). Tests that want the worker path restore a mock.
const originalFetch = global.fetch;
global.fetch = () => Promise.reject(new Error('Network disabled in tests'));

function resetDatabase() {
  db.prepare('DELETE FROM trades').run();
  db.prepare('DELETE FROM accounts').run();
  db.prepare('DELETE FROM strategies').run();
  db.prepare('DELETE FROM user_profile').run();
  db.prepare('DELETE FROM journal_entries').run();
  db.prepare('DELETE FROM ai_analysis_cache').run();
  db.prepare('DELETE FROM trading_plans').run();
  // Reset guardrail state instead of deleting the row
  db.prepare("UPDATE guardrail_state SET current_mindset='neutral', risk_multiplier=1.0, consecutive_losses=0, locked_until=NULL, last_emotion='', last_emotion_at=NULL, ai_advice='', survival_odds=NULL WHERE id=1").run();
  // Re-seed trading plan default
  const plan = db.prepare('SELECT id FROM trading_plans WHERE id = 1').get();
  if (!plan) db.prepare('INSERT INTO trading_plans (id) VALUES (1)').run();
}

function getServerPort() {
  return new Promise((resolve, reject) => {
    if (server.listening) {
      resolve(server.address().port);
      return;
    }
    const handler = () => resolve(server.address().port);
    server.once('listening', handler);
    server.once('error', reject);
  });
}

function request(path, options = {}) {
  return getServerPort().then((port) => {
    return new Promise((resolve, reject) => {
      const url = `http://localhost:${port}${path}`;
      const opts = {
        method: options.method || 'GET',
        timeout: 5000,
        headers: options.headers || {},
      };
      if (options.body && typeof options.body === 'object' && !Buffer.isBuffer(options.body)) {
        opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
      }
      const req = http.request(url, opts, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null });
          } catch (err) {
            resolve({ status: res.statusCode, headers: res.headers, body: data });
          }
        });
      });
      req.on('error', reject);
      if (options.body) {
        const body = typeof options.body === 'object' && !Buffer.isBuffer(options.body)
          ? JSON.stringify(options.body)
          : options.body;
        req.write(body);
      }
      req.end();
    });
  });
}

// ── Helpers ──
async function createAccount(name = 'Test', type = 'live', startingBalance = 10000) {
  const res = await request('/api/accounts', {
    method: 'POST',
    body: { name, account_type: type, starting_balance: startingBalance },
  });
  return res.body;
}

async function createTrade(accountId, overrides = {}) {
  const res = await request('/api/trades', {
    method: 'POST',
    body: {
      account_id: accountId,
      symbol: overrides.symbol || 'EURUSD',
      type: overrides.type || 'buy',
      entry_price: overrides.entry_price || 1.1000,
      quantity: overrides.quantity || 1,
      entry_date: overrides.entry_date || '2026-08-02 10:00:00',
      emotions: overrides.emotions || '',
      ...overrides,
    },
  });
  return res.body;
}

async function closeTrade(tradeId, exitPrice, exitDate, profitLoss) {
  return request(`/api/trades/${tradeId}`, {
    method: 'PUT',
    body: {
      exit_price: exitPrice,
      exit_date: exitDate,
      profit_loss: profitLoss,
      status: 'closed',
    },
  });
}

// ── Tests ──
describe('AI Brain API', () => {
  after(() => {
    return new Promise((resolve) => server.close(resolve));
  });

  describe('GET /api/ai-brain/status', () => {
    before(() => resetDatabase());

    it('returns status 200 with expected shape', async () => {
      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.mindset, 'should have mindset');
      assert.ok(res.body.mindset.emoji, 'mindset should have emoji');
      assert.ok(res.body.mindset.label, 'mindset should have label');
      assert.strictEqual(typeof res.body.riskScore, 'number', 'riskScore should be a number');
      assert.ok(res.body.riskScore >= 0 && res.body.riskScore <= 100, 'riskScore between 0-100');
      assert.strictEqual(typeof res.body.consecutiveLosses, 'number');
      assert.strictEqual(typeof res.body.todayTrades, 'number');
      assert.ok(Array.isArray(res.body.recommendations), 'recommendations should be an array');
      assert.ok(res.body.guardrail, 'should have guardrail');
      assert.strictEqual(typeof res.body.guardrail.locked, 'boolean');
      assert.strictEqual(typeof res.body.guardrail.riskMultiplier, 'number');
      assert.ok(Array.isArray(res.body.planViolations), 'planViolations should be array');
    });

    it('has emotionConnection with correct defaults when no journal entries', async () => {
      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.body.emotionConnection.active, false);
      assert.strictEqual(res.body.emotionConnection.lastEmotion, null);
    });

    it('has guardrail.riskMultiplier at 1.0 by default', async () => {
      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.body.guardrail.riskMultiplier, 1.0);
    });
  });

  describe('POST /api/ai-brain/analyze-journal', () => {
    before(() => resetDatabase());

    it('returns 400 if no text provided', async () => {
      const res = await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: {},
      });
      assert.strictEqual(res.status, 400);
    });

    it('detects frustrated emotion from keywords', async () => {
      const res = await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'I am so frustrated and angry with my trading today' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.emotionKey, 'frustrated');
      assert.ok(res.body.tags.length > 0, 'should have tags');
    });

    it('detects revenge emotion and auto-locks trading', async () => {
      const res = await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'I need revenge. I lost it all and need to make it back now' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.emotionKey, 'revenge');
      assert.strictEqual(res.body.guardrailImpact.autoLocked, true);
      assert.strictEqual(res.body.guardrailImpact.newMultiplier, 0.0);
    });

    it('detects greedy emotion and reduces multiplier to 0.6', async () => {
      const res = await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'I was greedy and chased the entry, total FOMO' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.emotionKey, 'greedy');
      assert.strictEqual(res.body.guardrailImpact.newMultiplier, 0.6);
      assert.ok(res.body.tags.some(t => t === '#FOMO' || t === '#Chasing'));
    });

    it('detects calm/focused and resets multiplier to 1.0', async () => {
      // First set to frustrated, then calm should reset
      await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'I am frustrated' },
      });
      const res = await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'Calm and patient, followed the plan perfectly' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.emotionKey, 'calm');
      assert.strictEqual(res.body.guardrailImpact.newMultiplier, 1.0);
    });

    it('returns guardrailImpact with multiplierChanged flag', async () => {
      const res = await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'Very frustrated, kept losing' },
      });
      assert.strictEqual(typeof res.body.guardrailImpact.multiplierChanged, 'boolean');
      assert.strictEqual(typeof res.body.guardrailImpact.previousMultiplier, 'number');
      assert.strictEqual(typeof res.body.guardrailImpact.newMultiplier, 'number');
      assert.ok(res.body.guardrailImpact.reason, 'should have reason');
    });
  });

  describe('POST /api/ai-brain/lock and unlock', () => {
    before(() => resetDatabase());

    it('locks trading for N minutes', async () => {
      const res = await request('/api/ai-brain/lock', {
        method: 'POST',
        body: { minutes: 30 },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.locked, true);
      assert.ok(res.body.lockedUntil);

      const status = await request('/api/ai-brain/status');
      assert.strictEqual(status.body.guardrail.locked, true);
    });

    it('unlocks trading', async () => {
      // Lock first
      await request('/api/ai-brain/lock', { method: 'POST', body: { minutes: 5 } });
      // Then unlock
      const res = await request('/api/ai-brain/unlock', { method: 'POST' });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.locked, false);

      const status = await request('/api/ai-brain/status');
      assert.strictEqual(status.body.guardrail.locked, false);
    });

    it('defaults to 15 minutes if no minutes provided', async () => {
      const res = await request('/api/ai-brain/lock', {
        method: 'POST',
        body: {},
      });
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.lockedUntil, 'should still set lockedUntil');
    });
  });

  describe('GET /api/ai-brain/journal', () => {
    before(() => resetDatabase());

    it('returns empty array initially', async () => {
      const res = await request('/api/ai-brain/journal');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.strictEqual(res.body.length, 0);
    });

    it('returns entries after analyze-journal', async () => {
      await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'Feeling good, followed the plan' },
      });
      await request('/api/ai-brain/analyze-journal', {
        method: 'POST',
        body: { text: 'A bit anxious about this trade' },
      });
      const res = await request('/api/ai-brain/journal');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.length, 2);
      assert.ok(Array.isArray(res.body[0].tags));
    });
  });

  describe('GET /api/ai-brain/playbook-insights', () => {
    before(() => resetDatabase());
    let accountId;

    before(async () => {
      const acct = await createAccount('Playbook Account', 'live', 10000);
      accountId = acct.id;

      // Seed 10+ closed trades with varied hours and emotions for leakage detection
      const today = new Date().toISOString().slice(0, 10);

      // Losing trades at 16:00 with "frustrated" (should create cross-dimensional leakage)
      const t1 = await createTrade(accountId, { entry_date: `${today}T16:00:00`, emotions: 'frustrated', entry_price: 1.1000 });
      await closeTrade(t1.id, 1.0950, `${today}T16:30:00`, -500);

      const t2 = await createTrade(accountId, { entry_date: `${today}T16:15:00`, emotions: 'frustrated', entry_price: 1.1050 });
      await closeTrade(t2.id, 1.1000, `${today}T16:45:00`, -500);

      const t3 = await createTrade(accountId, { entry_date: `${today}T16:20:00`, emotions: 'frustrated', entry_price: 1.1020 });
      await closeTrade(t3.id, 1.0980, `${today}T16:50:00`, -400);

      // Losing trade at 16:00 without emotion (single-dimension leakage)
      const t4 = await createTrade(accountId, { entry_date: `${today}T10:00:00`, emotions: '', entry_price: 1.1000 });
      await closeTrade(t4.id, 1.0950, `${today}T10:30:00`, -300);

      const t5 = await createTrade(accountId, { entry_date: `${today}T10:15:00`, emotions: '', entry_price: 1.1050 });
      await closeTrade(t5.id, 1.0990, `${today}T10:45:00`, -600);

      // Winning trades (for top setups and equity projection)
      const t6 = await createTrade(accountId, { entry_date: `${today}T08:00:00`, emotions: 'focused', entry_price: 1.1000 });
      await closeTrade(t6.id, 1.1100, `${today}T08:30:00`, 1000);

      const t7 = await createTrade(accountId, { entry_date: `${today}T09:00:00`, emotions: 'calm', entry_price: 1.1100 });
      await closeTrade(t7.id, 1.1200, `${today}T09:30:00`, 1000);

      const t8 = await createTrade(accountId, { entry_date: `${today}T09:15:00`, emotions: 'calm', entry_price: 1.1150 });
      await closeTrade(t8.id, 1.1250, `${today}T09:45:00`, 1000);
    });

    it('returns insights with leakage, topSetups, and equityPredictor', async () => {
      const res = await request('/api/ai-brain/playbook-insights');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.leakage), 'should have leakage array');
      assert.ok(Array.isArray(res.body.topSetups), 'should have topSetups array');
      assert.ok(res.body.equityPredictor, 'should have equityPredictor');
      assert.strictEqual(typeof res.body.equityPredictor.currentPL, 'number');
      assert.strictEqual(typeof res.body.equityPredictor.projectedPL, 'number');
      assert.strictEqual(typeof res.body.equityPredictor.improvementPercent, 'number');
    });

    it('includes cross-dimensional leakage (hour+emotion combined)', async () => {
      const res = await request('/api/ai-brain/playbook-insights');
      const crossLeaks = res.body.leakage.filter(l => l.combined);
      assert.ok(crossLeaks.length > 0, 'should have at least one cross-dimensional leakage entry');
      const crossLeak = crossLeaks[0];
      assert.ok(crossLeak.label.includes('when feeling'), 'cross-leak should include emotion');
      assert.strictEqual(typeof crossLeak.avgPL, 'number');
      assert.strictEqual(typeof crossLeak.winRate, 'string');
      assert.ok(crossLeak.impact > 0, 'impact should be positive absolute value');
    });

    it('equity predictor shows improvement when leaks exist', async () => {
      const res = await request('/api/ai-brain/playbook-insights');
      assert.ok(res.body.equityPredictor.improvementPercent > 0, 'should show positive improvement');
      assert.ok(res.body.equityPredictor.message, 'should have message');
    });

    it('returns empty arrays with no data', async () => {
      resetDatabase();
      // Re-seed plan only if missing (resetDatabase already seeds it)
      const plan = db.prepare('SELECT id FROM trading_plans WHERE id = 1').get();
      if (!plan) db.prepare('INSERT INTO trading_plans (id) VALUES (1)').run();
      const res = await request('/api/ai-brain/playbook-insights');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.leakage.length, 0);
      assert.strictEqual(res.body.topSetups.length, 0);
    });
  });

  describe('GET /api/ai-brain/discipline-score', () => {
    before(() => {
      resetDatabase();
      // resetDatabase already seeds the plan — only insert when missing
      const plan = db.prepare('SELECT id FROM trading_plans WHERE id = 1').get();
      if (!plan) db.prepare('INSERT INTO trading_plans (id) VALUES (1)').run();
    });

    it('returns N/A with less than 5 trades', async () => {
      const res = await request('/api/ai-brain/discipline-score');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.score, 'N/A');
    });

    it('returns a numeric score with 5+ trades', async () => {
      const acct = await createAccount('Disc Account', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // Create exactly 5 trades
      for (let i = 0; i < 5; i++) {
        const t = await createTrade(acct.id, { entry_date: `${today}T${10 + i}:00:00` });
        await closeTrade(t.id, 1.1000, `${today}T${10 + i}:30:00`, i < 3 ? 100 : -100);
      }

      const res = await request('/api/ai-brain/discipline-score');
      assert.strictEqual(res.status, 200);
      assert.ok(typeof res.body.score === 'number', 'score should be a number');
      assert.ok(res.body.score >= 10 && res.body.score <= 100);
      assert.ok(res.body.grade, 'should have grade');
      assert.strictEqual(typeof res.body.winRate, 'string');
      assert.ok(Array.isArray(res.body.deductions));
    });
  });

  describe('GET /api/ai-brain/weekly-report', () => {
    before(() => resetDatabase());

    it('returns markdown with no-trades message when empty', async () => {
      const res = await request('/api/ai-brain/weekly-report');
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.markdown, 'should have markdown string');
      assert.ok(res.body.markdown.includes('No trades this week'), 'should mention no trades');
    });

    it('returns markdown with performance data when trades exist', async () => {
      const acct = await createAccount('Weekly Account', 'live', 10000);
      const t1 = await createTrade(acct.id, { entry_date: new Date(Date.now() - 86400000).toISOString() });
      await closeTrade(t1.id, 1.1100, new Date(Date.now() - 86400000).toISOString(), 500);

      const res = await request('/api/ai-brain/weekly-report');
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.markdown.includes('Performance Summary'), 'should have performance section');
      assert.ok(res.body.markdown.includes('500'), 'should include trade P&L');
    });
  });

  describe('GET /api/ai-brain/prop-coach', () => {
    before(() => resetDatabase());

    it('returns inactive when no prop-firm account', async () => {
      const res = await request('/api/ai-brain/prop-coach');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.active, false);
    });

    it('returns active with recommended lots for prop-firm account', async () => {
      const acct = await createAccount('Prop Account', 'prop-firm', 100000);
      // Update daily_loss_limit
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });

      const today = new Date().toISOString().slice(0, 10);
      const t = await createTrade(acct.id, {
        entry_date: `${today}T10:00:00`,
        stop_loss: 1.0950,
        entry_price: 1.1000,
      });
      await closeTrade(t.id, 1.0950, `${today}T10:30:00`, -500);

      const res = await request('/api/ai-brain/prop-coach');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.active, true);
      assert.strictEqual(typeof res.body.recommendedLots, 'number');
      assert.ok(res.body.recommendedLots > 0, 'recommended lots should be positive');
      assert.strictEqual(typeof res.body.avgStopPips, 'string');
      assert.ok(res.body.riskLevel, 'should have risk level');
    });

    it('applies per-trade pip values and symbol scoping', async () => {
      resetDatabase();
      const acct = await createAccount('Scope Acct', 'prop-firm', 100000);
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });

      const today = new Date().toISOString().slice(0, 10);
      // Forex stop: 1.1000 → 1.0950 = 50 pips ($500 per lot at $10/pip)
      const fx = await createTrade(acct.id, {
        entry_date: `${today}T10:00:00`,
        symbol: 'EURUSD',
        entry_price: 1.1000,
        stop_loss: 1.0950,
      });
      await closeTrade(fx.id, 1.0950, `${today}T10:30:00`, -500);
      // Index stop: 35000 → 34950 = 50 points ($50 per lot at $1/point)
      const idx = await createTrade(acct.id, {
        entry_date: `${today}T11:00:00`,
        symbol: 'US30',
        entry_price: 35000,
        stop_loss: 34950,
      });
      await closeTrade(idx.id, 34950, `${today}T11:30:00`, -400);

      // Both trades closed today → remaining = 2500 − 900 = 1600 → risk budget 400
      const scoped = await request('/api/ai-brain/prop-coach?symbol=EURUSD');
      assert.strictEqual(scoped.status, 200);
      assert.strictEqual(scoped.body.symbol, 'EURUSD');
      assert.strictEqual(scoped.body.assetClass, 'forex');
      assert.strictEqual(scoped.body.pipValue, 10);
      assert.strictEqual(scoped.body.unitLabel, 'pips');
      assert.strictEqual(parseFloat(scoped.body.avgStopPips), 50);
      assert.strictEqual(scoped.body.maxLotsRaw, 0.8); // 400 / (50 × $10)

      const scopedIdx = await request('/api/ai-brain/prop-coach?symbol=US30');
      assert.strictEqual(scopedIdx.body.assetClass, 'indices');
      assert.strictEqual(scopedIdx.body.pipValue, 1);
      assert.strictEqual(parseFloat(scopedIdx.body.avgStopPips), 50);
      assert.strictEqual(scopedIdx.body.maxLotsRaw, 8.0); // 400 / (50 × $1)

      // Unscoped mixed portfolio: avg per-lot risk = (500 + 50) / 2 = 275
      const mixed = await request('/api/ai-brain/prop-coach');
      assert.strictEqual(mixed.body.maxLotsRaw, 1.45); // 400 / 275
      // 1.4545… truncates to 1.45 — rounding gives the same 1.45, so no overshoot
      assert.strictEqual(mixed.body.roundedLots, 1.45);
      assert.strictEqual(mixed.body.lotsTruncated, false);
    });

    it('converts JPY stop distances with the ×100 pip convention', async () => {
      resetDatabase();
      const acct = await createAccount('JPY Acct', 'prop-firm', 100000);
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });
      const today = new Date().toISOString().slice(0, 10);
      // USDJPY 150.00 → 149.50 = 0.50 price units = 50 pips (×100), not 5000
      const t = await createTrade(acct.id, {
        entry_date: `${today}T10:00:00`,
        symbol: 'USDJPY',
        entry_price: 150.00,
        stop_loss: 149.50,
      });
      await closeTrade(t.id, 149.50, `${today}T10:30:00`, -500);

      const res = await request('/api/ai-brain/prop-coach?symbol=USDJPY');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.assetClass, 'forex');
      assert.strictEqual(res.body.pipValue, 10);
      assert.strictEqual(parseFloat(res.body.avgStopPips), 50); // 0.50 × 100
      // remaining 2000 → risk budget 500 → 500 / (50 × $10) = 1.0 lot
      assert.strictEqual(res.body.maxLotsRaw, 1.0);
    });

    it('truncates recommended lots and flags when rounding would overshoot', async () => {
      resetDatabase();
      const acct = await createAccount('Trunc Acct', 'prop-firm', 100000);
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });
      const today = new Date().toISOString().slice(0, 10);
      // Losing trade WITHOUT a stop_loss → sizing falls back to the 30-pip default
      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00`, symbol: 'EURUSD' });
      await closeTrade(t.id, 1.0950, `${today}T10:30:00`, -500);

      const res = await request('/api/ai-brain/prop-coach');
      assert.strictEqual(res.status, 200);
      // remaining 2000 → risk budget 500 → 500 / $300 per lot = 1.6667 lots.
      // Truncated to 1.66 — rounding to 1.67 would exceed the budget.
      assert.strictEqual(res.body.maxLotsRaw, 1.66);
      assert.strictEqual(res.body.recommendedLots, 1.66);
      assert.strictEqual(res.body.roundedLots, 1.67);
      assert.strictEqual(res.body.lotsTruncated, true);
    });
  });

  describe('GET /api/ai-brain/prop-firm-status', () => {
    before(() => resetDatabase());

    it('returns inactive when no prop-firm account', async () => {
      const res = await request('/api/ai-brain/prop-firm-status');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.active, false);
    });

    it('returns survival odds with prop-firm account', async () => {
      const acct = await createAccount('Survival Account', 'prop-firm', 100000);
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });

      const today = new Date().toISOString().slice(0, 10);
      const t1 = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t1.id, 1.0950, `${today}T10:30:00`, -500);

      const t2 = await createTrade(acct.id, { entry_date: `${today}T11:00:00` });
      await closeTrade(t2.id, 1.1100, `${today}T11:30:00`, 300);

      const res = await request('/api/ai-brain/prop-firm-status');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.active, true);
      assert.ok(res.body.survival, 'should have survival');
      assert.strictEqual(typeof res.body.survival.odds, 'string');
      assert.strictEqual(typeof res.body.survival.winRate, 'string');
      assert.ok(res.body.today.lossUsed >= 0);
    });
  });

  describe('Plan violations in /status', () => {
    before(() => resetDatabase());

    it('returns empty violations with no plan limits set', async () => {
      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.body.planViolations.length, 0);
    });

    it('detects max daily trades violation', async () => {
      // Set plan limit to 3 trades per day
      db.prepare('UPDATE trading_plans SET max_daily_trades = 3 WHERE id = 1').run();

      const acct = await createAccount('Plan Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // Create 3 open trades today (at limit)
      for (let i = 0; i < 3; i++) {
        await createTrade(acct.id, { entry_date: `${today}T${10 + i}:00:00` });
      }

      const res = await request('/api/ai-brain/status');
      const maxTradesViolation = res.body.planViolations.find(v => v.type === 'max_trades');
      assert.ok(maxTradesViolation, 'should have max_trades violation');
      assert.ok(maxTradesViolation.severity === 'warning' || maxTradesViolation.severity === 'critical');
    });

    it('detects drawdown warning at 70%', async () => {
      db.prepare('UPDATE trading_plans SET max_daily_drawdown = 1000, max_daily_trades = 0 WHERE id = 1').run();

      const acct = await createAccount('DD Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t.id, 1.0930, `${today}T10:30:00`, -750);

      const res = await request('/api/ai-brain/status');
      const ddViolation = res.body.planViolations.find(v => v.type === 'drawdown_warning');
      assert.ok(ddViolation, 'should have drawdown_warning at 75%');
    });

    it('detects drawdown breach at 100%', async () => {
      db.prepare('UPDATE trading_plans SET max_daily_drawdown = 500, max_daily_trades = 0 WHERE id = 1').run();

      const acct = await createAccount('DD Breach', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t.id, 1.0950, `${today}T10:30:00`, -600);

      const res = await request('/api/ai-brain/status');
      const breachViolation = res.body.planViolations.find(v => v.type === 'drawdown_breach');
      assert.ok(breachViolation, 'should have drawdown_breach');
      assert.strictEqual(breachViolation.severity, 'critical');
    });
  });

  describe('Consecutive loss multiplier in /status', () => {
    before(() => resetDatabase());

    it('reduces riskMultiplier with consecutive losses', async () => {
      const acct = await createAccount('Loss Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // Create 4 consecutive losing trades
      for (let i = 0; i < 4; i++) {
        const t = await createTrade(acct.id, { entry_date: `${today}T${10 + i}:00:00` });
        await closeTrade(t.id, 1.0950, `${today}T${10 + i}:30:00`, -100);
      }

      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.body.guardrail.riskMultiplier, 0.4, '4 losses should give 0.4 multiplier');
      assert.strictEqual(res.body.consecutiveLosses, 4);
    });
  });

  describe('GET /api/ai-brain/status (Central AI State fields)', () => {
    before(() => resetDatabase());

    it('exposes central AI state fields with safe defaults', async () => {
      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(typeof res.body.aiAdvice, 'string', 'aiAdvice should be a string');
      assert.ok('survivalOdds' in res.body, 'should expose survivalOdds');
      assert.strictEqual(typeof res.body.currentEmotion, 'string', 'currentEmotion should be a string');
      assert.ok('maxSafeLots' in res.body, 'should expose maxSafeLots');
      assert.strictEqual(res.body.guardrail.locked, false, 'locked should be a plain boolean');
    });

    it('computes symbol-aware maxSafeLots when ?symbol= is provided', async () => {
      resetDatabase();
      const acct = await createAccount('MSL Acct', 'prop-firm', 100000);
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });
      const today = new Date().toISOString().slice(0, 10);
      const t = await createTrade(acct.id, {
        entry_date: `${today}T10:00:00`,
        symbol: 'NAS100',
        entry_price: 18000,
        stop_loss: 17950,
      });
      await closeTrade(t.id, 17950, `${today}T10:30:00`, -500);

      // remaining 2000 → risk budget 500 → 500 / (50 points × $1) = 10.00 lots
      const res = await request('/api/ai-brain/status?symbol=NAS100');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.maxSafeLots, 10.0);

      // No gold trades → class default: 30 $ move × $100 = $3000/lot → 500/3000 = 0.16667
      // Truncated (never rounded) to 0.16 — rounding to 0.17 would exceed the budget
      const goldRes = await request('/api/ai-brain/status?symbol=XAUUSD');
      assert.strictEqual(goldRes.status, 200);
      assert.strictEqual(goldRes.body.maxSafeLots, 0.16);
    });
  });

  describe('Emotion age parsing (timezone-safe)', () => {
    before(() => resetDatabase());

    it('treats legacy datetime(now) format as UTC so the verdict survives the broadcast recompute', async () => {
      // Simulate a journal verdict persisted with the old SQLite datetime('now')
      // format ('YYYY-MM-DD HH:MM:SS', no zone marker). On UTC+X machines
      // new Date() would read that as local time, skewing the emotion age and
      // clobbering the 0.0 verdict back to 1.0 in computeStatus.
      const nowUtc = new Date().toISOString().replace('T', ' ').replace('Z', '');
      db.prepare(
        `UPDATE guardrail_state SET last_emotion='revenge', risk_multiplier=0.0,
         ai_advice='zero-size enforced', last_emotion_at=?, locked_until=NULL WHERE id=1`
      ).run(nowUtc);

      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.status, 200);
      // The emotion must be considered ACTIVE regardless of the host timezone
      assert.strictEqual(res.body.emotionConnection.active, true, 'legacy-format timestamp should be treated as a fresh UTC timestamp');
      assert.strictEqual(res.body.emotionConnection.lastEmotion, 'revenge');
      // The 0.0 verdict must NOT be clobbered back to 1.0 by the status write-back
      assert.strictEqual(res.body.guardrail.riskMultiplier, 0.0, 'zero verdict must survive the broadcast recompute');
    });

    it('handles malformed timestamps gracefully (no NaN, no crash)', async () => {
      db.prepare(
        `UPDATE guardrail_state SET last_emotion='frustrated', risk_multiplier=0.6,
         last_emotion_at='not-a-date', locked_until=NULL WHERE id=1`
      ).run();

      const res = await request('/api/ai-brain/status');
      assert.strictEqual(res.status, 200);
      // A malformed timestamp must not crash nor leak NaN into emotionConnection
      assert.strictEqual(res.body.emotionConnection.active, false);
      assert.ok(Number.isFinite(res.body.emotionConnection.emotionAgeMinutes), 'emotionAgeMinutes must be finite');
    });
  });

  describe('POST /api/ai-brain/analyze-journal (Cloudflare Worker guardrail engine)', () => {
    before(() => resetDatabase());

    it('applies the worker verdict, locks trading, and persists to journal_entries', async () => {
      // Simulate a successful Cloudflare Worker response
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          emotion: 'revenge',
          riskMultiplier: 0.0,
          aiAdvice: 'Revenge detected — step away from the charts.',
          lockTrading: true,
          survivalOdds: 12,
        }),
      });
      try {
        const res = await request('/api/ai-brain/analyze-journal', {
          method: 'POST',
          body: { text: 'I lost it all and I am going to revenge trade to get it back' },
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.emotionKey, 'revenge');
        assert.strictEqual(res.body.riskMultiplier, 0.0);
        assert.strictEqual(res.body.lockTrading, true);
        assert.strictEqual(res.body.autoLocked, true);
        assert.strictEqual(res.body.survivalOdds, 12);
        assert.strictEqual(res.body.source, 'worker');
        assert.ok(res.body.aiAdvice.includes('Revenge'), 'should include the AI advice');

        // Guardrail lock + AI verdict reflected in the status payload
        const status = await request('/api/ai-brain/status');
        assert.strictEqual(status.body.guardrail.locked, true);
        assert.strictEqual(status.body.currentEmotion, 'revenge');
        assert.strictEqual(status.body.survivalOdds, 12);
        assert.ok(status.body.aiAdvice.length > 0);

        // Entry + AI analysis persisted into journal_entries
        const row = db.prepare('SELECT * FROM journal_entries ORDER BY id DESC LIMIT 1').get();
        assert.strictEqual(row.emotion_tag, 'revenge');
        assert.strictEqual(row.risk_multiplier, 0.0);
        assert.strictEqual(row.lock_trading, 1);
        assert.ok(row.ai_advice.includes('Revenge'));
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('gracefully falls back to local analysis when the worker errors', async () => {
      global.fetch = () => Promise.reject(new Error('Worker down'));
      try {
        const res = await request('/api/ai-brain/analyze-journal', {
          method: 'POST',
          body: { text: 'I am calm and followed the plan' },
        });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.emotionKey, 'calm');
        assert.strictEqual(res.body.source, 'local');
        assert.strictEqual(res.body.riskMultiplier, 1.0);
        assert.strictEqual(res.body.lockTrading, false);
        assert.strictEqual(res.body.autoLocked, false);
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // GET /api/ai-brain/whatif-discipline
  // ──────────────────────────────────────────────────────────────────
  describe('GET /api/ai-brain/whatif-discipline', () => {
    before(() => resetDatabase());

    it('returns hasData: false when no trades exist', async () => {
      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.hasData, false);
      assert.ok(res.body.message, 'should have a message');
    });

    it('returns full shape with hasData: true when trades exist', async () => {
      const acct = await createAccount('WD Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);
      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t.id, 1.1100, `${today}T10:30:00`, 500);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.hasData, true);
      // real
      assert.ok(res.body.real, 'should have real');
      assert.ok(Array.isArray(res.body.real.points));
      assert.strictEqual(typeof res.body.real.currentEquity, 'number');
      assert.strictEqual(typeof res.body.real.maxDrawdown, 'number');
      assert.strictEqual(typeof res.body.real.maxDrawdownPercent, 'number');
      assert.strictEqual(typeof res.body.real.tradeCount, 'number');
      // disciplined
      assert.ok(res.body.disciplined, 'should have disciplined');
      assert.ok(Array.isArray(res.body.disciplined.points));
      assert.strictEqual(typeof res.body.disciplined.currentEquity, 'number');
      // metrics
      assert.ok(res.body.metrics, 'should have metrics');
      assert.strictEqual(typeof res.body.metrics.emotionCost, 'number');
      assert.strictEqual(typeof res.body.metrics.emotionCostPercent, 'number');
      assert.strictEqual(typeof res.body.metrics.emotionTradesCount, 'number');
      assert.strictEqual(typeof res.body.metrics.drawdownSaved, 'number');
      assert.strictEqual(typeof res.body.metrics.drawdownSavedPercent, 'number');
      assert.strictEqual(typeof res.body.metrics.realWinRate, 'number');
      assert.strictEqual(typeof res.body.metrics.disciplinedWinRate, 'number');
      assert.strictEqual(typeof res.body.metrics.winRateImprovement, 'number');
      assert.strictEqual(typeof res.body.metrics.propPassBoost, 'number');
      assert.strictEqual(typeof res.body.metrics.totalTrades, 'number');
    });

    it('excludes revenge-tagged trades from disciplined curve', async () => {
      resetDatabase();
      const acct = await createAccount('Revenge Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // Normal trade: +200
      const t1 = await createTrade(acct.id, {
        entry_date: `${today}T10:00:00`,
        emotions: 'focused',
      });
      await closeTrade(t1.id, 1.1100, `${today}T10:30:00`, 200);

      // Revenge trade: -500 — should be excluded from disciplined
      const t2 = await createTrade(acct.id, {
        entry_date: `${today}T11:00:00`,
        emotions: 'revenge',
      });
      await closeTrade(t2.id, 1.0900, `${today}T11:30:00`, -500);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);

      // Real curve: 200 + (-500) = -300
      assert.strictEqual(res.body.real.currentEquity, -300);
      // Disciplined: only the focused trade (+200), revenge excluded
      assert.strictEqual(res.body.disciplined.currentEquity, 200);
      // Emotion cost: real - disciplined = -300 - 200 = -500
      assert.strictEqual(res.body.metrics.emotionCost, -500);
      assert.strictEqual(res.body.metrics.emotionTradesCount, 1);
    });

    it('scales greedy/fomo trades by 0.6 in disciplined curve', async () => {
      resetDatabase();
      const acct = await createAccount('Greed Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // Greedy trade: -300 → scaled to -180 in disciplined
      const t = await createTrade(acct.id, {
        entry_date: `${today}T10:00:00`,
        emotions: 'greedy',
      });
      await closeTrade(t.id, 1.0900, `${today}T10:30:00`, -300);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);

      assert.strictEqual(res.body.real.currentEquity, -300);
      // disciplined: -300 * 0.6 = -180
      assert.strictEqual(res.body.disciplined.currentEquity, -180);
      assert.strictEqual(res.body.metrics.emotionTradesCount, 1);
    });

    it('correlates journal lock_trading to exclude trades', async () => {
      resetDatabase();
      const acct = await createAccount('Lock Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t.id, 1.0900, `${today}T10:30:00`, -400);

      // Insert a journal entry directly that locks this trade
      db.prepare(
        `INSERT INTO journal_entries (trade_id, audio_transcript, emotion_tag, lock_trading, risk_multiplier)
         VALUES (?, ?, ?, 1, 0.0)`
      ).run(t.id, 'locked trade', 'revenge');

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);

      assert.strictEqual(res.body.real.currentEquity, -400);
      // Trade excluded → disciplined stays at 0
      assert.strictEqual(res.body.disciplined.currentEquity, 0);
      assert.strictEqual(res.body.metrics.emotionTradesCount, 1);
      // Disciplined trade count should be 0 (trade excluded)
      assert.strictEqual(res.body.disciplined.tradeCount, 0);
    });

    it('correlates journal risk_multiplier to scale trades', async () => {
      resetDatabase();
      const acct = await createAccount('Scale Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t.id, 1.1100, `${today}T10:30:00`, 500);

      // Journal entry with 0.5 risk multiplier
      db.prepare(
        `INSERT INTO journal_entries (trade_id, audio_transcript, emotion_tag, risk_multiplier)
         VALUES (?, ?, ?, 0.5)`
      ).run(t.id, 'scaled trade', 'frustrated');

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);

      assert.strictEqual(res.body.real.currentEquity, 500);
      assert.strictEqual(res.body.disciplined.currentEquity, 250); // 500 * 0.5
      assert.strictEqual(res.body.metrics.emotionTradesCount, 1);
      // Trade still counted in disciplined (scaled, not excluded)
      assert.strictEqual(res.body.disciplined.tradeCount, 1);
    });

    it('computes correct win rates for both curves', async () => {
      resetDatabase();
      const acct = await createAccount('WR Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // Win: +300
      const t1 = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t1.id, 1.1100, `${today}T10:30:00`, 300);

      // Loss (fomo): -200 → scaled to -120 in disciplined
      const t2 = await createTrade(acct.id, {
        entry_date: `${today}T11:00:00`,
        emotions: 'fomo',
      });
      await closeTrade(t2.id, 1.0900, `${today}T11:30:00`, -200);

      // Win: +100
      const t3 = await createTrade(acct.id, { entry_date: `${today}T12:00:00` });
      await closeTrade(t3.id, 1.1050, `${today}T12:30:00`, 100);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);

      // Real: 3 trades, 2 wins (300 and 100) → 66.7%
      assert.strictEqual(res.body.metrics.realWinRate, 66.7);
      // Disciplined: 3 trades, fomo scaled to -120 (still a loss), 2 wins → 66.7%
      assert.strictEqual(res.body.metrics.disciplinedWinRate, 66.7);
    });

    it('tracks drawdown correctly for both curves', async () => {
      resetDatabase();
      const acct = await createAccount('DD Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      // +500 → peak at 500
      const t1 = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t1.id, 1.1100, `${today}T10:30:00`, 500);

      // -400 → equity = 100, drawdown = 400 from peak
      const t2 = await createTrade(acct.id, {
        entry_date: `${today}T11:00:00`,
        emotions: 'revenge',
      });
      await closeTrade(t2.id, 1.0900, `${today}T11:30:00`, -400);

      // +300 → equity = 0 (real), 800 (disciplined)
      const t3 = await createTrade(acct.id, { entry_date: `${today}T12:00:00` });
      await closeTrade(t3.id, 1.1050, `${today}T12:30:00`, 300);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);

      // Real: 500, 100, 400 → peak 500, min 100, drawdown = 400
      assert.strictEqual(res.body.real.currentEquity, 400);
      assert.strictEqual(res.body.real.maxDrawdown, 400);
      // Disciplined: 500, 500 (revenge excluded), 800 → peak 800, drawdown = 300
      assert.strictEqual(res.body.disciplined.currentEquity, 800);
      assert.ok(res.body.disciplined.maxDrawdown < res.body.real.maxDrawdown,
        'disciplined drawdown should be lower than real');
      assert.ok(res.body.metrics.drawdownSaved > 0, 'should save drawdown');
      assert.ok(res.body.metrics.drawdownSavedPercent > 0);
    });

    it('returns zero emotion cost for clean trades (no emotions, no journal)', async () => {
      resetDatabase();
      const acct = await createAccount('Clean Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t1 = await createTrade(acct.id, { entry_date: `${today}T10:00:00`, emotions: '' });
      await closeTrade(t1.id, 1.1100, `${today}T10:30:00`, 300);

      const t2 = await createTrade(acct.id, { entry_date: `${today}T11:00:00`, emotions: '' });
      await closeTrade(t2.id, 1.1050, `${today}T11:30:00`, -100);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.metrics.emotionCost, 0);
      assert.strictEqual(res.body.metrics.emotionCostPercent, 0);
      assert.strictEqual(res.body.metrics.emotionTradesCount, 0);
      assert.strictEqual(res.body.metrics.winRateImprovement, 0);
      assert.strictEqual(res.body.real.currentEquity, res.body.disciplined.currentEquity);
    });

    it('real and disciplined points arrays have equal length', async () => {
      resetDatabase();
      const acct = await createAccount('Len Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      for (let i = 0; i < 5; i++) {
        const t = await createTrade(acct.id, {
          entry_date: `${today}T${10 + i}:00:00`,
          emotions: i % 2 === 0 ? 'revenge' : 'focused',
        });
        await closeTrade(t.id, 1.1000, `${today}T${10 + i}:30:00`, i % 2 === 0 ? -200 : 300);
      }

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.real.points.length, res.body.disciplined.points.length,
        'both curves must have the same number of data points');
      assert.strictEqual(res.body.real.points.length, 5);
    });

    it('filters by account_type query parameter', async () => {
      resetDatabase();
      const liveAcct = await createAccount('Live Filter', 'live', 10000);
      const demoAcct = await createAccount('Demo Filter', 'demo', 5000);
      const today = new Date().toISOString().slice(0, 10);

      const tl = await createTrade(liveAcct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(tl.id, 1.1100, `${today}T10:30:00`, 500);

      const td = await createTrade(demoAcct.id, { entry_date: `${today}T11:00:00` });
      await closeTrade(td.id, 1.0900, `${today}T11:30:00`, -200);

      // Without filter — both accounts
      const allRes = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(allRes.body.real.tradeCount, 2);

      // Live only
      const liveRes = await request('/api/ai-brain/whatif-discipline?account_type=live');
      assert.strictEqual(liveRes.body.real.tradeCount, 1);
      assert.strictEqual(liveRes.body.real.currentEquity, 500);

      // Demo only
      const demoRes = await request('/api/ai-brain/whatif-discipline?account_type=demo');
      assert.strictEqual(demoRes.body.real.tradeCount, 1);
      assert.strictEqual(demoRes.body.real.currentEquity, -200);
    });

    it('computes propPassBoost when a prop-firm account exists', async () => {
      resetDatabase();
      const acct = await createAccount('Prop Acct', 'prop-firm', 100000);
      await request(`/api/accounts/${acct.id}`, {
        method: 'PUT',
        body: { daily_loss_limit: 2500 },
      });
      const today = new Date().toISOString().slice(0, 10);

      // +1000 → drawdown 0
      const t1 = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t1.id, 1.1100, `${today}T10:30:00`, 1000);

      // revenge: -800 excluded from disciplined → real drawdown = 800
      const t2 = await createTrade(acct.id, {
        entry_date: `${today}T11:00:00`,
        emotions: 'revenge',
      });
      await closeTrade(t2.id, 1.0900, `${today}T11:30:00`, -800);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.metrics.propPassBoost > 0,
        'propPassBoost should be positive when disciplined drawdown is lower');
    });

    it('propPassBoost is 0 when no prop-firm account exists', async () => {
      resetDatabase();
      const acct = await createAccount('NoProp Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t = await createTrade(acct.id, { entry_date: `${today}T10:00:00` });
      await closeTrade(t.id, 1.1100, `${today}T10:30:00`, 500);

      const res = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.metrics.propPassBoost, 0);
    });

    it('filters by symbol and asset_class with per-point asset info', async () => {
      resetDatabase();
      const acct = await createAccount('Sym Acct', 'live', 10000);
      const today = new Date().toISOString().slice(0, 10);

      const t1 = await createTrade(acct.id, { entry_date: `${today}T10:00:00`, symbol: 'EURUSD' });
      await closeTrade(t1.id, 1.1100, `${today}T10:30:00`, 500);

      const t2 = await createTrade(acct.id, { entry_date: `${today}T11:00:00`, symbol: 'BTCUSD' });
      await closeTrade(t2.id, 60000, `${today}T11:30:00`, -200);

      const all = await request('/api/ai-brain/whatif-discipline');
      assert.strictEqual(all.body.real.tradeCount, 2);
      assert.strictEqual(all.body.filters.symbol, null);

      const fx = await request('/api/ai-brain/whatif-discipline?symbol=EURUSD');
      assert.strictEqual(fx.body.real.tradeCount, 1);
      assert.strictEqual(fx.body.real.currentEquity, 500);
      assert.strictEqual(fx.body.real.points[0].assetClass, 'forex');
      assert.strictEqual(fx.body.real.points[0].pipValue, 10);

      const crypto = await request('/api/ai-brain/whatif-discipline?asset_class=crypto');
      assert.strictEqual(crypto.body.real.tradeCount, 1);
      assert.strictEqual(crypto.body.real.currentEquity, -200);
      assert.strictEqual(crypto.body.real.points[0].assetClass, 'crypto');
      assert.strictEqual(crypto.body.filters.asset_class, 'crypto');

      const none = await request('/api/ai-brain/whatif-discipline?symbol=US30');
      assert.strictEqual(none.body.hasData, false);
      assert.ok(none.body.message.includes('match'));
    });
  });
});

describe('AI Brain instrument classifier', () => {
  it('classifies symbols into the same asset classes as the client calculator', () => {
    const { getInstrumentForSymbol } = require('../routes/ai-brain');
    // forex (also the default for unknown/empty symbols)
    assert.strictEqual(getInstrumentForSymbol('EURUSD').key, 'forex');
    assert.strictEqual(getInstrumentForSymbol('GBPJPY').key, 'forex');
    assert.strictEqual(getInstrumentForSymbol('').key, 'forex');
    assert.strictEqual(getInstrumentForSymbol(null).key, 'forex');
    // gold / silver
    assert.strictEqual(getInstrumentForSymbol('XAUUSD').key, 'gold');
    assert.strictEqual(getInstrumentForSymbol('GOLD').key, 'gold');
    assert.strictEqual(getInstrumentForSymbol('XAGUSD').key, 'silver');
    assert.strictEqual(getInstrumentForSymbol('XAGUSD').pipValue, 50);
    // indices
    assert.strictEqual(getInstrumentForSymbol('US30').key, 'indices');
    assert.strictEqual(getInstrumentForSymbol('NAS100').key, 'indices');
    assert.strictEqual(getInstrumentForSymbol('SPX500').key, 'indices');
    assert.strictEqual(getInstrumentForSymbol('GER40').key, 'indices');
    // crypto
    assert.strictEqual(getInstrumentForSymbol('BTCUSD').key, 'crypto');
    assert.strictEqual(getInstrumentForSymbol('ETH-USDT').key, 'crypto');
    assert.strictEqual(getInstrumentForSymbol('SOL').key, 'crypto');
  });
});
