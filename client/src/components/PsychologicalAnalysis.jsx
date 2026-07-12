import { useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function PsychologicalAnalysis({ trades }) {
  const { t } = useLanguage();

  const analysis = useMemo(() => {
    const closed = trades.filter(t => t.status === 'closed');
    const total = closed.length;
    if (total === 0) return null;

    const losing = closed.filter(t => (t.profit_loss || 0) < 0);
    const losingCount = losing.length;
    if (losingCount === 0) return null;

    const fomoLosers = losing.filter(t => t.emotions?.includes('fomo')).length;
    const revengeLosers = losing.filter(t => t.emotions?.includes('revenge')).length;

    const fomoPercent = (fomoLosers / losingCount) * 100;
    const revengePercent = (revengeLosers / losingCount) * 100;

    return { fomoPercent, revengePercent, fomoLosers, revengeLosers, losingCount };
  }, [trades]);

  if (!analysis) return null;

  const hasWarning = analysis.fomoPercent > 30 || analysis.revengePercent > 30;

  return (
    <div className={`glass-card p-5 border ${hasWarning ? 'border-red-500/30 shadow-[0_0_20px_rgba(239,68,68,0.15)]' : 'border-emerald-500/20'}`}>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-purple-400 text-xl">🧠</span>
        <h3 className="text-lg font-semibold text-white">{t('psychAnalysisTitle')}</h3>
      </div>

      {hasWarning ? (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-pulse-glow">
          <p className="font-semibold mb-1">{t('psychWarningTitle')}</p>
          <p>{t('psychWarningText')}</p>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm">
          <p>{t('psychHealthyText')}</p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-4">
        <div className="p-3 rounded-xl bg-dark-800/50 border border-dark-700">
          <p className="text-dark-400 text-xs uppercase tracking-wider mb-1">{t('psychFomoLosses')}</p>
          <p className={`text-lg font-bold ${analysis.fomoPercent > 30 ? 'text-red-400' : 'text-emerald-400'}`}>
            {analysis.fomoLosers} ({analysis.fomoPercent.toFixed(1)}%)
          </p>
        </div>
        <div className="p-3 rounded-xl bg-dark-800/50 border border-dark-700">
          <p className="text-dark-400 text-xs uppercase tracking-wider mb-1">{t('psychRevengeLosses')}</p>
          <p className={`text-lg font-bold ${analysis.revengePercent > 30 ? 'text-red-400' : 'text-emerald-400'}`}>
            {analysis.revengeLosers} ({analysis.revengePercent.toFixed(1)}%)
          </p>
        </div>
      </div>
    </div>
  );
}
