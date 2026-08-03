const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');

// Use in-memory SQLite + random free port
process.env.DB_PATH = ':memory:';
process.env.PORT = '0';

const { server } = require('../index');
const db = require('../db/database');

function resetDatabase() {
  db.prepare('DELETE FROM trades').run();
  db.prepare('DELETE FROM accounts').run();
  db.prepare('DELETE FROM strategies').run();
  db.prepare('DELETE FROM user_profile').run();
  db.prepare('DELETE FROM journal_entries').run();
  db.prepare('DELETE FROM ai_analysis_cache').run();
  db.prepare('DELETE FROM trading_plans').run();
  // Reset guardrail state instead of deleting the row
  db.prepare("UPDATE guardrail_state SET current_mindset='neutral', risk_multiplier=1.0, consecutive_losses=0, locked_until=NULL, last_emotion='', last_emotion_at=NULL WHERE id=1").run();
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
      // Re-seed plan
      db.prepare('INSERT INTO trading_plans (id) VALUES (1)').run();
      const res = await request('/api/ai-brain/playbook-insights');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.leakage.length, 0);
      assert.strictEqual(res.body.topSetups.length, 0);
    });
  });

  describe('GET /api/ai-brain/discipline-score', () => {
    before(() => {
      resetDatabase();
      db.prepare('INSERT INTO trading_plans (id) VALUES (1)').run();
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
});
