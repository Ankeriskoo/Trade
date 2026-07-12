import { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { getStats } from '../api';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import ThemeToggle from './ThemeToggle';
import LanguageSwitcher from './LanguageSwitcher';
import { getProfile } from '../api';
import { getInitials } from '../utils/profile';

export default function Layout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portfolioValue, setPortfolioValue] = useState(0);
  const [profile, setProfile] = useState({ display_name: '', email: '', avatar: '' });
  const { theme } = useTheme();
  const { t } = useLanguage();

  useEffect(() => {
    getProfile().then(setProfile).catch(() => {});
  }, []);

  const navItems = [
  { path: '/', label: t('dashboard'), icon: (
    <svg className="w-5 h-5 animate-icon-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1" />
    </svg>
  )},
  { path: '/trades', label: t('trades'), icon: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  )},
  { path: '/accounts', label: t('accounts'), icon: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
    </svg>
  )},
  { path: '/profile', label: t('myProfile'), icon: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  )},
];

  useEffect(() => {
    getStats().then(s => setPortfolioValue(s.totalPL || 0)).catch(() => {});
  }, []);

  const themeBgClass = `trading-bg-${theme}`;

  return (
    <div className={`min-h-screen flex transition-colors duration-300 ${themeBgClass}`}>
      {/* Sidebar */}
      <aside className={`hidden md:flex md:flex-col md:w-64 fixed inset-y-0 left-0 z-40 transition-colors duration-300 theme-sidebar border-r theme-border-r`}>
        <div className={`flex items-center gap-3 px-6 py-6 border-b theme-border-b`}>
          <div className="w-10 h-10 rounded-xl sidebar-logo flex items-center justify-center text-dark-900 font-bold text-lg">
            T
          </div>
          <div className="flex-1">
            <h1 className="font-bold text-lg leading-5 theme-text-primary">
              TradeTracker
            </h1>            <p className="text-xs theme-text-muted">
              {t('tradingJournal')}
            </p>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${                    isActive
                    ? 'theme-nav-active'
                    : 'theme-nav-inactive'
                }`}
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t theme-border-t">
          <div className="rounded-xl p-4 backdrop-blur-sm mb-3 theme-panel">
            <p className="text-xs font-medium uppercase tracking-wider mb-1 theme-text-muted">
              {t('tradingJournal')}
            </p>
            <p className="font-bold text-lg theme-text-primary">
              ${parseFloat(portfolioValue || 0).toFixed(2)}
            </p>
          </div>
          <div className="flex gap-2">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>

        {/* Compact Profile Card */}
        <NavLink
          to="/profile"
          className={({ isActive }) =>
            `m-4 mt-0 p-3 rounded-xl transition-all duration-200 flex items-center gap-3 ${
              isActive ? 'theme-profile-active' : 'theme-profile-inactive'
            }`
          }
        >
          <div className="relative w-10 h-10 rounded-full overflow-hidden flex-shrink-0">
            {profile.avatar ? (
              <img src={profile.avatar} alt={t('avatar')} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-dark-800 to-dark-900 flex items-center justify-center">
                <span className="text-sm font-bold text-emerald-400">
                  {getInitials(profile.display_name, profile.email)}
                </span>
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate theme-text-primary">
              {profile.display_name || t('myProfile')}
            </p>
            <p className="text-xs theme-text-muted truncate">
              {profile.email || t('profileSubtitle')}
            </p>
          </div>
        </NavLink>
      </aside>

      {/* Mobile header */}
      <div className="md:hidden fixed top-0 inset-x-0 z-40 backdrop-blur-md border-b transition-colors duration-300 theme-mobile-header">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg sidebar-logo flex items-center justify-center text-dark-900 font-bold text-sm">
              T
            </div>
            <span className="font-semibold theme-text-primary">TradeTracker</span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="btn-3d btn-3d-secondary btn-3d-sm p-2"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
          <nav className="px-2 pb-3 space-y-1 animate-fade-in border-b theme-border-b">
            {navItems.map(item => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${                    isActive
                      ? 'theme-nav-active'
                      : 'theme-nav-inactive'
                  }`}
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </div>

      {/* Main content */}
      <main className="flex-1 md:ml-64 pt-16 md:pt-0">
        <div className="p-4 md:p-8 max-w-7xl mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
