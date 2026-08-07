import { useNavigate } from 'react-router-dom';
import { useAIContext } from '../context/AIContext';
import { useLanguage } from '../context/LanguageContext';
import ProBadge from './ProBadge';

// Literal class names so Tailwind JIT always generates them
const EMOTION_TEXT = {
  calm: 'text-emerald-400', focused: 'text-emerald-400', neutral: 'text-amber-400',
  frustrated: 'text-orange-400', revenge: 'text-red-400', greedy: 'text-purple-400',
  fearful: 'text-blue-400', anxious: 'text-blue-400',
};
const MULT_TEXT = { emerald: 'text-emerald-400', amber: 'text-amber-400', red: 'text-red-400' };
const MULT_BAR = { emerald: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500' };

function SurvivalGauge({ value }) {
  const { t } = useLanguage();
  if (value == null) {
    // No AI data yet — show a neutral "--" instead of a misleading percentage.
    return (
      <div className="relative w-24 h-24 mx-auto">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={40} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="10" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-bold text-dark-400 leading-none">--</span>
          <span className="text-[8px] uppercase tracking-wider text-dark-500 mt-0.5">{t('survival')}</span>
        </div>
      </div>
    );
  }
  const pct = Math.max(0, Math.min(100, value));
  const r = 40;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  const color = pct >= 70 ? '#34d399' : pct >= 40 ? '#fbbf24' : '#f87171';

  return (
    <div className="relative w-24 h-24 mx-auto">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
        <circle
          cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-lg font-bold text-white leading-none">{pct}%</span>
        <span className="text-[8px] uppercase tracking-wider text-dark-400 mt-0.5">{t('survival')}</span>
      </div>
    </div>
  );
}

/**
 * AI Prop Coach — live central AI state widget.
 * Reads currentEmotion, riskMultiplier, maxSafeLots, survivalOdds and aiAdvice
 * from the single Central AI State (AIContext) so it can never drift from the
 * sidebar badge or the Live Guardrail page.
 *
 * When no prop-firm data exists the widget shows "--" placeholders plus a
 * friendly Connect Account CTA — never fake numbers like 20% or 0.01 lots.
 * When the worker is unreachable it shows a subtle grey dot with a tooltip
 * (no "FALLBACK" badge) and keeps showing the last known data.
 */
export default function AIPropCoachWidget() {
  const {
    currentEmotion, riskMultiplier, maxSafeLots, survivalOdds,
    aiAdvice, isTradingLocked, connected, hasPropData,
  } = useAIContext();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const emotionText = EMOTION_TEXT[currentEmotion] || EMOTION_TEXT.neutral;
  const multColor = riskMultiplier >= 1.0 ? 'emerald' : riskMultiplier >= 0.6 ? 'amber' : 'red';

  return (
    <div className={`oled-card p-5 relative overflow-hidden border ${
      isTradingLocked ? 'border-red-500/40' : 'border-purple-500/20'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <span className="text-purple-400">🤖</span> {t('aiPropCoach')}
        </h2>
        <div className="flex items-center gap-2">
          {/* Offline indicator — subtle grey dot, never a loud FALLBACK badge */}
          <span
            className="text-[9px] font-mono uppercase tracking-wider text-dark-400 flex items-center gap-1.5 cursor-help"
            title={connected ? undefined : t('aiOffline')}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-dark-500'}`}
            />
            {connected ? t('live') : '·'}
          </span>
          <ProBadge featureLabel={t('aiPropCoach')} />
          {isTradingLocked && (
            <span className="text-[10px] font-bold text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/30">
              {t('lockedBadge')}
            </span>
          )}
        </div>
      </div>

      {!hasPropData ? (
        /* ── Empty state: no prop-firm account / no AI data ─────────────── */
        <div className="text-center py-4">
          <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto mb-3">
            <span className="text-2xl">🔌</span>
          </div>
          <h3 className="text-white font-semibold text-sm">{t('noPropAccountTitle')}</h3>
          <p className="text-dark-400 text-xs max-w-sm mx-auto mt-1 leading-relaxed">
            {t('noPropAccountDesc')}
          </p>
          <button
            onClick={() => navigate('/accounts')}
            className="mt-4 btn-3d btn-3d-primary btn-3d-sm text-xs inline-flex items-center gap-1.5"
          >
            ➕ {t('connectAccount')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-5 items-center">
          {/* Survival odds gauge */}
          <div className="text-center">
            <SurvivalGauge value={survivalOdds} />
            <p className="text-[9px] uppercase tracking-wider text-dark-400 mt-1">
              {t('aiSurvivalOdds')}
            </p>
          </div>

          {/* Coach stats */}
          <div className="space-y-3 min-w-0">
            {/* Current emotion */}
            <div className="flex items-center gap-2 bg-dark-800/50 rounded-lg px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-dark-400">{t('currentEmotion')}</span>
              <span className={`ml-auto text-xs font-bold capitalize ${emotionText}`}>
                {currentEmotion === 'neutral' && survivalOdds == null
                  ? t('neutralEmotion')
                  : currentEmotion || t('neutralEmotion')}
              </span>
            </div>

            {/* Risk multiplier */}
            <div>
              <div className="flex justify-between text-[10px] text-dark-400 mb-1">
                <span>{t('aiRiskMultiplier')}</span>
                <span className={`font-mono font-bold ${MULT_TEXT[multColor]}`}>
                  {riskMultiplier != null ? `${(riskMultiplier * 100).toFixed(0)}%` : '--'}
                </span>
              </div>
              <div className="h-2 rounded-full bg-dark-800/80">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${MULT_BAR[multColor]}`}
                  style={{ width: `${Math.max(riskMultiplier != null ? riskMultiplier * 100 : 2, 2)}%` }}
                />
              </div>
            </div>

            {/* Max safe lots */}
            <div className="flex items-center gap-2 bg-dark-800/50 rounded-lg px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-dark-400">{t('maxSafeLots')}</span>
              <span className="ml-auto font-mono text-sm font-bold text-white">
                {typeof maxSafeLots === 'number' && Number.isFinite(maxSafeLots)
                  ? maxSafeLots.toFixed(2)
                  : '--'}
              </span>
            </div>

            {/* Advice */}
            {aiAdvice && (
              <p className="text-[11px] text-dark-200 leading-relaxed bg-dark-800/40 rounded-lg px-3 py-2 border-l-2 border-purple-500/50 line-clamp-2">
                {aiAdvice}
              </p>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
