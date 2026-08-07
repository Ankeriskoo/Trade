import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme, THEMES } from '../context/ThemeContext';

const themePreviewData = [
  {
    key: THEMES.CYBERPUNK,
    name: 'Cyberpunk',
    emoji: '💚',
    description: 'Neon grid, green accents, dark matrix vibes',
    colors: ['#22c55e', '#0a0e1a', '#3b82f6'],
    badge: 'Default',
  },
  {
    key: THEMES.OLED,
    name: 'OLED Black',
    emoji: '🖤',
    description: 'Pure black, gold accents, minimalist luxury',
    colors: ['#f59e0b', '#000000', '#fafafa'],
    badge: 'Premium',
  },
  {
    key: THEMES.CLASSIC_BLUE,
    name: 'Classic Blue',
    emoji: '💙',
    description: 'TradingView-inspired, blue charts, professional',
    colors: ['#2962ff', '#131722', '#d1d4dc'],
    badge: 'Pro',
  },
];

const features = [
  {
    emoji: '🧠',
    title: 'AI Analysis Engine',
    desc: 'Real-time risk scoring, emotion detection, and trade pattern analysis powered by a rule-based AI brain.',
  },
  {
    emoji: '🎙️',
    title: 'Voice Journal',
    desc: 'Record trade notes with your voice. AI extracts emotions, tags, and automatically adjusts your risk limits.',
  },
  {
    emoji: '🛡️',
    title: 'Live Guardrail',
    desc: 'Tilt Shield auto-locks trading when revenge or frustration is detected. Dynamic position sizing based on real-time risk.',
  },
  {
    emoji: '🏦',
    title: 'Prop-Firm Rules',
    desc: 'Track FTMO, FundedNext, and custom challenges. AI Prop Coach calculates exact max safe position size.',
  },
  {
    emoji: '📊',
    title: 'Smart Playbook',
    desc: 'Leakage finder identifies where you lose money. Equity predictor shows your projected P&L if you fix top mistakes.',
  },
  {
    emoji: '🔗',
    title: 'Fully Interconnected',
    desc: 'Every module talks to the AI brain. Journal → Guardrail → Prop Coach → Playbook — one unified system.',
  },
];

export default function Landing() {
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [activePreview, setActivePreview] = useState(theme);
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const applyTheme = (themeKey) => {
    setTheme(themeKey);
    setActivePreview(themeKey);
  };

  const openApp = () => navigate('/');
  const openPricing = () => navigate('/pricing');

  return (
    <div className="min-h-screen bg-[#0a0e1a] text-white overflow-x-hidden">
      {/* ============================================
          HERO SECTION
          ============================================ */}
      <section className="relative min-h-screen flex flex-col items-center justify-center px-4 py-20 overflow-hidden">
        {/* Background effects */}
        <div className="absolute inset-0 pointer-events-none">
          {/* Grid */}
          <div className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage: 'linear-gradient(rgba(34,197,94,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(34,197,94,0.5) 1px, transparent 1px)',
              backgroundSize: '60px 60px',
            }}
          />
          {/* Glow orbs */}
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-[120px] animate-float" />
          <div className="absolute bottom-1/3 right-1/4 w-80 h-80 bg-purple-500/10 rounded-full blur-[100px] animate-float" style={{ animationDelay: '-2s' }} />
          <div className="absolute top-1/2 left-1/2 w-64 h-64 bg-amber-500/8 rounded-full blur-[80px] animate-float" style={{ animationDelay: '-4s' }} />
        </div>

        {/* Logo */}
        <div className="relative z-10 mb-8">
          <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-gold-400 via-gold-500 to-amber-600 flex items-center justify-center shadow-2xl shadow-gold-500/30 animate-icon-pulse mx-auto">
            <span className="text-4xl font-black text-black">T</span>
          </div>
        </div>

        {/* Title */}
        <h1 className="relative z-10 text-5xl md:text-7xl font-black text-center tracking-tight mb-6">
          <span className="bg-gradient-to-r from-white via-gold-400 to-amber-500 bg-clip-text text-transparent">
            TradeTracker
          </span>
        </h1>

        {/* Subtitle */}
        <p className="relative z-10 text-lg md:text-xl text-dark-400 text-center max-w-2xl mb-4 leading-relaxed">
          The ultimate AI-interconnected trading journal.
          Voice-powered, emotion-aware, and fully automated.
        </p>

        {/* Stats row */}
        <div className="relative z-10 flex items-center gap-6 md:gap-10 mt-4 mb-10 text-xs md:text-sm text-dark-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Real-time AI</span>
          </div>
          <span className="text-dark-600">·</span>
          <span>Voice Journal</span>
          <span className="text-dark-600">·</span>
          <span>Tilt Shield</span>
          <span className="text-dark-600">·</span>
          <span>Prop-Firm Ready</span>
        </div>

        {/* CTA Buttons */}
        <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4">
          <button
            onClick={openApp}
            className="btn-3d btn-3d-primary action-pulse px-10 py-4 text-base font-bold rounded-xl"
          >
            🚀 Launch App
          </button>
          <button
            onClick={() => document.getElementById('features').scrollIntoView({ behavior: 'smooth' })}
            className="btn-3d btn-3d-secondary px-8 py-4 text-sm rounded-xl"
          >
            Explore Features ↓
          </button>
        </div>

        {/* Scroll indicator */}
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 animate-bounce">
          <svg className="w-6 h-6 text-dark-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
          </svg>
        </div>
      </section>

      {/* ============================================
          THEME PREVIEW SECTION
          ============================================ */}
      <section id="themes" className="relative py-20 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-14">
            <span className="text-xs font-bold uppercase tracking-[0.15em] text-gold-400 mb-2 block">
              Choose Your Vibe
            </span>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">
              Three Stunning Themes
            </h2>
            <p className="text-dark-400 max-w-xl mx-auto text-sm">
              Switch between Cyberpunk neon, luxurious OLED black, or professional Classic Blue.
              Your preference is saved locally.
            </p>
          </div>

          {/* Theme Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {themePreviewData.map((t) => (
              <button
                key={t.key}
                onClick={() => applyTheme(t.key)}
                className={`relative text-left rounded-2xl p-6 transition-all duration-300 border-2 group ${
                  activePreview === t.key
                    ? 'border-gold-400/60 shadow-xl shadow-gold-500/10 scale-[1.02] bg-dark-800/80'
                    : 'border-dark-700/30 bg-dark-800/30 hover:border-dark-600/50 hover:bg-dark-800/50'
                }`}
              >
                {/* Active indicator */}
                {activePreview === t.key && (
                  <span className="absolute top-3 right-3 w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
                )}

                {/* Color dots */}
                <div className="flex items-center gap-1.5 mb-4">
                  {t.colors.map((c, i) => (
                    <span key={i} className="w-5 h-5 rounded-full border-2 border-white/10" style={{ backgroundColor: c }} />
                  ))}
                </div>

                {/* Emoji + Name */}
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-2xl">{t.emoji}</span>
                  <div>
                    <h3 className="text-white font-bold text-sm">{t.name}</h3>
                    {t.badge && (
                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full ${
                        t.badge === 'Default' ? 'bg-emerald-500/20 text-emerald-400' :
                        t.badge === 'Premium' ? 'bg-gold-500/20 text-gold-400' :
                        'bg-blue-500/20 text-blue-400'
                      }`}>
                        {t.badge}
                      </span>
                    )}
                  </div>
                </div>

                {/* Description */}
                <p className="text-dark-400 text-xs leading-relaxed">{t.description}</p>

                {/* Mini preview */}
                <div className="mt-4 rounded-lg overflow-hidden border border-dark-700/30 h-24 relative"
                  style={{ background: t.colors[1] }}>
                  {/* Fake sidebar */}
                  <div className="absolute left-0 top-0 bottom-0 w-[30%] border-r border-white/5 p-2">
                    <div className="w-6 h-6 rounded-md mb-2 flex items-center justify-center text-[8px] font-black"
                      style={{ background: `linear-gradient(135deg, ${t.colors[0]}, ${t.badge === 'Premium' ? '#d97706' : t.colors[0]})` }}>
                      T
                    </div>
                    <div className="space-y-1.5 mt-2">
                      {[...Array(4)].map((_, i) => (
                        <div key={i} className="h-1.5 rounded-sm opacity-30"
                          style={{ background: t.colors[2], width: `${60 + Math.random() * 30}%` }} />
                      ))}
                    </div>
                  </div>
                  {/* Fake content */}
                  <div className="absolute right-0 top-0 bottom-0 w-[70%] p-2">
                    <div className="grid grid-cols-2 gap-1.5 h-full">
                      {[...Array(4)].map((_, i) => (
                        <div key={i} className="rounded p-1.5 border border-white/5"
                          style={{ background: `${t.colors[1]}dd` }}>
                          <div className="h-1.5 rounded-sm w-1/2 opacity-20 mb-1"
                            style={{ background: t.colors[2] }} />
                          <div className="h-3 rounded-sm opacity-40"
                            style={{ background: t.colors[0] }} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Preview indicator */}
          <div className="text-center mt-6">
            <p className="text-xs text-dark-500">
              Click a theme to preview it — the entire app changes instantly
            </p>
          </div>
        </div>
      </section>

      {/* ============================================
          FEATURES SECTION
          ============================================ */}
      <section id="features" className="relative py-20 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-14">
            <span className="text-xs font-bold uppercase tracking-[0.15em] text-gold-400 mb-2 block">
              Everything You Need
            </span>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">
              Fully AI-Interconnected
            </h2>
            <p className="text-dark-400 max-w-xl mx-auto text-sm">
              Every module feeds into the central AI brain. No silos — one unified trading intelligence system.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {features.map((f, i) => (
              <div
                key={i}
                className="group oled-card p-5 hover:border-gold-400/20 transition-all duration-300"
                style={{ animationDelay: `${i * 0.1}s` }}
              >
                <span className="text-3xl mb-3 block">{f.emoji}</span>
                <h3 className="text-white font-semibold text-sm mb-1.5">{f.title}</h3>
                <p className="text-dark-400 text-xs leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================
          AI PIPELINE VISUAL
          ============================================ */}
      <section className="relative py-16 px-4">
        <div className="max-w-4xl mx-auto">
          <div className="oled-card p-8 border border-purple-500/10 text-center">
            <h3 className="text-lg font-bold text-white mb-6">
              🔗 The AI Pipeline
            </h3>
            <div className="flex flex-wrap items-center justify-center gap-2 md:gap-3 text-[10px] md:text-xs">
              {[
                { emoji: '🎙️', label: 'Voice Journal', color: 'emerald' },
                { emoji: '→', label: '', color: 'dark' },
                { emoji: '🧠', label: 'AI Brain', color: 'purple' },
                { emoji: '→', label: '', color: 'dark' },
                { emoji: '🛡️', label: 'Guardrail', color: 'red' },
                { emoji: '→', label: '', color: 'dark' },
                { emoji: '🏦', label: 'Prop Coach', color: 'amber' },
                { emoji: '→', label: '', color: 'dark' },
                { emoji: '📊', label: 'Playbook', color: 'blue' },
                { emoji: '→', label: '', color: 'dark' },
                { emoji: '📋', label: 'Report', color: 'gold' },
              ].map((item, i) =>
                item.label ? (
                  <div key={i} className={`flex items-center gap-1.5 px-3 py-2 rounded-lg ${
                    item.label === 'AI Brain'
                      ? 'bg-purple-500/15 border border-purple-500/30 text-purple-300 font-bold'
                      : 'bg-dark-800/50 border border-dark-700/30 text-dark-200'
                  }`}>
                    <span>{item.emoji}</span>
                    <span>{item.label}</span>
                  </div>
                ) : (
                  <span key={i} className="text-dark-600 text-base">→</span>
                )
              )}
            </div>
            <p className="text-dark-400 text-[10px] mt-5">
              Real-time WebSocket updates push AI status to every connected component
            </p>
          </div>
        </div>
      </section>

      {/* ============================================
          CTA SECTION
          ============================================ */}
      <section className="relative py-20 px-4">
        <div className="max-w-2xl mx-auto text-center">
          <div className="oled-card p-10 border border-gold-500/10">
            <span className="text-5xl mb-5 block">🚀</span>
            <h2 className="text-2xl md:text-3xl font-bold text-white mb-3">
              Ready to Master Your Trading?
            </h2>
            <p className="text-dark-400 text-sm mb-8 max-w-md mx-auto">
              AI-powered journaling, real-time risk management, and deep analytics —
              all in one beautifully dark interface.
            </p>
            <button
              onClick={openApp}
              className="btn-3d btn-3d-primary action-pulse px-12 py-5 text-lg font-bold rounded-xl"
            >
              Launch TradeTracker →
            </button>
            <p className="text-dark-500 text-[10px] mt-4">
              Free to start · All data stored locally · Upgrade anytime
            </p>
          </div>
        </div>
      </section>

      {/* ============================================
          FOOTER
          ============================================ */}
      <footer className="relative py-10 px-4 border-t border-dark-800/50">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-gold-500 to-gold-600 flex items-center justify-center text-black font-bold text-[10px]">
              T
            </div>
            <span className="text-xs text-dark-500">TradeTracker v1.0 — Built with ❤️</span>
          </div>
          <div className="flex items-center gap-4 text-[10px] text-dark-500">
            <span>AI-Powered</span>
            <span className="text-dark-700">·</span>
            <span>Voice Journal</span>
            <span className="text-dark-700">·</span>
            <span>WebSocket Live</span>
            <span className="text-dark-700">·</span>
            <button onClick={openPricing} className="hover:text-gold-400 transition-colors">Pricing</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
