import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { LanguageProvider } from '../context/LanguageContext';
import ThemeToggle from './ThemeToggle';

afterEach(() => cleanup());

function Wrapper({ children }) {
  return (
    <ThemeProvider>
      <LanguageProvider>
        {children}
      </LanguageProvider>
    </ThemeProvider>
  );
}

function ThemeValue() {
  const { theme } = useTheme();
  return <span data-testid="current-theme">{theme}</span>;
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders theme select with current theme', () => {
    render(<ThemeToggle />, { wrapper: Wrapper });
    const select = screen.getByRole('combobox');
    expect(select).toBeInTheDocument();
    expect(select.value).toBe('cyberpunk');
  });

  it('changes theme when selecting a different option', () => {
    render(
      <>
        <ThemeToggle />
        <ThemeValue />
      </>,
      { wrapper: Wrapper }
    );
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'oled' } });
    expect(select.value).toBe('oled');
    expect(screen.getByTestId('current-theme')).toHaveTextContent('oled');
    expect(localStorage.getItem('theme')).toBe('oled');
  });
});
