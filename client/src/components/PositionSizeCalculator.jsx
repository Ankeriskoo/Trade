import { useState, useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function PositionSizeCalculator() {
  const { t } = useLanguage();
  const [accountSize, setAccountSize] = useState('');
  const [riskPercent, setRiskPercent] = useState('');
  const [stopLoss, setStopLoss] = useState('');

  const calculations = useMemo(() => {
    const size = parseFloat(accountSize);
    const risk = parseFloat(riskPercent);
    const sl = parseFloat(stopLoss);
    if (!size || size <= 0 || !risk || risk <= 0 || !sl || sl <= 0) {
      return { riskAmount: null, positionSize: null };
    }
    const riskAmount = size * (risk / 100);
    const positionSize = riskAmount / sl;
    return { riskAmount, positionSize };
  }, [accountSize, riskPercent, stopLoss]);

  return (
    <div className="glass-card p-5 relative overflow-hidden">
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 animate-pulse" />
      <div className="flex items-center gap-2 mb-4">
        <span className="text-amber-400 text-xl">🧮</span>
        <h3 className="text-lg font-semibold text-white">{t('riskCalculatorTitle')}</h3>
      </div>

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
          <p className="text-2xl font-bold text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]">
            {calculations.positionSize !== null ? `${calculations.positionSize.toFixed(2)} ${t('lots')}` : `0.00 ${t('lots')}`}
          </p>
        </div>
      </div>
    </div>
  );
}
