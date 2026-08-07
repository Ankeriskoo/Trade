// ── AI Service ────────────────────────────────────────────────────────
// Connects to the Cloudflare Worker proxy for AI (Gemini) responses.
// No local API keys needed — the worker handles authentication.
// The worker acts as the CENTRAL AI MANAGER / GUARDRAIL ENGINE:
//   POST { text } → { emotion, riskMultiplier, aiAdvice, lockTrading, survivalOdds }

const WORKER_URL = 'https://muddy-lab-8fb2.adrianfecko20.workers.dev';

// Emotion keys understood by the guardrail engine & UI
const VALID_EMOTIONS = ['calm', 'focused', 'neutral', 'frustrated', 'revenge', 'greedy', 'fearful', 'anxious'];

// ── Local keyword fallback (offline-safe, mirrors historical engine) ──
const EMOTION_KEYWORDS = {
  frustrated: ['frustrated', 'angry', 'upset', 'annoyed', 'mad', 'rage', 'tilt'],
  greedy: ['greedy', 'fomo', 'chasing', 'overconfident', 'rushed', 'impulsive'],
  fearful: ['scared', 'fear', 'anxious', 'nervous', 'hesitant', 'uncertain', 'doubt'],
  revenge: ['revenge', 'get back', 'lost it all', 'make it back'],
  calm: ['calm', 'patient', 'waited', 'discipline', 'plan', 'followed'],
  focused: ['focused', 'confident', 'clear', 'sharp', 'good trade', 'setup'],
};

const TAG_KEYWORDS = {
  '#FOMO': ['fomo', 'missed out', 'late entry', 'chased'],
  '#Chasing': ['chased', 'chasing', 'rushed in', 'jumped in'],
  '#PlanFollowed': ['followed plan', 'by the plan', 'discipline', 'stuck to'],
  '#Impulsive': ['impulsive', 'didnt think', 'just entered', 'no plan'],
  '#Overtrading': ['overtrading', 'too many trades', 'couldnt stop'],
  '#Revenge': ['revenge', 'get back', 'make up for'],
  '#GoodSetup': ['good setup', 'perfect setup', 'a+', 'textbook'],
  '#Frustrated': ['frustrated', 'angry', 'upset', 'annoyed', 'mad', 'rage', 'tilt'],
};

const EMOTION_RISK = {
  revenge: { multiplier: 0.0, lockMinutes: 30, advice: 'Revenge trading detected — zero-size enforced and trading locked for 30 minutes.' },
  frustrated: { multiplier: 0.5, lockMinutes: null, advice: 'Frustration detected — position size reduced to 50%.' },
  greedy: { multiplier: 0.6, lockMinutes: null, advice: 'Greed signals detected — position size reduced to 60%.' },
  fearful: { multiplier: 0.7, lockMinutes: null, advice: 'Fear detected — position size reduced to 70%.' },
  anxious: { multiplier: 0.7, lockMinutes: null, advice: 'Anxiety detected — take a breath and reduce position size.' },
  calm: { multiplier: 1.0, lockMinutes: null, advice: 'Emotions reset to baseline — full size authorized.' },
  focused: { multiplier: 1.0, lockMinutes: null, advice: 'Positive mindset — full size authorized.' },
  neutral: { multiplier: 1.0, lockMinutes: null, advice: 'Neutral emotional state detected.' },
};

/**
 * Sends text to the Cloudflare Worker proxy and returns the AI response.
 * The worker expects { text: string } and returns the AI JSON directly.
 *
 * @param {string} text - The user's message / prompt
 * @returns {Promise<object>} The parsed JSON response from the worker
 */
async function callWorker(text) {
  if (!text || !text.trim()) {
    throw Object.assign(new Error('Prompt is required'), { code: 'INVALID_INPUT' });
  }

  const response = await fetch(WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.trim() }),
    // 30s cap so a stalled worker never blocks the journal/chat flow for a minute
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    let errorMsg = `Worker error: HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody.error) errorMsg = errBody.error;
    } catch { /* use default */ }
    throw Object.assign(new Error(errorMsg), { code: 'API_ERROR', status: response.status });
  }

  const data = await response.json();
  return data;
}

/**
 * Offline keyword-based analysis. Guaranteed to never throw, so the
 * journal flow always completes even with no network / worker.
 */
function localFallbackAnalysis(text) {
  const lower = (text || '').toLowerCase();

  let emotion = 'neutral';
  let matches = 0;
  for (const [key, words] of Object.entries(EMOTION_KEYWORDS)) {
    const count = words.filter(w => lower.includes(w)).length;
    if (count > matches) { matches = count; emotion = key; }
  }

  const tags = [];
  for (const [tag, words] of Object.entries(TAG_KEYWORDS)) {
    if (words.some(w => lower.includes(w))) tags.push(tag);
  }

  const impact = EMOTION_RISK[emotion] || EMOTION_RISK.neutral;
  return {
    emotion,
    tags,
    confidence: Math.min(matches * 20, 100),
    riskMultiplier: impact.multiplier,
    aiAdvice: impact.advice,
    lockTrading: !!impact.lockMinutes,
    autoLockMinutes: impact.lockMinutes,
    survivalOdds: emotion === 'calm' || emotion === 'focused' ? 65 : 45,
    source: 'local',
  };
}

/**
 * Sends a journal entry (text or voice transcription) to the Cloudflare
 * Worker guardrail engine and returns the parsed verdict:
 *   { emotion, riskMultiplier, aiAdvice, lockTrading, survivalOdds, tags }
 * The response is normalized defensively — the worker may return strict JSON,
 * a JSON string, or free-form prose. Any malformed reply falls back to local
 * keyword analysis instead of crashing.
 */
async function analyzeJournal(text) {
  const prompt = [
    'You are the AI guardrail engine for a prop trading journal app. Analyze the trader journal entry below.',
    'Reply with ONLY a valid JSON object (no markdown fences, no extra text) using EXACTLY these keys:',
    '{"emotion": "calm"|"focused"|"neutral"|"frustrated"|"revenge"|"greedy"|"fearful"|"anxious", "riskMultiplier": 0.0-1.0, "aiAdvice": "short actionable advice string", "lockTrading": true|false, "survivalOdds": 0-100}',
    'Journal entry: "' + String(text).slice(0, 4000) + '"',
  ].join('\n');

  const data = await callWorker(prompt);
  return normalizeAnalysis(data, text);
}

/** Defensively coerce any worker reply into a valid guardrail verdict. */
function normalizeAnalysis(data, rawText) {
  const fallback = localFallbackAnalysis(rawText);
  let obj = data;

  // String payload → try JSON, else treat as free-form advice
  if (typeof data === 'string') {
    const candidate = extractJson(data);
    try { obj = candidate ? JSON.parse(candidate) : { aiAdvice: data }; }
    catch { obj = { aiAdvice: data }; }
  } else if (data && typeof data === 'object') {
    // Chat-style wrapper (text/content/reply) → look for embedded JSON
    for (const k of ['text', 'content', 'reply', 'response']) {
      if (typeof data[k] === 'string') {
        const candidate = extractJson(data[k]);
        if (candidate) {
          try { obj = JSON.parse(candidate); break; } catch { /* keep raw */ }
        }
      }
    }
  }

  const raw = obj && typeof obj === 'object' ? obj : {};
  const emotionRaw = String(raw.emotion || raw.emotionKey || '').trim().toLowerCase();
  const emotion = VALID_EMOTIONS.includes(emotionRaw) ? emotionRaw : fallback.emotion;

  const riskRaw = parseFloat(raw.riskMultiplier ?? raw.risk_multiplier ?? NaN);
  const riskMultiplier = Number.isFinite(riskRaw)
    ? Math.max(0, Math.min(1, riskRaw))
    : fallback.riskMultiplier;

  const lockTrading = typeof raw.lockTrading === 'boolean'
    ? raw.lockTrading
    : Boolean(raw.lockTrading || raw.lock_trading || fallback.lockTrading);

  const oddsRaw = parseFloat(raw.survivalOdds ?? raw.survival_odds ?? NaN);
  const survivalOdds = Number.isFinite(oddsRaw)
    ? Math.max(0, Math.min(100, oddsRaw))
    : fallback.survivalOdds;

  const aiAdvice = String(raw.aiAdvice || raw.advice || '').trim() || fallback.aiAdvice;

  return {
    emotion,
    tags: Array.isArray(raw.tags) ? raw.tags.filter(t => typeof t === 'string') : fallback.tags,
    confidence: Number.isFinite(Number(raw.confidence)) ? Math.min(100, Math.max(0, Number(raw.confidence))) : 95,
    riskMultiplier,
    aiAdvice,
    lockTrading,
    survivalOdds,
    autoLockMinutes: Number.isFinite(Number(raw.autoLockMinutes)) && Number(raw.autoLockMinutes) > 0 ? Number(raw.autoLockMinutes) : 30,
    source: 'worker',
  };
}

/** Pulls the first balanced JSON object out of a possibly-noisy string. */
function extractJson(str) {
  const start = str.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < str.length; i++) {
    const ch = str[i];
    if (escape) { escape = false; continue; }
    if (ch === '\\') { escape = true; continue; }
    if (ch === '"') inString = !inString;
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return str.slice(start, i + 1);
    }
  }
  return null;
}

module.exports = { callWorker, analyzeJournal, localFallbackAnalysis, normalizeAnalysis, extractJson };
