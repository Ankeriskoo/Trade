import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../context/LanguageContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import OnboardingModal from './OnboardingModal';

// The bug being verified: OnboardingModal called useLanguage() without importing it,
// crashing the app on launch with "ReferenceError: useLanguage is not defined".
vi.mock('../api', () => ({
  updateProfile: vi.fn().mockResolvedValue({}),
  saveSetting: vi.fn().mockResolvedValue({}),
  loadDemoData: vi.fn().mockResolvedValue({}),
}));

function renderModal() {
  const onComplete = vi.fn();
  render(
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/']}>
            <OnboardingModal onComplete={onComplete} />
          </MemoryRouter>
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
  return onComplete;
}

describe('OnboardingModal (runtime fix verification)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders without crashing (no ReferenceError) and shows the Welcome step', () => {
    const onComplete = renderModal();
    expect(screen.getByText(/Welcome to TradeTracker/i)).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('walks through all 4 steps to completion', async () => {
    const onComplete = renderModal();

    // Step 0 → 1
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByText(/Set Up Your Profile/i)).toBeInTheDocument();

    // Fill name, step 1 → 2
    fireEvent.change(screen.getByPlaceholderText(/Your name/i), { target: { value: 'Test Trader' } });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    // Step 2 → 3 (consent step; must check all boxes)
    expect(await screen.findByText(/Privacy & Consent/i)).toBeInTheDocument();
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBe(3);
    checkboxes.forEach(cb => fireEvent.click(cb));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    // Step 3 → 4 (Connect or Create)
    expect(await screen.findByText(/Connect or Create/i)).toBeInTheDocument();
    expect(screen.getByText(/Load Demo Data/i)).toBeInTheDocument();

    // Skip → modal closes
    fireEvent.click(screen.getByText(/Skip/i));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
