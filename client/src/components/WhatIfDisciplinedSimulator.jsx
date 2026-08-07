import { useState, useEffect, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend } from 'recharts';
import { getWhatIfDiscipline } from '../api';
import { useLanguage } from '../context/LanguageContext';

export default function WhatIfDisciplinedSimulator({ accountType }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    setLoading(true);
    setError(false);
    const params = accountType && accountType !== 'all' ? { account_type: accountType } : {};
    getWhatIfDiscipline(params)
      .then(setData)
      .catch(() => { setError(true); setData(null); })
      .finally(() => setLoading(false));
  }, [accountType]);

  // Merge real + disciplined points into a single chart dataset
  const chartData = useMemo(() => {
    if (!data?.hasData) return [];
    const { real, disciplined } = data;
    const maxLen = Math.max(real.points.length, disciplined.points.length);
    const result = [];
    for (let i = 0; i < maxLen; i++) {
      const rp = real.points[i];
      const dp = disciplined.points[i];
      result.push({
        index: i,
        date: (rp || dp)?.date?.slice(0, 10) || '',
        realEquity: rp?.equity ?? null,
        disciplinedEquity: dp?.equity ?? null,
        isEmotional: dp?.isEmotional || false,
        emotionReason: dp?.emotionReason || null,
      });
    }
    return result;
  }, [data]);

  if (loading) {
    return (
      <div className="oled-card p-6">
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin mr-3" />
          <span className="text-dark-400 text-sm">{t('loadingSimulator')}</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="oled-card p-8 text-center animate-fade-in">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-4">
          <span className="text-3xl">⚠️</span>
        </div>
        <h2 className="text-white font-semibold mb-2">{t('disciplineSimulator')}</h2>
        <p className="text-dark-400 text-sm max-w-md mx-auto">{t('failedToLoad')}</p>
      </div>
    );
  }

  if (!data?.hasData) {
    return (
      <div className="oled-card p-8 text-center animate-fade-in">
        <div className="w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto mb-4">
          <span className="text-3xl">🧪</span>
        </div>
        <h2 className="text-white font-semibold mb-2">{t('disciplineSimulator')}</h2>
        <p className="text-dark-400 text-sm max-w-md mx-auto">
          {t('noSimulatorData')}
        </p>
      </div>
    );
  }

  const { metrics, real, disciplined } = data;
  const costIsNegative = metrics.emotionCost < 0;
  const costAbs = Math.abs(metrics.emotionCost);

  const formatCurrency = (val) => {
    const abs = Math.abs(val || 0);
    if (abs >= 1000) return `$${(abs / 1000).toFixed(1)}k`;
    return `$${abs.toFixed(0)}`;
  };

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const point = payload[0]?.payload;
    return (
      <div className="bg-dark-900 border border-dark-700 rounded-xl p-3 shadow-2xl">
        <p className="text-dark-400 text-xs mb-1">{point?.date}</p>
        {payload.map((p, i) => (
          <p key={i} className="text-sm font-bold font-mono" style={{ color: p.color }}>
            {p.name}: ${p.value?.toLocaleString()}
          </p>
        ))}
        {point?.isEmotional && (
          <p className="text-[10px] text-amber-400 mt-1 max-w-[180px] leading-tight">
            ⚡ {point.emotionReason}
          </p>
        )}
      </div>
    );
  };

  // Determine if disciplined is better
  const disciplinedBetter = disciplined.currentEquity > real.currentEquity;

  return (
    <div className="oled-card overflow-hidden animate-fade-in">
      {/* ═══ Highlight Banner ═══ */}
      <div className={`px-5 py-4 border-b ${
        costIsNegative
          ? 'bg-gradient-to-r from-red-500/10 via-red-500/5 to-transparent border-red-500/20'
          : 'bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border-emerald-500/20'
      }`}>
        <div className="flex items-start gap-3">
          <span className="text-2xl">{costIsNegative ? '⚠️' : '✅'}</span>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-bold ${costIsNegative ? 'text-red-400' : 'text-emerald-400'}`}>
              {t('emotionCostLabel')}: {costIsNegative ? '-' : '+'}{formatCurrency(costAbs)}
            </p>
            <p className="text-dark-400 text-xs mt-0.5">
              {t('emotionCostSubtext')
                .replace('{percent}', metrics.emotionCostPercent)
                .replace('{amount}', formatCurrency(costAbs))}
            </p>
          </div>
          {costIsNegative && metrics.emotionTradesCount > 0 && (
            <span className="text-[10px] font-bold bg-red-500/15 text-red-400 px-2 py-1 rounded-full whitespace-nowrap">
              {metrics.emotionTradesCount} {t('emotionTradesLabel')}
            </span>
          )}
        </div>
      </div>

      {/* ═══ Dual Line Chart ═══ */}
      <div className="p-5 pb-2">
        <h2 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
          <span className="text-purple-400">🧪</span> {t('disciplineSimulator')}
        </h2>
        <p className="text-dark-400 text-xs mb-4">{t('disciplineSimulatorDesc')}</p>

        <div style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
              <defs>
                <linearGradient id="realGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="disciplinedGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickLine={false}
                axisLine={{ stroke: '#1e293b' }}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toLocaleString()}`}
                domain={['auto', 'auto']}
              />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine y={0} stroke="#475569" strokeDasharray="4 4" />
              <Legend
                wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                iconType="line"
              />
              <Line
                type="monotone"
                dataKey="realEquity"
                name={t('realEquityLabel')}
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
                activeDot={{ fill: '#f59e0b', strokeWidth: 0, r: 4 }}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="disciplinedEquity"
                name={t('disciplinedEquityLabel')}
                stroke="#10b981"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ fill: '#10b981', strokeWidth: 0, r: 5 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ═══ Summary Metric Cards ═══ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-5 pb-5">
        {/* Emotion Cost */}
        <div className={`rounded-xl p-3 border ${
          costIsNegative ? 'bg-red-500/5 border-red-500/15' : 'bg-emerald-500/5 border-emerald-500/15'
        }`}>
          <p className="text-[10px] text-dark-400 uppercase tracking-wider mb-1">{t('emotionCost')}</p>
          <p className={`font-mono text-lg font-bold ${costIsNegative ? 'text-red-400' : 'text-emerald-400'}`}>
            {costIsNegative ? '-' : '+'}{formatCurrency(costAbs)}
          </p>
          <p className="text-[10px] text-dark-500 mt-0.5">
            {metrics.emotionCostPercent > 0
              ? `${metrics.emotionCostPercent}% ${t('ofTotalPL')}`
              : t('noImpact')}
          </p>
        </div>

        {/* Emotion Trades Count */}
        <div className="rounded-xl p-3 border bg-amber-500/5 border-amber-500/15">
          <p className="text-[10px] text-dark-400 uppercase tracking-wider mb-1">{t('emotionTrades')}</p>
          <p className="font-mono text-lg font-bold text-amber-400">
            {metrics.emotionTradesCount}
            <span className="text-dark-400 text-xs font-normal ml-1">/ {metrics.totalTrades}</span>
          </p>
          <p className="text-[10px] text-dark-500 mt-0.5">
            {metrics.emotionTradesCount > 0
              ? `${((metrics.emotionTradesCount / metrics.totalTrades) * 100).toFixed(0)}% ${t('ofTrades')}`
              : t('cleanTrading')}
          </p>
        </div>

        {/* Drawdown Reduction */}
        <div className="rounded-xl p-3 border bg-blue-500/5 border-blue-500/15">
          <p className="text-[10px] text-dark-400 uppercase tracking-wider mb-1">{t('drawdownReduction')}</p>
          <p className="font-mono text-lg font-bold text-blue-400">
            {metrics.drawdownSavedPercent > 0 ? `-${metrics.drawdownSavedPercent}%` : '0%'}
          </p>
          <p className="text-[10px] text-dark-500 mt-0.5">
            {metrics.drawdownSaved > 0
              ? `${formatCurrency(metrics.drawdownSaved)} ${t('lessDrawdown')}`
              : t('sameDrawdown')}
          </p>
        </div>

        {/* Prop Pass Boost */}
        <div className="rounded-xl p-3 border bg-purple-500/5 border-purple-500/15">
          <p className="text-[10px] text-dark-400 uppercase tracking-wider mb-1">{t('propPassBoost')}</p>
          <p className="font-mono text-lg font-bold text-purple-400">
            {metrics.propPassBoost > 0 ? `+${metrics.propPassBoost}%` : 'N/A'}
          </p>
          <p className="text-[10px] text-dark-500 mt-0.5">
            {metrics.propPassBoost > 0 ? t('blowupRiskReduced') : t('noPropFirm')}
          </p>
        </div>
      </div>

      {/* ═══ Win Rate Comparison ═══ */}
      <div className="px-5 pb-5">
        <div className="flex items-center gap-4 bg-dark-800/50 rounded-xl p-3">
          <div className="flex-1 text-center">
            <p className="text-[10px] text-dark-400 uppercase tracking-wider">{t('realWinRate')}</p>
            <p className="font-mono text-sm font-bold text-amber-400">{metrics.realWinRate}%</p>
          </div>
          <div className="text-dark-600 text-lg">→</div>
          <div className="flex-1 text-center">
            <p className="text-[10px] text-dark-400 uppercase tracking-wider">{t('disciplinedWinRate')}</p>
            <p className="font-mono text-sm font-bold text-emerald-400">
              {metrics.disciplinedWinRate}%
              {metrics.winRateImprovement > 0 && (
                <span className="text-emerald-500 text-xs ml-1">(+{metrics.winRateImprovement}%)</span>
              )}
            </p>
          </div>
          <div className="flex-1 text-center">
            <p className="text-[10px] text-dark-400 uppercase tracking-wider">{t('equityFinal')}</p>
            <p className={`font-mono text-sm font-bold ${disciplinedBetter ? 'text-emerald-400' : 'text-amber-400'}`}>
              {disciplinedBetter ? '+' : ''}{formatCurrency(disciplined.currentEquity - real.currentEquity)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
