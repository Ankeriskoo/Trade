import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { LanguageProvider, useLanguage } from './LanguageContext';

const wrapper = ({ children }) => <LanguageProvider>{children}</LanguageProvider>;

describe('LanguageContext', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should default to Slovak (sk) when no language is saved', () => {
    const { result } = renderHook(() => useLanguage(), { wrapper });
    expect(result.current.language).toBe('sk');
  });

  it('should return a working t() function', () => {
    const { result } = renderHook(() => useLanguage(), { wrapper });
    expect(typeof result.current.t).toBe('function');
    expect(result.current.t('dashboard')).toBeTruthy();
  });

  it('should return translated text for the current language', () => {
    const { result } = renderHook(() => useLanguage(), { wrapper });
    expect(result.current.t('dashboard')).toBe('Prehľad');
  });

  it('should change language with changeLanguage()', () => {
    const { result } = renderHook(() => useLanguage(), { wrapper });

    act(() => {
      result.current.changeLanguage('en');
    });

    expect(result.current.language).toBe('en');
    expect(result.current.t('dashboard')).toBe('Dashboard');
  });

  it('should persist language choice in localStorage', () => {
    const { result } = renderHook(() => useLanguage(), { wrapper });

    act(() => {
      result.current.changeLanguage('de');
    });

    expect(localStorage.getItem('language')).toBe('de');
  });

  it('should load language from localStorage on mount', () => {
    localStorage.setItem('language', 'ru');

    const { result } = renderHook(() => useLanguage(), { wrapper });

    expect(result.current.language).toBe('ru');
    expect(result.current.t('dashboard')).toBe('Главная');
  });

  it('should fall back to Slovak key if translation is missing', () => {
    const { result } = renderHook(() => useLanguage(), { wrapper });
    // Non-existent key should return the key itself
    expect(result.current.t('nonExistentKey')).toBe('nonExistentKey');
  });

  it('should support all 5 languages', () => {
    const expectedDashboard = {
      en: 'Dashboard',
      sk: 'Prehľad',
      cz: 'Přehled',
      de: 'Übersicht',
      ru: 'Главная',
    };

    Object.entries(expectedDashboard).forEach(([lang, expected]) => {
      const { result } = renderHook(() => useLanguage(), { wrapper });

      act(() => {
        result.current.changeLanguage(lang);
      });

      expect(result.current.t('dashboard')).toBe(expected);
    });
  });
});
