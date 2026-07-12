export default function StatCard({ label, value, subtext, trend, icon, color = 'emerald', pulse = false }) {
  const colorMap = {
    emerald: { gradient: 'from-emerald-500/10 to-emerald-500/5', border: 'border-emerald-500/20', text: 'text-emerald-400', stat: 'stat-emerald' },
    red: { gradient: 'from-red-500/10 to-red-500/5', border: 'border-red-500/20', text: 'text-red-400', stat: 'stat-red' },
    blue: { gradient: 'from-blue-500/10 to-blue-500/5', border: 'border-blue-500/20', text: 'text-blue-400', stat: 'stat-blue' },
    amber: { gradient: 'from-amber-500/10 to-amber-500/5', border: 'border-amber-500/20', text: 'text-amber-400', stat: 'stat-amber' },
    purple: { gradient: 'from-purple-500/10 to-purple-500/5', border: 'border-purple-500/20', text: 'text-purple-400', stat: 'stat-purple' },
  };

  const c = colorMap[color] || colorMap.emerald;

  return (
    <div className={`stat-card ${c.stat} animate-slide-up`}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-dark-400 text-xs font-medium uppercase tracking-wider">{label}</span>
        {icon && (
          <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${c.gradient} flex items-center justify-center ${pulse ? 'animate-icon-pulse' : ''}`}>
            {icon}
          </div>
        )}
      </div>
      <div className="text-2xl font-bold text-white mb-1">{value}</div>
      {subtext && (
        <p className={`text-xs ${trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-red-400' : 'text-dark-400'}`}>
          {subtext}
        </p>
      )}
    </div>
  );
}
