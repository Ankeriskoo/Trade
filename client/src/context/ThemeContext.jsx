import { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

export const THEMES = {
  CYBERPUNK: 'cyberpunk',
  OLED: 'oled',
  CLASSIC_BLUE: 'classic-blue',
};

function migrateTheme(saved) {
  if (!saved) return THEMES.CYBERPUNK;
  if (saved === 'dark') return THEMES.CYBERPUNK;
  if (saved === 'light') return THEMES.CLASSIC_BLUE;
  if (Object.values(THEMES).includes(saved)) return saved;
  return THEMES.CYBERPUNK;
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('theme');
    return migrateTheme(saved);
  });

  useEffect(() => {
    localStorage.setItem('theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const setThemeValue = (newTheme) => {
    setTheme(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme: setThemeValue, THEMES }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
