import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PositionSizeCalculator from './PositionSizeCalculator';

// ── Hoisted mocks ──────────────────────────────────────────────────
const { mockUseAIContext } = vi.hoisted(() => ({
  mockUseAIContext: vi.fn(),
}));

vi.mock('../context/AIContext', () => ({
  useAIContext: mockUseAIContext,
}));

vi.mock('../context/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => ({
      riskTruncatedWarning: 'Truncated to {size} lots — rounding to {rounded} lots would exceed the risk budget.',
    }[key] || key),
    language: 'en',
  }),
}));

// ── Helpers ────────────────────────────────────────────────────────
function renderCalculator() {
  render(<PositionSizeCalculator />);
  const inputs = screen.getAllByRole('spinbutton'); // [account, risk %, stop loss]
  return {
    accountInput: inputs[0],
    riskInput: inputs[1],
    stopLossInput: inputs[2],
    instrumentSelect: screen.getByTestId('instrument-select'),
    sizeValue: screen.getByTestId('position-size-value'),
    // The risk note only renders once a valid calculation exists
    riskNote: screen.queryByTestId('risk-note'),
  };
}

function fillPosition(els, { account, risk, stopLoss }) {
  fireEvent.change(els.accountInput, { target: { value: String(account) } });
  fireEvent.change(els.riskInput, { target: { value: String(risk) } });
  fireEvent.change(els.stopLossInput, { target: { value: String(stopLoss) } });
}

describe('PositionSizeCalculator', () => {
  beforeEach(() => {
    mockUseAIContext.mockReturnValue({ riskMultiplier: 1.0, status: {}, isTradingLocked: false });
  });

  // ── THE 10x REGRESSION (user-reported bug) ─────────────────────────
  describe('correct lot sizing (10x regression)', () => {
    it('truncates 0.198 → 0.19 lots (not 1.98) so the risk budget is never exceeded', () => {
      const els = renderCalculator();
      // $59.40 risk / (30 pips × $10/pip per lot) = 0.198 → truncated to 0.19 (never 0.20)
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      expect(els.sizeValue).toHaveTextContent('0.19 lots');
      expect(els.sizeValue).not.toHaveTextContent('1.98 lots');
    });

    it('warns when rounding to 2 decimals would overshoot the risk budget', () => {
      const els = renderCalculator();
      // 0.198 → truncated 0.19, but rounding would give 0.20 > budget
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      const warning = screen.getByTestId('truncation-warning');
      expect(warning).toHaveTextContent('0.19');
      expect(warning).toHaveTextContent('0.20');
    });

    it('does not warn when the size is already exact to 2 decimals', () => {
      const els = renderCalculator();
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });
      // Indices: $59.40 / (30 points × $1) = 1.98 exact
      fireEvent.change(els.instrumentSelect, { target: { value: 'indices' } });

      expect(els.sizeValue).toHaveTextContent('1.98 lots');
      expect(screen.queryByTestId('truncation-warning')).toBeNull();
    });

    it('shows the risk validation note (Risk per pip $1.98 | Total max loss $59.40)', () => {
      const els = renderCalculator();
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      // The note renders only after a valid calculation exists — query it AFTER filling
      const riskNote = screen.getByTestId('risk-note');
      // risk per pip = 0.198 lots × $10 = $1.98 ; max loss = $59.40
      expect(riskNote).toHaveTextContent(/riskPerPip: \$1\.98/);
      expect(riskNote).toHaveTextContent(/totalMaxLoss: \$59\.40/);
    });

    it('shows the dollar risk amount', () => {
      const els = renderCalculator();
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      expect(screen.getByText('$59.40')).toBeInTheDocument();
    });
  });

  // ── INSTRUMENT / ASSET CLASS SELECTOR ─────────────────────────────
  describe('instrument selector', () => {
    it('defaults to Forex Standard Pairs', () => {
      const els = renderCalculator();
      expect(els.instrumentSelect.value).toBe('forex');
    });

    it('applies $1/point pip value for Indices (US30/NAS100)', () => {
      const els = renderCalculator();
      // $59.40 risk / (30 points × $1) = 1.98 lots
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });
      fireEvent.change(els.instrumentSelect, { target: { value: 'indices' } });

      expect(els.sizeValue).toHaveTextContent('1.98 lots');
    });

    it('applies $100 per $1 move for Gold (XAUUSD) — 100 oz standard lot', () => {
      const els = renderCalculator();
      // $60 risk / (3 × $100) = 0.20 lots
      fillPosition(els, { account: 6000, risk: 1, stopLoss: 3 });
      fireEvent.change(els.instrumentSelect, { target: { value: 'gold' } });

      expect(els.sizeValue).toHaveTextContent('0.20 lots');
    });

    it('10x regression: $6,000 acct / 2% risk / $20 stop → 0.06 lots (never 0.60)', () => {
      const els = renderCalculator();
      // $120 risk / (20 × $100) = 0.06 lots — previously mis-computed as 0.60
      // lots (10x over-leveraged, $1,200 loss instead of $120)
      fillPosition(els, { account: 6000, risk: 2, stopLoss: 20 });
      fireEvent.change(els.instrumentSelect, { target: { value: 'gold' } });

      expect(els.sizeValue).toHaveTextContent('0.06 lots');
      expect(els.sizeValue).not.toHaveTextContent('0.60 lots');
    });

    it('applies $1 per point for Crypto (BTCUSD)', () => {
      const els = renderCalculator();
      // $60 risk / (1000 × $1) = 0.06 lots
      fillPosition(els, { account: 6000, risk: 1, stopLoss: 1000 });
      fireEvent.change(els.instrumentSelect, { target: { value: 'crypto' } });

      expect(els.sizeValue).toHaveTextContent('0.06 lots');
    });
  });

  // ── AI RISK MULTIPLIER ────────────────────────────────────────────
  describe('AI risk multiplier', () => {
    it('reduces the position size when the guardrail multiplier is active', () => {
      mockUseAIContext.mockReturnValue({ riskMultiplier: 0.5, status: {}, isTradingLocked: false });
      const els = renderCalculator();
      // 0.198 lots × 0.5 = 0.099 → truncated to 0.09 (0.10 would overshoot)
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      expect(els.sizeValue).toHaveTextContent('0.09 lots');
      // Raw (unadjusted) size shown as a strikethrough hint — also truncated
      expect(screen.getByText(/Raw: 0\.19 lots/)).toBeInTheDocument();
    });

    it('keeps the validation note on the planned (unadjusted) risk', () => {
      mockUseAIContext.mockReturnValue({ riskMultiplier: 0.5, status: {}, isTradingLocked: false });
      const els = renderCalculator();
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      // Note validates the base plan ($1.98 / $59.40), not the AI-reduced size
      const riskNote = screen.getByTestId('risk-note');
      expect(riskNote).toHaveTextContent(/riskPerPip: \$1\.98/);
      expect(riskNote).toHaveTextContent(/totalMaxLoss: \$59\.40/);
    });

    it('enforces zero-size when the multiplier is 0 (trading locked)', () => {
      mockUseAIContext.mockReturnValue({ riskMultiplier: 0, status: {}, isTradingLocked: true });
      const els = renderCalculator();
      fillPosition(els, { account: 6000, risk: 0.99, stopLoss: 30 });

      expect(els.sizeValue).toHaveTextContent('0.00 lots');
    });
  });

  // ── EMPTY / INVALID INPUT ─────────────────────────────────────────
  describe('empty state', () => {
    it('shows 0.00 lots when inputs are missing', () => {
      const els = renderCalculator();
      expect(els.sizeValue).toHaveTextContent('0.00 lots');
    });

    it('hides the validation note when inputs are missing', () => {
      const els = renderCalculator();
      expect(els.riskNote).toBeNull();
    });
  });
});
