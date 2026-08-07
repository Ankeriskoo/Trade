import { useState, useEffect } from 'react';
import { getAccounts, getStrategies, getTradingPlan } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { useAIContext } from '../context/AIContext';
import EmotionTags from './EmotionTags';

export default function TradeForm({ onSubmit, initialData, onClose }) {
  const [accounts, setAccounts] = useState([]);
  const [strategies, setStrategies] = useState([]);
  const [tradingPlan, setTradingPlan] = useState(null);
  const [checklistState, setChecklistState] = useState({});
  const [form, setForm] = useState({
    account_id: initialData?.account_id || '',
    symbol: initialData?.symbol || '',
    type: initialData?.type || 'buy',
    entry_price: initialData?.entry_price || '',
    exit_price: initialData?.exit_price || '',
    quantity: initialData?.quantity || '',
    entry_date: initialData?.entry_date || new Date().toISOString().slice(0, 16),
    exit_date: initialData?.exit_date || '',
    stop_loss: initialData?.stop_loss || '',
    take_profit: initialData?.take_profit || '',
    strategy: initialData?.strategy || '',
    notes: initialData?.notes || '',
    emotions: initialData?.emotions || [],
    off_plan_reasons: initialData?.off_plan_reasons || [],
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  // Central AI State — the AI Guardrail can lock trading globally, which
  // disables every trade entry control until it unlocks.
  const { isTradingLocked } = useAIContext();

  useEffect(() => {
    Promise.all([getAccounts(), getStrategies(), getTradingPlan()]).then(([accs, strats, plan]) => {
      setAccounts(accs);
      setStrategies(strats);
      setTradingPlan(plan);
      // Initialize checklist state
      const initial = {};
      (plan?.checklist || []).forEach((item, i) => {
        initial[i] = false;
      });
      setChecklistState(initial);
    }).catch(() => {});
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (errors[e.target.name]) {
      setErrors({ ...errors, [e.target.name]: null });
    }
  };

  const validate = () => {
    const errs = {};
    if (!form.account_id) errs.account_id = t('accountRequired');
    if (!form.symbol) errs.symbol = t('symbolRequired');
    if (!form.entry_price || form.entry_price <= 0) errs.entry_price = t('validEntryPrice');
    if (!form.quantity || form.quantity <= 0) errs.quantity = t('validQuantity');
    if (!form.entry_date) errs.entry_date = t('entryDateRequired');
    if (form.exit_price && form.exit_price <= 0) errs.exit_price = t('validExitPrice');

    // Validate checklist: all items must be checked, or flag off-plan (but don't block)
    // Only validate checklist for new trades, not edits
    if (!initialData) {
      const checklistItems = tradingPlan?.checklist || [];
      const totalChecked = Object.values(checklistState).filter(Boolean).length;
      if (checklistItems.length > 0 && totalChecked < checklistItems.length) {
        errs.checklist = t('checklistIncomplete');
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isTradingLocked) return; // AI guardrail lock — never allow entry while locked
    if (!validate()) return;
    setLoading(true);

    // Detect off-plan reasons
    const offPlanReasons = [];

    // Checklist not fully completed (only for new trades, not edits)
    if (!initialData) {
      const checklistItems = tradingPlan?.checklist || [];
      const totalChecked = Object.values(checklistState).filter(Boolean).length;
      if (checklistItems.length > 0 && totalChecked < checklistItems.length) {
        offPlanReasons.push(t('offPlanChecklistSkipped'));
      }
    }

    // Risk check: approximate risk as entry_price * quantity against account balance
    if (tradingPlan?.max_risk_per_trade && form.account_id && form.entry_price && form.quantity) {
      const account = accounts.find(a => a.id === parseInt(form.account_id, 10));
      if (account && account.current_balance) {
        const riskAmount = form.entry_price * form.quantity;
        const riskPercent = (riskAmount / account.current_balance) * 100;
        if (riskPercent > tradingPlan.max_risk_per_trade) {
          offPlanReasons.push(`${t('offPlanRiskExceeded')} (${riskPercent.toFixed(2)}% > ${tradingPlan.max_risk_per_trade}%)`);
        }
      }
    }

    // Trading hours check
    const tradingHours = tradingPlan?.trading_hours;
    if (tradingHours?.start && tradingHours?.end && form.entry_date) {
      const entryTime = new Date(form.entry_date);
      const dayKey = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][entryTime.getDay()];
      const enabledDays = tradingHours.enabledDays || [];
      if (enabledDays.length > 0 && !enabledDays.includes(dayKey)) {
        offPlanReasons.push(`${t('offPlanOutsideDays')}: ${dayKey}`);
      } else {
        const timeStr = entryTime.toTimeString().slice(0, 5);
        if (timeStr < tradingHours.start || timeStr > tradingHours.end) {
          offPlanReasons.push(`${t('offPlanOutsideHours')} (${timeStr})`);
        }
      }
    }

    const data = { ...form, off_plan_reasons: offPlanReasons };

    try {
      await onSubmit(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in" onClick={onClose}>
      <div className="glass-card w-full max-w-lg max-h-[90vh] overflow-y-auto border border-dark-600" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-6 border-b border-dark-700/50">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="animate-icon-pulse">📋</span>
            {initialData ? t('editTrade') : t('newTrade')}
          </h2>
          <button onClick={onClose} className="btn-3d btn-3d-secondary btn-3d-sm p-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* AI Guardrail lock notice */}
          {isTradingLocked && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2 animate-slide-up">
              <span className="text-base">🔒</span>
              <div>
                <p className="font-bold">{t('tradingLockedByAI')}</p>
                <p className="text-red-300/70 mt-0.5">{t('tradeLockedDesc')}</p>
              </div>
            </div>
          )}

          {/* Account */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('account')} *</label>
            <select
              name="account_id"
              value={form.account_id}
              onChange={handleChange}
              className={`w-full input-cyber ${errors.account_id ? 'border-red-500' : ''}`}
            >
              <option value="">{t('selectAccount')}</option>
              {accounts.map(acc => (
                <option key={acc.id} value={acc.id}>{acc.name}</option>
              ))}
            </select>
            {errors.account_id && <p className="text-red-400 text-xs mt-1">{errors.account_id}</p>}
          </div>

          {/* Symbol & Type */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('symbol')} *</label>
              <input
                type="text"
                name="symbol"
                value={form.symbol}
                onChange={handleChange}
                placeholder="AAPL"
                className={`w-full input-cyber ${errors.symbol ? 'border-red-500' : ''}`}
              />
              {errors.symbol && <p className="text-red-400 text-xs mt-1">{errors.symbol}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('type')} *</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, type: 'buy' })}
                  className={`flex-1 btn-3d btn-3d-sm ${
                    form.type === 'buy'
                      ? 'btn-3d-primary'
                      : 'btn-3d-secondary'
                  }`}
                >
                  {t('buy')}
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, type: 'sell' })}
                  className={`flex-1 btn-3d btn-3d-sm ${
                    form.type === 'sell'
                      ? 'btn-3d-danger'
                      : 'btn-3d-secondary'
                  }`}
                >
                  {t('sell')}
                </button>
              </div>
            </div>
          </div>

          {/* Prices */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('entryPrice')} *</label>
              <input
                type="number"
                name="entry_price"
                value={form.entry_price}
                onChange={handleChange}
                step="0.01"
                placeholder="0.00"
                className={`w-full input-cyber ${errors.entry_price ? 'border-red-500' : ''}`}
              />
              {errors.entry_price && <p className="text-red-400 text-xs mt-1">{errors.entry_price}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('exitPrice')}</label>
              <input
                type="number"
                name="exit_price"
                value={form.exit_price}
                onChange={handleChange}
                step="0.01"
                placeholder="Optional"
                className={`w-full input-cyber ${errors.exit_price ? 'border-red-500' : ''}`}
              />
              {errors.exit_price && <p className="text-red-400 text-xs mt-1">{errors.exit_price}</p>}
            </div>
          </div>

          {/* Stop Loss & Take Profit */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('stopLoss')}</label>
              <input
                type="number"
                name="stop_loss"
                value={form.stop_loss}
                onChange={handleChange}
                step="0.01"
                placeholder={t('forRRR')}
                className="w-full input-cyber"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('takeProfit')}</label>
              <input
                type="number"
                name="take_profit"
                value={form.take_profit}
                onChange={handleChange}
                step="0.01"
                placeholder="Optional"
                className="w-full input-cyber"
              />
            </div>
          </div>

          {/* Quantity */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('quantity')} *</label>
            <input
              type="number"
              name="quantity"
              value={form.quantity}
              onChange={handleChange}
              step="0.01"
              placeholder="0"
              className={`w-full input-cyber ${errors.quantity ? 'border-red-500' : ''}`}
            />
            {errors.quantity && <p className="text-red-400 text-xs mt-1">{errors.quantity}</p>}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('entryDate')} *</label>
              <input
                type="datetime-local"
                name="entry_date"
                value={form.entry_date}
                onChange={handleChange}
                className={`w-full input-cyber ${errors.entry_date ? 'border-red-500' : ''}`}
              />
              {errors.entry_date && <p className="text-red-400 text-xs mt-1">{errors.entry_date}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('exitDate')}</label>
              <input
                type="datetime-local"
                name="exit_date"
                value={form.exit_date}
                onChange={handleChange}
                className="w-full input-cyber"
              />
            </div>
          </div>

          {/* Strategy */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('strategy')}</label>
            <select
              name="strategy"
              value={form.strategy}
              onChange={handleChange}
              className="w-full input-cyber"
            >
              <option value="">{t('selectStrategy')}</option>
              {strategies.map(s => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>
          </div>

          {/* Pre-Trade Checklist (from Trading Plan) — only for new trades */}
          {!initialData && tradingPlan?.checklist && tradingPlan.checklist.length > 0 && (
            <div className="bg-dark-800/50 rounded-lg p-4 border border-amber-500/15">
              <div className="flex items-center justify-between mb-3">
                <label className="text-xs font-medium text-amber-400 uppercase tracking-wider flex items-center gap-2">
                  <span>✅</span> {t('preTradeChecklist')}
                </label>
                <span className="font-mono text-[10px] text-dark-400">
                  {Object.values(checklistState).filter(Boolean).length}/{tradingPlan.checklist.length}
                </span>
              </div>
              <div className="space-y-2">
                {tradingPlan.checklist.map((item, idx) => (
                  <label
                    key={idx}
                    className="flex items-center gap-2.5 cursor-pointer group"
                  >
                    <input
                      type="checkbox"
                      checked={checklistState[idx] || false}
                      onChange={() =>
                        setChecklistState({ ...checklistState, [idx]: !checklistState[idx] })
                      }
                      className="w-4 h-4 rounded border-dark-600 bg-dark-900 text-amber-500 focus:ring-amber-500/30 cursor-pointer"
                    />
                    <span className={`text-xs transition-colors ${checklistState[idx] ? 'text-dark-300 line-through' : 'text-dark-200 group-hover:text-white'}`}>
                      {item}
                    </span>
                  </label>
                ))}
              </div>
              {errors.checklist && (
                <p className="text-red-400 text-xs mt-2">{errors.checklist}</p>
              )}
            </div>
          )}

          {/* Emotions */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('emotions')}</label>
            <EmotionTags
              value={form.emotions}
              onChange={(emotions) => setForm({ ...form, emotions })}
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('notes')}</label>
            <textarea
              name="notes"
              value={form.notes}
              onChange={handleChange}
              rows={3}
              placeholder={t('notesPlaceholder')}
              className="w-full input-cyber resize-none"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 btn-3d btn-3d-secondary"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={loading || isTradingLocked}
              className="flex-1 btn-3d btn-3d-primary action-pulse disabled:opacity-50"
            >
              {isTradingLocked ? '🔒 AI Locked' : (loading ? t('saving') : initialData ? t('updateTrade') : t('addTrade'))}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
