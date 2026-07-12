import { useState, useEffect } from 'react';
import { getTrades, createTrade, updateTrade, deleteTrade } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { formatDate } from '../i18n/translations';
import TradeForm from '../components/TradeForm';

const DEFAULT_COLUMNS = {
  symbol: true,
  type: true,
  entry: true,
  exit: true,
  qty: true,
  pnl: true,
  status: true,
  account: true,
  date: true,
  actions: true,
};

export default function Trades() {
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTrade, setEditingTrade] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [columns, setColumns] = useState(() => {
    const saved = localStorage.getItem('trades-columns');
    return saved ? { ...DEFAULT_COLUMNS, ...JSON.parse(saved) } : DEFAULT_COLUMNS;
  });
  const { t, language } = useLanguage();

  const toggleColumn = (key) => {
    setColumns(prev => {
      if (prev[key]) {
        const visibleCount = Object.values(prev).filter(Boolean).length;
        if (visibleCount <= 1) return prev;
      }
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem('trades-columns', JSON.stringify(next));
      return next;
    });
  };

  const showAllColumns = () => {
    const next = { ...DEFAULT_COLUMNS };
    setColumns(next);
    localStorage.setItem('trades-columns', JSON.stringify(next));
  };

  const loadTrades = () => {
    const params = {};
    if (statusFilter) params.status = statusFilter;
    if (symbolFilter) params.symbol = symbolFilter;

    getTrades(params).then(data => {
      setTrades(data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    loadTrades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, symbolFilter]);

  const handleCreate = async (data) => {
    await createTrade(data);
    setShowForm(false);
    loadTrades();
  };

  const handleUpdate = async (data) => {
    await updateTrade(editingTrade.id, data);
    setEditingTrade(null);
    loadTrades();
  };

  const handleDelete = async (id) => {
    if (!confirm(t('deleteTradeConfirm'))) return;
    await deleteTrade(id);
    loadTrades();
  };

  const formatPnl = (pl) => {
    if (pl === null || pl === undefined) return { text: 'Open', color: 'text-dark-400', bg: 'bg-dark-800' };
    const num = parseFloat(pl);
    return num > 0
      ? { text: `+$${num.toFixed(2)}`, color: 'text-emerald-400', bg: 'bg-emerald-500/10' }
      : num < 0
        ? { text: `-$${Math.abs(num).toFixed(2)}`, color: 'text-red-400', bg: 'bg-red-500/10' }
        : { text: '$0.00', color: 'text-dark-400', bg: 'bg-dark-800' };
  };

  const formatTradeDate = (d) => {
    return formatDate(d, language);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <span className="animate-icon-pulse">📈</span>
            {t('trades')}
          </h1>
          <p className="text-dark-400 mt-1">{t('yourTradeJournal')}</p>
        </div>
        <button
          onClick={() => { setEditingTrade(null); setShowForm(true); }}
          className="btn-3d btn-3d-primary action-pulse inline-flex items-center gap-2"
        >
          <svg className="w-4 h-4 animate-icon-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('newTrade')}
        </button>
      </div>

      {/* Filters & Column Toggle */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="input-cyber"
        >
          <option value="">{t('allStatus')}</option>
          <option value="open">{t('openStatus')}</option>
          <option value="closed">{t('closedStatus')}</option>
        </select>
        <input
          type="text"
          value={symbolFilter}
          onChange={e => setSymbolFilter(e.target.value)}
          placeholder={t('filterBySymbol')}
          className="input-cyber"
        />
        <div className="ml-auto">
          <ColumnToggle columns={columns} onToggle={toggleColumn} onShowAll={showAllColumns} t={t} />
        </div>
      </div>

      {/* Trades Table */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-dark-400">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin mr-3"></div>
          {t('loadingTrades')}
        </div>
      ) : trades.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-dark-800/50 flex items-center justify-center animate-float">
            <svg className="w-8 h-8 text-dark-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
          <h3 className="text-white font-semibold mb-1">{t('noTradesYet')}</h3>
          <p className="text-dark-400 text-sm mb-4">{t('addFirstTrade')}</p>
          <button
            onClick={() => { setEditingTrade(null); setShowForm(true); }}
            className="btn-3d btn-3d-primary action-pulse"
          >
            {t('addYourFirstTrade')}
          </button>
        </div>
      ) : (
        <div className="glass-card overflow-hidden">
          {/* Mobile scroll hint */}
          <div className="md:hidden px-4 py-2 flex items-center justify-between text-xs text-dark-400 border-b border-dark-700/30">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 scroll-hint-arrow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              <span>{t('scrollHint')}</span>
            </div>
            <div className="flex items-center gap-1 text-dark-500">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
              </svg>
              <span>{t('pinchToZoom')}</span>
            </div>
          </div>
          
          {/* Scrollable table container */}
          <div className="overflow-x-auto trades-table-scroll pinch-zoom-container">
            <table className="w-full table-cyber trades-table">
              <thead>
                <tr>
                  {columns.symbol && <th className="sticky-col-left">{t('symbol')}</th>}
                  {columns.type && <th>{t('type')}</th>}
                  {columns.entry && <th>{t('entry')}</th>}
                  {columns.exit && <th>{t('exit')}</th>}
                  {columns.qty && <th>{t('qty')}</th>}
                  {columns.pnl && <th>{t('pnl')}</th>}
                  {columns.status && <th>{t('status')}</th>}
                  {columns.account && <th>{t('account')}</th>}
                  {columns.date && <th>{t('date')}</th>}
                  {columns.actions && <th className="sticky-col-right">{t('actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {trades.map(trade => {
                  const pnl = formatPnl(trade.profit_loss);
                  return (
                    <tr key={trade.id} className="hover:bg-dark-800/50 transition-colors">
                      {columns.symbol && (
                        <td className="sticky-col-left">
                          <span className="text-white font-medium text-sm">{trade.symbol}</span>
                          {trade.strategy && <span className="text-dark-500 text-xs block">{trade.strategy}</span>}
                        </td>
                      )}
                      {columns.type && (
                        <td>
                          <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${
                            trade.type === 'buy' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                          }`}>
                            {trade.type.toUpperCase()}
                          </span>
                        </td>
                      )}
                      {columns.entry && <td className="text-sm text-dark-300">${parseFloat(trade.entry_price).toFixed(2)}</td>}
                      {columns.exit && (
                        <td className="text-sm text-dark-300">
                          {trade.exit_price ? `$${parseFloat(trade.exit_price).toFixed(2)}` : '-'}
                        </td>
                      )}
                      {columns.qty && <td className="text-sm text-dark-300">{trade.quantity}</td>}
                      {columns.pnl && (
                        <td>
                          <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${pnl.color} ${pnl.bg}`}>
                            {pnl.text}
                          </span>
                        </td>
                      )}
                      {columns.status && (
                        <td>
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                            trade.status === 'open' ? 'text-amber-400' : 'text-dark-400'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${trade.status === 'open' ? 'bg-amber-400 animate-pulse' : 'bg-dark-500'}`} />
                            {trade.status}
                          </span>
                        </td>
                      )}
                      {columns.account && <td className="text-sm text-dark-300">{trade.account_name}</td>}
                      {columns.date && <td className="text-sm text-dark-400">{formatTradeDate(trade.entry_date)}</td>}
                      {columns.actions && (
                        <td className="sticky-col-right">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => { setEditingTrade(trade); setShowForm(true); }}
                              className="btn-3d btn-3d-secondary btn-3d-sm p-1.5"
                              title={t('editTrade')}
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDelete(trade.id)}
                              className="btn-3d btn-3d-danger btn-3d-sm p-1.5"
                              title={t('deleteTradeConfirm')}
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Trade Form Modal */}
      {showForm && (
        <TradeForm
          onSubmit={editingTrade ? handleUpdate : handleCreate}
          initialData={editingTrade}
          onClose={() => { setShowForm(false); setEditingTrade(null); }}
        />
      )}
    </div>
  );
}

function ColumnToggle({ columns, onToggle, onShowAll, t }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.column-toggle-wrapper')) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const visibleCount = Object.values(columns).filter(Boolean).length;
  const totalCount = Object.keys(columns).length;

  return (
    <div className="relative column-toggle-wrapper">
      <button
        onClick={() => setOpen(!open)}
        className="btn-3d btn-3d-secondary btn-3d-sm inline-flex items-center gap-2"
        title={t('showHideColumns')}
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
        <span className="hidden sm:inline">{t('columns')}</span>
        <span className="text-xs bg-dark-700/50 px-1.5 py-0.5 rounded-full">{visibleCount}/{totalCount}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-56 glass-card p-3 z-50 animate-fade-in shadow-xl max-w-[90vw]">
          <p className="text-xs font-medium text-dark-400 uppercase tracking-wider mb-2 px-1">{t('showHideColumns')}</p>
          <div className="space-y-1">
            {Object.entries({
              symbol: t('symbol'),
              type: t('type'),
              entry: t('entry'),
              exit: t('exit'),
              qty: t('qty'),
              pnl: t('pnl'),
              status: t('status'),
              account: t('account'),
              date: t('date'),
              actions: t('actions'),
            }).map(([key, label]) => {
              const isActions = key === 'actions';
              const canHide = !isActions && visibleCount > 1;
              return (
                <label
                  key={key}
                  className={`flex items-center gap-3 px-2 py-1.5 rounded-lg transition-colors ${
                    isActions ? 'bg-dark-800/30 cursor-not-allowed opacity-70' : 'hover:bg-dark-800/50 cursor-pointer'
                  }`}
                  title={isActions ? 'Actions column cannot be hidden' : ''}
                >
                  <input
                    type="checkbox"
                    checked={columns[key]}
                    onChange={() => canHide && onToggle(key)}
                    disabled={isActions}
                    className="w-4 h-4 rounded border-dark-600 bg-dark-800 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  <span className="text-sm text-dark-200">
                    {label}
                    {isActions && <span className="text-dark-500 text-xs ml-1">({t('required')})</span>}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-dark-700/50">
            <button
              onClick={onShowAll}
              className="w-full text-xs text-emerald-400 hover:text-emerald-300 py-1 transition-colors"
            >
              {t('showAllColumns')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
