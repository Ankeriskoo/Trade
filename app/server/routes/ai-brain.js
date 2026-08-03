const express = require('express');
const router = express.Router();
const db = require('../db/database');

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

// Reusable status computation (also called by WebSocket broadcast)
function computeStatus() {
  const trades = db.prepare('SELECT * FROM trades ORDER BY entry_date DESC LIMIT 100').all();
  const plan = db.prepare('SELECT * FROM trading_plans WHERE id = 1').get();
  const guardrail = db.prepare('SELECT * FROM guardrail_state WHERE id = 1').get();

  const patterns = analyzeTradePatterns(trades);
  const mindset = inferMindset(trades, guardrail);
  const riskScore = calculateRiskScore(mindset, patterns, plan);
  const recommendations = generateRecommendations(mindset, patterns, plan);

  const journalMultiplier = guardrail?.risk_multiplier || 1.0;
  const lastEmotion = guardrail?.last_emotion || '';
  const lastEmotionAt = guardrail?.last_emotion_at;
  const emotionAge = lastEmotionAt ? (Date.now() - new Date(lastEmotionAt).getTime()) / 60000 : 999;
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
      locked: guardrail?.locked_until && new Date(guardrail.locked_until) > new Date(),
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
    res.json(computeStatus());
  } catch (err) {
    console.error('AI brain error:', err);
    res.status(500).json({ error: 'Analysis engine error' });
  }
});

// ── POST /api/ai-brain/analyze-journal ──
// Accepts a journal entry (text or transcribed audio) and returns emotion analysis
router.post('/analyze-journal', (req, res) => {
  try {
    const { text, tradeId } = req.body;
    if (!text) return res.status(400).json({ error: 'Text required' });

    const lower = text.toLowerCase();

    // Keyword-based emotion extraction
    const emotionMap = {
      frustrated: ['frustrated', 'angry', 'upset', 'annoyed', 'mad', 'rage', 'tilt'],
      greedy: ['greedy', 'fomo', 'chasing', 'overconfident', 'rushed', 'impulsive'],
      fearful: ['scared', 'fear', 'anxious', 'nervous', 'hesitant', 'uncertain', 'doubt'],
      revenge: ['revenge', 'get back', 'lost it all', 'make it back'],
      calm: ['calm', 'patient', 'waited', 'discipline', 'plan', 'followed'],
      focused: ['focused', 'confident', 'clear', 'sharp', 'good trade', 'setup'],
    };

    const tags = [];
    const tagMap = {
      '#FOMO': ['fomo', 'missed out', 'late entry', 'chased'],
      '#Chasing': ['chased', 'chasing', 'rushed in', 'jumped in'],
      '#PlanFollowed': ['followed plan', 'by the plan', 'discipline', 'stuck to'],
      '#Impulsive': ['impulsive', 'didnt think', 'just entered', 'no plan'],
      '#Overtrading': ['overtrading', 'too many trades', 'couldnt stop'],
      '#Revenge': ['revenge', 'get back', 'make up for'],
      '#GoodSetup': ['good setup', 'perfect setup', 'a+', 'textbook'],
    };

    let primaryEmotion = 'neutral';
    let maxMatches = 0;

    for (const [emotion, keywords] of Object.entries(emotionMap)) {
      const matches = keywords.filter(k => lower.includes(k)).length;
      if (matches > maxMatches) {
        maxMatches = matches;
        primaryEmotion = emotion;
      }
    }

    for (const [tag, keywords] of Object.entries(tagMap)) {
      if (keywords.some(k => lower.includes(k))) tags.push(tag);
    }

    // Save journal entry
    const result = db.prepare(
      `INSERT INTO journal_entries (trade_id, audio_transcript, emotion_tag, ai_sentiment, tags, quick_notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      tradeId || null,
      text,
      primaryEmotion,
      JSON.stringify({ primary: primaryEmotion, confidence: Math.min(maxMatches * 20, 100) }),
      JSON.stringify(tags),
      text.substring(0, 200)
    );

    // ── Emotion → Guardrail Connection ──
    // Negative emotions auto-adjust the risk multiplier and may trigger
    // automatic Tilt Shield activation.
    const emotionRiskMap = {
      revenge: { multiplier: 0.0, autoLockMinutes: 30, reason: 'Revenge trading detected — zero-size enforced' },
      frustrated: { multiplier: 0.5, autoLockMinutes: null, reason: 'Frustration detected — position size reduced 50%' },
      greedy: { multiplier: 0.6, autoLockMinutes: null, reason: 'Greed signals detected — position size reduced 40%' },
      fearful: { multiplier: 0.7, autoLockMinutes: null, reason: 'Fear detected — position size reduced 30%' },
      calm: { multiplier: 1.0, autoLockMinutes: null, reason: 'Emotions reset to baseline' },
      focused: { multiplier: 1.0, autoLockMinutes: null, reason: 'Positive mindset — full size authorized' },
    };

    const impact = emotionRiskMap[primaryEmotion] || { multiplier: 1.0, autoLockMinutes: null, reason: 'Neutral state' };
    const prevGuardrail = db.prepare('SELECT risk_multiplier FROM guardrail_state WHERE id = 1').get();

    db.prepare(`UPDATE guardrail_state SET last_emotion=?, last_emotion_at=datetime('now'), risk_multiplier=?, current_mindset=? WHERE id=1`)
      .run(primaryEmotion, impact.multiplier, primaryEmotion);

    // Auto-lock if revenge detected
    let autoLocked = false;
    if (impact.autoLockMinutes) {
      const until = new Date(Date.now() + impact.autoLockMinutes * 60000).toISOString();
      db.prepare('UPDATE guardrail_state SET locked_until=? WHERE id=1').run(until);
      autoLocked = true;
    }

    const prevMultiplier = prevGuardrail?.risk_multiplier || 1.0;
    const multiplierChanged = prevMultiplier !== impact.multiplier;

    // Broadcast real-time AI status update to all WebSocket clients
    broadcast();

    res.json({
      id: result.lastInsertRowid,
      emotion: MINDSET_LABELS[primaryEmotion] || MINDSET_LABELS.neutral,
      emotionKey: primaryEmotion,
      tags,
      sentiment: { primary: primaryEmotion, confidence: Math.min(maxMatches * 20, 100) },
      guardrailImpact: {
        multiplierChanged,
        previousMultiplier: prevMultiplier,
        newMultiplier: impact.multiplier,
        reason: impact.reason,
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
    const riskMultiplier = guardrail?.risk_multiplier || 1.0;
    const dailyLossLimit = account.daily_loss_limit || 2500;

    const today = getTodayDate();
    const todayTrades = db.prepare(
      "SELECT * FROM trades WHERE account_id = ? AND entry_date LIKE ? AND status = 'closed'"
    ).all(account.id, today + '%');
    const todayLoss = todayTrades.reduce((s, t) => s + Math.min(0, t.profit_loss || 0), 0);
    const lossUsed = Math.abs(todayLoss);
    const remaining = dailyLossLimit - lossUsed;

    // Calculate max position size: remaining / (avg stop loss in pips * pip value)
    const allTrades = db.prepare(
      "SELECT * FROM trades WHERE account_id = ? AND status = 'closed' AND stop_loss IS NOT NULL"
    ).all(account.id);

    let avgStopPips = 30; // default assumption
    if (allTrades.length > 0) {
      const stops = allTrades.map(t => {
        const entry = t.entry_price || 0;
        const sl = t.stop_loss || 0;
        if (!entry || !sl) return null;
        return t.type === 'buy' ? entry - sl : sl - entry;
      }).filter(Boolean);
      if (stops.length > 0) avgStopPips = stops.reduce((a, b) => a + b, 0) / stops.length;
    }

    const pipValue = 10; // $10 per pip for 1 standard lot (configurable)
    const riskPerTrade = remaining * 0.25; // use max 25% of remaining for next trade
    let maxLots = (riskPerTrade / (avgStopPips * pipValue)).toFixed(2);
    maxLots = Math.max(0.01, parseFloat(maxLots));

    // Apply AI risk multiplier
    const safeLots = (maxLots * riskMultiplier).toFixed(2);
    const lotsAdjusted = parseFloat(safeLots) !== maxLots;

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
      maxLotsRaw: maxLots,
      riskMultiplier,
      recommendedLots: parseFloat(safeLots),
      lotsAdjusted,
      riskLevel,
      message: lotsAdjusted
        ? `AI reduces max size to ${safeLots} lots (${(riskMultiplier * 100).toFixed(0)}% of raw limit) for safety.`
        : `Full size allowed: up to ${safeLots} lots based on remaining drawdown.`,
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
- Risk multiplier: ${((guardrail?.risk_multiplier || 1.0) * 100).toFixed(0)}%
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

module.exports = router;
module.exports.getStatusPayload = getStatusPayload;
module.exports.setWsBroadcast = setWsBroadcast;
