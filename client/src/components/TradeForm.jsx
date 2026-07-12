import { useState, useEffect } from 'react';
import { getAccounts, getStrategies } from '../api';
import { useLanguage } from '../context/LanguageContext';
import EmotionTags from './EmotionTags';

export default function TradeForm({ onSubmit, initialData, onClose }) {
  const [accounts, setAccounts] = useState([]);
  const [strategies, setStrategies] = useState([]);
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
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    Promise.all([getAccounts(), getStrategies()]).then(([accs, strats]) => {
      setAccounts(accs);
      setStrategies(strats);
    });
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
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      await onSubmit(form);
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
              disabled={loading}
              className="flex-1 btn-3d btn-3d-primary action-pulse disabled:opacity-50"
            >
              {loading ? t('saving') : initialData ? t('updateTrade') : t('addTrade')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
