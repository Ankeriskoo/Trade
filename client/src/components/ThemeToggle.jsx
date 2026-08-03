import { useTheme, THEMES } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';

export default function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { t } = useLanguage();

  return (
    <div className="relative w-full">
      <select
        value={theme}
        onChange={(e) => setTheme(e.target.value)}
        className="input-cyber text-xs py-2 pr-8 pl-3 appearance-none cursor-pointer w-full"
        aria-label={t('theme')}
      >
        <option value={THEMES.CYBERPUNK}>{t('themeCyberpunk')}</option>
        <option value={THEMES.OLED}>{t('themeOled')}</option>
        <option value={THEMES.CLASSIC_BLUE}>{t('themeClassicBlue')}</option>
      </select>
      <svg className="w-4 h-4 text-dark-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );
}
