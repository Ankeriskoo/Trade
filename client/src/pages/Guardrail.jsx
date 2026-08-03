import { useState, useEffect } from 'react';
import { getAIStatus, lockTrading, unlockTrading } from '../api';
import useAIWebSocket from '../hooks/useAIWebSocket';

const MINDSET_COLORS = {
  focused: 'emerald', calm: 'emerald', neutral: 'amber',
  frustrated: 'orange', revenge: 'red', greedy: 'purple', fearful: 'blue',
};

export default function Guardrail() {
  // Real-time AI status via WebSocket
  const { aiStatus: wsStatus, connected } = useAIWebSocket();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [locking, setLocking] = useState(false);
  const [showTiltModal, setShowTiltModal] = useState(false);
  const [tiltDismissed, setTiltDismissed] = useState(false);

  // Sync WebSocket status into local state
  useEffect(() => {
    if (wsStatus) {
      setStatus(wsStatus);
      setLoading(false);
      // Auto-show tilt modal for critical risk, but only once per session
      if (!tiltDismissed && wsStatus.guardrail?.riskMultiplier <= 0.5
        && wsStatus.recommendations?.some(r => r.type === 'critical')) {
        setShowTiltModal(true);
      }
    }
  }, [wsStatus, tiltDismissed]);

  // HTTP fallback: fetch once on mount, then WebSocket takes over
  useEffect(() => {
    let resolved = false;
    const safetyTimer = setTimeout(() => { if (!resolved) { setLoading(false); resolved = true; } }, 8000);
    getAIStatus()
      .then(s => { if (!wsStatus && !resolved) { setStatus(s); setLoading(false); resolved = true; } })
      .catch(() => { if (!resolved) { setLoading(false); resolved = true; } });
    return () => clearTimeout(safetyTimer);
  }, []);

  const handleLock = async (minutes) => {
    setLocking(true);
    try { await lockTrading(minutes); setShowTiltModal(false); } catch {}
    setLocking(false);
  };

  const handleUnlock = async () => {
    setLocking(true);
    try { await unlockTrading(); } catch {}
    setLocking(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="w-8 h-8 border-2 border-gold-500/30 border-t-gold-500 rounded-full animate-spin" />
      </div>
    );
  }

  const { mindset, riskScore, consecutiveLosses, todayTrades, recommendations, guardrail, emotionConnection } = status || {};
  const locked = guardrail?.locked;
  const riskColor = riskScore < 30 ? 'emerald' : riskScore < 60 ? 'amber' : 'red';
  const multiplier = guardrail?.riskMultiplier ?? 1.0;
  const multiplierColor = multiplier >= 1.0 ? 'emerald' : multiplier >= 0.6 ? 'amber' : 'red';
  
  const dismissTilt = () => { setShowTiltModal(false); setTiltDismissed(true); };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Tilt Warning Modal */}
      {showTiltModal && !locked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="oled-card border-2 border-red-500/40 p-6 max-w-md w-full animate-slide-up">
            <div className="text-center mb-4">
              <span className="text-4xl">🚨</span>
              <h2 className="text-lg font-bold text-red-400 mt-2">AI Tilt Shield Alert</h2>
              <p className="text-dark-300 text-xs mt-1">
                AI Risk Manager detected elevated tilt risk from your recent journal entries and trading patterns.
              </p>
            </div>

            {/* Risk breakdown */}
            <div className="space-y-2 mb-5">
              {emotionConnection?.active && (
                <div className="flex items-center justify-between bg-red-500/10 rounded-lg p-3 border border-red-500/20">
                  <span className="text-xs text-dark-300">Journal Emotion</span>
                  <span className={`text-xs font-bold text-${MINDSET_COLORS[emotionConnection.lastEmotion] || 'amber'}-400`}>
                    {emotionConnection.lastEmotion?.toUpperCase()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
                <span className="text-xs text-dark-300">Risk Multiplier</span>
                <span className={`font-mono text-sm font-bold text-${multiplierColor}-400`}>
                  {(multiplier * 100).toFixed(0)}% of max size
                </span>
              </div>
              <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
                <span className="text-xs text-dark-300">Consecutive Losses</span>
                <span className="font-mono text-sm font-bold text-red-400">{consecutiveLosses || 0}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button onClick={() => handleLock(15)} disabled={locking}
                className="flex-1 btn-3d btn-3d-sm text-xs bg-red-500/20 border-red-500/30 text-red-400">
                🔒 Lock 15 min
              </button>
              <button onClick={dismissTilt}
                className="flex-1 btn-3d btn-3d-secondary btn-3d-sm text-xs">
                I&apos;m in control
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white tracking-tight">
          🛡️ Live Guardrail
        </h1>
        <div className="flex items-center gap-2">
          {locked && (
            <button onClick={handleUnlock} disabled={locking}
              className="btn-3d btn-3d-primary btn-3d-sm text-xs">
              🔓 Unlock Now
            </button>
          )}
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-dark-600'}`}
            title={connected ? 'WebSocket Live' : 'Polling fallback'} />
        </div>
      </div>

      {/* Risk Score Gauge */}
      <div className="oled-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white">AI Risk Score</h2>
          <span className={`font-mono text-lg font-bold text-${riskColor}-400`}>
            {riskScore}/100
          </span>
        </div>
        <div className="guardrail-bar h-4 rounded-full bg-dark-800/80 mb-2">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              riskColor === 'emerald' ? 'bg-emerald-500' : riskColor === 'amber' ? 'bg-amber-500' : 'bg-red-500'
            }`}
            style={{ width: `${riskScore}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-dark-400">
          <span>Safe</span><span>Caution</span><span>Danger</span>
        </div>
      </div>

      {/* Emotion → Guardrail Connection Panel */}
      <div className="oled-card p-5 border border-purple-500/20">
        <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
          <span className="text-purple-400">🔗</span> Emotion → Guardrail Link
        </h2>
        {emotionConnection?.active ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-red-500/10 rounded-lg p-3 border border-red-500/20">
              <div className="flex items-center gap-2">
                <span className="text-lg">{mindset?.emoji}</span>
                <div>
                  <p className="text-xs text-white font-medium">
                    {emotionConnection.lastEmotion?.toUpperCase()} detected via Journal
                  </p>
                  <p className="text-[10px] text-dark-400">
                    {emotionConnection.emotionAgeMinutes}m ago · expires in {emotionConnection.expiresInMinutes}m
                  </p>
                </div>
              </div>
              <span className={`font-mono text-sm font-bold text-red-400`}>
                ↓ {(100 - multiplier * 100).toFixed(0)}% size
              </span>
            </div>

            {/* Risk Multiplier Meter */}
            <div>
              <div className="flex justify-between text-[10px] text-dark-400 mb-1">
                <span>Position Size Allowed</span>
                <span className={`font-mono font-bold text-${multiplierColor}-400`}>
                  {(multiplier * 100).toFixed(0)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-dark-800/80">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    multiplierColor === 'emerald' ? 'bg-emerald-500' :
                    multiplierColor === 'amber' ? 'bg-amber-500' : 'bg-red-500'
                  }`}
                  style={{ width: `${multiplier * 100}%` }}
                />
              </div>
            </div>

            <p className="text-[10px] text-dark-400 bg-dark-800/50 rounded p-2">
              💡 Negative emotions detected in your journal automatically reduce your allowed
              position size. Stay calm and journal regularly to keep {multiplier < 1 ? 'full' : 'optimal'} trading capacity.
            </p>
          </div>
        ) : (
          <div className="text-center py-4">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-2">
              <span className="text-lg">🟢</span>
            </div>
            <p className="text-xs text-emerald-400 font-medium">No negative emotions active</p>
            <p className="text-[10px] text-dark-400 mt-1">
              Full position size authorized. Journal entries show a clean emotional state.
            </p>
          </div>
        )}
      </div>

      {/* Mindset + Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="oled-card p-4 text-center">
          <p className="text-dark-400 text-[10px] uppercase tracking-wider mb-1">AI Mindset</p>
          <p className="text-2xl mb-1">{mindset?.emoji || '🟡'}</p>
          <p className={`text-sm font-bold text-${mindset?.color || 'amber'}-400`}>
            {locked ? '🔒 LOCKED' : mindset?.label || 'Neutral'}
          </p>
        </div>
        <div className="oled-card p-4 text-center">
          <p className="text-dark-400 text-[10px] uppercase tracking-wider mb-1">Consecutive Losses</p>
          <p className={`text-2xl font-mono font-bold ${consecutiveLosses >= 3 ? 'text-red-400' : consecutiveLosses >= 2 ? 'text-amber-400' : 'text-emerald-400'}`}>
            {consecutiveLosses || 0}
          </p>
        </div>
        <div className="oled-card p-4 text-center">
          <p className="text-dark-400 text-[10px] uppercase tracking-wider mb-1">Today&apos;s Trades</p>
          <p className="text-2xl font-mono font-bold text-white">{todayTrades || 0}</p>
        </div>
      </div>

      {/* Recommendations */}
      {recommendations?.length > 0 && (
        <div className="oled-card p-5 border border-amber-500/20">
          <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span className="text-amber-400">🤖</span> AI Recommendations
          </h2>
          <div className="space-y-2">
            {recommendations.map((rec, i) => (
              <div key={i} className={`flex items-start gap-3 p-3 rounded-lg ${
                rec.type === 'critical' ? 'bg-red-500/10 border border-red-500/20' :
                rec.type === 'warning' ? 'bg-amber-500/10 border border-amber-500/20' :
                'bg-blue-500/10 border border-blue-500/20'
              }`}>
                <span className="text-sm mt-0.5">
                  {rec.type === 'critical' ? '🚨' : rec.type === 'warning' ? '⚠️' : 'ℹ️'}
                </span>
                <div className="flex-1">
                  <p className="text-xs text-white font-medium">{rec.text}</p>
                  {rec.action === 'lock' && (
                    <button onClick={() => handleLock(30)} disabled={locking}
                      className="mt-2 text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 px-3 py-1 rounded-full border border-red-500/30 hover:bg-red-500/30 transition-colors">
                      🔒 Lock for 30 min
                    </button>
                  )}
                  {rec.action === 'reduce_size' && multiplier < 1 && (
                    <p className="mt-1 text-[10px] text-amber-400">
                      ✅ Auto-applied: position size reduced to {(multiplier * 100).toFixed(0)}% by Journal Guardrail
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tilt Shield */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-red-400">⛔</span> Emergency Tilt Shield
        </h2>
        <p className="text-xs text-dark-400 mb-4">
          Lock trading temporarily to prevent emotional decisions. The AI monitors your journal
          entries and auto-triggers the shield when revenge or extreme frustration is detected.
        </p>
        <div className="flex flex-wrap gap-2">
          {[15, 30, 60].map(min => (
            <button key={min} onClick={() => handleLock(min)} disabled={locking || locked}
              className="btn-3d btn-3d-secondary btn-3d-sm text-xs">
              🔒 {min} min
            </button>
          ))}
          <button onClick={() => handleLock(180)} disabled={locking || locked}
            className="btn-3d btn-3d-secondary btn-3d-sm text-xs bg-red-500/10 border-red-500/30 text-red-400">
              🔒 Rest of Day
            </button>
        </div>
        {locked && (
          <p className="mt-3 text-xs text-amber-400">
            ⏳ Locked until {new Date(guardrail.lockedUntil).toLocaleTimeString()}
          </p>
        )}
      </div>
    </div>
  );
}
