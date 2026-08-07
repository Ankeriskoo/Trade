import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ThemeProvider } from '../context/ThemeContext';
import { LanguageProvider } from '../context/LanguageContext';
import LanguageSwitcher from './LanguageSwitcher';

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

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  it('renders current language button', () => {
    render(<LanguageSwitcher />, { wrapper: Wrapper });
    expect(screen.getByRole('button', { name: /select language/i })).toBeInTheDocument();
  });

  it('opens language dropdown when clicked', () => {
    render(<LanguageSwitcher />, { wrapper: Wrapper });
    const button = screen.getByRole('button', { name: /select language/i });
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: /english/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /slovenčina/i })).toBeInTheDocument();
  });

  it('changes language when selecting a different option', () => {
    render(<LanguageSwitcher />, { wrapper: Wrapper });
    const button = screen.getByRole('button', { name: /select language/i });
    fireEvent.click(button);
    // Default language is English — select a different one from the dropdown
    const slovakButton = screen.getByRole('button', { name: /slovenčina/i });
    fireEvent.click(slovakButton);
    expect(localStorage.getItem('language')).toBe('sk');
  });
});
