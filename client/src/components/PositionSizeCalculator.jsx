import { useState, useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useAIContext } from '../context/AIContext';

// Contract specs per instrument class.
// pipValue = USD risk per 1 standard lot for ONE unit of the stop-loss input:
//   - Forex (EUR/USD): 1 standard lot = $10 per pip
//   - Gold (XAUUSD):   1 standard lot = $100 per $1.00 move  (SL entered in $;
//     100 oz contract size)
//   - Indices (US30/NAS100): 1 standard lot = $1 per point (SL entered in points)
//   - Crypto (BTCUSD): 1 standard lot = 1 BTC = $1 per $1 move (SL entered in points/$)
const INSTRUMENTS = {
  forex: {
    pipValue: 10,
    unitKey: 'unitPips',
    contractKey: 'contractForex',
    slPlaceholder: '30',
    slStep: '0.1',
  },
  gold: {
    pipValue: 100,
    unitKey: 'unitDollar',
    contractKey: 'contractGold',
    slPlaceholder: '3',
    slStep: '0.1',
  },
  indices: {
    pipValue: 1,
    unitKey: 'unitPoints',
    contractKey: 'contractIndices',
    slPlaceholder: '50',
    slStep: '1',
  },
  crypto: {
    pipValue: 1,
    unitKey: 'unitPoints',
    contractKey: 'contractCrypto',
    slPlaceholder: '1000',
    slStep: '1',
  },
};

// Lot sizes are TRUNCATED (never rounded) to 2 decimals so a position can
// never exceed the intended risk budget: 0.198 lots → 0.19, not 0.20.
function truncateLots(x) {
  return Math.floor(x * 100 + 1e-9) / 100; // +1e-9 guards float noise (e.g. 0.29 * 100)
}

export default function PositionSizeCalculator() {
  const { t } = useLanguage();
  const [accountSize, setAccountSize] = useState('');
  const [riskPercent, setRiskPercent] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [instrumentKey, setInstrumentKey] = useState('forex');

  // Central AI State — reactive risk multiplier from the Cloudflare Worker engine
  const { riskMultiplier, status, isTradingLocked } = useAIContext();
  const lossMultiplier = status?.guardrail?.lossMultiplier;
  const journalMultiplier = status?.guardrail?.journalMultiplier;
  const consecutiveLosses = status?.consecutiveLosses;

  const instrument = INSTRUMENTS[instrumentKey] || INSTRUMENTS.forex;

  const calculations = useMemo(() => {
    const size = parseFloat(accountSize);
    const risk = parseFloat(riskPercent);
    const sl = parseFloat(stopLoss);
    const pipValue = instrument.pipValue;
    if (!size || size <= 0 || !risk || risk <= 0 || !sl || sl <= 0) {
      return { riskAmount: null, positionSize: null, adjustedSize: null, safeSize: null, rawSafeSize: null, roundedSize: null, truncationWarning: false, riskPerPip: null, maxLoss: null };
    }
    const riskAmount = size * (risk / 100);
    // Correct lot sizing: position size = risk amount / (stop loss × pip value per lot)
    // Example: $59.40 risk / (30 pips × $10) = 0.198 lots (NOT 1.98)
    const positionSize = riskAmount / (sl * pipValue);
    const adjustedSize = positionSize * riskMultiplier;
    // Truncate (never round) so the executable size can never exceed the risk
    // budget — 0.198 lots becomes 0.19, not 0.20.
    const safeSize = truncateLots(adjustedSize);
    const rawSafeSize = truncateLots(positionSize);
    const roundedSize = Math.round(adjustedSize * 100) / 100;
    // Warning fires only when standard rounding would exceed the truncated size.
    const truncationWarning = roundedSize > safeSize;
    // Validation note validates the PLANNED risk (risk per pip × stop loss = max loss).
    // Deliberately uses the base size — with an active AI multiplier the displayed
    // size is reduced, but this note still confirms the trader's intended risk plan.
    const riskPerPip = positionSize * pipValue;
    const maxLoss = positionSize * sl * pipValue;
    return { riskAmount, positionSize, adjustedSize, safeSize, rawSafeSize, roundedSize, truncationWarning, riskPerPip, maxLoss };
  }, [accountSize, riskPercent, stopLoss, instrument, riskMultiplier]);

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
      {isTradingLocked && (
        <div className="mb-4 p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-400 flex items-center gap-2 animate-slide-up">
          <span>🔒</span>
          <span>{t('tradingLockedInfo')}</span>
        </div>
      )}
      {riskMultiplier < 1.0 && (
        <div className={`mb-4 p-3 rounded-lg border text-xs ${
          riskMultiplier <= 0.5 ? 'bg-red-500/10 border-red-500/30' : 'bg-amber-500/10 border-amber-500/20'
        }`}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-dark-300">🛡️ {t('aiRiskMultiplier')}</span>
            <span className={`font-mono font-bold text-${multiplierColor}-400`}>
              {(riskMultiplier * 100).toFixed(0)}%
            </span>
          </div>
          {lossMultiplier !== undefined && lossMultiplier < 1.0 && (
            <p className="text-[10px] text-dark-400 mt-1">
              {t('consecutiveLossReduction').replace('{count}', consecutiveLosses || 0).replace('{pct}', (lossMultiplier * 100).toFixed(0))}
            </p>
          )}
          {journalMultiplier !== undefined && journalMultiplier < 1.0 && (
            <p className="text-[10px] text-dark-400">
              {t('journalEmotionReduction').replace('{pct}', (journalMultiplier * 100).toFixed(0))}
            </p>
          )}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('riskInstrument')}</label>
          <div className="relative">
            <select
              data-testid="instrument-select"
              value={instrumentKey}
              onChange={(e) => setInstrumentKey(e.target.value)}
              className="w-full input-cyber appearance-none pr-10 cursor-pointer"
            >
              <option value="forex">{t('instrumentForex')}</option>
              <option value="gold">{t('instrumentGold')}</option>
              <option value="indices">{t('instrumentIndices')}</option>
              <option value="crypto">{t('instrumentCrypto')}</option>
            </select>
            <svg
              className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none"
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
          <p className="text-[10px] text-dark-500 mt-1.5 font-mono">{t(instrument.contractKey)}</p>
        </div>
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
          <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">
            {t('riskStopLoss')} ({t(instrument.unitKey)})
          </label>
          <input
            type="number"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder={instrument.slPlaceholder}
            step={instrument.slStep}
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
          <p data-testid="position-size-value" className={`text-2xl font-bold drop-shadow-[0_0_8px_rgba(251,191,36,0.6)] ${
            sizeAdjusted ? 'text-red-400' : 'text-amber-400'
          }`}>
            {calculations.safeSize !== null
              ? `${calculations.safeSize.toFixed(2)} ${t('lots')}`
              : `0.00 ${t('lots')}`}
          </p>
          {sizeAdjusted && (
            <p className="text-[10px] text-dark-400 mt-1 line-through">
              Raw: {calculations.rawSafeSize?.toFixed(2)} lots
            </p>
          )}

          {/* Truncation warning — rounding up to 2 decimals would exceed the risk budget */}
          {calculations.truncationWarning && (
            <p data-testid="truncation-warning" className="mt-2 text-[10px] text-amber-400 flex items-center justify-center gap-1">
              <span>⚠️</span>
              <span>
                {t('riskTruncatedWarning')
                  .replace('{size}', calculations.safeSize.toFixed(2))
                  .replace('{rounded}', calculations.roundedSize.toFixed(2))}
              </span>
            </p>
          )}
        </div>

        {/* Validation note — only when inputs produce a valid calculation */}
        {calculations.riskAmount !== null && (
          <div data-testid="risk-note" className="mt-4 pt-3 border-t border-amber-500/15 text-center">
            <p className="text-[10px] text-dark-400 font-mono">
              {t('riskPerPip')}: ${calculations.riskPerPip.toFixed(2)}
              <span className="mx-2 text-dark-600">|</span>
              {t('totalMaxLoss')}: ${calculations.maxLoss.toFixed(2)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
