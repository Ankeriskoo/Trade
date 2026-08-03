import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function AccountForm({ onSubmit, initialData, onClose }) {
  const [form, setForm] = useState({
    name: initialData?.name || '',
    account_type: initialData?.account_type || 'live',
    description: initialData?.description || '',
    starting_balance: initialData?.starting_balance || '',
    daily_loss_limit: initialData?.daily_loss_limit ?? '',
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (errors[e.target.name]) {
      setErrors({ ...errors, [e.target.name]: null });
    }
  };

  const validate = () => {
    const errs = {};
    if (!form.name.trim()) errs.name = t('accountRequired');
    if (form.starting_balance === '' || isNaN(form.starting_balance)) errs.starting_balance = t('validStartingBalance');
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      await onSubmit({ ...form, starting_balance: parseFloat(form.starting_balance) || 0, daily_loss_limit: parseFloat(form.daily_loss_limit) || 0 });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in" onClick={onClose}>
      <div className="glass-card w-full max-w-md border border-dark-600" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-6 border-b border-dark-700/50">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="animate-icon-pulse">💼</span>
            {initialData ? t('updateAccount') : t('newAccount')}
          </h2>
          <button onClick={onClose} className="btn-3d btn-3d-secondary btn-3d-sm p-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Name */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('accountName')} *</label>
            <input
              type="text"
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder={t('accountPlaceholder')}
              className={`w-full input-cyber ${errors.name ? 'border-red-500' : ''}`}
            />
            {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name}</p>}
          </div>

          {/* Account Type */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('accountType')} *</label>
            <select
              name="account_type"
              value={form.account_type}
              onChange={handleChange}
              className="w-full input-cyber"
            >
              <option value="live">{t('accountTypeLive')}</option>
              <option value="demo">{t('accountTypeDemo')}</option>
              <option value="prop-firm">{t('accountTypeProp')}</option>
            </select>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('description')}</label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              rows={2}
              placeholder={t('optionalDescription')}
              className="w-full input-cyber resize-none"
            />
          </div>

          {/* Starting Balance */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">{t('startingBalance')} *</label>
            <input
              type="number"
              name="starting_balance"
              value={form.starting_balance}
              onChange={handleChange}
              step="0.01"
              placeholder="10000.00"
              className={`w-full input-cyber ${errors.starting_balance ? 'border-red-500' : ''}`}
            />
            {errors.starting_balance && <p className="text-red-400 text-xs mt-1">{errors.starting_balance}</p>}
          </div>

          {/* Daily Loss Limit */}
          <div>
            <label className="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1.5">
              {t('dailyLossLimit')}
              {form.account_type === 'prop-firm' && <span className="text-amber-400 ml-1">{t('required')}</span>}
            </label>
            <input
              type="number"
              name="daily_loss_limit"
              value={form.daily_loss_limit}
              onChange={handleChange}
              step="0.01"
              placeholder={form.account_type === 'prop-firm' ? '2500.00' : '0.00'}
              className="w-full input-cyber"
            />
            <p className="text-dark-400 text-[10px] mt-1">{t('dailyLossLimitHint')}</p>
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
              {loading ? t('saving') : initialData ? t('updateAccount') : t('createAccount')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
