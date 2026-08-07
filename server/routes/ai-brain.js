const express = require('express');
const router = express.Router();
const db = require('../db/database');
const { callWorker, analyzeJournal, localFallbackAnalysis } = require('../aiService');

// Lazy-load wsBroadcast to avoid circular dependency at module load time
let getWsBroadcast = () => null;
function broadcast() {
  const wb = getWsBroadcast();
  if (wb) wb.broadcastImmediate();
}
// Called from server/index.js after wsBroadcast is initialized
function setWsBroadcast(wsb) { getWsBroadcast = () => wsb; }

// ── AI Analysis Engine (rule-based simulation) ──────────────────────────
// Analyzes trade history, emotions, and plan adherence to produce
// risk scores, mindset assessments, and actionable recommendations.
// No external API calls — pure heuristics run locally.

const MINDSET_LABELS = {
  focused: { emoji: '🟢', label: 'Focused', color: 'emerald' },
  neutral: { emoji: '🟡', label: 'Neutral', color: 'amber' },
  frustrated: { emoji: '🟠', label: 'Frustrated', color: 'orange' },
  revenge: { emoji: '🔴', label: 'Revenge Mode', color: 'red' },
  greedy: { emoji: '🟣', label: 'Greedy', color: 'purple' },
  fearful: { emoji: '🔵', label: 'Fearful', color: 'blue' },
  calm: { emoji: '🟢', label: 'Calm', color: 'emerald' },
};

// ── Instrument / Asset-Class contract specs ──────────────────────────
// Mirrors client/src/components/PositionSizeCalculator.jsx so the server's
// position sizing (Prop Coach, maxSafeLots) uses the SAME per-lot values:
//   - Forex (EUR/USD):  1 standard lot = $10 per pip
//   - Gold (XAUUSD):    1 standard lot = $100 per $1.00 move (SL stored in $;
//     100 oz contract size)
//   - Silver (XAGUSD):  1 standard lot = $50 per $1.00 move (server-only;
//     NOT in the client selector — modeled separately so it never inherits
//     gold's per-lot value)
//   - Indices (US30/NAS100): 1 standard lot = $1 per point (SL in points)
//   - Crypto (BTCUSD):  1 standard lot = $1 per point/$ (SL in points)
const INSTRUMENT_SPECS = {
  forex:   { key: 'forex',   pipValue: 10, unitLabel: 'pips' },
  gold:    { key: 'gold',    pipValue: 100, unitLabel: '$ move' },
  silver:  { key: 'silver',  pipValue: 50, unitLabel: '$ move' },
  indices: { key: 'indices', pipValue: 1,  unitLabel: 'points' },
  crypto:  { key: 'crypto',  pipValue: 1,  unitLabel: 'points' },
};

const CRYPTO_TICKERS = new Set([
  'BTC', 'ETH', 'XRP', 'SOL', 'DOGE', 'LTC', 'BCH', 'ADA', 'LINK', 'DOT',
  'AVAX', 'MATIC', 'TRX', 'SHIB', 'PEPE', 'BNB', 'XLM', 'UNI', 'ATOM', 'NEAR',
  'FIL', 'ALGO', 'SUI', 'ARB', 'OP', 'APT', 'INJ', 'TIA', 'SEI', 'WLD',
  'TON', 'AAVE', 'MKR', 'LDO', 'DYDX', 'GMX', 'STX', 'IMX', 'BLUR', 'JUP',
  'ONDO', 'RNDR', 'FET', 'AGIX', 'GRT', 'SAND', 'MANA', 'AXS', 'GALA', 'ENJ',
  'CHZ', 'FLOW', 'MINA', 'QNT', 'ZEC', 'DASH', 'ETC', 'BSV', 'XMR', 'RVN',
  'ZIL', 'ONE', 'KSM', 'ICP', 'NEO', 'WAVES', 'ONT', 'XTZ', 'EOS', 'IOTA',
  'CRO', 'OKB', 'HT', 'GT', 'LUNC', 'USTC', 'LUNA', 'KAVA', 'COMP', 'SUSHI',
  'ZRX', 'YFI', 'SNX', 'RUNE', 'FTM', 'ANKR',
]);
const FOREX_CCYS = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD',
  'SEK', 'NOK', 'DKK', 'ZAR', 'MXN', 'SGD', 'HKD', 'TRY', 'PLN', 'HUF', 'CZK', 'RON', 'CNH', 'TWD', 'THB', 'KRW',
]);
const INDICES = new Set([
  'US30', 'DJ30', 'DJIA', 'NAS100', 'US100', 'NDX', 'SPX500', 'SP500', 'SPX',
  'GER40', 'DAX', 'UK100', 'FTSE', 'JPN225', 'NIKKEI', 'HK50', 'CAC40',
  'EU50', 'ESTX50', 'AUS200', 'ES', 'NQ', 'YM', 'VIX',
]);

// Classify a trade symbol into an instrument class. Unknown symbols default
// to forex ($10/pip) — the same default the client calculator uses.
function getInstrumentForSymbol(symbol) {
  const raw = String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!raw) return INSTRUMENT_SPECS.forex;
  if (/^XAU|^GOLD/.test(raw)) return INSTRUMENT_SPECS.gold;
  if (/^XAG/.test(raw)) return INSTRUMENT_SPECS.silver;
  // Strip common crypto suffixes: BTCUSD / BTCUSDT / BTC-PERP → BTC
  const base = raw.replace(/(USDT|PERP|USD)$/, '');
  if (CRYPTO_TICKERS.has(base) || CRYPTO_TICKERS.has(raw)) return INSTRUMENT_SPECS.crypto;
  if (INDICES.has(raw) || INDICES.has(base)) return INSTRUMENT_SPECS.indices;
  // Classic 6-letter currency pair (e.g. EURUSD, GBPJPY)
  if (raw.length === 6 && FOREX_CCYS.has(raw.slice(0, 3)) && FOREX_CCYS.has(raw.slice(3))) {
    return INSTRUMENT_SPECS.forex;
  }
  return INSTRUMENT_SPECS.forex;
}

// Convert a price-unit stop distance into the asset class's native stop unit.
// Forex stops are stored as prices (1.1000 − 1.0950 = 0.0050 → 50 pips;
// JPY quotes use ×100). Gold/indices/crypto stops are already in their unit.
function stopDistanceToUnits(assetClass, distance, symbol) {
  if (assetClass === 'forex') {
    return /JPY/.test(String(symbol || '').toUpperCase()) ? distance * 100 : distance * 10000;
  }
  return distance; // gold ($ move), indices (points), crypto (points/$)
}

// Average per-lot USD risk across an account's closed stops, optionally scoped
// to one symbol or asset class. Falls back to a 30-unit default when there is
// no stop data. Mirrors the client formula: lots = riskAmount / (sl × pipValue).
function computeAvgPerLotRisk(accountId, options = {}) {
  const requestedClass = options.assetClass
    || (options.symbol ? getInstrumentForSymbol(options.symbol).key : null);

  const allTrades = db.prepare(
    "SELECT symbol, entry_price, stop_loss, type FROM trades WHERE account_id = ? AND status = 'closed' AND stop_loss IS NOT NULL"
  ).all(accountId);

  let stopTrades = allTrades;
  if (requestedClass) {
    stopTrades = allTrades.filter(t => getInstrumentForSymbol(t.symbol).key === requestedClass);
  }

  // Default: 30 units @ the class's per-lot value (forex = 30 pips × $10)
  const fallbackSpec = INSTRUMENT_SPECS[requestedClass] || INSTRUMENT_SPECS.forex;
  let avgPerLotRiskUSD = 30 * fallbackSpec.pipValue;
  let avgStopUnits = 30;
  let dominantClass = requestedClass || 'forex';

  if (stopTrades.length > 0) {
    const risks = stopTrades
      .map(t => {
        const entry = t.entry_price || 0;
        const sl = t.stop_loss || 0;
        if (!entry || !sl) return null;
        const cls = getInstrumentForSymbol(t.symbol);
        const distance = Math.abs(t.type === 'buy' ? entry - sl : sl - entry);
        const units = stopDistanceToUnits(cls.key, distance, t.symbol);
        return { riskUSD: units * cls.pipValue, units, cls: cls.key };
      })
      .filter(Boolean);

    if (risks.length > 0) {
      avgPerLotRiskUSD = risks.reduce((s, r) => s + r.riskUSD, 0) / risks.length;
      avgStopUnits = risks.reduce((s, r) => s + r.units, 0) / risks.length;
      const counts = {};
      for (const r of risks) counts[r.cls] = (counts[r.cls] || 0) + 1;
      dominantClass = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'forex';
    }
  }

  return { avgPerLotRiskUSD, avgStopUnits, dominantClass };
}

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function analyzeTradePatterns(trades) {
  const closed = trades.filter(t => t.status === 'closed' && t.profit_loss != null);
  const today = trades.filter(t => t.entry_date?.startsWith(getTodayDate()));

  // Consecutive loss detection
  const sorted = [...closed].sort((a, b) => (b.exit_date || b.entry_date).localeCompare(a.exit_date || a.entry_date));
  let consecutiveLosses = 0;
  for (const t of sorted) {
    if ((t.profit_loss || 0) < 0) consecutiveLosses++;
    else break;
  }

  // Time-of-day performance
  const hourBuckets = {};
  for (const t of closed) {
    const hour = t.entry_date ? new Date(t.entry_date).getHours() : -1;
    if (hour < 0) continue;
    if (!hourBuckets[hour]) hourBuckets[hour] = { wins: 0, total: 0, pl: 0 };
    hourBuckets[hour].total++;
    if ((t.profit_loss || 0) > 0) hourBuckets[hour].wins++;
    hourBuckets[hour].pl += (t.profit_loss || 0);
  }

  const poorHours = Object.entries(hourBuckets)
    .filter(([, d]) => d.total >= 3 && d.pl < 0)
    .map(([h]) => parseInt(h));

  // Emotion-performance correlation
  const emotionStats = {};
  for (const t of closed) {
    const emotions = (t.emotions || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    for (const em of emotions) {
      if (!emotionStats[em]) emotionStats[em] = { trades: 0, wins: 0, pl: 0 };
      emotionStats[em].trades++;
      if ((t.profit_loss || 0) > 0) emotionStats[em].wins++;
      emotionStats[em].pl += (t.profit_loss || 0);
    }
  }

  const worstEmotions = Object.entries(emotionStats)
    .filter(([, d]) => d.trades >= 2)
    .sort(([, a], [, b]) => a.pl / a.trades - b.pl / b.trades)
    .slice(0, 3)
    .map(([em, d]) => ({ emotion: em, trades: d.trades, avgPL: d.pl / d.trades, winRate: (d.wins / d.trades * 100).toFixed(1) }));

  return { consecutiveLosses, poorHours, worstEmotions, todayTrades: today.length };
}

function inferMindset(recentTrades, guardrailState) {
  const closed = recentTrades.filter(t => t.status === 'closed');
  if (closed.length === 0) return 'neutral';

  // Check for guardrail lock
  if (guardrailState?.locked_until && new Date(guardrailState.locked_until) > new Date()) {
    return 'calm'; // locked out, assume calming down
  }

  const sorted = [...closed].sort((a, b) => (b.exit_date || b.entry_date).localeCompare(a.exit_date || a.entry_date));
  const last3 = sorted.slice(0, 3);
  const last3PL = last3.reduce((s, t) => s + (t.profit_loss || 0), 0);
  const emotions = last3.map(t => (t.emotions || '').toLowerCase());
  const angryWords = ['frustrated', 'angry', 'revenge', 'rage', 'upset', 'tilt', 'mad'];
  const greedyWords = ['greedy', 'fomo', 'chasing', 'overconfident'];
  const fearfulWords = ['fear', 'scared', 'anxious', 'nervous', 'hesitant'];
  const allEmotions = emotions.join(' ');

  // Check for revenge/frustration signals
  if (angryWords.some(w => allEmotions.includes(w))) return 'revenge';
  if (last3PL < -500 && last3.every(t => (t.profit_loss || 0) < 0)) return 'frustrated';

  // Check for greed signals
  if (greedyWords.some(w => allEmotions.includes(w))) return 'greedy';

  // Overtrading check (more than 5 trades today)
  const today = closed.filter(t => t.entry_date?.startsWith(getTodayDate()));
  if (today.length > 5 && today.reduce((s, t) => s + (t.profit_loss || 0), 0) < 0) return 'frustrated';

  // Fear signals
  if (fearfulWords.some(w => allEmotions.includes(w))) return 'fearful';

  // Positive pattern
  if (last3PL > 200) return 'focused';

  return 'neutral';
}

function calculateRiskScore(mindset, patterns, plan) {
  let score = 50; // baseline

  // Mindset penalty/bonus
  const mindsetScores = {
    focused: 10, calm: 15, neutral: 0,
    frustrated: -20, revenge: -35, greedy: -25, fearful: -15,
  };
  score += (mindsetScores[mindset] || 0);

  // Consecutive loss penalty
  if (patterns.consecutiveLosses >= 2) score -= 10;
  if (patterns.consecutiveLosses >= 3) score -= 15;

  // Today trade count check
  const maxTrades = plan?.max_daily_trades || 0;
  if (maxTrades > 0 && patterns.todayTrades >= maxTrades) score -= 20;

  // Drawdown check
  if (plan?.max_daily_drawdown > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const todayLoss = db.prepare(
      `SELECT COALESCE(SUM(MIN(profit_loss, 0)), 0) as loss FROM trades WHERE status='closed' AND entry_date LIKE ?`
    ).get(today + '%');
    if (todayLoss && Math.abs(todayLoss.loss) > plan.max_daily_drawdown * 0.7) score -= 15;
  }

  return Math.max(0, Math.min(100, score));
}

function generateRecommendations(mindset, patterns, plan) {
  const recs = [];

  if (mindset === 'revenge') {
    recs.push({ type: 'critical', text: 'AI detected revenge trading signals. Step away for 15 minutes.', action: 'break' });
  }
  if (mindset === 'frustrated') {
    recs.push({ type: 'warning', text: 'Elevated frustration detected. Consider reducing position size by 50%.', action: 'reduce_size' });
  }
  if (patterns.consecutiveLosses >= 3) {
    recs.push({ type: 'critical', text: `${patterns.consecutiveLosses} consecutive losses. Tilt Shield recommends locking trading for 30 minutes.`, action: 'lock' });
  }
  if (patterns.poorHours.length > 0) {
    const hours = patterns.poorHours.map(h => `${h}:00`).join(', ');
    recs.push({ type: 'info', text: `Historical leak detected: you consistently lose money trading at ${hours}.`, action: 'avoid_hours' });
  }
  if (patterns.worstEmotions.length > 0) {
    const top = patterns.worstEmotions[0];
    recs.push({ type: 'info', text: `Your worst performing emotion is "${top.emotion}" (avg ${top.avgPL.toFixed(2)}, ${top.winRate}% win rate).`, action: 'emotion_awareness' });
  }

  return recs;
}

// ── GET /api/ai-brain/status ──
// Returns current AI state: mindset, risk score, recommendations, guardrail

// Parse a DB timestamp defensively. SQLite datetime('now') stores UTC as
// 'YYYY-MM-DD HH:MM:SS' WITHOUT a zone marker — JS Date would read that as
// LOCAL time, skewing age checks by the timezone offset. Normalize it.
function parseDbDate(value) {
  if (!value) return null;
  const iso = typeof value === 'string' && !value.includes('T') && !value.endsWith('Z')
    ? value.replace(' ', 'T') + 'Z'
    : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Reusable AI status computation (also called by WebSocket broadcast)
// Accepts an optional symbol/asset-class scope to mirror the client calculator.
function computeMaxSafeLots(options = {}) {
  try {
    const account = db.prepare("SELECT * FROM accounts WHERE account_type = 'prop-firm' LIMIT 1").get();
    if (!account) return null;
    const guardrail = db.prepare('SELECT * FROM guardrail_state WHERE id = 1').get();
    // NOTE: 0.0 is a valid verdict (zero-size enforcement) — never treat it as falsy
    const riskMultiplier = guardrail?.risk_multiplier != null ? guardrail.risk_multiplier : 1.0;
    const dailyLossLimit = account.daily_loss_limit || 2500;

    const today = getTodayDate();
    const todayLoss = db.prepare(
      "SELECT COALESCE(SUM(MIN(profit_loss, 0)), 0) as loss FROM trades WHERE account_id = ? AND entry_date LIKE ? AND status = 'closed'"
    ).get(account.id, today + '%');
    const remaining = Math.max(0, dailyLossLimit - Math.abs(todayLoss?.loss || 0));

    // Symbol-aware average per-lot risk (mirrors client PositionSizeCalculator)
    const { avgPerLotRiskUSD } = computeAvgPerLotRisk(account.id, options);
    const riskPerTrade = remaining * 0.25; // use max 25% of remaining for next trade
    const maxLots = Math.max(0.01, riskPerTrade / avgPerLotRiskUSD);
    // Truncate (never round) so the size can never exceed the risk budget.
    // NOTE: 0.0 stays 0.0 (zero-size enforcement) — no 0.01 floor applied here.
    return Math.floor(maxLots * riskMultiplier * 100 + 1e-9) / 100;
  } catch { return null; }
}

// Reusable status computation (also called by WebSocket broadcast)
// `symbol` optionally scopes maxSafeLots to one instrument's asset class.
function computeStatus(symbol) {
  const trades = db.prepare('SELECT * FROM trades ORDER BY entry_date DESC LIMIT 100').all();
  const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
  const guardrail = db.prepare('SELECT * FROM guardrail_state WHERE id = 1').get();

  const patterns = analyzeTradePatterns(trades);
  const mindset = inferMindset(trades, guardrail);
  const riskScore = calculateRiskScore(mindset, patterns, plan);
  const recommendations = generateRecommendations(mindset, patterns, plan);

  // NOTE: 0.0 is a valid verdict (zero-size enforcement) — never treat it as falsy
  const journalMultiplier = guardrail?.risk_multiplier != null ? guardrail.risk_multiplier : 1.0;
  const lastEmotion = guardrail?.last_emotion || '';
  const lastEmotionAt = guardrail?.last_emotion_at;
  const parsedLastEmotionAt = parseDbDate(lastEmotionAt);
  const emotionAge = parsedLastEmotionAt ? (Date.now() - parsedLastEmotionAt.getTime()) / 60000 : 999;
  const negativeEmotions = ['revenge', 'frustrated', 'greedy', 'fearful'];
  const emotionActive = negativeEmotions.includes(lastEmotion) && emotionAge < 60;

  let lossMultiplier = 1.0;
  if (patterns.consecutiveLosses >= 2) lossMultiplier = 0.8;
  if (patterns.consecutiveLosses >= 3) lossMultiplier = 0.6;
  if (patterns.consecutiveLosses >= 4) lossMultiplier = 0.4;
  if (patterns.consecutiveLosses >= 5) lossMultiplier = 0.25;

  const effectiveMultiplier = emotionActive
    ? Math.min(journalMultiplier, lossMultiplier)
    : lossMultiplier;

  // Plan violations
  const violations = [];
  if (plan) {
    const today = getTodayDate();
    const todayClosed = trades.filter(t => t.entry_date?.startsWith(today) && t.status === 'closed');
    const todayAll = trades.filter(t => t.entry_date?.startsWith(today));

    if (plan.max_daily_trades > 0 && todayAll.length >= plan.max_daily_trades) {
      violations.push({
        type: 'max_trades',
        severity: todayAll.length > plan.max_daily_trades ? 'critical' : 'warning',
        message: `Daily trade limit reached (${todayAll.length}/${plan.max_daily_trades})`,
      });
    }

    if (plan.max_daily_drawdown > 0) {
      const todayLoss = todayClosed.reduce((s, t) => s + Math.min(0, t.profit_loss || 0), 0);
      const lossRatio = Math.abs(todayLoss) / plan.max_daily_drawdown;
      if (lossRatio >= 1.0) {
        violations.push({ type: 'drawdown_breach', severity: 'critical', message: `Daily drawdown limit breached! $${Math.abs(todayLoss).toFixed(0)}/${plan.max_daily_drawdown}` });
      } else if (lossRatio >= 0.7) {
        violations.push({ type: 'drawdown_warning', severity: 'warning', message: `Approaching daily drawdown limit (${(lossRatio * 100).toFixed(0)}% used)` });
      }
    }

    const tradingHours = typeof plan.trading_hours === 'string' ? JSON.parse(plan.trading_hours || '{}') : (plan.trading_hours || {});
    if (tradingHours.start && tradingHours.end && todayAll.length > 0) {
      const [sh, sm] = tradingHours.start.split(':').map(Number);
      const [eh, em] = tradingHours.end.split(':').map(Number);
      const startMinutes = sh * 60 + sm;
      const endMinutes = eh * 60 + em;
      const outsideTrades = todayAll.filter(t => {
        if (!t.entry_date) return false;
        const d = new Date(t.entry_date);
        return (d.getHours() * 60 + d.getMinutes()) < startMinutes || (d.getHours() * 60 + d.getMinutes()) > endMinutes;
      });
      if (outsideTrades.length > 0) {
        violations.push({ type: 'outside_hours', severity: 'warning', message: `${outsideTrades.length} trade(s) outside active hours (${tradingHours.start}–${tradingHours.end})` });
      }
    }
  }

  // Update guardrail only if values changed (avoids writes on every WS broadcast)
  if (guardrail?.current_mindset !== mindset
    || guardrail?.consecutive_losses !== patterns.consecutiveLosses
    || guardrail?.risk_multiplier !== effectiveMultiplier) {
    db.prepare(`UPDATE guardrail_state SET current_mindset=?, consecutive_losses=?, risk_multiplier=?, updated_at=datetime('now') WHERE id=1`)
      .run(mindset, patterns.consecutiveLosses, effectiveMultiplier);
  }

  return {
    mindset: MINDSET_LABELS[mindset] || MINDSET_LABELS.neutral,
    mindsetKey: mindset,
    riskScore,
    consecutiveLosses: patterns.consecutiveLosses,
    todayTrades: patterns.todayTrades,
    recommendations,
    guardrail: {
      locked: !!(guardrail?.locked_until && new Date(guardrail.locked_until) > new Date()),
      lockedUntil: guardrail?.locked_until || null,
      riskMultiplier: effectiveMultiplier,
      riskMultiplierFull: 1.0,
      lossMultiplier,
      journalMultiplier: emotionActive ? journalMultiplier : 1.0,
    },
    emotionConnection: {
      active: emotionActive,
      lastEmotion: emotionActive ? lastEmotion : null,
      lastEmotionAt: emotionActive ? lastEmotionAt : null,
      emotionAgeMinutes: Math.round(emotionAge),
      expiresInMinutes: emotionActive ? Math.max(0, Math.round(60 - emotionAge)) : 0,
    },
    // Central AI State fields — consumed by the frontend AIContext
    currentEmotion: guardrail?.last_emotion || mindset,
    aiAdvice: guardrail?.ai_advice || '',
    survivalOdds: guardrail?.survival_odds != null ? Number(guardrail.survival_odds) : null,
    maxSafeLots: computeMaxSafeLots({ symbol }),
    planViolations: violations,
  };
}

// Export for WebSocket broadcast
function getStatusPayload() {
  try {
    return computeStatus();
  } catch { return null; }
}

router.get('/status', (req, res) => {
  try {
    res.json(computeStatus(req.query.symbol));
  } catch (err) {
    console.error('AI brain error:', err);
    res.status(500).json({ error: 'Analysis engine error' });
  }
});

// ── POST /api/ai-brain/analyze-journal ──
// Accepts a journal entry (text or transcribed audio). Sends the raw text to
// the Cloudflare Worker AI guardrail engine, applies the returned verdict
// (emotion / riskMultiplier / aiAdvice / lockTrading / survivalOdds) to the
// global guardrail state, and persists everything to journal_entries.
// Falls back to the local keyword engine when the worker is unreachable so
// the journal flow never crashes offline.
router.post('/analyze-journal', async (req, res) => {
  try {
    const { text, tradeId } = req.body;
    if (!text) return res.status(400).json({ error: 'Text required' });

    // 1) Cloudflare Worker guardrail engine (AI-first, offline fallback)
    let analysis = null;
    let source = 'local';
    try {
      const workerAnalysis = await analyzeJournal(text);
      if (workerAnalysis && typeof workerAnalysis === 'object') {
        analysis = workerAnalysis;
        source = 'worker';
      }
    } catch (err) {
      console.error('[analyze-journal] Worker unavailable, using local fallback:', err.message);
    }
    if (!analysis) {
      analysis = localFallbackAnalysis(text);
      source = 'local';
    }

    const primaryEmotion = analysis.emotion || 'neutral';
    const tags = Array.isArray(analysis.tags) ? analysis.tags : [];
    // NOTE: `0.0` is a valid verdict (zero-size enforcement) — never treat it as falsy
    const parsedMultiplier = Number(analysis.riskMultiplier);
    const riskMultiplier = Number.isFinite(parsedMultiplier) ? Math.max(0, Math.min(1, parsedMultiplier)) : 1.0;
    const aiAdvice = analysis.aiAdvice || '';
    const lockTrading = !!analysis.lockTrading;
    const survivalOdds = Number.isFinite(Number(analysis.survivalOdds))
      ? Math.max(0, Math.min(100, Number(analysis.survivalOdds)))
      : null;
    const autoLockMinutes = Number(analysis.autoLockMinutes) > 0 ? Number(analysis.autoLockMinutes) : 30;
    const confidence = Math.min(100, Math.max(0, Number(analysis.confidence) || 0));

    // 2) Save the entry AND the AI analysis into journal_entries
    const result = db.prepare(
      `INSERT INTO journal_entries (trade_id, audio_transcript, emotion_tag, ai_sentiment, tags, quick_notes, risk_multiplier, ai_advice, lock_trading)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      tradeId || null,
      text,
      primaryEmotion,
      JSON.stringify({ primary: primaryEmotion, confidence, source }),
      JSON.stringify(tags),
      text.substring(0, 200),
      riskMultiplier,
      aiAdvice,
      lockTrading ? 1 : 0
    );

    // 3) Update the global guardrail state (Central AI State source of truth)
    const prevGuardrail = db.prepare('SELECT risk_multiplier FROM guardrail_state WHERE id = 1').get();
    db.prepare(
      `UPDATE guardrail_state SET last_emotion=?, last_emotion_at=?,
       risk_multiplier=?, current_mindset=?, ai_advice=?, survival_odds=? WHERE id=1`
    ).run(primaryEmotion, new Date().toISOString(), riskMultiplier, primaryEmotion, aiAdvice, survivalOdds);

    // 4) AI verdict: lock trading when the guardrail says so
    let autoLocked = false;
    let lockedUntil = null;
    if (lockTrading) {
      lockedUntil = new Date(Date.now() + autoLockMinutes * 60000).toISOString();
      db.prepare('UPDATE guardrail_state SET locked_until=? WHERE id=1').run(lockedUntil);
      autoLocked = true;
    }

    // 5) Broadcast real-time AI status update to all WebSocket clients
    broadcast();

    // NOTE: 0.0 is a valid verdict (zero-size enforcement) — never treat it as falsy
    const prevMultiplier = prevGuardrail?.risk_multiplier != null ? prevGuardrail.risk_multiplier : 1.0;
    res.json({
      id: result.lastInsertRowid,
      emotion: MINDSET_LABELS[primaryEmotion] || MINDSET_LABELS.neutral,
      emotionKey: primaryEmotion,
      tags,
      sentiment: { primary: primaryEmotion, confidence, source },
      riskMultiplier,
      aiAdvice,
      lockTrading,
      autoLocked,
      lockedUntil,
      survivalOdds,
      source,
      guardrailImpact: {
        multiplierChanged: prevMultiplier !== riskMultiplier,
        previousMultiplier: prevMultiplier,
        newMultiplier: riskMultiplier,
        reason: aiAdvice,
        autoLocked,
      },
    });
  } catch (err) {
    console.error('Journal analysis error:', err);
    res.status(500).json({ error: 'Journal analysis failed' });
  }
});

// ── POST /api/ai-brain/lock ──
// Tilt Shield: locks trading until a specified time
router.post('/lock', (req, res) => {
  try {
    const { minutes = 15 } = req.body;
    const until = new Date(Date.now() + minutes * 60000).toISOString();
    db.prepare('UPDATE guardrail_state SET locked_until=? WHERE id=1').run(until);
    broadcast();
    res.json({ locked: true, lockedUntil: until, message: `Trading locked for ${minutes} minutes.` });
  } catch (err) {
    res.status(500).json({ error: 'Lock failed' });
  }
});

// ── POST /api/ai-brain/unlock ──
router.post('/unlock', (req, res) => {
  try {
    db.prepare('UPDATE guardrail_state SET locked_until=NULL WHERE id=1').run();
    broadcast();
    res.json({ locked: false });
  } catch (err) {
    res.status(500).json({ error: 'Unlock failed' });
  }
});

// ── GET /api/ai-brain/journal ──
router.get('/journal', (req, res) => {
  try {
    const entries = db.prepare(
      `SELECT j.*, t.symbol, t.profit_loss, t.entry_date
       FROM journal_entries j
       LEFT JOIN trades t ON j.trade_id = t.id
       ORDER BY j.created_at DESC LIMIT 50`
    ).all();

    res.json(entries.map(e => ({
      ...e,
      tags: JSON.parse(e.tags || '[]'),
      ai_sentiment: JSON.parse(e.ai_sentiment || '{}'),
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load journal' });
  }
});

// ── GET /api/ai-brain/playbook-insights ──
router.get('/playbook-insights', (req, res) => {
  try {
    const trades = db.prepare('SELECT * FROM trades WHERE status = ? ORDER BY entry_date DESC').all('closed');

    // Leakage Finder: worst performing scenarios
    const scenarios = {};
    for (const t of trades) {
      const hour = t.entry_date ? new Date(t.entry_date).getHours() : -1;
      const day = t.entry_date ? new Date(t.entry_date).getDay() : -1;
      const emotions = (t.emotions || '').toLowerCase().split(',').map(e => e.trim()).filter(Boolean);

      // Hour-based
      if (hour >= 0) {
        const k = `hour_${hour}`;
        if (!scenarios[k]) scenarios[k] = { label: `Trading at ${hour}:00`, trades: 0, pl: 0, wins: 0 };
        scenarios[k].trades++;
        scenarios[k].pl += (t.profit_loss || 0);
        if ((t.profit_loss || 0) > 0) scenarios[k].wins++;
      }

      // Day-based
      if (day >= 0 && day <= 4) {
        const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
        const k = `day_${day}`;
        if (!scenarios[k]) scenarios[k] = { label: days[day], trades: 0, pl: 0, wins: 0 };
        scenarios[k].trades++;
        scenarios[k].pl += (t.profit_loss || 0);
        if ((t.profit_loss || 0) > 0) scenarios[k].wins++;
      }

      // Emotion-based
      for (const em of emotions) {
        if (!em) continue;
        const k = `emotion_${em}`;
        if (!scenarios[k]) scenarios[k] = { label: `Feeling "${em}"`, trades: 0, pl: 0, wins: 0 };
        scenarios[k].trades++;
        scenarios[k].pl += (t.profit_loss || 0);
        if ((t.profit_loss || 0) > 0) scenarios[k].wins++;
      }
    }

    const leakage = Object.values(scenarios)
      .filter(s => s.trades >= 2 && s.pl < 0)
      .sort((a, b) => a.pl / a.trades - b.pl / b.trades)
      .slice(0, 5)
      .map(s => ({
        ...s,
        avgPL: s.pl / s.trades,
        winRate: ((s.wins / s.trades) * 100).toFixed(1),
        impact: Math.abs(s.pl),
      }));

    // Top setups (positive scenarios)
    const topSetups = Object.values(scenarios)
      .filter(s => s.trades >= 2 && s.pl > 0)
      .sort((a, b) => b.pl / b.trades - a.pl / a.trades)
      .slice(0, 5)
      .map(s => ({
        ...s,
        avgPL: s.pl / s.trades,
        winRate: ((s.wins / s.trades) * 100).toFixed(1),
      }));

    // ── Cross-dimensional Leakage (hour × emotion) ──
    // Identifies combined scenarios like "Trading at 16:00 when Frustrated"
    const combinedScenarios = {};
    for (const t of trades) {
      const hour = t.entry_date ? new Date(t.entry_date).getHours() : -1;
      const emotions = (t.emotions || '').toLowerCase().split(',').map(e => e.trim()).filter(Boolean);
      if (hour < 0 || emotions.length === 0) continue;
      for (const em of emotions) {
        const k = `hour${hour}_${em}`;
        if (!combinedScenarios[k]) combinedScenarios[k] = { hour, emotion: em, trades: 0, pl: 0, wins: 0 };
        combinedScenarios[k].trades++;
        combinedScenarios[k].pl += (t.profit_loss || 0);
        if ((t.profit_loss || 0) > 0) combinedScenarios[k].wins++;
      }
    }

    const crossLeakage = Object.values(combinedScenarios)
      .filter(s => s.trades >= 2 && s.pl < 0)
      .sort((a, b) => a.pl / a.trades - b.pl / b.trades)
      .slice(0, 3)
      .map(s => ({
        label: `Trading at ${s.hour}:00 when feeling "${s.emotion}"`,
        trades: s.trades,
        pl: s.pl,
        avgPL: s.pl / s.trades,
        winRate: ((s.wins / s.trades) * 100).toFixed(1),
        impact: Math.abs(s.pl),
        combined: true,
      }));

    // Deduplicate: remove single-dimension scenarios whose trades are already
    // covered by cross-dimensional analysis to avoid double-counting equity
    const crossHourSet = new Set(crossLeakage.map(l => l.label.split(' when')[0]));
    const dedupedLeakage = leakage.filter(l => !crossHourSet.has(l.label));
    const allLeakage = [...crossLeakage, ...dedupedLeakage].slice(0, 6);

    // Equity projection: what if top 2 leaks were eliminated
    const topLeaks = allLeakage.slice(0, 2);
    const leakCost = topLeaks.reduce((s, l) => s + Math.abs(l.impact || l.pl || 0), 0);
    const totalPL = trades.reduce((s, t) => s + (t.profit_loss || 0), 0);
    const projectedPL = totalPL + leakCost;
    const improvement = totalPL !== 0 ? ((projectedPL - totalPL) / Math.abs(totalPL || 1) * 100).toFixed(0) : 0;

    res.json({
      leakage: allLeakage,
      topSetups,
      equityPredictor: {
        currentPL: totalPL,
        projectedPL,
        leakCost,
        improvementPercent: parseInt(improvement),
        message: topLeaks.length > 0
          ? `Eliminating "${topLeaks[0].label}" alone would save $${Math.abs(topLeaks[0].impact || topLeaks[0].pl || 0).toFixed(0)}`
          : 'Not enough data for projections yet.',
      },
    });
  } catch (err) {
    console.error('Playbook insights error:', err);
    res.status(500).json({ error: 'Insights generation failed' });
  }
});

// ── GET /api/ai-brain/prop-firm-status ──
router.get('/prop-firm-status', (req, res) => {
  try {
    const account = db.prepare("SELECT * FROM accounts WHERE account_type = 'prop-firm' LIMIT 1").get();
    if (!account) return res.json({ active: false });

    const dailyLossLimit = account.daily_loss_limit || 2500;
    const trades = db.prepare(
      "SELECT * FROM trades WHERE account_id = ? AND entry_date LIKE ? AND status = 'closed'"
    ).all(account.id, getTodayDate() + '%');

    const todayLoss = trades.reduce((s, t) => s + Math.min(0, t.profit_loss || 0), 0);
    const lossUsed = Math.abs(todayLoss);
    const remaining = dailyLossLimit - lossUsed;
    const lossPercent = dailyLossLimit > 0 ? (lossUsed / dailyLossLimit) * 100 : 0;

    // AI Survival Odds
    const allTrades = db.prepare(
      "SELECT * FROM trades WHERE account_id = ? AND status = 'closed'"
    ).all(account.id);
    const totalTrades = allTrades.length;
    const wins = allTrades.filter(t => (t.profit_loss || 0) > 0).length;
    const winRate = totalTrades > 0 ? wins / totalTrades : 0;
    const avgLoss = (() => {
      const losses = allTrades.filter(t => (t.profit_loss || 0) < 0);
      return losses.length > 0 ? losses.reduce((s, t) => s + Math.abs(t.profit_loss || 0), 0) / losses.length : 100;
    })();

    // Monte Carlo-style simplified survival odds
    const tradesRemaining = Math.floor(remaining / (avgLoss || 100));
    const survivalOdds = Math.min(95, Math.max(5,
      (winRate * 100) * (tradesRemaining / Math.max(10, tradesRemaining + 5))
    ));

    res.json({
      active: true,
      account: { id: account.id, name: account.name, startingBalance: account.starting_balance },
      today: { lossUsed, remaining, lossPercent, tradesTaken: trades.length },
      survival: {
        odds: survivalOdds.toFixed(1),
        winRate: (winRate * 100).toFixed(1),
        avgLoss: avgLoss.toFixed(0),
        tradesRemaining,
        status: survivalOdds > 70 ? 'good' : survivalOdds > 40 ? 'caution' : 'danger',
      },
    });
  } catch (err) {
    console.error('Prop firm status error:', err);
    res.status(500).json({ error: 'Prop firm analysis failed' });
  }
});

// ── GET /api/ai-brain/prop-coach ──
// AI Prop Coach: calculates max safe position size for prop-firm challenges
router.get('/prop-coach', (req, res) => {
  try {
    const account = db.prepare("SELECT * FROM accounts WHERE account_type = 'prop-firm' LIMIT 1").get();
    if (!account) return res.json({ active: false, message: 'No prop-firm account found.' });

    const guardrail = db.prepare('SELECT * FROM guardrail_state WHERE id = 1').get();
    // NOTE: 0.0 is a valid verdict (zero-size enforcement) — never treat it as falsy
    const riskMultiplier = guardrail?.risk_multiplier != null ? guardrail.risk_multiplier : 1.0;
    const dailyLossLimit = account.daily_loss_limit || 2500;

    const today = getTodayDate();
    const todayTrades = db.prepare(
      "SELECT * FROM trades WHERE account_id = ? AND entry_date LIKE ? AND status = 'closed'"
    ).all(account.id, today + '%');
    const todayLoss = todayTrades.reduce((s, t) => s + Math.min(0, t.profit_loss || 0), 0);
    const lossUsed = Math.abs(todayLoss);
    const remaining = dailyLossLimit - lossUsed;

    // Calculate max position size from the symbol-aware average per-lot risk.
    // Mirrors the client PositionSizeCalculator: lots = riskAmount / (sl × pipValue),
    // with the stop distance converted to the asset class's native unit.
    const allTrades = db.prepare(
      "SELECT * FROM trades WHERE account_id = ? AND status = 'closed' AND stop_loss IS NOT NULL"
    ).all(account.id);

    const requestedSymbol = req.query.symbol || null;
    const requestedClass = req.query.asset_class || (requestedSymbol ? getInstrumentForSymbol(requestedSymbol).key : null);
    const { avgPerLotRiskUSD, avgStopUnits, dominantClass } = computeAvgPerLotRisk(account.id, { symbol: requestedSymbol, assetClass: requestedClass });

    const assetClass = requestedClass || dominantClass || 'forex';
    const spec = INSTRUMENT_SPECS[assetClass] || INSTRUMENT_SPECS.forex;
    const avgStopPips = avgStopUnits; // average stop in the resolved class's native unit (pips / points / $ move)

    const riskPerTrade = Math.max(0, remaining) * 0.25; // use max 25% of remaining for next trade
    // Truncate (never round) to 2 decimals so the size can never exceed the
    // risk budget — mirrors the client PositionSizeCalculator truncation.
    const rawLots = riskPerTrade / avgPerLotRiskUSD;
    const maxLots = Math.max(0.01, Math.floor(rawLots * 100 + 1e-9) / 100);

    // Apply AI risk multiplier — also truncated, never rounded. roundedLots is
    // derived from the RAW size so lotsTruncated reflects the true overshoot;
    // it is informational ONLY (the value rounding WOULD give) and never a
    // recommendation — consumers must use recommendedLots / maxSafeLots.
    const safeLots = Math.max(0, Math.floor(maxLots * riskMultiplier * 100 + 1e-9) / 100);
    const roundedLots = Math.max(0, Math.round(rawLots * riskMultiplier * 100) / 100);
    const lotsTruncated = roundedLots !== safeLots;
    const lotsAdjusted = safeLots !== maxLots;

    // Survival-based recommendation
    const winRate = (() => {
      const wins = allTrades.filter(t => (t.profit_loss || 0) > 0).length;
      return allTrades.length > 0 ? wins / allTrades.length : 0;
    })();
    const riskLevel = riskMultiplier >= 1.0 ? 'safe' : riskMultiplier >= 0.6 ? 'caution' : 'danger';

    res.json({
      active: true,
      account: { name: account.name, startingBalance: account.starting_balance },
      todayLoss: lossUsed,
      remainingDrawdown: remaining,
      avgStopPips: avgStopPips.toFixed(1),
      symbol: requestedSymbol,
      assetClass,
      pipValue: spec.pipValue,
      unitLabel: spec.unitLabel,
      maxLotsRaw: maxLots,
      riskMultiplier,
      recommendedLots: safeLots,
      roundedLots,
      lotsTruncated,
      lotsAdjusted,
      riskLevel,
      message: lotsAdjusted
        ? `AI reduces max size to ${safeLots.toFixed(2)} lots${requestedSymbol ? ` for ${requestedSymbol}` : ''} (${(riskMultiplier * 100).toFixed(0)}% of raw limit) for safety.`
        : `Full size allowed: up to ${safeLots.toFixed(2)} lots${requestedSymbol ? ` for ${requestedSymbol}` : ''} based on remaining drawdown.`,
      guardrailStatus: {
        locked: guardrail?.locked_until && new Date(guardrail.locked_until) > new Date(),
        consecutiveLosses: guardrail?.consecutive_losses || 0,
        mindset: guardrail?.current_mindset || 'neutral',
        winRate: (winRate * 100).toFixed(1),
      },
    });
  } catch (err) {
    console.error('Prop coach error:', err);
    res.status(500).json({ error: 'Prop coach failed' });
  }
});

// ── GET /api/ai-brain/discipline-score ──
router.get('/discipline-score', (req, res) => {
  try {
    const trades = db.prepare("SELECT * FROM trades WHERE status = 'closed' ORDER BY entry_date DESC LIMIT 200").all();
    const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
    const journal = db.prepare('SELECT COUNT(*) as total, SUM(CASE WHEN emotion_tag IN (?,?,?,?) THEN 1 ELSE 0 END) as negative FROM journal_entries').get('frustrated', 'revenge', 'greedy', 'fearful');

    if (trades.length < 5) return res.json({ score: 'N/A', message: 'Need at least 5 closed trades for a discipline score.' });

    let score = 100;
    const deductions = [];

    // 1. Plan adherence (max -30)
    const maxTrades = plan?.max_daily_trades || 0;
    if (maxTrades > 0) {
      const dayBuckets = {};
      for (const t of trades) {
        const day = t.entry_date?.slice(0, 10);
        if (!day) continue;
        dayBuckets[day] = (dayBuckets[day] || 0) + 1;
      }
      const overDays = Object.entries(dayBuckets).filter(([, c]) => c > maxTrades);
      if (overDays.length > 0) {
        const penalty = Math.min(30, overDays.length * 5);
        score -= penalty;
        deductions.push({ reason: `Exceeded max daily trades on ${overDays.length} day(s)`, penalty });
      }
    }

    // 2. Revenge/overtrading pattern (-25)
    const sortedByDate = [...trades].sort((a, b) => (b.exit_date || b.entry_date).localeCompare(a.exit_date || a.entry_date));
    let revengeClusters = 0;
    let clusterCount = 0;
    for (const t of sortedByDate) {
      const lastDate = sortedByDate[clusterCount] ? new Date(sortedByDate[clusterCount].entry_date) : null;
      const thisDate = t.entry_date ? new Date(t.entry_date) : null;
      if (lastDate && thisDate && (lastDate - thisDate) < 3600000) {
        clusterCount++;
      } else {
        if (clusterCount >= 3) revengeClusters++;
        clusterCount = 0;
      }
    }
    if (revengeClusters > 0) {
      const penalty = Math.min(25, revengeClusters * 8);
      score -= penalty;
      deductions.push({ reason: `${revengeClusters} rapid-trade cluster(s) detected (potential tilt)`, penalty });
    }

    // 3. Negative emotion sessions (-20)
    const negCount = journal?.negative || 0;
    if (negCount > 3) {
      const penalty = Math.min(20, negCount * 2);
      score -= penalty;
      deductions.push({ reason: `${negCount} negative emotion journal entries`, penalty });
    }

    // 4. Win rate bonus (+10 max)
    const wins = trades.filter(t => (t.profit_loss || 0) > 0).length;
    const winRate = trades.length > 0 ? (wins / trades.length) * 100 : 0;
    if (winRate > 55) score += 5;
    if (winRate > 65) score += 5;

    // 5. Consistency bonus - trading fewer days is more disciplined (+5)
    const uniqueDays = new Set(trades.map(t => t.entry_date?.slice(0, 10))).size;
    if (uniqueDays >= 10 && winRate > 50) score += 5;

    score = Math.max(10, Math.min(100, score));

    const grade = score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 70 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
    const gradeColor = score >= 80 ? 'emerald' : score >= 60 ? 'amber' : 'red';

    res.json({
      score,
      grade,
      gradeColor,
      winRate: winRate.toFixed(1),
      totalTrades: trades.length,
      tradingDays: uniqueDays,
      negativeJournalSessions: negCount,
      deductions,
      advice: score >= 80
        ? 'Excellent discipline. Keep journaling and following your plan.'
        : score >= 60
          ? 'Good foundation. Reduce emotional trading and stick to your daily limits.'
          : 'Your discipline needs work. Use the Tilt Shield more often and journal regularly.',
    });
  } catch (err) {
    console.error('Discipline score error:', err);
    res.status(500).json({ error: 'Discipline calculation failed' });
  }
});

// ── GET /api/ai-brain/weekly-report ──
router.get('/weekly-report', (req, res) => {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const trades = db.prepare("SELECT * FROM trades WHERE entry_date >= ? AND status = 'closed'").all(sevenDaysAgo);
    const journal = db.prepare('SELECT * FROM journal_entries WHERE created_at >= ?').all(sevenDaysAgo);
    const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
    const guardrail = db.prepare('SELECT * FROM guardrail_state WHERE id = 1').get();

    if (trades.length === 0) return res.json({ markdown: '# Weekly AI Report\n\nNo trades this week. Start trading to receive your AI analysis.' });

    const wins = trades.filter(t => (t.profit_loss || 0) > 0).length;
    const losses = trades.filter(t => (t.profit_loss || 0) < 0).length;
    const breakevens = trades.filter(t => (t.profit_loss || 0) === 0).length;
    const totalPL = trades.reduce((s, t) => s + (t.profit_loss || 0), 0);
    const bestTrade = [...trades].sort((a, b) => (b.profit_loss || 0) - (a.profit_loss || 0))[0];
    const worstTrade = [...trades].sort((a, b) => (a.profit_loss || 0) - (b.profit_loss || 0))[0];
    const winRate = trades.length > 0 ? ((wins / trades.length) * 100).toFixed(1) : '0';

    // Emotion summary
    const emotions = {};
    for (const j of journal) {
      const tag = j.emotion_tag || 'neutral';
      emotions[tag] = (emotions[tag] || 0) + 1;
    }
    const topEmotion = Object.entries(emotions).sort(([, a], [, b]) => b - a)[0];

    // Daily breakdown
    const days = {};
    for (const t of trades) {
      const day = t.entry_date?.slice(0, 10) || 'unknown';
      if (!days[day]) days[day] = { trades: 0, pl: 0, wins: 0 };
      days[day].trades++;
      days[day].pl += (t.profit_loss || 0);
      if ((t.profit_loss || 0) > 0) days[day].wins++;
    }

    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      last7Days.push({ date: d, ...(days[d] || { trades: 0, pl: 0, wins: 0 }) });
    }

    // Discipline estimate
    const negativeJournalSessions = journal.filter(j =>
      ['frustrated', 'revenge', 'greedy', 'fearful'].includes(j.emotion_tag)
    ).length;
    const disciplineScore = Math.max(10, 100 - (negativeJournalSessions * 10) - (losses * 2));

    const md = `# 📋 TradeTracker Weekly AI Report

**Generated:** ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}\n**Period:** Last 7 days

---

## 📊 Performance Summary

| Metric | Value |
|---|---|
| Total P&L | $${totalPL.toFixed(2)} |
| Win Rate | ${winRate}% |
| Total Trades | ${trades.length} (${wins}W / ${losses}L / ${breakevens}B) |
| Best Trade | ${bestTrade?.symbol || '-'} — $${(bestTrade?.profit_loss || 0).toFixed(2)} |
| Worst Trade | ${worstTrade?.symbol || '-'} — $${(worstTrade?.profit_loss || 0).toFixed(2)} |
| Discipline Score | ${disciplineScore}/100 |

## 🗓 Daily Breakdown

| Day | Trades | Wins | P&L |
|---|---|---|---|
${last7Days.map(d => `| ${d.date.slice(5)} | ${d.trades} | ${d.wins} | $${d.pl.toFixed(2)} |`).join('\n')}

## 🧠 Emotion Analysis

- **Dominant emotion this week:** ${topEmotion ? `${topEmotion[0]} (${topEmotion[1]} sessions)` : 'Neutral'}
- **Negative emotion sessions:** ${negativeJournalSessions}
- **Journal entries:** ${journal.length}

## 🛡️ Guardrail Status

- Current mindset: ${guardrail?.current_mindset || 'neutral'}
- Risk multiplier: ${(((guardrail?.risk_multiplier != null ? guardrail.risk_multiplier : 1.0)) * 100).toFixed(0)}%
- Consecutive losses: ${guardrail?.consecutive_losses || 0}

## 💡 AI Recommendations

${totalPL < 0 ? '- 🔴 You are net negative this week. Review your worst trades and identify the common pattern.\n' : ''}${negativeJournalSessions > 2 ? '- ⚠️ High emotional volatility detected. Increase journal usage and consider shorter trading sessions.\n' : ''}${wins > losses ? '- 🟢 Positive win rate — scale up gradually while maintaining risk limits.\n' : ''}${trades.length < 5 ? '- ℹ️ Low trade volume. More data helps the AI provide better insights.\n' : ''}- Stick to your trading plan maximums: ${plan?.max_daily_trades || 'unlimited'} trades/day, ${plan?.max_daily_drawdown ? '$' + plan.max_daily_drawdown + ' drawdown' : 'no drawdown limit set'}.

---

> Generated by TradeTracker AI Analysis Engine`;

    res.json({ markdown: md });
  } catch (err) {
    console.error('Weekly report error:', err);
    res.status(500).json({ error: 'Report generation failed' });
  }
});

// ── POST /api/ai-brain/gemini-chat ──
// Proxies the prompt to the Cloudflare Worker and returns the AI response.
// The worker handles all AI logic — no local Gemini key needed.
router.post('/gemini-chat', async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const data = await callWorker(prompt.trim());

    // Normalize the worker response: always include a `text` field for the chat UI.
    // Tries known keys, then the first string property, then stringifies as fallback.
    const extractedText =
      data.aiAdvice || data.text || data.content || data.reply ||
      (typeof data === 'string' ? data : '') ||
      (typeof data === 'object' && data !== null
        ? Object.values(data).find(v => typeof v === 'string') || ''
        : '');

    res.json({ text: extractedText, ...data });
  } catch (err) {
    console.error('[gemini-chat] Worker error:', err.message);
    const status = err.code === 'INVALID_INPUT' ? 400
      : err.code === 'API_ERROR' ? 502
      : 500;
    res.status(status).json({
      error: err.message || 'AI service unavailable',
      code: err.code || 'UNKNOWN',
    });
  }
});

// ── GET /api/ai-brain/chat-messages ──
router.get('/chat-messages', (req, res) => {
  try {
    const messages = db.prepare('SELECT id, role, text, created_at FROM chat_messages ORDER BY id ASC').all();
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load chat messages' });
  }
});

// ── POST /api/ai-brain/chat-messages ── (HTTP fallback for non-Electron)
router.post('/chat-messages', (req, res) => {
  try {
    const { role, text } = req.body;
    if (!role || !text) return res.status(400).json({ error: 'role and text are required' });
    const result = db.prepare('INSERT INTO chat_messages (role, text) VALUES (?, ?)').run(role, text);
    res.json({ id: result.lastInsertRowid, role, text });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save chat message' });
  }
});

// ── DELETE /api/ai-brain/chat-messages ──
router.delete('/chat-messages', (req, res) => {
  try {
    db.prepare('DELETE FROM chat_messages').run();
    res.json({ cleared: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to clear chat messages' });
  }
});

// ── GET /api/ai-brain/whatif-discipline ──
// What-If Discipline Simulator: compares real equity curve vs AI-disciplined
// equity curve where emotion/override trades are excluded or adjusted.
router.get('/whatif-discipline', (req, res) => {
  try {
    const { account_type } = req.query;
    let whereClause = "WHERE t.status = 'closed'";
    const params = [];

    if (account_type && account_type !== 'all') {
      whereClause += ' AND a.account_type = ?';
      params.push(account_type);
    }

    // Get all closed trades ordered by date with account info
    const requestedSymbol = req.query.symbol || null;
    const requestedAssetClass = req.query.asset_class || null;
    let trades = db.prepare(`
      SELECT t.*, a.name as account_name, a.account_type, a.starting_balance
      FROM trades t
      JOIN accounts a ON t.account_id = a.id
      ${whereClause}
      ORDER BY COALESCE(t.exit_date, t.entry_date) ASC
    `).all(...params);

    // Optional per-trade symbol / asset-class scoping (mirrors the client
    // PositionSizeCalculator instrument selector).
    if (requestedSymbol) {
      const s = String(requestedSymbol).toUpperCase();
      trades = trades.filter(t => String(t.symbol || '').toUpperCase() === s);
    }
    if (requestedAssetClass) {
      const cls = String(requestedAssetClass).toLowerCase();
      trades = trades.filter(t => getInstrumentForSymbol(t.symbol).key === cls);
    }

    if (trades.length === 0) {
      return res.json({
        hasData: false,
        message: requestedSymbol || requestedAssetClass
          ? 'No closed trades match the selected symbol / asset class.'
          : 'No closed trades yet. Add your first trades to generate the Discipline Simulator.',
      });
    }

    // Get all journal entries for trade-emotion correlation
    const journalEntries = db.prepare(
      'SELECT * FROM journal_entries WHERE trade_id IS NOT NULL ORDER BY created_at ASC'
    ).all();
    const journalByTrade = {};
    for (const je of journalEntries) {
      if (je.trade_id) {
        // Use the latest journal entry per trade
        journalByTrade[je.trade_id] = je;
      }
    }

    // Emotion multiplier map: negative emotions reduce position size / exclude trade
    const emotionRiskMap = {
      revenge: 0.0,
      frustrated: 0.5,
      greedy: 0.6,
      fearful: 0.7,
      fomo: 0.6,
    };

    // Build dual equity curves
    const realPoints = [];
    const disciplinedPoints = [];
    let realEquity = 0;
    let disciplinedEquity = 0;
    let emotionTradesCount = 0;
    let realWins = 0;
    let disciplinedWins = 0;
    let disciplinedTradeCount = 0;

    // For drawdown tracking
    let realPeak = 0;
    let realMaxDrawdown = 0;
    let disciplinedPeak = 0;
    let disciplinedMaxDrawdown = 0;

    for (const trade of trades) {
      const pl = trade.profit_loss || 0;
      const instrument = getInstrumentForSymbol(trade.symbol);
      const journal = journalByTrade[trade.id];
      const emotions = (trade.emotions || '').toLowerCase().split(',').map(e => e.trim()).filter(Boolean);

      // Determine if trade is "emotional" and what adjustment to apply
      let isEmotional = false;
      let adjustmentMultiplier = 1.0;
      let emotionReason = '';

      // Check journal entries first (most reliable)
      if (journal) {
        if (journal.lock_trading === 1) {
          isEmotional = true;
          adjustmentMultiplier = 0.0; // Exclude entirely — AI would have locked trading
          emotionReason = 'AI-locked (guardrail blocked)';
        } else if (journal.risk_multiplier != null && journal.risk_multiplier < 1.0) {
          isEmotional = true;
          adjustmentMultiplier = journal.risk_multiplier;
          emotionReason = `AI position-size reduction (${(journal.risk_multiplier * 100).toFixed(0)}%)`;
        }
      }

      // Fallback: use trade-level emotions
      if (!isEmotional && emotions.length > 0) {
        for (const em of emotions) {
          if (emotionRiskMap[em] !== undefined) {
            isEmotional = true;
            adjustmentMultiplier = Math.min(adjustmentMultiplier, emotionRiskMap[em]);
            if (emotionRiskMap[em] === 0) emotionReason = `Emotion: ${em} (excluded)`;
            else emotionReason = `Emotion: ${em} (adjusted to ${(emotionRiskMap[em] * 100).toFixed(0)}%)`;
          }
        }
      }

      // Also check for AI_OVERRIDE in off_plan_reasons
      if (!isEmotional && trade.off_plan_reasons) {
        try {
          const reasons = JSON.parse(trade.off_plan_reasons);
          if (Array.isArray(reasons) && reasons.some(r => typeof r === 'string' && r.toLowerCase().includes('override'))) {
            isEmotional = true;
            adjustmentMultiplier = 0.0;
            emotionReason = 'Guardrail override (AI_OVERRIDE)';
          }
        } catch { /* ignore malformed JSON */ }
      }

      // Real equity (all trades)
      realEquity += pl;
      realPoints.push({
        date: trade.exit_date || trade.entry_date,
        equity: parseFloat(realEquity.toFixed(2)),
        trade: pl,
        symbol: trade.symbol,
        type: trade.type,
        assetClass: instrument.key,
        pipValue: instrument.pipValue,
      });

      // Track real drawdown
      if (realEquity > realPeak) realPeak = realEquity;
      const realDD = realPeak - realEquity;
      if (realDD > realMaxDrawdown) realMaxDrawdown = realDD;

      // Track real wins
      if (pl > 0) realWins++;

      // Disciplined equity
      if (adjustmentMultiplier > 0) {
        const adjustedPL = pl * adjustmentMultiplier;
        disciplinedEquity += adjustedPL;
        disciplinedPoints.push({
          date: trade.exit_date || trade.entry_date,
          equity: parseFloat(disciplinedEquity.toFixed(2)),
          trade: adjustedPL,
          originalTrade: pl,
          symbol: trade.symbol,
          type: trade.type,
          assetClass: instrument.key,
          pipValue: instrument.pipValue,
          isEmotional,
          emotionReason: emotionReason || null,
        });
        disciplinedTradeCount++;
        if (adjustedPL > 0) disciplinedWins++;
      } else {
        // Trade excluded entirely — equity stays flat
        disciplinedPoints.push({
          date: trade.exit_date || trade.entry_date,
          equity: parseFloat(disciplinedEquity.toFixed(2)),
          trade: 0,
          originalTrade: pl,
          symbol: trade.symbol,
          type: trade.type,
          assetClass: instrument.key,
          pipValue: instrument.pipValue,
          isEmotional: true,
          emotionReason,
        });
      }

      // Track disciplined drawdown
      if (disciplinedEquity > disciplinedPeak) disciplinedPeak = disciplinedEquity;
      const discDD = disciplinedPeak - disciplinedEquity;
      if (discDD > disciplinedMaxDrawdown) disciplinedMaxDrawdown = discDD;

      if (isEmotional) emotionTradesCount++;
    }

    // Compute metrics
    const emotionCost = realEquity - disciplinedEquity;
    const totalPL = realEquity;
    const emotionCostPercent = totalPL !== 0
      ? parseFloat(Math.min(Math.abs((emotionCost / Math.abs(totalPL)) * 100), 1000).toFixed(1))
      : 0;

    const realMaxDrawdownPercent = realPeak > 0
      ? parseFloat(((realMaxDrawdown / realPeak) * 100).toFixed(2))
      : 0;
    const disciplinedMaxDrawdownPercent = disciplinedPeak > 0
      ? parseFloat(((disciplinedMaxDrawdown / disciplinedPeak) * 100).toFixed(2))
      : 0;
    const drawdownSaved = parseFloat((realMaxDrawdown - disciplinedMaxDrawdown).toFixed(2));
    const drawdownSavedPercent = realMaxDrawdown > 0
      ? parseFloat(((drawdownSaved / realMaxDrawdown) * 100).toFixed(1))
      : 0;

    const realWinRate = trades.length > 0
      ? parseFloat(((realWins / trades.length) * 100).toFixed(1))
      : 0;
    const disciplinedWinRate = disciplinedTradeCount > 0
      ? parseFloat(((disciplinedWins / disciplinedTradeCount) * 100).toFixed(1))
      : 0;

    // Prop-firm pass probability boost
    let propPassBoost = 0;
    try {
      const propAccount = db.prepare(
        "SELECT * FROM accounts WHERE account_type = 'prop-firm' LIMIT 1"
      ).get();
      if (propAccount) {
        const dailyLoss = propAccount.daily_loss_limit || 2500;
        const realRiskOfBlowup = realMaxDrawdown > 0
          ? Math.min(100, (realMaxDrawdown / dailyLoss) * 100)
          : 0;
        const disciplinedRiskOfBlowup = disciplinedMaxDrawdown > 0
          ? Math.min(100, (disciplinedMaxDrawdown / dailyLoss) * 100)
          : 0;
        propPassBoost = parseFloat((realRiskOfBlowup - disciplinedRiskOfBlowup).toFixed(1));
      }
    } catch { /* ignore prop-firm calc errors */ }

    res.json({
      hasData: true,
      filters: {
        account_type: account_type || null,
        symbol: requestedSymbol,
        asset_class: requestedAssetClass,
      },
      real: {
        points: realPoints,
        currentEquity: parseFloat(realEquity.toFixed(2)),
        maxDrawdown: parseFloat(realMaxDrawdown.toFixed(2)),
        maxDrawdownPercent: realMaxDrawdownPercent,
        tradeCount: trades.length,
      },
      disciplined: {
        points: disciplinedPoints,
        currentEquity: parseFloat(disciplinedEquity.toFixed(2)),
        maxDrawdown: parseFloat(disciplinedMaxDrawdown.toFixed(2)),
        maxDrawdownPercent: disciplinedMaxDrawdownPercent,
        tradeCount: disciplinedTradeCount,
      },
      metrics: {
        emotionCost: parseFloat(emotionCost.toFixed(2)),
        emotionCostPercent,
        emotionTradesCount,
        drawdownSaved: drawdownSaved > 0 ? drawdownSaved : 0,
        drawdownSavedPercent: drawdownSavedPercent > 0 ? drawdownSavedPercent : 0,
        realWinRate,
        disciplinedWinRate,
        winRateImprovement: parseFloat((disciplinedWinRate - realWinRate).toFixed(1)),
        propPassBoost: propPassBoost > 0 ? propPassBoost : 0,
        totalTrades: trades.length,
      },
    });
  } catch (err) {
    console.error('WhatIf discipline error:', err);
    res.status(500).json({ error: 'Discipline simulation failed' });
  }
});

module.exports = router;
module.exports.getStatusPayload = getStatusPayload;
module.exports.setWsBroadcast = setWsBroadcast;
module.exports.getInstrumentForSymbol = getInstrumentForSymbol;
module.exports.computeAvgPerLotRisk = computeAvgPerLotRisk;
