import { useState, useEffect, useRef, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import { getJournal, getSetting, saveSetting } from '../api';
import { useAIContext } from '../context/AIContext';
import { useLanguage } from '../context/LanguageContext';
import { usePlan } from '../hooks/usePlan';
import { useToast } from '../context/ToastContext';
import { formatRelativeTime, formatTimestamp, formatTimer } from '../utils/format';
import { containsStrongLanguage, blurStrongLanguage } from '../utils/profanity';
import ProBadge from '../components/ProBadge';
import UpgradeModal from '../components/UpgradeModal';

const EMOTION_COLORS = {
  focused: 'emerald', calm: 'emerald', neutral: 'amber',
  frustrated: 'orange', revenge: 'red', greedy: 'purple', fearful: 'blue',
};

function GuardrailImpactBadge({ impact, t }) {
  if (!impact?.multiplierChanged) return null;
  const pct = (impact.newMultiplier * 100).toFixed(0);
  const isReduced = impact.newMultiplier < 1.0;
  return (
    <div className={`mt-3 p-3 rounded-lg border animate-slide-up ${
      isReduced
        ? 'bg-red-500/10 border-red-500/30'
        : 'bg-emerald-500/10 border-emerald-500/20'
    }`}>
      <div className="flex items-start gap-2">
        <span className="text-sm">{isReduced ? '⚠️' : '✅'}</span>
        <div className="flex-1">
          <p className={`text-xs font-bold ${isReduced ? 'text-red-400' : 'text-emerald-400'}`}>
            {t('guardrailUpdated')}
          </p>
          <p className="text-[10px] text-dark-300 mt-0.5">{impact.reason || t('guardrailApplied')}</p>
          <div className="flex items-center gap-3 mt-2">
            <div className="flex items-center gap-1 text-[10px] text-dark-400">
              <span>{t('size')}:</span>
              <span className="font-mono font-bold text-white">{pct}%</span>
            </div>
            {impact.autoLocked && (
              <span className="text-[10px] font-bold text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">
                {t('autoLockedBadge')}
              </span>
            )}
          </div>
          {isReduced && (
            <NavLink to="/guardrail"
              className="inline-block mt-2 text-[10px] font-bold text-purple-400 hover:text-purple-300 transition-colors">
              {t('viewGuardrail')}
            </NavLink>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Journal() {
  const { analyzeJournal, analyzing: aiAnalyzing, isTradingLocked } = useAIContext();
  const { t, language } = useLanguage();
  const { isPro } = usePlan();
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [entries, setEntries] = useState([]);
  const [listening, setListening] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [result, setResult] = useState(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [contentFilter, setContentFilter] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const recognitionRef = useRef(null);
  const timerRef = useRef(null);

  const loadEntries = useCallback(() => {
    getJournal().then(setEntries).catch(() => {});
  }, []);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  // Load user settings (voice consent + content filter)
  useEffect(() => {
    getSetting('voice_consent').then(v => setVoiceConsent(v === 'true')).catch(() => {});
    getSetting('content_filter').then(v => setContentFilter(v === 'true')).catch(() => {});
  }, []);

  const saveVoiceConsent = (value) => {
    setVoiceConsent(value);
    saveSetting('voice_consent', String(value)).catch(() => {});
  };

  // Recording timer while listening
  useEffect(() => {
    if (listening) {
      setRecordSeconds(0);
      timerRef.current = setInterval(() => setRecordSeconds(s => s + 1), 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [listening]);

  // Initialize Web Speech API
  const startListening = () => {
    if (!isPro) { setShowPaywall(true); return; }
    if (!voiceConsent) {
      toast(t('voiceConsentRequired'), 'info');
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast('Speech recognition is not available in this browser. Use Chrome or the desktop app.', 'error');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = language === 'cz' ? 'cs-CZ' : language === 'sk' ? 'sk-SK' : language === 'de' ? 'de-DE' : language === 'ru' ? 'ru-RU' : 'en-US';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map(r => r[0].transcript)
        .join('');
      setText(transcript);
    };

    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognition.start();
    setListening(true);
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  const handleAnalyze = async () => {
    if (!text.trim()) return;
    const res = await analyzeJournal(text);
    setResult(res);
    loadEntries();
    if (res) toast(t('guardrailApplied'), 'success');
    else toast(t('analysisFailed'), 'error');
  };

  const handleClear = () => {
    setText('');
    setResult(null);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white tracking-tight">
          🎙️ {t('journalQuickVoice')}
        </h1>
      </div>

      {/* Voice + Text Input */}
      <div className="oled-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <span className="text-blue-400">🎤</span> {t('recordOrType')}
            {!isPro && <ProBadge featureLabel={t('record')} />}
          </h2>
          <div className="flex gap-2">
            {!listening ? (
              <button onClick={startListening}
                className="btn-3d btn-3d-primary btn-3d-sm text-xs flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                {t('record')}
              </button>
            ) : (
              <>
                <span className="flex items-center gap-1.5 text-[10px] font-mono text-red-400 uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-red-400 animate-ping" />
                  {t('recordingLabel')} {formatTimer(recordSeconds)}
                </span>
                <button onClick={stopListening}
                  className="btn-3d btn-3d-sm text-xs bg-red-500/20 border-red-500/30 text-red-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-400" />
                  {t('stop')}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Voice analysis consent (required for recording) */}
        <label className="flex items-start gap-2.5 mb-3 rounded-lg bg-dark-800/40 border border-dark-700/50 px-3 py-2.5 cursor-pointer transition-colors hover:border-dark-600">
          <input
            type="checkbox"
            checked={voiceConsent}
            onChange={(e) => saveVoiceConsent(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-dark-600 bg-dark-800 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 cursor-pointer"
          />
          <span className="text-[11px] text-dark-300 leading-relaxed">{t('voiceConsentLabel')}</span>
        </label>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('journalPlaceholder')}
          rows={4}
          className="w-full input-cyber resize-none text-sm"
        />
        <div className="flex gap-2 mt-3">
          <button onClick={handleAnalyze} disabled={aiAnalyzing || !text.trim()}
            className="btn-3d btn-3d-primary btn-3d-sm text-xs disabled:opacity-50 inline-flex items-center gap-2">
            {aiAnalyzing && (
              <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}
            {aiAnalyzing ? t('aiAnalyzing') : t('analyzeWithAI')}
          </button>
          <button onClick={handleClear}
            className="btn-3d btn-3d-secondary btn-3d-sm text-xs">
            {t('clear')}
          </button>
        </div>

        {/* Trading locked notice */}
        {isTradingLocked && (
          <div className="mt-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-400 flex items-center gap-2 animate-slide-up">
            <span>🔒</span>
            <span>{t('tradingLockedJournalAllowed')}</span>
          </div>
        )}

        {/* Analysis Result */}
        {result && (
          <div className="mt-4 p-4 rounded-lg bg-dark-800/50 border border-dark-700/50 animate-slide-up">
            <div className="flex items-center gap-3 mb-3">
              <span className="text-2xl">{result.emotion?.emoji}</span>
              <div>
                <p className={`text-sm font-bold text-${EMOTION_COLORS[result.emotionKey] || 'amber'}-400`}>
                  {result.emotion?.label}
                </p>
                <p className="text-[10px] text-dark-400">
                  {t('confidence')}: {result.sentiment?.confidence || 0}%
                </p>
              </div>
            </div>
            {result.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {result.tags.map((tag, i) => (
                  <span key={i} className="text-[10px] font-mono bg-dark-900/80 px-2 py-0.5 rounded border border-dark-600/50 text-dark-300">
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <GuardrailImpactBadge impact={result.guardrailImpact} t={t} />

            {/* AI Guardrail Verdict */}
            {result?.aiAdvice && (
              <div className="mt-3 p-4 rounded-lg bg-dark-800/50 border border-purple-500/20 animate-slide-up">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-bold text-purple-400 flex items-center gap-2">
                    <span>🧠</span> {t('aiGuardrailVerdict')}
                    {result.source === 'worker' ? (
                      <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded">Cloudflare AI</span>
                    ) : (
                      <span className="text-[9px] font-mono bg-dark-800 text-dark-400 px-1.5 py-0.5 rounded" title={t('aiOffline')}>·</span>
                    )}
                  </p>
                  {result.lockTrading && (
                    <span className="text-[10px] font-bold text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/30">
                      {t('tradingLockedBadge')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-dark-200 leading-relaxed">{result.aiAdvice}</p>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <div className="bg-dark-900/60 rounded-lg p-2 text-center">
                    <p className="font-mono text-sm font-bold text-white">
                      {result.riskMultiplier != null ? `${(result.riskMultiplier * 100).toFixed(0)}%` : '—'}
                    </p>
                    <p className="text-[9px] uppercase tracking-wider text-dark-400">{t('sizeAllowed')}</p>
                  </div>
                  <div className="bg-dark-900/60 rounded-lg p-2 text-center">
                    <p className="font-mono text-sm font-bold text-emerald-400">
                      {result.survivalOdds != null ? `${result.survivalOdds}%` : '—'}
                    </p>
                    <p className="text-[9px] uppercase tracking-wider text-dark-400">{t('survivalOdds')}</p>
                  </div>
                  <div className="bg-dark-900/60 rounded-lg p-2 text-center">
                    <p className="font-mono text-sm font-bold text-amber-400 capitalize">{result.emotionKey || '—'}</p>
                    <p className="text-[9px] uppercase tracking-wider text-dark-400">{t('emotion')}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Journal History */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-purple-400">📖</span> {t('journalHistory')}
        </h2>
        {entries.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-dark-400 text-xs">{t('noJournalEntries')}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {entries.slice(0, 20).map((entry) => {
              const isOverride = typeof entry.audio_transcript === 'string' && entry.audio_transcript.startsWith('AI_OVERRIDE:');
              const raw = entry.audio_transcript || entry.quick_notes || '';
              const hasStrongLang = contentFilter && containsStrongLanguage(raw);
              const displayText = hasStrongLang ? blurStrongLanguage(raw) : raw;

              return (
                <div
                  key={entry.id}
                  className={`rounded-lg p-3 border ${
                    isOverride
                      ? 'bg-dark-900/60 border-dark-700/40 opacity-80'
                      : 'bg-dark-800/50 border-dark-700/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      {/* Formatted relative timestamp — never a raw ISO string */}
                      <span
                        className={`text-xs font-medium ${isOverride ? 'text-dark-500' : 'text-white'}`}
                        title={formatTimestamp(entry.created_at, language)}
                      >
                        {formatRelativeTime(entry.created_at, language, t)}
                      </span>
                      {isOverride && (
                        <span
                          className="inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-dark-500"
                          title="AI Guardrail override audit entry"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          AI_OVERRIDE
                        </span>
                      )}
                      {!isOverride && entry.emotion_tag && (
                        <span className={`text-[10px] font-bold uppercase text-${EMOTION_COLORS[entry.emotion_tag] || 'amber'}-400`}>
                          {entry.emotion_tag}
                        </span>
                      )}
                    </div>
                    {entry.profit_loss != null && (
                      <span className={`font-mono text-xs font-bold ${entry.profit_loss >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        ${entry.profit_loss.toFixed(2)}
                      </span>
                    )}
                  </div>

                  {/* Content filter: blurred + private warning */}
                  {hasStrongLang ? (
                    <div>
                      <p className="text-xs text-dark-300 blur-[3px] select-none" aria-hidden="true">
                        {displayText}
                      </p>
                      <p className="mt-1 text-[10px] text-amber-400/90 flex items-center gap-1">
                        <span>⚠️</span> {t('strongLanguageWarning')}
                      </p>
                    </div>
                  ) : (
                    <p className={`text-xs line-clamp-2 ${isOverride ? 'text-dark-500' : 'text-dark-300'}`}>
                      {displayText}
                    </p>
                  )}

                  {entry.tags?.length > 0 && !isOverride && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {entry.tags.map((tag, i) => (
                        <span key={i} className="text-[9px] font-mono bg-dark-900/80 px-1.5 py-0.5 rounded text-dark-400">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showPaywall && <UpgradeModal onClose={() => setShowPaywall(false)} />}
    </div>
  );
}
