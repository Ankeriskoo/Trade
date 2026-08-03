import { useState, useEffect, useCallback } from 'react';
import { getPropFirmStatus, getPropCoach } from '../api';

const FIRM_TEMPLATES = [
  {
    name: 'FTMO',
    rules: { dailyLoss: '5%', maxLoss: '10%', profitTarget: '10%', minDays: 4 },
    color: 'blue',
  },
  {
    name: 'FundedNext',
    rules: { dailyLoss: '5%', maxLoss: '10%', profitTarget: '8%', minDays: 5 },
    color: 'purple',
  },
  {
    name: 'Topstep',
    rules: { dailyLoss: '2%', maxLoss: '4%', profitTarget: '6%', minDays: 5 },
    color: 'emerald',
  },
  {
    name: 'The Funded Trader',
    rules: { dailyLoss: '5%', maxLoss: '8%', profitTarget: '8%', minDays: 3 },
    color: 'amber',
  },
];

export default function PropRules() {
  const [status, setStatus] = useState(null);
  const [coach, setCoach] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    Promise.all([
      getPropFirmStatus().catch(() => null),
      getPropCoach().catch(() => null),
    ]).then(([s, c]) => {
      setStatus(s);
      setCoach(c);
      setLoading(false);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="w-8 h-8 border-2 border-gold-500/30 border-t-gold-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <h1 className="text-lg font-bold text-white tracking-tight">
        📋 Prop-Firm Rules
      </h1>

      {/* Active Account Status */}
      {status?.active ? (
        <div className="oled-card p-5 border border-purple-500/20">
          <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <span className="text-purple-400">📊</span> {status.account.name}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
            <div className="bg-dark-800/50 rounded-lg p-3">
              <p className="text-[10px] text-dark-400 uppercase tracking-wider">Today&apos;s Loss</p>
              <p className={`font-mono text-lg font-bold ${status.today.lossPercent > 80 ? 'text-red-400' : status.today.lossPercent > 50 ? 'text-amber-400' : 'text-emerald-400'}`}>
                ${status.today.lossUsed?.toFixed(0)}
              </p>
              <p className="text-[10px] text-dark-400 mt-0.5">
                {status.today.lossPercent?.toFixed(1)}% of limit
              </p>
            </div>
            <div className="bg-dark-800/50 rounded-lg p-3">
              <p className="text-[10px] text-dark-400 uppercase tracking-wider">Remaining</p>
              <p className="font-mono text-lg font-bold text-emerald-400">
                ${status.today.remaining?.toFixed(0)}
              </p>
            </div>
            <div className="bg-dark-800/50 rounded-lg p-3">
              <p className="text-[10px] text-dark-400 uppercase tracking-wider">Trades Today</p>
              <p className="font-mono text-lg font-bold text-white">{status.today.tradesTaken}</p>
            </div>
          </div>

          {/* Daily Loss Bar */}
          <div className="guardrail-bar h-3 rounded-full bg-dark-800/80 mb-2">
            <div
              className={`h-full rounded-full transition-all ${
                status.today.lossPercent > 80 ? 'bg-red-500' : status.today.lossPercent > 50 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, status.today.lossPercent)}%` }}
            />
          </div>

          {/* AI Prop Coach - Max Position Size */}
          {coach?.active && (
            <div className="mt-5 p-4 rounded-lg bg-dark-800/50 border border-purple-500/20">
              <h3 className="text-xs font-semibold text-white mb-3 flex items-center gap-2">
                <span className="text-purple-400">🤖</span> AI Prop Coach
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                <div className="text-center bg-dark-900/50 rounded-lg p-2.5">
                  <p className={`text-xl font-bold font-mono ${
                    coach.riskLevel === 'safe' ? 'text-emerald-400' :
                    coach.riskLevel === 'caution' ? 'text-amber-400' : 'text-red-400'
                  }`}>
                    {coach.recommendedLots}
                  </p>
                  <p className="text-[10px] text-dark-400">Max Safe Lots</p>
                </div>
                <div className="text-center bg-dark-900/50 rounded-lg p-2.5">
                  <p className="text-xl font-bold font-mono text-white">
                    ${coach.remainingDrawdown?.toFixed(0)}
                  </p>
                  <p className="text-[10px] text-dark-400">Drawdown Left</p>
                </div>
                <div className="text-center bg-dark-900/50 rounded-lg p-2.5">
                  <p className="text-xl font-bold font-mono text-white">
                    {coach.avgStopPips}
                  </p>
                  <p className="text-[10px] text-dark-400">Avg Stop (pips)</p>
                </div>
                <div className="text-center bg-dark-900/50 rounded-lg p-2.5">
                  <p className={`text-xl font-bold font-mono ${
                    coach.riskMultiplier >= 1.0 ? 'text-emerald-400' :
                    coach.riskMultiplier >= 0.6 ? 'text-amber-400' : 'text-red-400'
                  }`}>
                    {(coach.riskMultiplier * 100).toFixed(0)}%
                  </p>
                  <p className="text-[10px] text-dark-400">AI Multiplier</p>
                </div>
              </div>
              <p className="text-[10px] text-dark-300 bg-dark-900/50 rounded-lg p-2.5">
                {coach.message}
                {coach.guardrailStatus?.locked && (
                  <span className="text-red-400 ml-1">🔒 Trading locked.</span>
                )}
              </p>
              {coach.lotsAdjusted && (
                <div className="mt-2 flex items-center gap-1.5 text-[10px] text-dark-400">
                  <span>Raw limit: {coach.maxLotsRaw} lots</span>
                  <span>→</span>
                  <span className="font-bold text-amber-400">AI-adjusted: {coach.recommendedLots} lots</span>
                </div>
              )}
            </div>
          )}

          {/* Survival Odds */}
          <div className="mt-5 p-4 rounded-lg bg-dark-800/50 border border-dark-700/50">
            <h3 className="text-xs font-semibold text-white mb-3 flex items-center gap-2">
              <span className="text-gold-400">🎲</span> AI Survival Odds
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="text-center">
                <p className={`text-2xl font-bold font-mono ${
                  status.survival.status === 'good' ? 'text-emerald-400' :
                  status.survival.status === 'caution' ? 'text-amber-400' : 'text-red-400'
                }`}>
                  {status.survival.odds}%
                </p>
                <p className="text-[10px] text-dark-400">Survival Chance</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold font-mono text-white">{status.survival.winRate}%</p>
                <p className="text-[10px] text-dark-400">Win Rate</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold font-mono text-white">${status.survival.avgLoss}</p>
                <p className="text-[10px] text-dark-400">Avg Loss</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold font-mono text-white">{status.survival.tradesRemaining}</p>
                <p className="text-[10px] text-dark-400">Est. Trades Left</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="oled-card p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
            </svg>
          </div>
          <h2 className="text-white font-semibold mb-2">No Prop-Firm Account</h2>
          <p className="text-dark-400 text-sm max-w-md mx-auto mb-2">
            Create a prop-firm account in <a href="/accounts" className="text-gold-400 underline">Accounts</a> to
            activate AI-powered rule tracking, daily loss monitoring, and survival odds.
          </p>
        </div>
      )}

      {/* Firm Templates Reference */}
      <div className="oled-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <span className="text-amber-400">📚</span> Firm Rule Reference
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {FIRM_TEMPLATES.map((firm) => (
            <div key={firm.name}
              className={`bg-dark-800/50 rounded-lg p-4 border border-${firm.color}-500/20 hover:border-${firm.color}-500/40 transition-colors`}>
              <h3 className={`text-sm font-bold text-${firm.color}-400 mb-3`}>{firm.name}</h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-dark-400">Daily Loss</span>
                  <span className="text-white font-mono">{firm.rules.dailyLoss}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">Max Loss</span>
                  <span className="text-white font-mono">{firm.rules.maxLoss}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">Profit Target</span>
                  <span className="text-white font-mono">{firm.rules.profitTarget}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dark-400">Min Days</span>
                  <span className="text-white font-mono">{firm.rules.minDays}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
