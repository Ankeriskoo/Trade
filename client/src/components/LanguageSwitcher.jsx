import { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { languageNames, languageFlags } from '../i18n/translations';

export default function LanguageSwitcher() {
  const { language, changeLanguage } = useLanguage();
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.language-switcher-wrapper')) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isDark = theme === 'dark';

  return (
    <div className="relative language-switcher-wrapper w-full">
      <button
        onClick={() => setOpen(!open)}
        className="btn-3d btn-3d-secondary btn-3d-sm flex items-center gap-2 w-full justify-between"
        aria-label="Select language"
      >
        <span className="text-lg">{languageFlags[language]}</span>
        <span className="text-xs font-medium hidden sm:inline">{languageNames[language]}</span>
        <svg className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className={`absolute right-0 mt-2 w-48 glass-card p-2 z-50 animate-fade-in shadow-xl ${isDark ? 'bg-dark-800 border border-dark-600' : 'bg-white border border-gray-200'}`}>
          <p className={`text-xs font-medium uppercase tracking-wider mb-2 px-2 ${isDark ? 'text-dark-400' : 'text-gray-500'}`}>
            Language
          </p>
          {Object.entries(languageNames).map(([code, name]) => (
            <button
              key={code}
              onClick={() => {
                changeLanguage(code);
                setOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-200 ${
                language === code
                  ? isDark
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                  : isDark
                    ? 'text-dark-200 hover:bg-dark-700/50 border border-transparent'
                    : 'text-gray-700 hover:bg-gray-100 border border-transparent'
              }`}
            >
              <span className="text-lg">{languageFlags[code]}</span>
              <span className="text-sm font-medium">{name}</span>
              {language === code && (
                <svg className="w-4 h-4 ml-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
