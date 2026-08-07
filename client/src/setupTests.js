import '@testing-library/jest-dom';

// jsdom localStorage polyfill — sometimes not available in jsdom environments
if (typeof localStorage === 'undefined' || localStorage === null) {
  const store = {};
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key) => store[key] ?? null,
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: (key) => { delete store[key]; },
      clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
      get length() { return Object.keys(store).length; },
      key: (i) => Object.keys(store)[i] ?? null,
    },
    writable: true,
    configurable: true,
  });
}
