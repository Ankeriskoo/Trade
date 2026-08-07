import { useState, useEffect, useMemo } from 'react';
import { getTrades, createTrade, updateTrade, deleteTrade, getAccounts } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { useAIContext } from '../context/AIContext';
import { useToast } from '../context/ToastContext';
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
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTrade, setEditingTrade] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState('asc');
  const [columns, setColumns] = useState(() => {
    const saved = localStorage.getItem('trades-columns');
    return saved ? { ...DEFAULT_COLUMNS, ...JSON.parse(saved) } : DEFAULT_COLUMNS;
  });
  const { t, language } = useLanguage();
  const { toast } = useToast();

  // Central AI State — trade entry is disabled while the AI guardrail has trading locked
  const { isTradingLocked } = useAIContext();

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
    if (accountFilter) params.account_id = accountFilter;

    getTrades(params).then(data => {
      setTrades(data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    getAccounts().then(setAccounts).catch(() => {});
  }, []);

  useEffect(() => {
    setSelectedIds([]);
    loadTrades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, symbolFilter, accountFilter]);

  const handleCreate = async (data) => {
    await createTrade(data);
    setShowForm(false);
    loadTrades();
    toast(t('tradeAdded'), 'success');
  };

  const handleUpdate = async (data) => {
    await updateTrade(editingTrade.id, data);
    setEditingTrade(null);
    loadTrades();
    toast(t('tradeUpdated'), 'success');
  };

  const handleDelete = async (id) => {
    if (!confirm(t('deleteTradeConfirm'))) return;
    await deleteTrade(id);
    loadTrades();
    toast(t('tradeDeleted'), 'success');
  };

  // --- Bulk selection & actions ---
  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    setSelectedIds(prev =>
      prev.length === trades.length ? [] : trades.map(t => t.id)
    );
  };

  const handleBulkClose = async () => {
    const openIds = selectedIds.filter(id => {
      const trade = trades.find(t => t.id === id);
      return trade?.status === 'open';
    });
    if (openIds.length === 0) return;
    setBulkLoading(true);
    try {
      await Promise.all(openIds.map(id => updateTrade(id, { status: 'closed' })));
      setSelectedIds([]);
      loadTrades();
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!confirm(t('bulkDeleteConfirm').replace('{count}', selectedIds.length))) return;
    setBulkLoading(true);
    try {
      await Promise.all(selectedIds.map(id => deleteTrade(id)));
      setSelectedIds([]);
      loadTrades();
    } finally {
      setBulkLoading(false);
    }
  };

  const openSelectedCount = selectedIds.filter(id => {
    const trade = trades.find(t => t.id === id);
    return trade?.status === 'open';
  }).length;

  // --- Column sorting ---
  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortedTrades = useMemo(() => {
    if (!sortKey) return trades;
    const sorted = [...trades].sort((a, b) => {
      let va, vb;
      switch (sortKey) {
        case 'symbol': va = a.symbol || ''; vb = b.symbol || ''; break;
        case 'type': va = a.type || ''; vb = b.type || ''; break;
        case 'entry': va = parseFloat(a.entry_price) || 0; vb = parseFloat(b.entry_price) || 0; break;
        case 'exit': va = a.exit_price ? parseFloat(a.exit_price) : Infinity; vb = b.exit_price ? parseFloat(b.exit_price) : Infinity; break;
        case 'qty': va = parseFloat(a.quantity) || 0; vb = parseFloat(b.quantity) || 0; break;
        case 'pnl': va = a.profit_loss !== null ? parseFloat(a.profit_loss) : Infinity; vb = b.profit_loss !== null ? parseFloat(b.profit_loss) : Infinity; break;
        case 'status': va = a.status || ''; vb = b.status || ''; break;
        case 'account': va = a.account_name || ''; vb = b.account_name || ''; break;
        case 'date': va = a.entry_date || ''; vb = b.entry_date || ''; break;
        default: return 0;
      }
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [trades, sortKey, sortDir]);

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
          disabled={isTradingLocked}
          title={isTradingLocked ? t('tradingLockedTitle') : t('newTrade')}
          className={`btn-3d btn-3d-primary action-pulse inline-flex items-center gap-2 ${
            isTradingLocked ? 'opacity-60 cursor-not-allowed grayscale' : ''
          }`}
        >
          {isTradingLocked ? (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          ) : (
            <svg className="w-4 h-4 animate-icon-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          )}
          {isTradingLocked ? '🔒 AI Locked' : t('newTrade')}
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
        <select
          value={accountFilter}
          onChange={e => setAccountFilter(e.target.value)}
          className="input-cyber"
        >
          <option value="">{t('accountFilterAll')}</option>
          {accounts.map(acc => (
            <option key={acc.id} value={acc.id}>{acc.name}</option>
          ))}
        </select>
        <div className="ml-auto">
          <ColumnToggle columns={columns} onToggle={toggleColumn} onShowAll={showAllColumns} t={t} />
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {selectedIds.length > 0 && !loading && (
        <div className="glass-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 animate-slide-up border-l-4 border-l-amber-500">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedIds([])}
              className="p-1 rounded hover:bg-dark-800/50 transition-colors"
              title={t('cancelSelection')}
            >
              <svg className="w-4 h-4 text-dark-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <span className="text-sm font-semibold text-white">
              <span className="text-amber-400">{selectedIds.length}</span>
              {t('selectedCount').replace('{count}', '')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {openSelectedCount > 0 && (
              <button
                onClick={handleBulkClose}
                disabled={bulkLoading}
                className="btn-3d btn-3d-sm inline-flex items-center gap-2 text-xs"
                style={{
                  background: 'linear-gradient(180deg, #3b82f6 0%, #2563eb 100%)',
                  boxShadow: '0 4px 0 0 #1d4ed8, 0 6px 10px -2px rgba(59,130,246,0.3)',
                  color: '#fff',
                }}
              >
                {bulkLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                )}
                {t('closeSelected').replace('{count}', openSelectedCount)}
              </button>
            )}
            <button
              onClick={handleBulkDelete}
              disabled={bulkLoading}
              className="btn-3d btn-3d-danger btn-3d-sm inline-flex items-center gap-2 text-xs"
            >
              {bulkLoading ? (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              )}
              {t('deleteSelected').replace('{count}', selectedIds.length)}
            </button>
          </div>
        </div>
      )}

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
            disabled={isTradingLocked}
            className={`btn-3d btn-3d-primary action-pulse ${isTradingLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            {isTradingLocked ? '🔒 AI Locked — Entry Disabled' : t('addYourFirstTrade')}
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
                  <th className="sticky-col-left w-10" style={{ zIndex: 11 }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.length === trades.length && trades.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-dark-600 bg-dark-800 text-amber-500 focus:ring-amber-500 focus:ring-offset-0 cursor-pointer"
                    />
                  </th>
                  {columns.symbol && (
                    <th
                      className="sticky-col-left cursor-pointer select-none hover:text-white transition-colors"
                      style={{ left: '40px' }}
                      onClick={() => handleSort('symbol')}
                    >
                      <span className="inline-flex items-center gap-1">
                        {t('symbol')}
                        {sortKey === 'symbol' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.type && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('type')}>
                      <span className="inline-flex items-center gap-1">
                        {t('type')}
                        {sortKey === 'type' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.entry && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('entry')}>
                      <span className="inline-flex items-center gap-1">
                        {t('entry')}
                        {sortKey === 'entry' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.exit && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('exit')}>
                      <span className="inline-flex items-center gap-1">
                        {t('exit')}
                        {sortKey === 'exit' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.qty && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('qty')}>
                      <span className="inline-flex items-center gap-1">
                        {t('qty')}
                        {sortKey === 'qty' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.pnl && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('pnl')}>
                      <span className="inline-flex items-center gap-1">
                        {t('pnl')}
                        {sortKey === 'pnl' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.status && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('status')}>
                      <span className="inline-flex items-center gap-1">
                        {t('status')}
                        {sortKey === 'status' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.account && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('account')}>
                      <span className="inline-flex items-center gap-1">
                        {t('account')}
                        {sortKey === 'account' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.date && (
                    <th className="cursor-pointer select-none hover:text-white transition-colors" onClick={() => handleSort('date')}>
                      <span className="inline-flex items-center gap-1">
                        {t('date')}
                        {sortKey === 'date' && <SortArrow dir={sortDir} />}
                      </span>
                    </th>
                  )}
                  {columns.actions && <th className="sticky-col-right">{t('actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {sortedTrades.map(trade => {
                  const pnl = formatPnl(trade.profit_loss);
                  return (
                    <tr key={trade.id} className={`hover:bg-dark-800/50 transition-colors ${selectedIds.includes(trade.id) ? 'bg-amber-500/5' : ''}`}>
                      <td className="sticky-col-left" style={{ zIndex: 11 }}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(trade.id)}
                          onChange={() => toggleSelect(trade.id)}
                          className="w-4 h-4 rounded border-dark-600 bg-dark-800 text-amber-500 focus:ring-amber-500 focus:ring-offset-0 cursor-pointer"
                        />
                      </td>
                      {columns.symbol && (
                        <td className="sticky-col-left" style={{ left: '40px' }}>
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
                          <div className="flex items-center gap-2">
                            {trade.status === 'open' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/25 shadow-[0_0_8px_rgba(59,130,246,0.15)]">
                                <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse shadow-[0_0_6px_rgba(59,130,246,0.6)]" />
                                {trade.status}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-dark-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-dark-500" />
                                {trade.status}
                              </span>
                            )}
                            {trade.off_plan_reasons && trade.off_plan_reasons.length > 0 && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-red-500/10 text-red-400 border border-red-500/20"
                                title={trade.off_plan_reasons.join(', ')}
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                                Off Plan
                              </span>
                            )}
                          </div>
                        </td>
                      )}
                      {columns.account && <td className="text-sm text-dark-300">{trade.account_name}</td>}
                      {columns.date && <td className="text-sm text-dark-400">{formatTradeDate(trade.entry_date)}</td>}
                      {columns.actions && (
                        <td className="sticky-col-right">
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={() => { setEditingTrade(trade); setShowForm(true); }}
                              className="p-1.5 rounded-lg text-dark-500 hover:text-amber-400 hover:bg-amber-400/10 transition-all duration-200 group"
                              title={t('editTrade')}
                            >
                              <svg className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDelete(trade.id)}
                              className="p-1.5 rounded-lg text-dark-500 hover:text-red-400 hover:bg-red-400/10 transition-all duration-200 group"
                              title={t('deleteTradeConfirm')}
                            >
                              <svg className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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

function SortArrow({ dir }) {
  return dir === 'asc' ? (
    <svg className="w-3 h-3 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
    </svg>
  ) : (
    <svg className="w-3 h-3 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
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
