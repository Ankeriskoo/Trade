const db = require('../db/database');

// Deterministic PRNG so the demo dataset is stable across runs.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Date helpers (UTC) ──────────────────────────────────────────────────
function dateDaysAgo(days, hour = 10, minute = 0) {
  const d = new Date(Date.UTC(2026, 7, 1)); // anchored base for stable demo data
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour, minute, 0, 0);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
}

// Last 14 weekdays (Mon–Fri) as day-offsets from the anchor date.
function tradingDays(count = 14) {
  const days = [];
  let offset = 0;
  while (days.length < count) {
    const d = new Date(Date.UTC(2026, 7, 1));
    d.setUTCDate(d.getUTCDate() - offset);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) days.push(offset);
    offset += 1;
  }
  return days;
}

// Realistic trade templates: [symbol, type, entry, exit, qty, strategy, emotion]
// P&L = (exit − entry) × qty for buys, (entry − exit) × qty for sells.
const TRADE_TEMPLATES = [
  // Disciplined winners
  ['EURUSD', 'buy', 1.0842, 1.0878, 100000, 'Breakout', 'disciplined'],
  ['XAUUSD', 'buy', 2385.4, 2412.8, 10, 'Trend Following', 'disciplined'],
  ['NAS100', 'buy', 19480, 19610, 1, 'Breakout', 'calm'],
  ['GBPUSD', 'sell', 1.2760, 1.2725, 100000, 'Trend Following', 'disciplined'],
  ['US30', 'buy', 38920, 39140, 1, 'Mean Reversion', 'calm'],
  ['EURUSD', 'sell', 1.0880, 1.0844, 100000, 'Breakout', 'disciplined'],
  ['XAUUSD', 'sell', 2405.0, 2380.5, 10, 'Trend Following', 'disciplined'],
  ['NAS100', 'buy', 19520, 19680, 1, 'Breakout', 'calm'],
  ['GBPUSD', 'buy', 1.2710, 1.2745, 100000, 'Mean Reversion', 'disciplined'],
  ['US30', 'sell', 39080, 38890, 1, 'Trend Following', 'disciplined'],
  // Small disciplined losses (managed stops)
  ['EURUSD', 'buy', 1.0850, 1.0832, 100000, 'Breakout', 'disciplined'],
  ['XAUUSD', 'buy', 2400.0, 2391.0, 10, 'Breakout', 'calm'],
  // FOMO trades — impulsive, mostly losers
  ['NAS100', 'buy', 19600, 19510, 1, 'Scalping', 'fomo'],
  ['GBPUSD', 'buy', 1.2755, 1.2730, 100000, 'Scalping', 'fomo'],
  ['XAUUSD', 'buy', 2410.0, 2415.5, 10, 'Scalping', 'fomo'],
  // Greed — oversized, mixed result
  ['US30', 'buy', 39100, 38940, 2, 'Scalping', 'greed'],
  ['EURUSD', 'sell', 1.0865, 1.0838, 150000, 'Scalping', 'greed'],
  // Revenge trades — chased losses, losers
  ['XAUUSD', 'buy', 2408.0, 2390.0, 15, 'Scalping', 'revenge'],
  ['NAS100', 'buy', 19540, 19390, 2, 'Scalping', 'revenge'],
  // Neutral day trader
  ['GBPUSD', 'sell', 1.2780, 1.2748, 100000, 'Trend Following', 'neutral'],
];

const JOURNAL_TEMPLATES = [
  {
    text: 'Followed my plan today — waited for the A+ setup at the London open and took partial profits into resistance. Patience paid off.',
    emotion: 'calm', multiplier: 1.0, odds: 68, lock: 0,
    advice: 'Excellent discipline. Full size authorized — keep following the plan.',
    daysAgo: 13, hour: 12,
  },
  {
    text: 'Missed the move and chased the entry late. Immediately knew it was wrong. Need to stop entering after the first candle closes.',
    emotion: 'frustrated', multiplier: 0.5, odds: 45, lock: 0,
    advice: 'Frustration detected — position size reduced to 50%. Step back and wait for the next clean setup.',
    daysAgo: 10, hour: 15,
  },
  {
    text: 'Quiet session, no setup matched my criteria. Journaled the levels for tomorrow. Happy to sit on my hands.',
    emotion: 'neutral', multiplier: 1.0, odds: 55, lock: 0,
    advice: 'Neutral emotional state detected. No trade is a trade — keep the discipline.',
    daysAgo: 6, hour: 18,
  },
  {
    text: 'FOMO hit hard when price ran without me. Bought the top out of fear of missing out and got stopped out. Classic mistake.',
    emotion: 'greedy', multiplier: 0.6, odds: 38, lock: 0,
    advice: 'Greed signals detected — position size reduced to 60%. Only trade the plan, never the missing-out feeling.',
    daysAgo: 3, hour: 14,
  },
  {
    text: 'Lost money this morning and tried to revenge trade it back. I know better. Lock me out until I am calm.',
    emotion: 'revenge', multiplier: 0.0, odds: 22, lock: 1,
    advice: 'Revenge trading detected — zero-size enforced and trading locked for 30 minutes.',
    daysAgo: 1, hour: 16,
  },
];

/**
 * generateDemoData()
 * Replaces ALL local data with a realistic demo dataset so users can explore
 * every feature: a $50k prop-firm account, 20 trades across 14 days, 5 journal
 * entries with varied emotions, strategies, and a populated calendar/equity curve.
 *
 * Everything is clearly labeled "Demo" so users never mistake it for real data.
 * Returns a summary object for the API response.
 */
function generateDemoData() {
  const run = db.transaction(() => {
    // ── Wipe existing data (reset) ────────────────────────────────────
    db.prepare('DELETE FROM journal_entries').run();
    db.prepare('DELETE FROM trades').run();
    db.prepare('DELETE FROM accounts').run();
    db.prepare('DELETE FROM strategies').run();
    db.prepare('DELETE FROM chat_messages').run();

    // ── Accounts ──────────────────────────────────────────────────────
    const insertAccount = db.prepare(
      `INSERT INTO accounts (name, account_type, description, starting_balance, daily_loss_limit) VALUES (?, ?, ?, ?, ?)`
    );
    const propId = insertAccount.run('Demo Prop-Firm Challenge', 'prop-firm', 'Demo account — 50k challenge with 5% daily loss limit', 50000, 2500).lastInsertRowid;
    insertAccount.run('Demo Live Account', 'live', 'Demo live trading account', 10000, 0);
    insertAccount.run('Demo Practice', 'demo', 'Demo practice account for strategy testing', 5000, 0);

    // ── Strategies ────────────────────────────────────────────────────
    const insertStrategy = db.prepare('INSERT OR IGNORE INTO strategies (name) VALUES (?)');
    for (const name of ['Breakout', 'Trend Following', 'Mean Reversion', 'Scalping']) {
      insertStrategy.run(name);
    }

    // ── 20 demo trades across 14 trading days ─────────────────────────
    const days = tradingDays(14);
    const insertTrade = db.prepare(
      `INSERT INTO trades (account_id, symbol, type, entry_price, exit_price, quantity, entry_date, exit_date, profit_loss, strategy, notes, emotions, off_plan_reasons, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'closed')`
    );
    const rng = mulberry32(20260801);
    const tradeIds = [];
    const offPlanReasons = ['["AI_OVERRIDE: entered despite guardrail warning"]', '["Checklist not completed before entry"]'];

    TRADE_TEMPLATES.forEach((tpl, i) => {
      const [symbol, type, entry, exit, qty, strategy, emotion] = tpl;
      const dayIdx = Math.min(i, days.length - 1);
      const entryHour = 8 + Math.floor(rng() * 9);
      const durationMin = 30 + Math.floor(rng() * 240);
      const entryDate = dateDaysAgo(days[dayIdx], entryHour, Math.floor(rng() * 50));
      const exitDate = dateDaysAgo(days[dayIdx], entryHour + Math.floor(durationMin / 60), (entryHour * 60 + Math.floor(rng() * 50) + durationMin) % 60);
      const pl = type === 'buy' ? (exit - entry) * qty : (entry - exit) * qty;
      const isOffPlan = emotion === 'fomo' || emotion === 'revenge';
      const result = insertTrade.run(
        propId, symbol, type, entry, exit, qty,
        entryDate, exitDate,
        Math.round(pl * 100) / 100,
        strategy,
        'Demo trade — sample data',
        emotion,
        isOffPlan ? offPlanReasons[i % offPlanReasons.length] : '[]'
      );
      tradeIds.push(result.lastInsertRowid);
    });

    // ── 5 demo journal entries with varied emotions ───────────────────
    const insertJournal = db.prepare(
      `INSERT INTO journal_entries (trade_id, audio_transcript, emotion_tag, ai_sentiment, tags, quick_notes, risk_multiplier, ai_advice, lock_trading, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    JOURNAL_TEMPLATES.forEach((j, i) => {
      const tradeId = tradeIds[i * 4] || null;
      insertJournal.run(
        tradeId,
        j.text,
        j.emotion,
        JSON.stringify({ primary: j.emotion, confidence: 90 - i * 5, source: 'demo' }),
        JSON.stringify([]),
        j.text.substring(0, 120),
        j.multiplier,
        j.advice,
        j.lock,
        dateDaysAgo(j.daysAgo, j.hour, 0)
      );
    });

    // ── Guardrail state reflects the latest demo journal entry ────────
    const last = JOURNAL_TEMPLATES[JOURNAL_TEMPLATES.length - 1];
    const lockedUntil = last.lock ? dateDaysAgo(0, new Date().getUTCHours() + 1, 0) : null;
    db.prepare(
      `UPDATE guardrail_state SET current_mindset=?, risk_multiplier=?, last_emotion=?, last_emotion_at=?,
       ai_advice=?, survival_odds=?, locked_until=?, consecutive_losses=2 WHERE id=1`
    ).run(last.emotion, last.multiplier, last.emotion, dateDaysAgo(last.daysAgo, last.hour, 5), last.advice, last.odds, lockedUntil);

    // ── Demo profile ──────────────────────────────────────────────────
    db.prepare('INSERT OR REPLACE INTO user_profile (id, display_name, email) VALUES (1, ?, ?)')
      .run('Demo Trader', 'demo@trading.app');

    // ── Demo trading plan so the adherence card has data ──────────────
    db.prepare(
      `INSERT OR REPLACE INTO trading_plans (id, max_risk_per_trade, max_daily_drawdown, max_daily_trades, trading_hours, checklist, notes, updated_at)
       VALUES (1, 1, 500, 5, '{"start":"08:00","end":"17:00","enabledDays":[1,2,3,4,5]}', '["Checked news calendar","Marked key levels","Set stop loss before entry"]', 'Demo plan — replace with your own rules.', datetime('now'))`
    ).run();

    return { accounts: 3, trades: TRADE_TEMPLATES.length, journalEntries: JOURNAL_TEMPLATES.length, strategies: 4 };
  });

  return run();
}

// Backwards-compatible seed() — used by `node server/scripts/seed-demo.js`
function seed() {
  console.log('Seeding demo data...');
  const summary = generateDemoData();
  console.log('Demo data seeded successfully.');
  console.log(`Accounts: ${summary.accounts}, Trades: ${summary.trades}, Journal entries: ${summary.journalEntries}`);
  return summary;
}

if (require.main === module) {
  seed();
  process.exit(0);
}

module.exports = seed;
module.exports.generateDemoData = generateDemoData;
