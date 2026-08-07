import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { getAIStatus, getPropCoach, analyzeJournal, lockTrading, unlockTrading } from '../api';
import useAIWebSocket from '../hooks/useAIWebSocket';

const AIContext = createContext(null);

/**
 * Central AI State — the single source of truth for the AI guardrail engine.
 *
 * Holds (with safe defaults so the UI never breaks):
 *   riskMultiplier   (default 1.0)
 *   maxSafeLots      (calculated dynamically from the prop account × multiplier)
 *   isTradingLocked  (boolean)
 *   survivalOdds     (0–100, from the latest AI evaluation)
 *   aiAdvice         (latest AI string)
 *   currentEmotion   (Calm / FOMO / Revenge / Greed / Anxiety …)
 *
 * Owns the one WebSocket connection to the AI status stream, mirrors it into
 * `status`, and exposes `analyzeJournal(text)` which posts the raw voice/text
 * entry to the Cloudflare Worker (via the backend) and applies the verdict
 * to central state IMMEDIATELY — components re-render without waiting for
 * the WS round-trip. If the worker errors, the server falls back to local
 * analysis and the UI keeps working.
 */
export function AIProvider({ children }) {
  const { aiStatus: wsStatus, connected } = useAIWebSocket();
  const [status, setStatus] = useState(null);
  const [coach, setCoach] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null); // timestamp of the last successful AI fetch
  const [aiSource, setAiSource] = useState(null);      // 'worker' | 'local' | null

  const refresh = useCallback(() => {
    getAIStatus()
      .then(s => { setStatus(s); setLastSyncAt(Date.now()); })
      .catch(() => {});
    getPropCoach().then(setCoach).catch(() => {});
  }, []);

  // Initial load + periodic refresh (covers the WS polling fallback path)
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Live WebSocket updates are the primary source once connected
  useEffect(() => {
    if (wsStatus) setStatus(wsStatus);
  }, [wsStatus]);

  // ── Central AI State (derived, always-safe defaults) ──────────────
  const guardrail = status?.guardrail || {};
  const riskMultiplier = (typeof guardrail.riskMultiplier === 'number' && Number.isFinite(guardrail.riskMultiplier))
    ? guardrail.riskMultiplier
    : 1.0;
  const isTradingLocked = !!guardrail.locked;
  // NOTE: null means "no data yet" — never invent scary placeholder numbers.
  // The UI renders '--' with a Connect Account CTA instead of 50% / 0.01 lots.
  const survivalOddsRaw = status?.survivalOdds;
  const survivalOdds = (survivalOddsRaw != null && Number.isFinite(Number(survivalOddsRaw)))
    ? Number(survivalOddsRaw)
    : null;
  const aiAdvice = status?.aiAdvice || '';
  const currentEmotion = status?.currentEmotion
    || status?.emotionConnection?.lastEmotion
    || status?.mindsetKey
    || 'neutral';
  const maxSafeLots = (typeof status?.maxSafeLots === 'number' && Number.isFinite(status.maxSafeLots))
    ? status.maxSafeLots
    : (typeof coach?.recommendedLots === 'number' ? coach.recommendedLots : null);
  // True when the AI engine has real data to show (prop account connected or analysis run).
  const hasPropData = survivalOdds != null || maxSafeLots != null;

  // ── Actions ───────────────────────────────────────────────────────
  const applyAnalysis = useCallback((res) => {
    // Track the analysis source outside the state updater (updaters must stay pure)
    if (res.source) setAiSource(res.source);
    setStatus(prev => {
      const next = { ...(prev || {}) };
      const g = { ...(prev?.guardrail || {}) };

      if (typeof res.riskMultiplier === 'number') g.riskMultiplier = res.riskMultiplier;
      if (res.lockTrading) {
        g.locked = true;
        // Prefer the server-computed lock window (autoLockMinutes), fall back to 30 min
        g.lockedUntil = res.lockedUntil || new Date(Date.now() + 30 * 60000).toISOString();
      }
      next.guardrail = g;

      if (res.aiAdvice) next.aiAdvice = res.aiAdvice;
      if (res.survivalOdds != null) next.survivalOdds = Number(res.survivalOdds);
      if (res.emotionKey) {
        next.currentEmotion = res.emotionKey;
        next.mindsetKey = res.emotionKey;
        next.mindset = {
          emoji: '🟡',
          label: capitalize(res.emotionKey),
          color: 'amber',
        };
        next.emotionConnection = {
          active: true,
          lastEmotion: res.emotionKey,
          lastEmotionAt: new Date().toISOString(),
          emotionAgeMinutes: 0,
          expiresInMinutes: 60,
        };
      }
      return next;
    });
  }, []);

  /**
   * Sends the raw journal text (typed or voice-transcribed) to the Cloudflare
   * Worker guardrail engine and updates the Central AI State immediately.
   * Returns the analysis result, or null on failure (graceful fallback).
   */
  const runAnalysis = useCallback(async (text) => {
    if (!text || !text.trim()) return null;
    setAnalyzing(true);
    try {
      const res = await analyzeJournal({ text });
      if (res && typeof res === 'object') {
        applyAnalysis(res);
        refresh(); // pull the freshest server payload (guardrail + maxSafeLots)
      }
      return res;
    } catch (err) {
      console.warn('[AIContext] Journal analysis failed — keeping safe defaults:', err?.message || err);
      return null;
    } finally {
      setAnalyzing(false);
    }
  }, [applyAnalysis, refresh]);

  const lock = useCallback(async (minutes = 15) => {
    try { await lockTrading(minutes); refresh(); } catch { /* ignore */ }
  }, [refresh]);

  const unlock = useCallback(async () => {
    try { await unlockTrading(); refresh(); } catch { /* ignore */ }
  }, [refresh]);

  const value = useMemo(() => ({
    status,
    connected,
    coach,
    analyzing,
    // Central AI State
    riskMultiplier,
    maxSafeLots,
    isTradingLocked,
    survivalOdds,
    aiAdvice,
    currentEmotion,
    // AI availability metadata (offline indicator + cached-data tooltips)
    aiSource,
    lastSyncAt,
    hasPropData,
    // Actions
    analyzeJournal: runAnalysis,
    lock,
    unlock,
    refresh,
    // Convenience passthrough from the full status payload
    mindset: status?.mindset,
    mindsetKey: status?.mindsetKey,
    riskScore: status?.riskScore,
    consecutiveLosses: status?.consecutiveLosses,
    todayTrades: status?.todayTrades,
    recommendations: status?.recommendations || [],
    emotionConnection: status?.emotionConnection,
    planViolations: status?.planViolations || [],
  }), [
    status, connected, coach, analyzing,
    riskMultiplier, maxSafeLots, isTradingLocked, survivalOdds, aiAdvice, currentEmotion,
    aiSource, lastSyncAt, hasPropData,
    runAnalysis, lock, unlock, refresh,
  ]);

  return <AIContext.Provider value={value}>{children}</AIContext.Provider>;
}

function capitalize(str) {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function useAIContext() {
  return useContext(AIContext);
}
