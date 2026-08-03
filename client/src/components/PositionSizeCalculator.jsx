import { useState, useMemo, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { getAIStatus } from '../api';

export default function PositionSizeCalculator() {
  const { t } = useLanguage();
  const [accountSize, setAccountSize] = useState('');
  const [riskPercent, setRiskPercent] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [aiStatus, setAiStatus] = useState(null);

  useEffect(() => {
    getAIStatus().then(setAiStatus).catch(() => {});
  }, []);

  const riskMultiplier = aiStatus?.guardrail?.riskMultiplier ?? 1.0;
  const lossMultiplier = aiStatus?.guardrail?.lossMultiplier;
  const journalMultiplier = aiStatus?.guardrail?.journalMultiplier;

  const calculations = useMemo(() => {
    const size = parseFloat(accountSize);
    const risk = parseFloat(riskPercent);
    const sl = parseFloat(stopLoss);
    if (!size || size <= 0 || !risk || risk <= 0 || !sl || sl <= 0) {
      return { riskAmount: null, positionSize: null, adjustedSize: null };
    }
    const riskAmount = size * (risk / 100);
    const positionSize = riskAmount / sl;
    const adjustedSize = positionSize * riskMultiplier;
    return { riskAmount, positionSize, adjustedSize };
  }, [accountSize, riskPercent, stopLoss, riskMultiplier]);

  const multiplierColor = riskMultiplier >= 1.0 ? 'emerald' : riskMultiplier >= 0.6 ? 'amber' : 'red';
  const sizeAdjusted = calculations.positionSize !== calculations.adjustedSize && calculations.adjustedSize !== null;

  return (
    <div className="glass-card p-5 relative overflow-hidden">
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 animate-pulse" />
      <div className="flex items-center gap-2 mb-4">
        <span className="text-amber-400 text-xl">🧮</span>
        <h3 className="text-lg font-semibold text-white">{t('riskCalculatorTitle')}</h3>
      </div>

      {/* AI Guardrail Status */}
      {aiStatus && riskMultiplier < 1.0 && (
        <div className={`mb-4 p-3 rounded-lg border text-xs ${
          riskMultiplier <= 0.5 ? 'bg-red-500/10 border-red-500/30' : 'bg-amber-500/10 border-amber-500/20'
        }`}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-dark-300">🛡️ AI Risk Multiplier</span>
            <span className={`font-mono font-bold text-${multiplierColor}-400`}>
              {(riskMultiplier * 100).toFixed(0)}%
            </span>
          </div>
          {lossMultiplier !== undefined && lossMultiplier < 1.0 && (
            <p className="text-[10px] text-dark-400 mt-1">
              {aiStatus.consecutiveLosses}x consecutive loss reduction: {(lossMultiplier * 100).toFixed(0)}%
            </p>
          )}
          {journalMultiplier !== undefined && journalMultiplier < 1.0 && (
            <p className="text-[10px] text-dark-400">
              Journal emotion reduction: {(journalMultiplier * 100).toFixed(0)}%
            </p>
          )}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('riskAccountSize')}</label>
          <input
            type="number"
            value={accountSize}
            onChange={(e) => setAccountSize(e.target.value)}
            placeholder="10000"
            className="w-full input-cyber"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('riskRiskPercent')}</label>
          <input
            type="number"
            value={riskPercent}
            onChange={(e) => setRiskPercent(e.target.value)}
            placeholder="1"
            step="0.01"
            className="w-full input-cyber"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('riskStopLoss')}</label>
          <input
            type="number"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder="50"
            step="0.01"
            className="w-full input-cyber"
          />
        </div>
      </div>

      <div className="mt-6 p-4 rounded-xl bg-dark-800/50 border border-amber-500/20">
        <div className="text-center">
          <p className="text-dark-400 text-xs uppercase tracking-wider mb-1">{t('riskAmount')}</p>
          <p className="text-2xl font-bold text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]">
            {calculations.riskAmount !== null ? `$${calculations.riskAmount.toFixed(2)}` : '$0.00'}
          </p>
        </div>
        <div className="mt-4 text-center">
          <p className="text-dark-400 text-xs uppercase tracking-wider mb-1">{t('positionSize')}</p>
          <p className={`text-2xl font-bold drop-shadow-[0_0_8px_rgba(251,191,36,0.6)] ${
            sizeAdjusted ? 'text-red-400' : 'text-amber-400'
          }`}>
            {calculations.adjustedSize !== null
              ? `${calculations.adjustedSize.toFixed(2)} ${t('lots')}`
              : `0.00 ${t('lots')}`}
          </p>
          {sizeAdjusted && (
            <p className="text-[10px] text-dark-400 mt-1 line-through">
              Raw: {calculations.positionSize?.toFixed(2)} lots
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
