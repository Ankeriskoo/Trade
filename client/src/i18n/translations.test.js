import { describe, it, expect } from 'vitest';
import { translations, languageNames, languageFlags } from './translations';

const languages = ['en', 'sk', 'cz', 'de', 'ru'];

describe('Translations', () => {
  describe('All languages have the same translation keys', () => {
    const referenceKeys = Object.keys(translations.en);

    languages.forEach((lang) => {
      it(`${lang} should have all keys from reference (en)`, () => {
        const langKeys = Object.keys(translations[lang]);
        const missingInLang = referenceKeys.filter((key) => !langKeys.includes(key));
        const extraInLang = langKeys.filter((key) => !referenceKeys.includes(key));

        expect(missingInLang).toEqual([]);
        expect(extraInLang).toEqual([]);
      });
    });
  });

  describe('No translation value is empty or undefined', () => {
    languages.forEach((lang) => {
      it(`${lang} should have no empty or undefined translation values`, () => {
        const langObj = translations[lang];
        const emptyKeys = Object.entries(langObj)
          .filter(([_, value]) => value === '' || value === undefined || value === null)
          .map(([key]) => key);

        expect(emptyKeys).toEqual([]);
      });
    });
  });

  describe('languageNames has all languages', () => {
    it('should have entries for all 5 languages', () => {
      expect(Object.keys(languageNames)).toEqual(languages);
    });

    it('should have non-empty names for all languages', () => {
      languages.forEach((lang) => {
        expect(languageNames[lang]).toBeTruthy();
        expect(typeof languageNames[lang]).toBe('string');
      });
    });
  });

  describe('languageFlags has all languages', () => {
    it('should have entries for all 5 languages', () => {
      expect(Object.keys(languageFlags)).toEqual(languages);
    });

    it('should have non-empty flags for all languages', () => {
      languages.forEach((lang) => {
        expect(languageFlags[lang]).toBeTruthy();
        expect(typeof languageFlags[lang]).toBe('string');
      });
    });
  });

  describe('Critical translation keys exist in all languages', () => {
    const criticalKeys = [
      'dashboard',
      'trades',
      'accounts',
      'profitFactor',
      'avgRRR',
      'equityCurve',
      'buy',
      'sell',
      'cancel',
      'language',
    ];

    criticalKeys.forEach((key) => {
      it(`should have key "${key}" in all languages`, () => {
        languages.forEach((lang) => {
          expect(translations[lang][key]).toBeDefined();
          expect(translations[lang][key]).not.toBe('');
        });
      });
    });
  });
});
