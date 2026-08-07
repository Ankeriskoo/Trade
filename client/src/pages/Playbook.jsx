import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { jsPDF } from 'jspdf';
import { getPlaybookInsights, getDisciplineScore, getWeeklyReport } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { usePlan } from '../hooks/usePlan';
import { useToast } from '../context/ToastContext';
import WhatIfDisciplinedSimulator from '../components/WhatIfDisciplinedSimulator';
import ProBadge from '../components/ProBadge';
import UpgradeModal from '../components/UpgradeModal';

export default function Playbook() {
  const [insights, setInsights] = useState(null);
  const [discipline, setDiscipline] = useState(null);
  const [reportGenerating, setReportGenerating] = useState(false);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showPaywall, setShowPaywall] = useState(false);
  const { t } = useLanguage();
  const { isPro } = usePlan();
  const { toast } = useToast();
  const navigate = useNavigate();

  const load = useCallback(() => {
    Promise.all([
      getPlaybookInsights().catch(() => null),
      getDisciplineScore().catch(() => null),
    ]).then(([i, d]) => {
      setInsights(i);
      setDiscipline(d);
      setLoading(false);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  const requirePro = () => { if (!isPro) { setShowPaywall(true); return false; } return true; };

  const handleGenerateReport = async () => {
    if (!requirePro()) return;
    setReportGenerating(true);
    try {
      const { markdown } = await getWeeklyReport();
      const blob = new Blob([markdown], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TradeTracker_Weekly_Report_${new Date().toISOString().slice(0, 10)}.md`;
      a.click();
      URL.revokeObjectURL(url);
      toast(t('reportGenerated'), 'success');
    } catch { toast(t('exportError'), 'error'); }
    setReportGenerating(false);
  };

  const handleGeneratePDF = async () => {
    if (!requirePro()) return;
    setPdfGenerating(true);
    try {
      const { markdown } = await getWeeklyReport();
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 15;
      let y = 20;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(30, 30, 30);
      doc.text('TradeTracker Weekly AI Report', margin, y);
      y += 8;
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(`Generated: ${new Date().toLocaleDateString()}`, margin, y);
      y += 12;

      const lines = markdown.split('\n');
      for (const line of lines) {
        if (y > 270) { doc.addPage(); y = 20; }
        const isHeading = line.startsWith('## ');
        const isSubheading = line.startsWith('### ');
        const isHr = line.startsWith('---');
        const isTable = line.startsWith('|');

        if (isHr) { y += 2; continue; }
        if (isHeading) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(13);
          doc.setTextColor(30, 30, 30);
          doc.text(line.replace('## ', ''), margin, y);
          y += 7;
          continue;
        }
        if (isSubheading) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(60, 60, 60);
          doc.text(line.replace('### ', ''), margin, y);
          y += 6;
          continue;
        }
        doc.setFont('helvetica', isTable ? 'normal' : 'normal');
        doc.setFontSize(8);
        doc.setTextColor(isTable ? 80 : 50, isTable ? 80 : 50, isTable ? 80 : 50);
        const cleanLine = line.replace(/\*\*|\*|#|`/g, '').replace(/^> /, '  ');
        if (cleanLine.trim()) {
          const wrapped = doc.splitTextToSize(cleanLine, pageWidth - margin * 2);
          doc.text(wrapped, margin, y);
          y += wrapped.length * 4;
        } else {
          y += 3;
        }
      }

      doc.save(`TradeTracker_Weekly_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast(t('reportGenerated'), 'success');
    } catch { toast(t('exportError'), 'error'); }
    setPdfGenerating(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="w-8 h-8 border-2 border-gold-500/30 border-t-gold-500 rounded-full animate-spin" />
      </div>
    );
  }

  const { leakage = [], topSetups = [], equityPredictor } = insights || {};
  const hasData = (leakage.length > 0 || topSetups.length > 0);

  // Build projection chart data
  const chartData = equityPredictor ? [
    { name: 'Current', pl: equityPredictor.currentPL || 0, fill: equityPredictor.currentPL >= 0 ? '#10b981' : '#ef4444' },
    { name: 'Projected', pl: equityPredictor.projectedPL || 0, fill: '#f59e0b' },
  ] : [];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-white tracking-tight">
          🧠 {t('smartPlaybook')}
        </h1>
        <div className="flex items-center gap-2">
          {!isPro && <ProBadge featureLabel={t('smartPlaybook')} />}
          <button onClick={load} className="btn-3d btn-3d-secondary btn-3d-sm text-xs p-2" title="Refresh">🔄</button>
        </div>
      </div>

      {!hasData && (
        <div className="oled-card p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-4">
            <span className="text-3xl">📊</span>
          </div>
          <h2 className="text-white font-semibold mb-2">{t('notEnoughData')}</h2>
          <p className="text-dark-400 text-sm max-w-md mx-auto mb-5">
            {t('notEnoughDataDesc')}
          </p>
          <button
            onClick={() => navigate('/trades')}
            className="btn-3d btn-3d-primary action-pulse inline-flex items-center gap-2 text-sm"
          >
            ➕ {t('addYourFirstTrade')}
          </button>
        </div>
      )}

      {/* What-If Discipline Simulator — always visible, even without playbook data */}
      <WhatIfDisciplinedSimulator />

      {hasData && (
        <>
          {/* Discipline Score + Equity Predictor Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Discipline Score */}
            {discipline && discipline.score !== 'N/A' && (
              <div className="oled-card p-5">
                <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <span className="text-purple-400">🎖️</span> Discipline Score
                </h2>
                <div className="flex items-center gap-5">
                  <div className="relative w-24 h-24 flex-shrink-0">
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor"
                        className="text-dark-800" strokeWidth="8" />
                      <circle cx="50" cy="50" r="42" fill="none"
                        stroke={discipline.score >= 80 ? '#10b981' : discipline.score >= 60 ? '#f59e0b' : '#ef4444'}
                        strokeWidth="8" strokeLinecap="round"
                        strokeDasharray={`${(discipline.score / 100) * 264} 264`} />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className={`text-xl font-bold font-mono ${
                        discipline.score >= 80 ? 'text-emerald-400' :
                        discipline.score >= 60 ? 'text-amber-400' : 'text-red-400'
                      }`}>{discipline.score}</span>
                      <span className="text-[10px] font-bold text-dark-400">{discipline.grade}</span>
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-dark-300 mb-2">{discipline.advice}</p>
                    <div className="space-y-1 text-[10px]">
                      <div className="flex justify-between"><span className="text-dark-400">Win Rate</span><span className="text-white font-mono">{discipline.winRate}%</span></div>
                      <div className="flex justify-between"><span className="text-dark-400">Trading Days</span><span className="text-white font-mono">{discipline.tradingDays}</span></div>
                      <div className="flex justify-between"><span className="text-dark-400">Neg. Journal Sessions</span><span className="text-white font-mono">{discipline.negativeJournalSessions}</span></div>
                    </div>
                  </div>
                </div>
                {discipline.deductions?.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {discipline.deductions.map((d, i) => (
                      <div key={i} className="flex justify-between text-[10px] bg-dark-800/50 rounded p-1.5">
                        <span className="text-dark-300">{d.reason}</span>
                        <span className="text-red-400 font-mono">-{d.penalty}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Equity Projection Chart */}
            {equityPredictor && (
              <div className="oled-card p-5">
                <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                  <span className="text-emerald-400">📈</span> Equity Predictor
                </h2>
                <div className="h-40 mb-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
                      <Tooltip
                        contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
                        formatter={(value) => [`$${value.toFixed(0)}`, 'P&L']}
                      />
                      <ReferenceLine y={0} stroke="#475569" />
                      <Bar dataKey="pl" radius={[6, 6, 0, 0]} fill="#f59e0b" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-dark-800/50 rounded-lg p-2">
                    <p className={`font-mono text-sm font-bold ${equityPredictor.currentPL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      ${equityPredictor.currentPL?.toFixed(0) || '0'}
                    </p>
                    <p className="text-[10px] text-dark-400">Current</p>
                  </div>
                  <div className="bg-dark-800/50 rounded-lg p-2">
                    <p className="font-mono text-sm font-bold text-emerald-400">
                      ${equityPredictor.projectedPL?.toFixed(0) || '0'}
                    </p>
                    <p className="text-[10px] text-dark-400">Projected</p>
                  </div>
                  <div className="bg-dark-800/50 rounded-lg p-2">
                    <p className="font-mono text-sm font-bold text-gold-400">
                      +{equityPredictor.improvementPercent || 0}%
                    </p>
                    <p className="text-[10px] text-dark-400">Uplift</p>
                  </div>
                </div>
                {equityPredictor.message && (
                  <p className="text-[10px] text-dark-400 mt-2 bg-dark-800/50 rounded p-2">
                    💡 {equityPredictor.message}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Leakage Finder + Top Setups */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="oled-card p-5">
              <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <span className="text-red-400">🔍</span> Leakage Finder
              </h2>
              {leakage.length === 0 ? (
                <p className="text-dark-400 text-xs py-4 text-center">Not enough data yet.</p>
              ) : (
                <div className="space-y-2">
                  {leakage.map((l, i) => (
                    <div key={i} className={`bg-dark-800/50 rounded-lg p-3 border ${l.combined ? 'border-purple-500/30' : 'border-red-500/10'}`}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <p className="text-white text-xs font-medium">{l.label}</p>
                          {l.combined && (
                            <span className="text-[9px] bg-purple-500/20 text-purple-400 px-1.5 py-0.5 rounded-full font-bold">COMBO</span>
                          )}
                        </div>
                        <span className={`font-mono text-xs font-bold ${l.avgPL > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          ${l.avgPL?.toFixed(1)} avg
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-dark-400">
                        <span>{l.trades} trades</span>
                        <span>{l.winRate}% win</span>
                        <span className="text-red-400">-${(l.impact || 0).toFixed(0)} total</span>
                      </div>
                      {/* Impact bar */}
                      <div className="mt-2 h-1 rounded-full bg-dark-700">
                        <div className={`h-full rounded-full ${l.combined ? 'bg-purple-500/60' : 'bg-red-500/60'}`}
                          style={{ width: `${Math.min(100, ((l.impact || 0) / Math.max(1, Math.abs(equityPredictor?.currentPL || 1))) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="oled-card p-5">
              <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <span className="text-emerald-400">🏆</span> Your Best Setups
              </h2>
              {topSetups.length === 0 ? (
                <p className="text-dark-400 text-xs py-4 text-center">No profitable patterns detected yet.</p>
              ) : (
                <div className="space-y-2">
                  {topSetups.map((s, i) => (
                    <div key={i} className="bg-dark-800/50 rounded-lg p-3 border border-emerald-500/10">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-white text-xs font-medium">{s.label}</p>
                        <span className="font-mono text-xs font-bold text-emerald-400">+${s.avgPL?.toFixed(1)} avg</span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-dark-400">
                        <span>{s.trades} trades</span>
                        <span>{s.winRate}% win</span>
                        <span className="text-emerald-400">+${(s.pl || 0).toFixed(0)} total</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Actionable Advice */}
          <div className="oled-card p-5 border border-purple-500/20">
            <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <span className="text-purple-400">💡</span> AI Actionable Advice
            </h2>
            <div className="space-y-2">
              {leakage.length > 0 && (
                <div className="bg-dark-800/50 rounded-lg p-3 border border-amber-500/10">
                  <p className="text-xs text-white font-medium">
                    🎯 Stop trading {leakage[0]?.label?.toLowerCase()}
                  </p>
                  <p className="text-[10px] text-dark-400 mt-0.5">
                    This is your #1 profit leak. Eliminating just this pattern could improve your P&L by
                    {' '}${Math.abs(leakage[0]?.impact || 0).toFixed(0)}.
                  </p>
                </div>
              )}
              {topSetups.length > 0 && (
                <div className="bg-dark-800/50 rounded-lg p-3 border border-emerald-500/10">
                  <p className="text-xs text-white font-medium">
                    ✅ Double down on {topSetups[0]?.label?.toLowerCase()}
                  </p>
                  <p className="text-[10px] text-dark-400 mt-0.5">
                    Your strongest setup averages +${topSetups[0]?.avgPL?.toFixed(1)} per trade. Increase
                    allocation here when conditions align.
                  </p>
                </div>
              )}
              {discipline && discipline.score !== 'N/A' && discipline.score < 70 && (
                <div className="bg-dark-800/50 rounded-lg p-3 border border-red-500/10">
                  <p className="text-xs text-white font-medium">
                    📋 Improve discipline — current grade: {discipline.grade}
                  </p>
                  <p className="text-[10px] text-dark-400 mt-0.5">
                    {discipline.advice}
                  </p>
                </div>
              )}
              {discipline && discipline.score !== 'N/A' && discipline.score >= 80 && (
                <div className="bg-dark-800/50 rounded-lg p-3 border border-emerald-500/10">
                  <p className="text-xs text-white font-medium">
                    🏅 Elite discipline detected — Grade {discipline.grade}
                  </p>
                  <p className="text-[10px] text-dark-400 mt-0.5">
                    Your trading discipline is excellent. Scale up gradually while maintaining risk limits.
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Weekly Report */}
      <div className="oled-card p-5 text-center border border-purple-500/20">
        <h2 className="text-sm font-semibold text-white mb-2 flex items-center justify-center gap-2">
          <span className="text-purple-400">📋</span> Weekly AI Report
          {!isPro && <ProBadge featureLabel="Weekly AI Report" />}
        </h2>
        <p className="text-dark-400 text-xs mb-4">
          AI-generated report with full performance analysis, emotion breakdown,
          daily P&L table, and personalized recommendations.
        </p>
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={handleGenerateReport}
            disabled={reportGenerating}
            className="btn-3d btn-3d-secondary btn-3d-sm text-xs disabled:opacity-50">
            {reportGenerating ? (
              <span className="flex items-center gap-2">
                <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ...
              </span>
            ) : (
              '📥 Download .md'
            )}
          </button>
          <button
            onClick={handleGeneratePDF}
            disabled={pdfGenerating}
            className="btn-3d btn-3d-primary btn-3d-sm text-xs disabled:opacity-50">
            {pdfGenerating ? (
              <span className="flex items-center gap-2">
                <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ...
              </span>
            ) : (
              '📄 Download PDF'
            )}
          </button>
        </div>
      </div>

      {showPaywall && <UpgradeModal featureLabel="Weekly AI Report" onClose={() => setShowPaywall(false)} />}
    </div>
  );
}
