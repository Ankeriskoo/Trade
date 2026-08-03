import { useState, useEffect } from 'react';
import { getStats, getAccounts, getTrades, getTradingPlan, getAIStatus } from '../api';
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
  const [csvDrawerOpen, setCsvDrawerOpen] = useState(false);
  const [calcDrawerOpen, setCalcDrawerOpen] = useState(false);
  const [tradingPlan, setTradingPlan] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const { t } = useLanguage();

  const loadData = () => {
    Promise.all([getStats(accountType === 'all' ? undefined : { account_type: accountType }), getTrades({ account_type: accountType }), getAccounts(), getTradingPlan(), getAIStatus()])
      .then(([statsData, tradesData, accountsData, planData, aiStatusData]) => {
        setStats(statsData);
        setTrades(tradesData);
        setAccounts(accountsData);
        setTradingPlan(planData);
        setAiStatus(aiStatusData);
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
          <div className="w-8 h-8 border-2 border-gold-500/30 border-t-gold-500 rounded-full animate-spin"></div>
          <span className="text-sm font-medium">{t('loadingDashboard')}</span>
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

  // Guardrail: compute drawdown from prop-firm account's actual current balance
  const propFirmAccount = accounts.find(a => a.account_type === 'prop-firm');
  const dailyLossLimit = propFirmAccount?.daily_loss_limit || 2500;
  const currentLoss = propFirmAccount
    ? Math.max(0, (propFirmAccount.starting_balance || 0) - (propFirmAccount.current_balance ?? propFirmAccount.starting_balance))
    : 0;
  const lossPercent = dailyLossLimit > 0 ? Math.min(100, (currentLoss / dailyLossLimit) * 100) : 0;
  const lossBarStatus = lossPercent < 50 ? 'safe' : lossPercent < 80 ? 'warning' : 'danger';

  // AI risk multiplier from guardrail
  const aiRiskMultiplier = aiStatus?.guardrail?.riskMultiplier ?? 1.0;
  const effectiveMaxLossLimit = dailyLossLimit * aiRiskMultiplier;

  const formatCurrency = (val) => `$${parseFloat(val || 0).toFixed(2)}`;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Prop-Firm Guardrail Bar */}
      {propFirmAccount && (
        <div className="oled-card p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-amber-400">🛡️ Prop-Firm Guardrail
              {aiRiskMultiplier < 1.0 && (
                <span className="text-[10px] font-bold text-red-400 ml-1">
                  (AI: {(aiRiskMultiplier * 100).toFixed(0)}%)
                </span>
              )}
              </span>
              <span className="text-[10px] text-dark-400 ml-1">{propFirmAccount.name}</span>
            </div>
            <span className="font-mono text-xs font-bold text-white">
              {formatCurrency(dailyLossLimit - currentLoss)} <span className="text-dark-400 font-normal">/ {formatCurrency(dailyLossLimit)}</span>
            </span>
          </div>
          <div className="guardrail-bar h-2 rounded-full bg-dark-800/80">
            <div
              className={`progress-fill rounded-full ${lossBarStatus}`}
              style={{ width: `${Math.max(1, lossPercent)}%` }}
            />
          </div>
          <div className="flex justify-between mt-1.5">
            <span className="text-[10px] text-dark-400">{t('guardrailDailyLoss')}</span>
            <span className="font-mono text-[10px] text-dark-400">{lossPercent.toFixed(1)}%</span>
          </div>
        </div>
      )}

      {/* AI Plan Violations */}
      {aiStatus?.planViolations?.length > 0 && (
        <div className="oled-card p-4 border border-red-500/20 animate-slide-up">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-red-400 flex items-center gap-2 mb-2">
            ⚠️ AI Plan Violations Detected
          </span>
          <div className="space-y-1.5">
            {aiStatus.planViolations.map((v, i) => (
              <div key={i} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                v.severity === 'critical' ? 'bg-red-500/10 border border-red-500/20' : 'bg-amber-500/10 border border-amber-500/20'
              }`}>
                <span className="text-sm">{v.severity === 'critical' ? '🚫' : '⚠️'}</span>
                <span className={`font-medium ${v.severity === 'critical' ? 'text-red-400' : 'text-amber-400'}`}>{v.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Trading Plan Adherence Card */}
      {tradingPlan && (tradingPlan.max_daily_trades > 0 || tradingPlan.max_daily_drawdown > 0 || tradingPlan.max_risk_per_trade > 0) && (() => {
        const today = new Date().toISOString().slice(0, 10);
        const todayTrades = trades.filter(t => t.entry_date?.startsWith(today));
        const todayClosedTrades = todayTrades.filter(t => t.status === 'closed');
        const todayLoss = todayClosedTrades.reduce((sum, t) => sum + Math.min(0, t.profit_loss || 0), 0);
        const offPlanCount = todayTrades.filter(t => {
          try { return JSON.parse(t.off_plan_reasons || '[]').length > 0; } catch { return false; }
        }).length;
        const tradesUsed = todayTrades.length;
        const tradesLimit = tradingPlan.max_daily_trades || 0;
        const drawdownUsed = Math.abs(todayLoss);
        const drawdownLimit = tradingPlan.max_daily_drawdown || 0;
        const adherencePercent = tradesLimit > 0
          ? Math.max(0, 100 - (offPlanCount / Math.max(1, tradesUsed)) * 100)
          : 100;

        return (
          <div className="oled-card p-4 border border-emerald-500/10">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-400 flex items-center gap-2">
                🎯 {t('planAdherence')}
              </span>
              <span className={`font-mono text-xs font-bold ${adherencePercent >= 80 ? 'text-emerald-400' : adherencePercent >= 50 ? 'text-amber-400' : 'text-red-400'}`}>
                {adherencePercent.toFixed(0)}% {t('onPlan')}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {/* Today's trades */}
              {tradesLimit > 0 && (
                <div className="bg-dark-800/50 rounded-lg p-2.5">
                  <p className="text-[10px] text-dark-400 uppercase tracking-wider">{t('tradesToday')}</p>
                  <p className={`font-mono text-sm font-bold ${tradesUsed > tradesLimit ? 'text-red-400' : tradesUsed >= tradesLimit ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {tradesUsed}/{tradesLimit}
                  </p>
                  {tradesUsed >= tradesLimit && (
                    <p className="text-[10px] text-amber-400 mt-0.5">{t('dailyLimitReached')}</p>
                  )}
                </div>
              )}
              {/* Today's drawdown */}
              {drawdownLimit > 0 && (
                <div className="bg-dark-800/50 rounded-lg p-2.5">
                  <p className="text-[10px] text-dark-400 uppercase tracking-wider">{t('riskUsedToday')}</p>
                  <p className={`font-mono text-sm font-bold ${drawdownUsed > drawdownLimit ? 'text-red-400' : drawdownUsed > drawdownLimit * 0.7 ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {formatCurrency(drawdownUsed)} / {formatCurrency(drawdownLimit)}
                  </p>
                </div>
              )}
              {/* Max risk per trade */}
              {tradingPlan.max_risk_per_trade > 0 && (
                <div className="bg-dark-800/50 rounded-lg p-2.5">
                  <p className="text-[10px] text-dark-400 uppercase tracking-wider">{t('maxRiskPerTrade')}</p>
                  <p className="font-mono text-sm font-bold text-white">
                    {tradingPlan.max_risk_per_trade}%
                  </p>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Compact Header: Title + Account Selector on Same Row */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-white tracking-tight">
          📊 {t('dashboard')}
        </h1>
        <select
          value={accountType}
          onChange={(e) => setAccountType(e.target.value)}
          className="input-cyber text-sm py-1.5 px-3 min-w-[120px]"
        >
          <option value="all">{t('accountFilterAll')}</option>
          <option value="live">{t('accountFilterLive')}</option>
          <option value="demo">{t('accountFilterDemo')}</option>
          <option value="prop-firm">{t('accountFilterProp')}</option>
        </select>
      </div>

      {/* Top Metric Row: 5 Key Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard
          label={t('totalPL')}
          value={formatCurrency(statsData.totalPL)}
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
          subtext={`${statsData.wins}W / ${statsData.losses}L`}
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
        <StatCard
          label={t('maxDrawdown')}
          value={`${statsData.maxDrawdownPercent}%`}
          subtext={`$${parseFloat(statsData.maxDrawdown || 0).toFixed(0)}`}
          color="red"
          icon={
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6" />
            </svg>
          }
        />
      </div>

      {/* Secondary Stats Row (compact) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          label={t('totalTrades')}
          value={statsData.totalTrades}
          subtext={`${statsData.openTrades} ${t('open')} · ${statsData.closedTrades} ${t('closed')}`}
          color="purple"
        />
        <StatCard
          label={t('avgPLTrade')}
          value={formatCurrency(statsData.avgPL)}
          subtext={t('perClosedTrade')}
          color="amber"
        />
        <StatCard
          label={t('grossProfit')}
          value={formatCurrency(statsData.grossProfit)}
          subtext={`${statsData.wins} ${t('winningTrades')}`}
          color="emerald"
        />
        <StatCard
          label={t('grossLoss')}
          value={formatCurrency(statsData.grossLoss)}
          subtext={`${statsData.losses} ${t('losingTrades')}`}
          color="red"
        />
      </div>

      {/* Center Stage: Equity Curve + Activity Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <EquityCurve accountType={accountType} />
        </div>
        <div>
          <ActivityCalendar trades={trades} />
        </div>
      </div>

      {/* Collapsible Drawers: CSV Import & Position Size Calculator */}
      <div className="space-y-2">
        {/* CSV Import Drawer */}
        <div className="oled-card overflow-hidden">
          <button
            onClick={() => setCsvDrawerOpen(!csvDrawerOpen)}
            className="drawer-toggle w-full flex items-center justify-between px-5 py-3"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm">☁️</span>
              <span className="text-sm font-semibold text-white">{t('csvImportTitle')}</span>
              {!csvDrawerOpen && (
                <span className="text-[10px] text-dark-400 ml-2">{t('csvImportSubtitle')}</span>
              )}
            </div>
            <svg
              className={`w-4 h-4 text-dark-400 transition-transform duration-300 ${csvDrawerOpen ? 'rotate-180' : ''}`}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div className={`drawer-panel ${csvDrawerOpen ? 'open' : ''}`}>
            <div className="px-5 pb-5">
              <CsvUploader accounts={accounts} onSuccess={loadData} />
            </div>
          </div>
        </div>

        {/* Position Size Calculator Drawer */}
        <div className="oled-card overflow-hidden">
          <button
            onClick={() => setCalcDrawerOpen(!calcDrawerOpen)}
            className="drawer-toggle w-full flex items-center justify-between px-5 py-3"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm">🧮</span>
              <span className="text-sm font-semibold text-white">{t('riskCalculatorTitle')}</span>
            </div>
            <svg
              className={`w-4 h-4 text-dark-400 transition-transform duration-300 ${calcDrawerOpen ? 'rotate-180' : ''}`}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div className={`drawer-panel ${calcDrawerOpen ? 'open' : ''}`}>
            <div className="px-5 pb-5">
              <PositionSizeCalculator />
            </div>
          </div>
        </div>
      </div>

      {/* Psychological Analysis */}
      <PsychologicalAnalysis trades={trades} />

      {/* Bottom Grid: Best/Worst, By Symbol, Advanced Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Best & Worst */}
        <div className="oled-card p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span className="text-emerald-400">🏆</span> {t('bestWorstTrades')}
          </h3>
          <div className="space-y-3">
            {statsData.bestTrade ? (
              <div className="bg-dark-800/50 rounded-lg p-3 border border-emerald-500/15 animate-slide-up">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider">{t('bestTrade')}</span>
                  <span className="font-mono text-sm font-bold text-emerald-400">+{formatCurrency(Math.abs(statsData.bestTrade?.profit_loss || 0))}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-white font-medium">{statsData.bestTrade.symbol}</span>
                  <span className="text-dark-500">·</span>
                  <span className="text-dark-400">{statsData.bestTrade.type?.toUpperCase()}</span>
                </div>
              </div>
            ) : (
              <div className="bg-dark-800/50 rounded-lg p-4 text-dark-400 text-xs text-center">{t('noClosedTrades')}</div>
            )}
            {statsData.worstTrade ? (
              <div className="bg-dark-800/50 rounded-lg p-3 border border-red-500/15 animate-slide-up" style={{ animationDelay: '0.1s' }}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-semibold text-dark-400 uppercase tracking-wider">{t('worstTrade')}</span>
                  <span className="font-mono text-sm font-bold text-red-400">{formatCurrency(statsData.worstTrade?.profit_loss || 0)}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-white font-medium">{statsData.worstTrade.symbol}</span>
                  <span className="text-dark-500">·</span>
                  <span className="text-dark-400">{statsData.worstTrade.type?.toUpperCase()}</span>
                </div>
              </div>
            ) : (
              <div className="bg-dark-800/50 rounded-lg p-4 text-dark-400 text-xs text-center">{t('noClosedTrades')}</div>
            )}
          </div>
        </div>

        {/* By Symbol */}
        <div className="oled-card p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span className="text-purple-400">📈</span> {t('performanceBySymbol')}
          </h3>
          {statsData.bySymbol.length > 0 ? (
            <div className="space-y-2">
              {statsData.bySymbol.map((item, i) => (
                <div key={i} className="flex items-center justify-between bg-dark-800/50 rounded-lg p-2.5 hover:bg-dark-800 transition-colors">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-2 h-2 rounded-full ${item.total_pl >= 0 ? 'bg-emerald-400' : 'bg-red-400'}`} />
                    <span className="text-white font-medium text-xs">{item.symbol}</span>
                    <span className="text-dark-500 text-[10px]">{item.trades} {t('tradesCount')}</span>
                  </div>
                  <div className="text-right">
                    <span className={`font-mono font-bold text-xs ${item.total_pl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {formatCurrency(item.total_pl)}
                    </span>
                    <span className="text-dark-500 text-[10px] block">{t('avg')} {formatCurrency(item.avg_pl)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-dark-400 text-xs text-center py-6">{t('noSymbolData')}</div>
          )}
        </div>

        {/* Advanced Metrics */}
        <div className="oled-card p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <span className="text-amber-400">🎯</span> {t('advancedMetrics')}
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
              <div>
                <p className="text-dark-400 text-[10px] font-semibold uppercase tracking-wider">{t('maxDrawdown')}</p>
                <p className="font-mono text-white font-bold">{formatCurrency(statsData.maxDrawdown)}</p>
              </div>
              <div className="text-right">
                <p className="text-dark-400 text-[10px] font-semibold uppercase tracking-wider">{t('maxDrawdownPercent')}</p>
                <p className="font-mono text-red-400 font-bold">{statsData.maxDrawdownPercent}%</p>
              </div>
            </div>
            <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
              <div>
                <p className="text-dark-400 text-[10px] font-semibold uppercase tracking-wider">{t('sharpeRatio')}</p>
                <p className="font-mono text-white font-bold">{statsData.sharpeRatio}</p>
              </div>
              <div className="text-right">
                <p className="text-dark-400 text-[10px] font-semibold uppercase tracking-wider">{t('bestDay')}</p>
                <p className="font-mono text-emerald-400 font-bold text-xs">{statsData.bestDay ? `${statsData.bestDay.day}` : '-'}</p>
              </div>
            </div>
            <div className="flex items-center justify-between bg-dark-800/50 rounded-lg p-3">
              <div>
                <p className="text-dark-400 text-[10px] font-semibold uppercase tracking-wider">{t('worstDay')}</p>
                <p className="font-mono text-red-400 font-bold text-xs">{statsData.worstDay ? `${statsData.worstDay.day}` : '-'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
