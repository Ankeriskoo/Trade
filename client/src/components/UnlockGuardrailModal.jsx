import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAIContext } from '../context/AIContext';
import { useLanguage } from '../context/LanguageContext';
import { addJournalEntry } from '../api';

const OVERRIDE_PHRASES = {
  sk: 'Chápem, že obchádzam AI Guardrail a beriem plnú zodpovednosť za svoje riziko.',
  cz: 'Chápu, že obcházím AI Guardrail a beru plnou zodpovědnost za své riziko.',
  de: 'Ich verstehe, dass ich den AI Guardrail umgehe und übernehme die volle Verantwortung für mein Risiko.',
  ru: 'Я понимаю, что обхожу AI Guardrail и беру на себя полную ответственность за свой риск.',
  en: 'I understand I am overriding the AI Guardrail and take full responsibility.',
};

const COUNTDOWN_SECONDS = 10;

/**
 * Psychological friction modal for AI Guardrail override.
 *
 * Requirements before unlocking:
 *   1. Wait through a mandatory 10-second cooldown timer.
 *   2. Type the exact verification phrase acknowledging risk.
 *   3. Only then can the user click "Confirm Override" to unlock.
 *
 * Dismissal:
 *   - Clicking the backdrop or pressing ESC cancels the action WITHOUT unlocking.
 *
 * An AI_OVERRIDE audit event is logged to the journal on successful override.
 */
export default function UnlockGuardrailModal({ onClose, onUnlocked }) {
  const { t, language } = useLanguage();
  const { unlock } = useAIContext();
  const [timer, setTimer] = useState(COUNTDOWN_SECONDS);
  const [phraseInput, setPhraseInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [notification, setNotification] = useState(null);
  const [shaking, setShaking] = useState(false);
  const inputRef = useRef(null);
  const mountedRef = useRef(true);
  const shakeTimeoutRef = useRef(null);

  // Keep mounted state so delayed callbacks never fire after dismissal
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (shakeTimeoutRef.current) clearTimeout(shakeTimeoutRef.current);
    };
  }, []);

  const phrase = OVERRIDE_PHRASES[language] || OVERRIDE_PHRASES.en;

  // ── 10-second countdown ────────────────────────────────────────
  useEffect(() => {
    if (timer <= 0) return;
    const iv = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) { clearInterval(iv); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  // Auto-focus input
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // ── Dismissal: ESC key cancels (never unlocks) ─────────────────
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Prevent background scroll while the modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, []);

  // ── Validation ─────────────────────────────────────────────────
  const phraseMatch = phraseInput.trim() === phrase;
  const canConfirm = timer === 0 && phraseMatch && !unlocking;

  // ── Progress ring ──────────────────────────────────────────────
  const progressPct = ((COUNTDOWN_SECONDS - timer) / COUNTDOWN_SECONDS) * 100;
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - progressPct / 100);
  const ringColor = timer === 0 ? '#34d399' : timer <= 3 ? '#f87171' : '#fbbf24';

  const handleOverride = async () => {
    if (!canConfirm) {
      // Subtle shake feedback when requirements aren't met yet.
      // Clear any pending timeout and briefly toggle the class off so the
      // animation restarts even on rapid consecutive clicks.
      if (shakeTimeoutRef.current) clearTimeout(shakeTimeoutRef.current);
      setShaking(false);
      // setTimeout(0) breaks out of React 18 batching so the removal renders first
      setTimeout(() => {
        setShaking(true);
        shakeTimeoutRef.current = setTimeout(() => setShaking(false), 400);
      }, 0);
      return;
    }
    setUnlocking(true);

    try {
      // 1) Clear the AI lock
      await unlock();

      // 2) Log AI_OVERRIDE audit event to journal
      try {
        await addJournalEntry({
          rawText: `AI_OVERRIDE: User bypassed the AI Guardrail lock at ${new Date().toISOString()}. Phrase verified. Timer completed.`,
          emotion: 'neutral',
          riskMultiplier: 1.0,
          aiAdvice: 'AI Guardrail manually overridden by trader.',
          lockTrading: false,
        });
      } catch { /* best-effort audit log */ }

      // 3) Show confirmation notification
      setNotification(t('guardrailOverridden'));
      setTimeout(() => {
        if (!mountedRef.current) return; // modal was dismissed (ESC/backdrop) — do not fire
        onUnlocked?.();
        onClose();
      }, 1500);
    } catch {
      setNotification('Failed to unlock. Try again.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleCopyPhrase = () => {
    navigator.clipboard?.writeText(phrase).catch(() => {});
    setPhraseInput(phrase);
  };

  return createPortal(
    <div
      className="fixed inset-0 w-screen h-screen z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('overrideGuardrail')}
    >
      {/* Full-screen centered modal card */}
      <div
        className={`relative w-full max-w-lg modal-frame bg-neutral-900 border border-red-500/30 rounded-xl p-4 sm:p-6 shadow-2xl z-[10000] animate-slide-up ${shaking ? 'animate-shake' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cyberpunk corner brackets */}
        <span className="corner-bracket corner-tl" />
        <span className="corner-bracket corner-tr" />
        <span className="corner-bracket corner-bl" />
        <span className="corner-bracket corner-br" />

        {/* ══ High-contrast alert header ══════════════════════════ */}
        <div className="relative overflow-hidden rounded-t-[14px] border-b-2 border-red-500/50 bg-gradient-to-r from-red-950 via-red-900/50 to-red-950 px-5 py-4">
          {/* Animated hazard stripes */}
          <div className="hazard-stripes absolute inset-0 opacity-[0.07] pointer-events-none" />
          <div className="relative flex items-center gap-3">
            <div className="relative flex items-center justify-center w-11 h-11 flex-shrink-0 rounded-full bg-red-500/15 border-2 border-red-500/60 shadow-[0_0_25px_rgba(239,68,68,0.45)]">
              <span className="text-xl animate-pulse">⚠️</span>
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-black text-red-400 uppercase tracking-wider leading-tight">
                {t('overrideGuardrail')}
              </h2>
              <p className="text-[10px] text-red-200/50 mt-1 uppercase tracking-wider">
                🔒 {t('unlockAuditNote')}
              </p>
            </div>
            <button
              onClick={onClose}
              className="flex-shrink-0 w-8 h-8 rounded-lg border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/25 hover:text-red-300 transition-colors flex items-center justify-center text-sm"
              title={t('cancel')}
              aria-label={t('cancel')}
            >
              ✕
            </button>
          </div>
        </div>

        {/* ══ Body ════════════════════════════════════════════════ */}
        <div className="px-5 py-5 sm:px-6 sm:py-6">
          {/* Warning banner */}
          <div className="rounded-xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent px-4 py-3 flex items-start gap-2.5 animate-fade-in">
            <span className="text-base leading-none mt-0.5">🚨</span>
            <p className="text-xs text-amber-300/90 font-medium leading-relaxed">
              {t('unlockRiskWarning')}
            </p>
          </div>

          {/* Timer — centered centerpiece */}
          <div className="mt-6 flex flex-col items-center text-center">
            <div className="relative w-28 h-28">
              <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90">
                <circle cx="48" cy="48" r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="7" />
                <circle
                  cx="48" cy="48" r={r} fill="none" stroke={ringColor} strokeWidth="7"
                  strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset}
                  className="transition-all duration-1000 ease-linear"
                  style={{ filter: `drop-shadow(0 0 6px ${ringColor})` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`font-mono text-4xl font-black tabular-nums leading-none ${
                  timer === 0 ? 'text-emerald-400' : timer <= 3 ? 'text-red-400 animate-pulse' : 'text-amber-400'
                }`}>
                  {timer}
                </span>
                <span className="text-[9px] uppercase tracking-widest text-dark-400 mt-1 leading-none">sec</span>
              </div>
            </div>

            <p className="mt-4 text-sm font-bold text-white uppercase tracking-wider">{t('cooldownTimer')}</p>
            <p className="text-[11px] text-dark-400 mt-1 max-w-[300px] leading-relaxed">
              {t('cooldownTimerDesc')}
            </p>
            {timer === 0 && (
              <p className="text-[11px] text-emerald-400 font-bold mt-2 animate-slide-up">
                ✓ {t('cooldownComplete')}
              </p>
            )}
          </div>

          {/* Verification Phrase */}
          <div className="mt-6">
            <label className="block text-[11px] font-bold text-dark-300 mb-2 uppercase tracking-widest">
              {t('verificationPhrase')}
            </label>
            <div className="flex items-center gap-1.5 mb-2">
              <code className="flex-1 text-[10px] text-dark-300 bg-dark-900/80 rounded-lg px-3 py-2.5 border border-dark-600/50 break-all select-all leading-relaxed">
                {phrase}
              </code>
              <button
                onClick={handleCopyPhrase}
                className="btn-3d btn-3d-secondary btn-3d-sm p-2 flex-shrink-0"
                title={t('copyPhrase')}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
            <input
              ref={inputRef}
              type="text"
              value={phraseInput}
              onChange={(e) => setPhraseInput(e.target.value)}
              placeholder={t('typePhraseHere')}
              className={`w-full input-cyber text-xs py-2.5 transition-colors ${
                phraseInput && !phraseMatch ? 'border-red-500/60' : phraseMatch ? 'border-emerald-500/60' : ''
              }`}
            />
            {phraseInput && !phraseMatch && (
              <p className="text-[10px] text-red-400 mt-1.5 animate-slide-up">✗ {t('phraseMismatch')}</p>
            )}
            {phraseMatch && (
              <p className="text-[10px] text-emerald-400 mt-1.5 animate-slide-up">✓ {t('phraseMatch')}</p>
            )}
          </div>

          {/* Status indicators */}
          <div className="grid grid-cols-2 gap-3 mt-5">
            <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs border transition-colors ${
              timer === 0
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                : 'bg-dark-800/50 border-dark-700/50 text-dark-400'
            }`}>
              <span>{timer === 0 ? '✅' : '⏳'}</span>
              <span>{timer === 0 ? t('timerReady') : `${timer}s ${t('remaining')}`}</span>
            </div>
            <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs border transition-colors ${
              phraseMatch
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                : 'bg-dark-800/50 border-dark-700/50 text-dark-400'
            }`}>
              <span>{phraseMatch ? '✅' : '📝'}</span>
              <span>{phraseMatch ? t('phraseVerified') : t('phraseRequired')}</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 mt-5">
            <button
              onClick={onClose}
              className="flex-1 btn-3d btn-3d-secondary btn-3d-sm text-xs"
            >
              {t('cancel')}
            </button>
            <button
              onClick={handleOverride}
              disabled={!canConfirm}
              className={`flex-1 btn-3d btn-3d-sm text-xs transition-all ${
                canConfirm
                  ? 'bg-gradient-to-b from-red-500 to-red-600 text-white shadow-[0_0_25px_rgba(239,68,68,0.5)] hover:from-red-400 hover:to-red-500 animate-alert-glow'
                  : 'bg-dark-800/50 border border-dark-700/50 text-dark-500 cursor-not-allowed'
              }`}
            >
              {unlocking ? '⏳ ...' : canConfirm ? '⚠️ Confirm Override' : '🔒 Locked'}
            </button>
          </div>

          {/* Notification */}
          {notification && (
            <div className={`mt-4 p-3 rounded-lg text-xs text-center font-bold animate-slide-up ${
              notification.includes('Failed')
                ? 'bg-red-500/10 border border-red-500/20 text-red-400'
                : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
            }`}>
              {notification}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
