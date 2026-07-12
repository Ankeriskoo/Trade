import { useState, useEffect } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { getEquityCurve } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { formatDateShort } from '../i18n/translations';

export default function EquityCurve({ accountType }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { t, language } = useLanguage();

  useEffect(() => {
    const loadEquity = () => {
      const params = accountType && accountType !== 'all' ? { account_type: accountType } : {};
      getEquityCurve(params)
        .then(setData)
        .catch((err) => {
          console.error('Failed to load equity curve:', err);
          setError(t('failedToLoad'));
        })
        .finally(() => setLoading(false));
    };
    loadEquity();
  }, [t, accountType]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 glass-card text-dark-400">
        <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin mr-3"></div>
        {t('loadingEquityCurve')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-64 glass-card text-dark-400">
        <svg className="w-12 h-12 mb-3 text-red-400 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <p>{error}</p>
      </div>
    );
  }

  if (!data || !data.data || data.data.length <= 1) {
    return (
      <div className="flex flex-col items-center justify-center h-64 glass-card text-dark-400">
        <svg className="w-12 h-12 mb-3 opacity-50 animate-float" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
        </svg>
        <p>{t('noEquityData')}</p>
      </div>
    );
  }

  const chartData = data.data.map((d, i) => ({
    index: i,
    date: d.date === 'Start' ? t('starting') : formatDateShort(d.date, language),
    equity: d.equity,
    trade: d.trade,
  }));

  const isPositive = data.currentEquity >= data.startingBalance;

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-dark-800 border border-dark-600 rounded-xl p-3 shadow-xl">
          <p className="text-dark-400 text-xs mb-1">{d.date}</p>
          <p className="text-white font-bold text-sm">${d.equity.toLocaleString()}</p>
          {d.trade !== null && d.trade !== 0 && (
            <p className={`text-xs mt-1 ${d.trade >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              Trade: {d.trade >= 0 ? '+' : ''}${d.trade.toFixed(2)}
            </p>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="equity-curve-card p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="text-emerald-400">📈</span> {t('equityCurve')}
          </h3>
          <p className="text-dark-400 text-sm">{t('portfolioValueOverTime')}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-dark-400">{t('currentEquity')}</p>
          <p className={`text-xl font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
            ${data.currentEquity.toLocaleString()}
          </p>
        </div>
      </div>
      
      <div style={{ height: 300 }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={isPositive ? '#22c55e' : '#ef4444'} stopOpacity={0.4} />
                <stop offset="95%" stopColor={isPositive ? '#22c55e' : '#ef4444'} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis 
              dataKey="date" 
              tick={{ fill: '#64748b', fontSize: 11 }} 
              tickLine={false} 
              axisLine={{ stroke: '#1e293b' }}
              interval="preserveStartEnd"
            />
            <YAxis 
              tick={{ fill: '#64748b', fontSize: 11 }} 
              tickLine={false} 
              axisLine={false}
              tickFormatter={(v) => `$${v.toLocaleString()}`}
              domain={['auto', 'auto']}
            />
            <Tooltip content={<CustomTooltip />} />
            <ReferenceLine 
              y={data.startingBalance} 
              stroke="#64748b" 
              strokeDasharray="5 5" 
              label={{ value: `Start: $${data.startingBalance.toLocaleString()}`, fill: '#64748b', fontSize: 10 }}
            />
            <Area 
              type="monotone" 
              dataKey="equity" 
              stroke={isPositive ? '#22c55e' : '#ef4444'} 
              strokeWidth={2}
              fill="url(#equityGradient)"
              dot={false}
              activeDot={{ fill: isPositive ? '#22c55e' : '#ef4444', strokeWidth: 0, r: 5 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      
      <div className="flex items-center justify-between mt-4 pt-4 border-t border-dark-700/50">
        <div className="text-center">
          <p className="text-xs text-dark-400">{t('starting')}</p>
          <p className="text-sm font-semibold text-white">${data.startingBalance.toLocaleString()}</p>
        </div>
        <div className="flex items-center gap-1">
          <svg className={`w-4 h-4 ${isPositive ? 'text-emerald-400' : 'text-red-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isPositive ? 'M5 10l7-7m0 0l7 7m-7-7v18' : 'M19 14l-7 7m0 0l-7-7m7 7V3'} />
          </svg>
          <span className={`text-sm font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
            {isPositive ? '+' : ''}{((data.currentEquity - data.startingBalance) / (data.startingBalance || 1) * 100).toFixed(2)}%
          </span>
        </div>
        <div className="text-center">
          <p className="text-xs text-dark-400">{t('current')}</p>
          <p className={`text-sm font-semibold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
            ${data.currentEquity.toLocaleString()}
          </p>
        </div>
      </div>
    </div>
  );
}
