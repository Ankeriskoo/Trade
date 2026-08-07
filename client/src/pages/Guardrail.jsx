import { useState, useEffect, useRef } from 'react';
import { geminiChatStream, getChatMessages, addChatMessage, clearChatMessages } from '../api';
import { useAIContext } from '../context/AIContext';
import { useLanguage } from '../context/LanguageContext';
import { usePlan } from '../hooks/usePlan';
import UnlockGuardrailModal from '../components/UnlockGuardrailModal';
import ProBadge from '../components/ProBadge';

const MINDSET_COLORS = {
  focused: 'emerald', calm: 'emerald', neutral: 'amber',
  frustrated: 'orange', revenge: 'red', greedy: 'purple', fearful: 'blue',
};

export default function Guardrail() {
  const { t } = useLanguage();
  const { isPro } = usePlan();
  // Central AI State — single source of truth (WebSocket stream + polling + journal verdicts)
  const { status, connected, lock } = useAIContext();
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [locking, setLocking] = useState(false);
  const [showTiltModal, setShowTiltModal] = useState(false);
  const [tiltDismissed, setTiltDismissed] = useState(false);

  // Gemini Chat state
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState(null);
  const chatEndRef = useRef(null);

  // Load persisted chat messages on mount
  useEffect(() => {
    getChatMessages()
      .then((msgs) => {
        if (Array.isArray(msgs) && msgs.length > 0) {
          setChatMessages(msgs.map(m => ({ role: m.role, text: m.text })));
        }
      })
      .catch(() => {});
  }, []);

  // Auto-scroll when new messages arrive
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  // Clear loading once the central AI state arrives
  useEffect(() => {
    if (status) setLoading(false);
  }, [status]);

  // Auto-show tilt modal for critical risk, but only once per session
  useEffect(() => {
    if (!tiltDismissed && status?.guardrail?.riskMultiplier <= 0.5
      && status?.recommendations?.some(r => r.type === 'critical')) {
      setShowTiltModal(true);
    }
  }, [status, tiltDismissed]);

  // Safety timer so the page never blocks on a dead backend
  useEffect(() => {
    const safetyTimer = setTimeout(() => setLoading(false), 8000);
    return () => clearTimeout(safetyTimer);
  }, []);

  const handleLock = async (minutes) => {
    setLocking(true);
    try { await lock(minutes); setShowTiltModal(false); } catch {}
    setLocking(false);
  };

  const handleUnlock = () => {
    setShowUnlockModal(true);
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
    <div className="space-y-4 animate-fade-in pb-24 md:pb-8">
      {/* Tilt Warning Modal */}
      {showTiltModal && !locked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="oled-card border-2 border-red-500/40 p-6 max-w-md w-full animate-slide-up">
            <div className="text-center mb-4">
              <span className="text-4xl">🚨</span>
              <h2 className="text-lg font-bold text-red-400 mt-2">{t('aiTiltShieldAlert')}</h2>
              <p className="text-dark-300 text-xs mt-1">
                {t('aiTiltShieldDesc')}
              </p>
            </div>

            {/* Risk breakdown */}
            <div className="space-y-2 mb-5">
              {emotionConnection?.active && (
                <div className="flex items-center justify-between bg-red-500/10 rounded-lg p-3 border border-red-500/20">
                  <span className="text-xs text-dark-300">{t('journalEmotion')}</span>
                  <span className={`text-xs font-bold text-${MINDSET_COLORS[emotionConnection.lastEmotion] || 'amber'}-400`}>
                    {emotionConnection.lastEmotion?.toUpperCase()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
                <span className="text-xs text-dark-300">{t('riskMultiplierLabel')}</span>
                <span className={`font-mono text-sm font-bold text-${multiplierColor}-400`}>
                  {(multiplier * 100).toFixed(0)}% {t('ofMaxSize')}
                </span>
              </div>
              <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
                <span className="text-xs text-dark-300">{t('consecutiveLossesShort')}</span>
                <span className="font-mono text-sm font-bold text-red-400">{consecutiveLosses || 0}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button onClick={() => handleLock(15)} disabled={locking}
                className="flex-1 btn-3d btn-3d-sm text-xs bg-red-500/20 border-red-500/30 text-red-400">
                {t('lockMinutes').replace('{min}', '15')}
              </button>
              <button onClick={dismissTilt}
                className="flex-1 btn-3d btn-3d-secondary btn-3d-sm text-xs">
                {t('imInControl')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white tracking-tight">
          🛡️ {t('guardrailLive')}
        </h1>
        <div className="flex items-center gap-2">
          {locked && (
            <button onClick={handleUnlock}
              className="btn-3d btn-3d-primary btn-3d-sm text-xs">
              {t('unlockNow')}
            </button>
          )}
          <span
            className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-dark-500'}`}
            title={connected ? 'Live' : t('aiOffline')}
          />
        </div>
      </div>

      {/* Risk Score Gauge */}
      <div className="oled-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white">{t('aiRiskScore')}</h2>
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
          <span>{t('safe')}</span><span>{t('caution')}</span><span>{t('danger')}</span>
        </div>
      </div>

      {/* Emotion → Guardrail Connection Panel */}
      <div className="oled-card p-5 border border-purple-500/20">
        <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
          <span className="text-purple-400">🔗</span> {t('emotionGuardrailLink')}
        </h2>
        {emotionConnection?.active ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-red-500/10 rounded-lg p-3 border border-red-500/20">
              <div className="flex items-center gap-2">
                <span className="text-lg">{mindset?.emoji}</span>
                <div>
                  <p className="text-xs text-white font-medium">
                    {t('detectedViaJournal').replace('{emotion}', emotionConnection.lastEmotion?.toUpperCase())}
                  </p>
                  <p className="text-[10px] text-dark-400">
                    {t('emotionAgeLabel').replace('{age}', emotionConnection.emotionAgeMinutes).replace('{expires}', emotionConnection.expiresInMinutes)}
                  </p>
                </div>
              </div>
              <span className={`font-mono text-sm font-bold text-red-400`}>
                {t('sizeReduction').replace('{pct}', (100 - multiplier * 100).toFixed(0))}
              </span>
            </div>

            {/* Risk Multiplier Meter */}
            <div>
              <div className="flex justify-between text-[10px] text-dark-400 mb-1">
                <span>{t('positionSizeAllowed')}</span>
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
              {t('negativeEmotionsHint').replace('{capacity}', multiplier < 1 ? `${(multiplier * 100).toFixed(0)}%` : 'full')}
            </p>
          </div>
        ) : (
          <div className="text-center py-4">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-2">
              <span className="text-lg">🟢</span>
            </div>
            <p className="text-xs text-emerald-400 font-medium">{t('noNegativeEmotions')}</p>
            <p className="text-[10px] text-dark-400 mt-1">
              {t('cleanEmotionalState')}
            </p>
          </div>
        )}
      </div>

      {/* Mindset + Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="oled-card p-4 text-center">
          <p className="text-dark-400 text-[10px] uppercase tracking-wider mb-1">{t('aiMindset')}</p>
          <p className="text-2xl mb-1">{mindset?.emoji || '🟡'}</p>
          <p className={`text-sm font-bold text-${mindset?.color || 'amber'}-400`}>
            {locked ? t('lockedBadge') : mindset?.label || t('neutralLabel')}
          </p>
        </div>
        <div className="oled-card p-4 text-center">
          <p className="text-dark-400 text-[10px] uppercase tracking-wider mb-1">{t('consecutiveLossesShort')}</p>
          <p className={`text-2xl font-mono font-bold ${consecutiveLosses >= 3 ? 'text-red-400' : consecutiveLosses >= 2 ? 'text-amber-400' : 'text-emerald-400'}`}>
            {consecutiveLosses || 0}
          </p>
        </div>
        <div className="oled-card p-4 text-center">
          <p className="text-dark-400 text-[10px] uppercase tracking-wider mb-1">{t('tradesToday')}</p>
          <p className="text-2xl font-mono font-bold text-white">{todayTrades || 0}</p>
        </div>
      </div>

      {/* Recommendations */}
      {recommendations?.length > 0 && (
        <div className="oled-card p-5 border border-amber-500/20">
          <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span className="text-amber-400">🤖</span> {t('aiRecommendations')}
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
                      {t('lockFor30Min')}
                    </button>
                  )}
                  {rec.action === 'reduce_size' && multiplier < 1 && (
                    <p className="mt-1 text-[10px] text-amber-400">
                      {t('autoAppliedPositionReduced').replace('{pct}', (multiplier * 100).toFixed(0))}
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
          <span className="text-red-400">⛔</span> {t('emergencyTiltShield')}
        </h2>
        <p className="text-xs text-dark-400 mb-4">
          {t('emergencyTiltShieldDesc')}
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
              {t('restOfDay')}
            </button>
        </div>          {locked && (
          <p className="mt-3 text-xs text-amber-400">
            {t('lockedUntil').replace('{time}', new Date(guardrail.lockedUntil).toLocaleTimeString())}
          </p>
        )}
      </div>

      {/* AI Coach Chat */}
      <div className="oled-card p-5">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <span className="text-indigo-400">🧠</span> {t('aiCoach')}
            {!isPro && <ProBadge featureLabel={t('aiCoach')} />}
          </h2>
          {chatMessages.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  const md = chatMessages
                    .map(m => `### ${m.role === 'user' ? '🧑 You' : '🤖 AI Coach'}\n\n${m.text}\n`)
                    .join('\n---\n\n');
                  const header = `# TradeTracker AI Coach Chat\n\n**Exported:** ${new Date().toLocaleString()}\n\n---\n\n`;
                  const blob = new Blob([header + md], { type: 'text/markdown' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `ai-coach-chat-${new Date().toISOString().slice(0, 10)}.md`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                title={t('exportChat')}
                className="btn-3d btn-3d-secondary btn-3d-sm p-1.5 text-xs"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </button>
              <button
                onClick={async () => {
                  try { await clearChatMessages(); } catch {}
                  setChatMessages([]);
                  setChatError(null);
                }}
                title={t('clearChat')}
                className="btn-3d btn-3d-secondary btn-3d-sm p-1.5 text-xs"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          )}
        </div>
        <p className="text-xs text-dark-400 mb-4">{t('aiCoachSubtitle')}</p>

        {/* Chat messages */}
        {chatMessages.length > 0 && (
          <div className="space-y-3 mb-4 max-h-80 overflow-y-auto pr-1">
            {chatMessages.map((msg, i) => (
              <div
                key={i}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                    msg.role === 'user'
                      ? 'bg-indigo-500/20 border border-indigo-500/30 text-white'
                      : 'bg-dark-800/80 border border-dark-700 text-dark-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="flex justify-start">
                <div className="bg-dark-800/80 border border-dark-700 rounded-2xl px-4 py-3">
                  <div className="flex items-center gap-2 text-dark-400 text-sm">
                    <div className="flex gap-1">
                      <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                    <span>{t('aiThinking')}</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        )}

        {/* Error */}
        {chatError && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
            {chatError}
          </div>
        )}

        {/* Input */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const text = chatInput.trim();
            if (!text || chatLoading) return;

            const userMsg = { role: 'user', text };
            setChatMessages(prev => [...prev, userMsg, { role: 'assistant', text: '' }]);
            setChatInput('');
            setChatLoading(true);
            setChatError(null);

            try {
              let fullResponse = '';
              await geminiChatStream({ prompt: text }, (token) => {
                fullResponse += token;
                setChatMessages(prev => {
                  const updated = [...prev];
                  const last = updated[updated.length - 1];
                  if (last?.role === 'assistant') {
                    updated[updated.length - 1] = { ...last, text: last.text + token };
                  }
                  return updated;
                });
              });
              // Persist both messages atomically after streaming completes
              if (fullResponse) {
                try {
                  await addChatMessage({ role: 'user', text });
                  await addChatMessage({ role: 'assistant', text: fullResponse });
                } catch {}
              }
            } catch (err) {
              const msg = err?.message || 'Connection failed';
              setChatError(t('chatError').replace('{message}', msg));
              // Remove empty assistant bubble on error
              setChatMessages(prev => {
                const updated = [...prev];
                if (updated[updated.length - 1]?.role === 'assistant' && !updated[updated.length - 1].text) {
                  updated.pop();
                }
                return updated;
              });
            } finally {
              setChatLoading(false);
            }
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={chatInput}
            onChange={e => setChatInput(e.target.value)}
            placeholder={t('askAiPlaceholder')}
            disabled={chatLoading}
            className="flex-1 input-cyber text-sm"
          />
          <button
            type="submit"
            disabled={chatLoading || !chatInput.trim()}
            className="btn-3d btn-3d-primary btn-3d-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
            {t('send')}
          </button>
        </form>
      </div>

      {/* Unlock Guardrail Friction Modal */}
      {showUnlockModal && (
        <UnlockGuardrailModal
          onClose={() => setShowUnlockModal(false)}
        />
      )}
    </div>
  );
}