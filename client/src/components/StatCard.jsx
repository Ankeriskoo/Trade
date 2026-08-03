export default function StatCard({ label, value, subtext, trend, icon, color = 'emerald', pulse = false }) {
  const colorMap = {
    emerald: { border: 'border-emerald-400/20', text: 'text-emerald-400', stat: 'stat-emerald', glow: 'shadow-emerald-500/5' },
    red: { border: 'border-red-400/20', text: 'text-red-400', stat: 'stat-red', glow: 'shadow-red-500/5' },
    blue: { border: 'border-blue-400/20', text: 'text-blue-400', stat: 'stat-blue', glow: 'shadow-blue-500/5' },
    amber: { border: 'border-amber-400/20', text: 'text-amber-400', stat: 'stat-amber', glow: 'shadow-amber-500/5' },
    purple: { border: 'border-purple-400/20', text: 'text-purple-400', stat: 'stat-purple', glow: 'shadow-purple-500/5' },
  };

  const c = colorMap[color] || colorMap.emerald;

  return (
    <div className={`stat-card ${c.stat} animate-slide-up group`}>
      <div className="flex items-start justify-between mb-2">
        <span className="text-dark-400 text-[10px] font-semibold uppercase tracking-[0.08em]">{label}</span>
        {icon && (
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center opacity-70 group-hover:opacity-100 transition-opacity ${pulse ? 'animate-icon-pulse' : ''}`}>
            {icon}
          </div>
        )}
      </div>
      <div className={`font-mono text-xl font-bold text-white mb-0.5 tracking-tight tabular-nums`}>{value}</div>
      {subtext && (
        <p className={`text-[11px] font-medium ${trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-red-400' : 'text-dark-400'}`}>
          {subtext}
        </p>
      )}
    </div>
  );
}
