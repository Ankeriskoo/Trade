import { useState, useEffect, useCallback } from 'react';
import { getAccounts, createAccount, updateAccount, deleteAccount, createStrategy, getStrategies, deleteStrategy } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../i18n/translations';
import AccountForm from '../components/AccountForm';

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [strategies, setStrategies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [newStrategyName, setNewStrategyName] = useState('');
  const { t, language } = useLanguage();
  const { toast } = useToast();

  const loadData = useCallback(() => {
    Promise.all([getAccounts(), getStrategies()]).then(([accs, strats]) => {
      setAccounts(accs);
      setStrategies(strats);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleCreateAccount = async (data) => {
    await createAccount(data);
    setShowAccountForm(false);
    loadData();
    toast(t('accountAdded'), 'success');
  };

  const handleUpdateAccount = async (data) => {
    await updateAccount(editingAccount.id, data);
    setEditingAccount(null);
    loadData();
    toast(t('accountUpdated'), 'success');
  };

  const handleDeleteAccount = async (id) => {
    if (!confirm(t('deleteAccountConfirm'))) return;
    await deleteAccount(id);
    loadData();
    toast(t('accountDeleted'), 'success');
  };

  const handleAddStrategy = async (e) => {
    e.preventDefault();
    if (!newStrategyName.trim()) return;
    try {
      await createStrategy({ name: newStrategyName.trim() });
      setNewStrategyName('');
      loadData();
      toast(t('strategyAdded'), 'success');
    } catch (err) {
      toast(err.response?.data?.error || 'Failed to create strategy', 'error');
    }
  };

  const handleDeleteStrategy = async (id) => {
    if (!confirm(t('deleteStrategyConfirm'))) return;
    await deleteStrategy(id);
    loadData();
    toast(t('strategyDeleted'), 'success');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-dark-400">
        <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin mr-3"></div>
        {t('loadingAccounts')}
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <span className="animate-icon-pulse">💼</span>
            {t('accounts')}
          </h1>
          <p className="text-dark-400 mt-1">{t('manageAccounts')}</p>
        </div>
        <button
          onClick={() => { setEditingAccount(null); setShowAccountForm(true); }}
          className="btn-3d btn-3d-primary action-pulse inline-flex items-center gap-2"
        >
          <svg className="w-4 h-4 animate-icon-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('newAccount')}
        </button>
      </div>

      {/* Accounts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {accounts.length === 0 ? (
          <div className="col-span-full glass-card p-12 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-dark-800/50 flex items-center justify-center animate-float">
              <svg className="w-8 h-8 text-dark-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <h3 className="text-white font-semibold mb-1">{t('noAccountsYet')}</h3>
            <p className="text-dark-400 text-sm">{t('createAccountToStart')}</p>
          </div>
        ) : (
          accounts.map(acc => (
            <div key={acc.id} className="stat-card stat-emerald group animate-slide-up">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 flex items-center justify-center">
                    <span className="text-emerald-400 font-bold text-sm">
                      {acc.name.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-white font-semibold">{acc.name}</h3>
                    {acc.description && (
                      <p className="text-dark-400 text-xs mt-0.5">{acc.description}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => { setEditingAccount(acc); setShowAccountForm(true); }}
                    className="btn-3d btn-3d-secondary btn-3d-sm p-1.5"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => handleDeleteAccount(acc.id)}
                    className="btn-3d btn-3d-danger btn-3d-sm p-1.5"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <div>
                  <span className="text-dark-500 text-xs block">{t('startingBalance')}</span>
                  <span className="text-white font-medium">${parseFloat(acc.starting_balance).toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-dark-500 text-xs block">{t('created')}</span>
                  <span className="text-dark-300">{formatDate(acc.created_at, language)}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Strategies Section */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-semibold text-white mb-2 flex items-center gap-2">
          <span className="text-purple-400">🎯</span> {t('strategies')}
        </h3>
        <p className="text-dark-400 text-sm mb-4">{t('manageStrategies')}</p>

        {/* Add strategy form */}
        <form onSubmit={handleAddStrategy} className="flex gap-3 mb-6">
          <input
            type="text"
            value={newStrategyName}
            onChange={e => setNewStrategyName(e.target.value)}
            placeholder={t('newStrategyName')}
            className="flex-1 input-cyber"
          />
          <button
            type="submit"
            className="btn-3d btn-3d-primary btn-3d-sm"
          >
            {t('add')}
          </button>
        </form>

        {/* Strategies list */}
        {strategies.length === 0 ? (
          <div className="text-dark-400 text-sm text-center py-4">{t('noStrategiesDefined')}</div>
        ) : (
          <div className="space-y-2">
            {strategies.map(s => (
              <div key={s.id} className="flex items-center justify-between bg-dark-800/50 rounded-xl px-4 py-3 group hover:bg-dark-800 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                  <span className="text-white text-sm font-medium">{s.name}</span>
                  {s.description && <span className="text-dark-500 text-xs">- {s.description}</span>}
                </div>
                <button
                  onClick={() => handleDeleteStrategy(s.id)}
                  className="btn-3d btn-3d-danger btn-3d-sm p-1 opacity-0 group-hover:opacity-100 transition-all"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Account Form Modal */}
      {showAccountForm && (
        <AccountForm
          onSubmit={editingAccount ? handleUpdateAccount : handleCreateAccount}
          initialData={editingAccount}
          onClose={() => { setShowAccountForm(false); setEditingAccount(null); }}
        />
      )}
    </div>
  );
}
