import { useState, useEffect, useCallback } from 'react';
import { getTradingPlan, updateTradingPlan } from '../api';
import { useLanguage } from '../context/LanguageContext';

const DAYS = [
  { key: 'monday', label: 'Po' },
  { key: 'tuesday', label: 'Ut' },
  { key: 'wednesday', label: 'St' },
  { key: 'thursday', label: 'Št' },
  { key: 'friday', label: 'Pi' },
  { key: 'saturday', label: 'So' },
  { key: 'sunday', label: 'Ne' },
];

export default function TradingPlan() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [newCheckItem, setNewCheckItem] = useState('');
  const [editingCheckIdx, setEditingCheckIdx] = useState(-1);
  const [editCheckValue, setEditCheckValue] = useState('');

  const [plan, setPlan] = useState({
    max_risk_per_trade: 0,
    max_daily_drawdown: 0,
    max_daily_trades: 0,
    trading_hours: { start: '', end: '', enabledDays: [] },
    checklist: [],
    notes: '',
  });

  useEffect(() => {
    getTradingPlan()
      .then((data) => {
        setPlan({
          max_risk_per_trade: data.max_risk_per_trade || 0,
          max_daily_drawdown: data.max_daily_drawdown || 0,
          max_daily_trades: data.max_daily_trades || 0,
          trading_hours: data.trading_hours || { start: '', end: '', enabledDays: [] },
          checklist: data.checklist || [],
          notes: data.notes || '',
        });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateTradingPlan(plan);
      showToast(t('tradingPlanSaved'));
    } catch {
      showToast(t('tradingPlanSaveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (day) => {
    const enabledDays = plan.trading_hours.enabledDays || [];
    const updated = enabledDays.includes(day)
      ? enabledDays.filter((d) => d !== day)
      : [...enabledDays, day];
    setPlan({ ...plan, trading_hours: { ...plan.trading_hours, enabledDays: updated } });
  };

  const addCheckItem = () => {
    const trimmed = newCheckItem.trim();
    if (!trimmed) return;
    setPlan({ ...plan, checklist: [...plan.checklist, trimmed] });
    setNewCheckItem('');
  };

  const removeCheckItem = (idx) => {
    setPlan({ ...plan, checklist: plan.checklist.filter((_, i) => i !== idx) });
  };

  const startEditItem = (idx) => {
    setEditingCheckIdx(idx);
    setEditCheckValue(plan.checklist[idx]);
  };

  const saveEditItem = () => {
    const updated = [...plan.checklist];
    updated[editingCheckIdx] = editCheckValue.trim();
    setPlan({ ...plan, checklist: updated });
    setEditingCheckIdx(-1);
    setEditCheckValue('');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex items-center gap-3 text-dark-400">
          <div className="w-8 h-8 border-2 border-gold-500/30 border-t-gold-500 rounded-full animate-spin" />
          <span className="text-sm font-medium">{t('loadingDashboard')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in max-w-3xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white tracking-tight">
          🎯 {t('tradingPlan')}
        </h1>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg animate-slide-up ${
            toast.type === 'error'
              ? 'bg-red-500/90 text-white'
              : 'bg-emerald-500/90 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Risk Rules Section */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-amber-400">🛡️</span> {t('riskRules')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">
              {t('maxRiskPerTrade')}
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.1"
                min="0"
                value={plan.max_risk_per_trade}
                onChange={(e) => setPlan({ ...plan, max_risk_per_trade: parseFloat(e.target.value) || 0 })}
                className="w-full input-cyber pr-10"
                placeholder="1.0"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 text-xs font-mono">%</span>
            </div>
            <p className="text-[10px] text-dark-500 mt-1">{t('maxRiskPerTradeHint')}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">
              {t('maxDailyDrawdown')}
            </label>
            <div className="relative">
              <input
                type="number"
                step="1"
                min="0"
                value={plan.max_daily_drawdown}
                onChange={(e) => setPlan({ ...plan, max_daily_drawdown: parseFloat(e.target.value) || 0 })}
                className="w-full input-cyber pr-10"
                placeholder="2500"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 text-xs font-mono">$</span>
            </div>
            <p className="text-[10px] text-dark-500 mt-1">{t('maxDailyDrawdownHint')}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">
              {t('maxDailyTrades')}
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={plan.max_daily_trades}
              onChange={(e) => setPlan({ ...plan, max_daily_trades: parseInt(e.target.value) || 0 })}
              className="w-full input-cyber"
              placeholder="3"
            />
            <p className="text-[10px] text-dark-500 mt-1">{t('maxDailyTradesHint')}</p>
          </div>
        </div>
      </div>

      {/* Schedule Section */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-blue-400">🕐</span> {t('tradingSchedule')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {/* Time Pickers */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-2">
              {t('activeTradingHours')}
            </label>
            <div className="flex items-center gap-3">
              <input
                type="time"
                value={plan.trading_hours.start}
                onChange={(e) =>
                  setPlan({ ...plan, trading_hours: { ...plan.trading_hours, start: e.target.value } })
                }
                className="input-cyber text-sm py-1.5"
              />
              <span className="text-dark-400 text-xs">–</span>
              <input
                type="time"
                value={plan.trading_hours.end}
                onChange={(e) =>
                  setPlan({ ...plan, trading_hours: { ...plan.trading_hours, end: e.target.value } })
                }
                className="input-cyber text-sm py-1.5"
              />
            </div>
          </div>

          {/* Day Checkboxes */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-2">
              {t('activeDays')}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((day) => {
                const active = (plan.trading_hours.enabledDays || []).includes(day.key);
                return (
                  <button
                    key={day.key}
                    type="button"
                    onClick={() => toggleDay(day.key)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 border ${
                      active
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                        : 'bg-dark-800/50 border-dark-700/50 text-dark-400 hover:text-dark-300'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Checklist Builder */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-emerald-400">✅</span> {t('preTradeChecklist')}
        </h2>
        <p className="text-xs text-dark-400 mb-3">
          {t('preTradeChecklistHint')}
        </p>

        {/* Existing items */}
        {plan.checklist.length > 0 && (
          <div className="space-y-2 mb-4">
            {plan.checklist.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2.5 bg-dark-800/50 rounded-lg px-3 py-2 border border-dark-700/50 group hover:border-dark-600/70 transition-colors"
              >
                <span className="text-amber-400 text-xs font-mono w-4 shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                {editingCheckIdx === idx ? (
                  <input
                    type="text"
                    value={editCheckValue}
                    onChange={(e) => setEditCheckValue(e.target.value)}
                    onBlur={saveEditItem}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveEditItem(); }}
                    className="flex-1 bg-dark-900 border border-amber-500/30 rounded px-2 py-1 text-white text-xs outline-none"
                    autoFocus
                  />
                ) : (
                  <span className="flex-1 text-xs text-dark-200 truncate">{item}</span>
                )}
                <button
                  onClick={() => startEditItem(idx)}
                  className="p-1 text-dark-500 hover:text-amber-400 opacity-0 group-hover:opacity-100 transition-all"
                  title="Upraviť"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </button>
                <button
                  onClick={() => removeCheckItem(idx)}
                  className="p-1 text-dark-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
                  title="Odstrániť"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Add new item */}
        <div className="flex gap-2">
          <input
            type="text"
            value={newCheckItem}
            onChange={(e) => setNewCheckItem(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addCheckItem(); }}
            placeholder={t('newChecklistItemPlaceholder')}
            className="flex-1 input-cyber text-sm"
          />
          <button
            type="button"
            onClick={addCheckItem}
            className="btn-3d btn-3d-primary btn-3d-sm flex-shrink-0"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
      </div>

      {/* Rules & Notes */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-purple-400">📝</span> {t('rulesAndNotes')}
        </h2>
        <textarea
          value={plan.notes}
          onChange={(e) => setPlan({ ...plan, notes: e.target.value })}
          rows={5}
          placeholder={t('rulesAndNotesPlaceholder')}
          className="w-full input-cyber resize-none"
        />
      </div>

      {/* Save Button */}
      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={saving}
          className="btn-3d btn-3d-primary action-pulse disabled:opacity-50 px-8"
        >
          {saving ? (
            <span className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {t('saving')}
            </span>
          ) : (
            t('saveTradingPlan')
          )}
        </button>
      </div>
    </div>
  );
}
