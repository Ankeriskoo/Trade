import { useState, useEffect } from 'react';
import { getStats, getAccounts, getTrades } from '../api';
import { useLanguage } from '../context/LanguageContext';
import StatCard from '../components/StatCard';
import EquityCurve from '../components/EquityCurve';
import ActivityCalendar from '../components/ActivityCalendar';
import CsvUploader from '../components/CsvUploader';
import PositionSizeCalculator from '../components/PositionSizeCalculator';
import PsychologicalAnalysis from '../components/PsychologicalAnalysis';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [trades, setTrades] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [accountType, setAccountType] = useState('all');
  const [loading, setLoading] = useState(true);
  const { t } = useLanguage();

  const loadData = () => {
    Promise.all([getStats(accountType === 'all' ? undefined : { account_type: accountType }), getTrades({ account_type: accountType }), getAccounts()])
      .then(([statsData, tradesData, accountsData]) => {
        setStats(statsData);
        setTrades(tradesData);
        setAccounts(accountsData);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountType]);


  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex items-center gap-3 text-dark-400">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin"></div>
          <span className="text-sm">{t('loadingDashboard')}</span>
        </div>
      </div>
    );
  }

  const statsData = stats || {
    totalTrades: 0, openTrades: 0, closedTrades: 0,
    wins: 0, losses: 0, breakevens: 0,
    winRate: 0, totalPL: 0, avgPL: 0,
    profitFactor: '0', grossProfit: 0, grossLoss: 0, avgRRR: 'N/A',
    bestTrade: null, worstTrade: null,
    maxDrawdown: 0, maxDrawdownPercent: 0, sharpeRatio: 'N/A',
    bestDay: null, worstDay: null,
    bySymbol: [], byStrategy: [], monthlyPL: [],
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <span className="animate-icon-pulse">📊</span>
            {t('dashboard')}
          </h1>
          <p className="text-dark-400 mt-1">{t('trackPerformance')}</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="text-dark-400 text-sm hidden sm:block">{t('accountFilterLabel')}</label>
          <select
            value={accountType}
            onChange={(e) => setAccountType(e.target.value)}
            className="input-cyber"
          >
            <option value="all">{t('accountFilterAll')}</option>
            <option value="live">{t('accountFilterLive')}</option>
            <option value="demo">{t('accountFilterDemo')}</option>
            <option value="prop-firm">{t('accountFilterProp')}</option>
          </select>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label={t('totalPL')}
          value={`$${parseFloat(statsData.totalPL || 0).toFixed(2)}`}
          subtext={t('allClosedTrades')}
          color={statsData.totalPL >= 0 ? 'emerald' : 'red'}
          pulse={true}
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
        <StatCard
          label={t('winRate')}
          value={`${statsData.winRate}%`}
          subtext={`${statsData.wins}W / ${statsData.losses}L / ${statsData.breakevens}B`}
          color="blue"
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          }
        />
        <StatCard
          label={t('profitFactor')}
          value={statsData.profitFactor}
          subtext={parseFloat(statsData.profitFactor) >= 1 ? t('profitableStrategy') : t('needsImprovement')}
          color={parseFloat(statsData.profitFactor) >= 1 ? 'emerald' : 'red'}
          pulse={parseFloat(statsData.profitFactor) >= 2}
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          }
        />
        <StatCard
          label={t('avgRRR')}
          value={statsData.avgRRR === 'N/A' ? 'N/A' : `${statsData.avgRRR}:1`}
          subtext={statsData.avgRRR === 'N/A' ? t('addStopLosses') : t('riskRewardRatio')}
          color={parseFloat(statsData.avgRRR) >= 2 ? 'emerald' : parseFloat(statsData.avgRRR) >= 1 ? 'amber' : 'purple'}
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
          }
        />
      </div>

      {/* Secondary Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label={t('totalTrades')}
          value={statsData.totalTrades}
          subtext={`${statsData.openTrades} ${t('open')} • ${statsData.closedTrades} ${t('closed')}`}
          color="purple"
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          }
        />
        <StatCard
          label={t('avgPLTrade')}
          value={`$${parseFloat(statsData.avgPL || 0).toFixed(2)}`}
          subtext={t('perClosedTrade')}
          color="amber"
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
          }
        />
        <StatCard
          label={t('grossProfit')}
          value={`$${parseFloat(statsData.grossProfit || 0).toFixed(2)}`}
          subtext={`${statsData.wins} ${t('winningTrades')}`}
          color="emerald"
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11l5-5m0 0l5 5m-5-5v12" />
            </svg>
          }
        />
        <StatCard
          label={t('grossLoss')}
          value={`$${parseFloat(statsData.grossLoss || 0).toFixed(2)}`}
          subtext={`${statsData.losses} ${t('losingTrades')}`}
          color="red"
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 13l-5 5m0 0l-5-5m5 5V6" />
            </svg>
          }
        />
      </div>

      {/* CSV Import + Risk Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CsvUploader accounts={accounts} onSuccess={loadData} />
        <PositionSizeCalculator />
      </div>

      {/* Psychological Analysis */}
      <PsychologicalAnalysis trades={trades} />

      {/* Equity Curve Chart */}
      <EquityCurve accountType={accountType} />

      {/* Activity Calendar */}
      <ActivityCalendar trades={trades} />

      {/* Bottom Grid: Best/Worst + By Symbol */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Best & Worst */}
        <div className="glass-card p-6">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <span className="text-emerald-400">🏆</span> {t('bestWorstTrades')}
          </h3>
          <div className="space-y-4">
            {statsData.bestTrade ? (
              <div className="bg-dark-800/50 rounded-xl p-4 border border-emerald-500/20 animate-slide-up">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-dark-400 uppercase">{t('bestTrade')}</span>
                  <span className="text-emerald-400 font-bold">+${parseFloat(statsData.bestTrade?.profit_loss || 0).toFixed(2)}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-white font-medium">{statsData.bestTrade.symbol}</span>
                  <span className="text-dark-500">•</span>
                  <span className="text-dark-400">{statsData.bestTrade.type.toUpperCase()}</span>
                  <span className="text-dark-500">•</span>
                  <span className="text-dark-400">{statsData.bestTrade.account_name}</span>
                </div>
              </div>
            ) : (
              <div className="bg-dark-800/50 rounded-xl p-4 text-dark-400 text-sm text-center">{t('noClosedTrades')}</div>
            )}
            {statsData.worstTrade ? (
              <div className="bg-dark-800/50 rounded-xl p-4 border border-red-500/20 animate-slide-up" style={{ animationDelay: '0.1s' }}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-dark-400 uppercase">{t('worstTrade')}</span>
                  <span className="text-red-400 font-bold">${parseFloat(statsData.worstTrade?.profit_loss || 0).toFixed(2)}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-white font-medium">{statsData.worstTrade.symbol}</span>
                  <span className="text-dark-500">•</span>
                  <span className="text-dark-400">{statsData.worstTrade.type.toUpperCase()}</span>
                  <span className="text-dark-500">•</span>
                  <span className="text-dark-400">{statsData.worstTrade.account_name}</span>
                </div>
              </div>
            ) : (
              <div className="bg-dark-800/50 rounded-xl p-4 text-dark-400 text-sm text-center">{t('noClosedTrades')}</div>
            )}
          </div>
        </div>

        {/* By Symbol */}
        <div className="glass-card p-6">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <span className="text-purple-400">📈</span> {t('performanceBySymbol')}
          </h3>
          {statsData.bySymbol.length > 0 ? (
            <div className="space-y-3">
              {statsData.bySymbol.map((item, i) => (
                <div key={i} className="flex items-center justify-between bg-dark-800/50 rounded-xl p-3 hover:bg-dark-800 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${item.total_pl >= 0 ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                    <span className="text-white font-medium text-sm">{item.symbol}</span>
                    <span className="text-dark-500 text-xs">{item.trades} {t('tradesCount')}</span>
                  </div>
                  <div className="text-right">
                    <span className={`font-bold text-sm ${item.total_pl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      ${parseFloat(item.total_pl || 0).toFixed(2)}
                    </span>
                    <span className="text-dark-500 text-xs block">{t('avg')} ${parseFloat(item.avg_pl || 0).toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-dark-400 text-sm text-center py-8">{t('noSymbolData')}</div>
          )}
        </div>

        {/* Advanced Metrics */}
        <div className="glass-card p-6">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <span className="text-amber-400">🎯</span> {t('advancedMetrics')}
          </h3>
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-dark-800/50 rounded-xl p-4">
              <div>
                <p className="text-dark-400 text-xs uppercase tracking-wider">{t('maxDrawdown')}</p>
                <p className="text-white font-bold text-lg">${parseFloat(statsData.maxDrawdown || 0).toFixed(2)}</p>
              </div>
              <div className="text-right">
                <p className="text-dark-400 text-xs uppercase tracking-wider">{t('maxDrawdownPercent')}</p>
                <p className="text-red-400 font-bold text-lg">{statsData.maxDrawdownPercent}%</p>
              </div>
            </div>
            <div className="flex items-center justify-between bg-dark-800/50 rounded-xl p-4">
              <div>
                <p className="text-dark-400 text-xs uppercase tracking-wider">{t('sharpeRatio')}</p>
                <p className="text-white font-bold text-lg">{statsData.sharpeRatio}</p>
              </div>
              <div className="text-right">
                <p className="text-dark-400 text-xs uppercase tracking-wider">{t('bestDay')}</p>
                <p className="text-emerald-400 font-bold text-lg">{statsData.bestDay ? `${statsData.bestDay.day} (+$${parseFloat(statsData.bestDay.total_pl).toFixed(0)})` : '-'}</p>
              </div>
            </div>
            <div className="flex items-center justify-between bg-dark-800/50 rounded-xl p-4">
              <div>
                <p className="text-dark-400 text-xs uppercase tracking-wider">{t('worstDay')}</p>
                <p className="text-red-400 font-bold text-lg">{statsData.worstDay ? `${statsData.worstDay.day} ($${parseFloat(statsData.worstDay.total_pl).toFixed(0)})` : '-'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
