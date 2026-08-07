import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { languageNames, languageFlags } from '../i18n/translations';
import { useTheme } from '../context/ThemeContext';
import { updateProfile, saveSetting, loadDemoData } from '../api';
import { useToast } from '../context/ToastContext';

const STORAGE_KEY = 'trade-tracker-onboarding-done';

/**
 * First-launch onboarding — 3 steps:
 *   1. Welcome (value prop)
 *   2. Set Up Your Profile (display name, default language, theme)
 *   3. Connect or Create (demo data / prop-firm account / skip)
 * plus a GDPR-style privacy & consent step.
 */
export default function OnboardingModal({ onComplete }) {
  const { t, language, changeLanguage } = useLanguage();
  const { theme, setTheme, THEMES: T } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [dataConsent, setDataConsent] = useState(false);
  const [analyticsConsent, setAnalyticsConsent] = useState(false);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const finish = () => {
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch {}
    onComplete?.();
  };

  const saveProfileData = async () => {
    if (name.trim()) updateProfile({ display_name: name.trim() }).catch(() => {});
    saveSetting('consent_data', String(dataConsent)).catch(() => {});
    saveSetting('consent_analytics', String(analyticsConsent)).catch(() => {});
    saveSetting('voice_consent', String(voiceConsent)).catch(() => {});
  };

  const handleNext = async () => {
    if (step === 2 && !dataConsent) {
      toast(t('onbConsentRequired'), 'error');
      return;
    }
    if (step === 1) await saveProfileData();
    if (step < 3) { setStep(step + 1); return; }
    finish();
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    try {
      await loadDemoData();
      toast(t('demoDataLoaded'), 'success');
    } catch { toast(t('exportError'), 'error'); }
    setBusy(false);
    finish();
    navigate('/');
  };

  const totalSteps = 4;
  const isLast = step === totalSteps - 1;

  const stepLabel = () => t('onbStep').replace('{current}', step + 1).replace('{total}', totalSteps);

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="oled-card border border-gold-500/30 p-6 md:p-8 max-w-lg w-full animate-slide-up shadow-[0_0_50px_rgba(245,158,11,0.12)]">
        {/* Progress dots */}
        <div className="flex items-center gap-1.5 mb-6">
          {Array.from({ length: totalSteps }, (_, i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                i <= step ? 'bg-gold-500' : 'bg-dark-700'
              }`}
            />
          ))}
        </div>

        {/* ── Step 0: Welcome ─────────────────────────────────────── */}
        {step === 0 && (
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-gold-400 via-gold-500 to-amber-600 flex items-center justify-center mx-auto mb-4 shadow-xl shadow-gold-500/20">
              <span className="text-3xl font-black text-black">T</span>
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('onbWelcomeTitle')}</h2>
            <p className="text-dark-300 text-sm leading-relaxed">{t('onbWelcomeDesc')}</p>
            <div className="grid grid-cols-3 gap-3 mt-6 text-center">
              {[
                { emoji: '🛡️', label: t('guardrailLive') },
                { emoji: '🎙️', label: t('journalQuickVoice') },
                { emoji: '📊', label: t('smartPlaybook') },
              ].map((f, i) => (
                <div key={i} className="bg-dark-800/50 rounded-xl p-3 border border-dark-700/50">
                  <span className="text-xl block mb-1">{f.emoji}</span>
                  <span className="text-[10px] text-dark-300">{f.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Step 1: Profile setup ───────────────────────────────── */}
        {step === 1 && (
          <div>
            <h2 className="text-xl font-bold text-white mb-2">👤 {t('onbSetupTitle')}</h2>
            <p className="text-dark-300 text-sm mb-5">{t('onbSetupDesc')}</p>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-dark-300 mb-1.5">{t('displayName')}</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder={t('displayNamePlaceholder')}
                  className="w-full input-cyber text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-dark-300 mb-1.5">{t('language')}</label>
                  <select value={language} onChange={e => changeLanguage(e.target.value)} className="w-full input-cyber text-sm">
                    {Object.entries(languageNames).map(([code, label]) => (
                      <option key={code} value={code}>{languageFlags[code]} {label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-dark-300 mb-1.5">{t('theme')}</label>
                  <select value={theme} onChange={e => setTheme(e.target.value)} className="w-full input-cyber text-sm">
                    <option value={T.CYBERPUNK}>{t('theme_cyberpunk')}</option>
                    <option value={T.OLED}>{t('theme_oled')}</option>
                    <option value={T.CLASSIC_BLUE}>{t('theme_classic-blue')}</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Step 2: Privacy & consent ───────────────────────────── */}
        {step === 2 && (
          <div>
            <h2 className="text-xl font-bold text-white mb-2">🔒 {t('gdprTitle')}</h2>
            <p className="text-dark-300 text-sm leading-relaxed mb-5">{t('onbConsentDesc')}</p>
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 rounded-lg bg-dark-800/50 border border-dark-700 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dataConsent}
                  onChange={e => setDataConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-dark-600 bg-dark-800 text-emerald-500 cursor-pointer"
                />
                <span className="text-[11px] text-dark-200 leading-relaxed">{t('onbDataConsent')}</span>
              </label>
              <label className="flex items-start gap-2.5 rounded-lg bg-dark-800/50 border border-dark-700 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceConsent}
                  onChange={e => setVoiceConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-dark-600 bg-dark-800 text-emerald-500 cursor-pointer"
                />
                <span className="text-[11px] text-dark-200 leading-relaxed">{t('voiceConsentLabel')}</span>
              </label>
              <label className="flex items-start gap-2.5 rounded-lg bg-dark-800/50 border border-dark-700 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={analyticsConsent}
                  onChange={e => setAnalyticsConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-dark-600 bg-dark-800 text-emerald-500 cursor-pointer"
                />
                <span className="text-[11px] text-dark-200 leading-relaxed">{t('onbAnalyticsConsent')}</span>
              </label>
            </div>
          </div>
        )}

        {/* ── Step 3: Connect or Create ───────────────────────────── */}
        {step === 3 && (
          <div>
            <h2 className="text-xl font-bold text-white mb-2">🚀 {t('onbConnectTitle')}</h2>
            <p className="text-dark-300 text-sm mb-5">{t('onbConnectDesc')}</p>
            <div className="space-y-3">
              <button
                onClick={handleLoadDemo}
                disabled={busy}
                className="w-full flex items-center gap-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3.5 hover:bg-emerald-500/15 transition-colors disabled:opacity-50"
              >
                <span className="text-xl">🧪</span>
                <span className="flex-1 text-left">
                  <span className="block text-sm font-semibold text-white">{t('loadDemoData')}</span>
                  <span className="block text-[10px] text-dark-400">{t('demoDataDesc')}</span>
                </span>
                {busy && <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              </button>
              <button
                onClick={() => { finish(); navigate('/accounts'); }}
                className="w-full flex items-center gap-3 rounded-xl bg-purple-500/10 border border-purple-500/30 px-4 py-3.5 hover:bg-purple-500/15 transition-colors"
              >
                <span className="text-xl">🏦</span>
                <span className="flex-1 text-left">
                  <span className="block text-sm font-semibold text-white">{t('onbCreateAccount')}</span>
                  <span className="block text-[10px] text-dark-400">{t('accounts')}</span>
                </span>
              </button>
              <button
                onClick={() => { finish(); navigate('/'); }}
                className="w-full flex items-center gap-3 rounded-xl bg-dark-800/50 border border-dark-700 px-4 py-3.5 hover:bg-dark-800 transition-colors"
              >
                <span className="text-xl">🗒️</span>
                <span className="flex-1 text-left">
                  <span className="block text-sm font-semibold text-white">{t('onbSkip')}</span>
                  <span className="block text-[10px] text-dark-400">{t('journalQuickVoice')}</span>
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Footer controls */}
        <div className="flex items-center justify-between mt-7">
          <button
            onClick={() => setStep(Math.max(0, step - 1))}
            disabled={step === 0}
            className="text-xs text-dark-400 hover:text-white transition-colors disabled:opacity-40"
          >
            ← {t('onbBack')}
          </button>
          <span className="text-[10px] font-mono uppercase tracking-wider text-dark-500">{stepLabel()}</span>
          {!isLast && (
            <button onClick={handleNext} className="btn-3d btn-3d-primary btn-3d-sm text-xs">
              {t('onbNext')} →
            </button>
          )}
          {isLast && (
            <button onClick={() => { saveProfileData(); finish(); navigate('/'); }} className="btn-3d btn-3d-primary btn-3d-sm text-xs">
              {t('onbFinish')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function isOnboardingDone() {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return true; }
}
