import { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { getStats, getProfile } from '../api';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import useAIWebSocket from '../hooks/useAIWebSocket';
import ThemeToggle from './ThemeToggle';
import LanguageSwitcher from './LanguageSwitcher';
import { getInitials } from '../utils/profile';

function AIStatusBadge({ aiStatus }) {
  if (!aiStatus) return null;
  const { mindset, riskScore, guardrail } = aiStatus;
  const locked = guardrail?.locked;

  return (
    <div
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all duration-300 $          {locked
          ? 'bg-red-500/15 text-red-400 border border-red-500/30 animate-pulse'
          : riskScore < 30
            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
            : riskScore > 60
              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
              : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
      }`}
      title={`Risk Score: ${riskScore}/100`}
    >
      <span className="text-xs">{mindset?.emoji || '🟡'}</span>
      <span>{locked ? '🔒 LOCKED' : `AI: ${mindset?.label || 'Analyzing...'}`}</span>
    </div>
  );
}

export default function Layout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portfolioValue, setPortfolioValue] = useState(0);
  const [profile, setProfile] = useState({ display_name: '', email: '', avatar: '' });
  const [aiStatus, setAiStatus] = useState(null);
  const { theme } = useTheme();
  const { t } = useLanguage();

  // Real-time AI status via WebSocket (with HTTP polling fallback)
  const { aiStatus: wsStatus, connected } = useAIWebSocket();

  useEffect(() => {
    getProfile().then(setProfile).catch(() => {});
  }, []);

  // Merge WebSocket status with event-based updates
  useEffect(() => {
    if (wsStatus) setAiStatus(wsStatus);
  }, [wsStatus]);

  // Sidebar navigation groups — all modules active, no SOON badges
  const sidebarGroups = [
    {
      label: '🛡️ STRÁŽCA RIZIKA',
      items: [
        { path: '/guardrail', label: 'Live Guardrail', icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
        )},
        { path: '/prop-rules', label: 'Prop-Firm Rules', icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
          </svg>
        )},
      ],
    },
    {
      label: '🎙️ OBCHODNÝ DENNÍK',
      items: [
        { path: '/journal', label: 'Quick & Voice Journal', icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
          </svg>
        )},
        { path: '/trades', label: t('trades'), icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
        )},
      ],
    },
    {
      label: '🧠 AI ANALYTIK',
      items: [
        { path: '/playbook', label: 'Smart Playbook', icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
        )},
        { path: '/', label: t('dashboard'), icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1" />
          </svg>
        )},
      ],
    },
    {
      label: '⚙️ SYSTÉM',
      items: [
        { path: '/trading-plan', label: 'Trading Plan', icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
        )},
        { path: '/accounts', label: t('accounts'), icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
          </svg>
        )},
        { path: '/profile', label: t('myProfile'), icon: (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        )},
      ],
    },
  ];

  useEffect(() => {
    getStats().then(s => setPortfolioValue(s.totalPL || 0)).catch(() => {});
  }, []);

  const themeBgClass = `trading-bg-${theme}`;

  return (
    <div className={`min-h-screen flex transition-colors duration-300 ${themeBgClass}`}>
      {/* Sidebar */}
      <aside className={`hidden md:flex md:flex-col md:w-56 fixed inset-y-0 left-0 z-40 transition-colors duration-300 theme-sidebar border-r theme-border-r`}>
        {/* Logo */}
        <div className={`flex items-center gap-2.5 px-4 py-4 border-b theme-border-b`}>
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-gold-500 to-gold-600 flex items-center justify-center text-black font-bold text-sm">
            T
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-bold text-sm leading-tight theme-text-primary tracking-tight">
              TradeTracker
            </h1>
            <p className="text-[10px] theme-text-muted">{t('tradingJournal')}</p>
          </div>
        </div>

        {/* AI Status Badge */}
        <div className="px-3 py-2 border-b theme-border-b">
          <AIStatusBadge aiStatus={aiStatus} />
        </div>

        {/* Navigation with section groups */}
        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-3">
          {sidebarGroups.map((group, gi) => (
            <div key={gi}>
              <div className="sidebar-section-label">{group.label}</div>
              <div className="space-y-0.5">
                {group.items.map(item => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-200 ${
                        isActive
                          ? 'theme-nav-active'
                          : 'theme-nav-inactive'
                      }`
                    }
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom: Portfolio value + controls */}
        <div className="p-3 border-t theme-border-t space-y-2">
          <div className="rounded-lg p-3 theme-panel">
            <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5 theme-text-muted">
              {t('tradingJournal')}
            </p>
            <p className="font-mono font-bold text-sm theme-text-primary">
              ${parseFloat(portfolioValue || 0).toFixed(2)}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>

        {/* Profile Card */}
        <NavLink
          to="/profile"
          className={({ isActive }) =>
            `m-3 mt-0 p-2.5 rounded-lg transition-all duration-200 flex items-center gap-2.5 ${
              isActive ? 'theme-profile-active' : 'theme-profile-inactive'
            }`
          }
        >
          <div className="relative w-9 h-9 rounded-full overflow-hidden flex-shrink-0">
            {profile.avatar ? (
              <img src={profile.avatar} alt={t('avatar')} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-dark-800 to-dark-900 flex items-center justify-center">
                <span className="text-xs font-bold text-gold-500">
                  {getInitials(profile.display_name, profile.email)}
                </span>
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate theme-text-primary">
              {profile.display_name || t('myProfile')}
            </p>
            <p className="text-[10px] theme-text-muted truncate">
              {profile.email || t('profileSubtitle')}
            </p>
          </div>
        </NavLink>
      </aside>

      {/* Mobile header */}
      <div className="md:hidden fixed top-0 inset-x-0 z-40 backdrop-blur-md border-b transition-colors duration-300 theme-mobile-header">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gold-500 to-gold-600 flex items-center justify-center text-black font-bold text-sm">
              T
            </div>
            <span className="font-semibold text-sm theme-text-primary">TradeTracker</span>
            <AIStatusBadge aiStatus={aiStatus} />
          </div>
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher />
            <ThemeToggle />
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="btn-3d btn-3d-secondary btn-3d-sm p-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav className="px-2 pb-3 space-y-0.5 animate-fade-in border-b theme-border-b">
            {sidebarGroups.map((group, gi) => (
              <div key={gi}>
                <div className="sidebar-section-label">{group.label}</div>
                {group.items.map(item => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all duration-200 ${
                        isActive ? 'theme-nav-active' : 'theme-nav-inactive'
                      }`
                    }
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        )}
      </div>

      {/* Main content */}
      <main className="flex-1 md:ml-56 pt-16 md:pt-0">
        <div className="p-3 md:p-5 max-w-[1400px] mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
