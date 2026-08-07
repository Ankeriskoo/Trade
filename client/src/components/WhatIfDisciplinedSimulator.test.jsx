import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import WhatIfDisciplinedSimulator from './WhatIfDisciplinedSimulator';

// ── Hoisted mocks ──────────────────────────────────────────────────
const { mockGetWhatIfDiscipline } = vi.hoisted(() => ({
  mockGetWhatIfDiscipline: vi.fn(),
}));

vi.mock('../api', () => ({
  getWhatIfDiscipline: mockGetWhatIfDiscipline,
}));

vi.mock('../context/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => key,
    language: 'en',
  }),
}));

// ── Recharts mock — replace charts with simple named containers ───
vi.mock('recharts', () => ({
  LineChart: ({ children, data }) => (
    <div data-testid="line-chart" data-points={data?.length}>{children}</div>
  ),
  Line: () => <div data-testid="chart-line" />,
  XAxis: () => <div data-testid="x-axis" />,
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
  ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
  ReferenceLine: () => <div data-testid="reference-line" />,
  Legend: () => <div data-testid="legend" />,
}));

// ── Helpers ────────────────────────────────────────────────────────
const MINIMAL_DATA = {
  hasData: true,
  real: {
    points: [
      { date: '2026-08-01', equity: 100, trade: 100, symbol: 'EURUSD', type: 'buy' },
      { date: '2026-08-02', equity: 50, trade: -50, symbol: 'GBPUSD', type: 'sell' },
      { date: '2026-08-03', equity: 150, trade: 100, symbol: 'EURUSD', type: 'buy' },
    ],
    currentEquity: 150,
    maxDrawdown: 50,
    maxDrawdownPercent: 33.3,
    tradeCount: 3,
  },
  disciplined: {
    points: [
      { date: '2026-08-01', equity: 100, trade: 100, originalTrade: 100, symbol: 'EURUSD', type: 'buy', isEmotional: false, emotionReason: null },
      { date: '2026-08-02', equity: 100, trade: 0, originalTrade: -50, symbol: 'GBPUSD', type: 'sell', isEmotional: true, emotionReason: 'AI-locked (guardrail blocked)' },
      { date: '2026-08-03', equity: 250, trade: 150, originalTrade: 150, symbol: 'EURUSD', type: 'buy', isEmotional: false, emotionReason: null },
    ],
    currentEquity: 250,
    maxDrawdown: 0,
    maxDrawdownPercent: 0,
    tradeCount: 2,
  },
  metrics: {
    // disciplined (250) > real (150) → emotions cost -100 (negative = cost)
    emotionCost: -100,
    emotionCostPercent: 66.7,
    emotionTradesCount: 1,
    drawdownSaved: 50,
    drawdownSavedPercent: 100,
    realWinRate: 66.7,
    disciplinedWinRate: 100,
    winRateImprovement: 33.3,
    propPassBoost: 15.5,
    totalTrades: 3,
  },
};

const DATA_NO_EMOTIONS = {
  hasData: true,
  real: {
    points: [
      { date: '2026-08-01', equity: 100, trade: 100, symbol: 'EURUSD', type: 'buy' },
      { date: '2026-08-02', equity: 250, trade: 150, symbol: 'EURUSD', type: 'buy' },
    ],
    currentEquity: 250,
    maxDrawdown: 0,
    maxDrawdownPercent: 0,
    tradeCount: 2,
  },
  disciplined: {
    points: [
      { date: '2026-08-01', equity: 100, trade: 100, originalTrade: 100, symbol: 'EURUSD', type: 'buy', isEmotional: false, emotionReason: null },
      { date: '2026-08-02', equity: 250, trade: 150, originalTrade: 150, symbol: 'EURUSD', type: 'buy', isEmotional: false, emotionReason: null },
    ],
    currentEquity: 250,
    maxDrawdown: 0,
    maxDrawdownPercent: 0,
    tradeCount: 2,
  },
  metrics: {
    emotionCost: 0,
    emotionCostPercent: 0,
    emotionTradesCount: 0,
    drawdownSaved: 0,
    drawdownSavedPercent: 0,
    realWinRate: 100,
    disciplinedWinRate: 100,
    winRateImprovement: 0,
    propPassBoost: 0,
    totalTrades: 2,
  },
};

const EMPTY_DATA = {
  hasData: false,
  message: 'No closed trades yet.',
};

describe('WhatIfDisciplinedSimulator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ──────────────────────────────────────────────────────────────────
  // LOADING STATE
  // ──────────────────────────────────────────────────────────────────
  describe('loading state', () => {
    it('should show a spinner and loading text while fetching', async () => {
      // Never resolve — stays in loading
      mockGetWhatIfDiscipline.mockReturnValue(new Promise(() => {}));

      render(<WhatIfDisciplinedSimulator />);

      expect(screen.getByText('loadingSimulator')).toBeInTheDocument();
      // Spinner should be present (the border-t-emerald rounded-full div)
      const spinner = document.querySelector('.animate-spin');
      expect(spinner).toBeInTheDocument();
    });

    it('should transition from loading to data state once the API resolves', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('disciplineSimulator')).toBeInTheDocument();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // ERROR STATE
  // ──────────────────────────────────────────────────────────────────
  describe('error state', () => {
    it('should show error UI when the API call fails', async () => {
      mockGetWhatIfDiscipline.mockRejectedValue(new Error('Network error'));

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('failedToLoad')).toBeInTheDocument();
      });
    });

    it('should show ⚠️ emoji in the error state', async () => {
      mockGetWhatIfDiscipline.mockRejectedValue(new Error('Boom'));

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText((c) => c.includes('⚠'))).toBeInTheDocument();
      });
    });

    it('should show the discipline simulator title even in error state', async () => {
      mockGetWhatIfDiscipline.mockRejectedValue(new Error('Boom'));

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('disciplineSimulator')).toBeInTheDocument();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // EMPTY / NO-DATA STATE
  // ──────────────────────────────────────────────────────────────────
  describe('empty state', () => {
    it('should show fallback UI when hasData is false', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('noSimulatorData')).toBeInTheDocument();
      });
    });

    it('should show 🧪 emoji in the empty state', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText((c) => c.includes('🧪'))).toBeInTheDocument();
      });
    });

    it('should show the discipline simulator title in empty state', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('disciplineSimulator')).toBeInTheDocument();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // DATA STATE — BANNER
  // ──────────────────────────────────────────────────────────────────
  describe('data state — banner', () => {
    it('should show the emotion cost banner with ⚠️ when emotions cost money', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // ⚠️ emoji may render with/without variation selector across environments
        const warning = screen.getByText((c) => c.includes('⚠') || c.includes('\u26A0'));
        expect(warning).toBeInTheDocument();
      });
    });

    it('should show the emotion cost banner with ✅ when no emotional impact', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        const check = screen.getByText((c) => c.includes('✅'));
        expect(check).toBeInTheDocument();
      });
    });

    it('should display the emotion cost label in the banner', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText(/emotionCostLabel/)).toBeInTheDocument();
      });
    });

    it('should display emotion trades count badge when there are emotion trades', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // The badge is a span with combined text "1 emotionTradesLabel".
        // Use a regex that matches a digit followed by the label text.
        expect(screen.getByText(/\d+ emotionTradesLabel/)).toBeInTheDocument();
      });
    });

    it('should NOT display the emotion trades badge when count is 0', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // The badge should not be present
        const badge = document.querySelector('.bg-red-500\\/15');
        expect(badge).toBeNull();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // DATA STATE — CHART
  // ──────────────────────────────────────────────────────────────────
  describe('data state — chart', () => {
    it('should render the line chart when data is available', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByTestId('line-chart')).toBeInTheDocument();
      });
    });

    it('should pass the correct number of data points to the chart', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        const chart = screen.getByTestId('line-chart');
        expect(chart.getAttribute('data-points')).toBe('3');
      });
    });

    it('should render chart sub-elements (lines, axes, grid, legend)', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByTestId('responsive-container')).toBeInTheDocument();
        expect(screen.getByTestId('x-axis')).toBeInTheDocument();
        expect(screen.getByTestId('y-axis')).toBeInTheDocument();
        expect(screen.getByTestId('cartesian-grid')).toBeInTheDocument();
        expect(screen.getByTestId('legend')).toBeInTheDocument();
      });
    });

    it('should render both real and disciplined lines', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        const lines = screen.getAllByTestId('chart-line');
        expect(lines.length).toBe(2);
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // DATA STATE — METRIC CARDS
  // ──────────────────────────────────────────────────────────────────
  describe('data state — metric cards', () => {
    it('should render all four metric card labels', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('emotionCost')).toBeInTheDocument();
        expect(screen.getByText('emotionTrades')).toBeInTheDocument();
        expect(screen.getByText('drawdownReduction')).toBeInTheDocument();
        expect(screen.getByText('propPassBoost')).toBeInTheDocument();
      });
    });

    it('should display the emotion cost with a minus sign when emotions cost money', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);
      // emotionCost = -100 (negative → costIsNegative = true), costAbs = 100, shows -$100

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // -$100 appears in both banner and card.
        // Use a function matcher to avoid $ escaping issues across environments.
        const matches = screen.getAllByText((content) => content.includes('-') && content.includes('$100'));
        expect(matches.length).toBeGreaterThanOrEqual(2);
      });
    });

    it('should display "Clean trading!" when no emotion trades', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('cleanTrading')).toBeInTheDocument();
      });
    });

    it('should show percentage of emotion trades when present', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA); // 1 of 3 = 33%

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText((content) => content.includes('33%') && content.includes('ofTrades'))).toBeInTheDocument();
      });
    });

    it('should show drawdown reduction percentage', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA); // drawdownSavedPercent = 100

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('-100%')).toBeInTheDocument();
      });
    });

    it('should show "same as real" when no drawdown saved', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('sameDrawdown')).toBeInTheDocument();
      });
    });

    it('should show N/A for prop pass boost when 0', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS); // propPassBoost = 0

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getAllByText('N/A')[0]).toBeInTheDocument();
      });
    });

    it('should show prop pass boost percentage when positive', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA); // propPassBoost = 15.5

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('+15.5%')).toBeInTheDocument();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // DATA STATE — WIN RATE COMPARISON BAR
  // ──────────────────────────────────────────────────────────────────
  describe('data state — win rate comparison', () => {
    it('should show real and disciplined win rates', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // realWinRate = 66.7
        expect(screen.getAllByText('66.7%').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('100%')).toBeInTheDocument();
      });
    });

    it('should show the win rate improvement percentage when positive', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA); // winRateImprovement = 33.3

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('(+33.3%)')).toBeInTheDocument();
      });
    });

    it('should show the equity impact with a plus when disciplined is better', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);
      // disciplined.currentEquity = 250, real.currentEquity = 150 → diff = 100

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // +$100 appears only once (equity impact section) since banner shows -$100
        expect(screen.getByText('+$100')).toBeInTheDocument();
      });
    });

    it('should show the equity impact without plus when both are equal', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS);
      // both = 250 → diff = 0, disciplinedBetter = false

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // formatCurrency(0) = "$0" with no sign prefix since disciplinedBetter is false
        expect(screen.getByText('$0')).toBeInTheDocument();
      });
    });

    it('should render labels for all three comparison columns', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(MINIMAL_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('realWinRate')).toBeInTheDocument();
        expect(screen.getByText('disciplinedWinRate')).toBeInTheDocument();
        expect(screen.getByText('equityFinal')).toBeInTheDocument();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // ACCOUNT TYPE PROP
  // ──────────────────────────────────────────────────────────────────
  describe('accountType prop', () => {
    it('should call getWhatIfDiscipline without params when accountType is undefined', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(mockGetWhatIfDiscipline).toHaveBeenCalledWith({});
      });
    });

    it('should pass account_type param when accountType is provided', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      render(<WhatIfDisciplinedSimulator accountType="prop-firm" />);

      await waitFor(() => {
        expect(mockGetWhatIfDiscipline).toHaveBeenCalledWith({ account_type: 'prop-firm' });
      });
    });

    it('should not pass account_type when accountType is "all"', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      render(<WhatIfDisciplinedSimulator accountType="all" />);

      await waitFor(() => {
        expect(mockGetWhatIfDiscipline).toHaveBeenCalledWith({});
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // FORMATTING EDGE CASES
  // ──────────────────────────────────────────────────────────────────
  describe('formatting edge cases', () => {
    it('should format large values in k notation (>= 1000)', async () => {
      const largeData = {
        ...MINIMAL_DATA,
        metrics: {
          ...MINIMAL_DATA.metrics,
          emotionCost: 1840,
          emotionCostPercent: 18.4,
        },
        real: { ...MINIMAL_DATA.real, currentEquity: 10000 },
        disciplined: { ...MINIMAL_DATA.disciplined, currentEquity: 11840 },
      };
      mockGetWhatIfDiscipline.mockResolvedValue(largeData);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        // 1840 → $1.8k in formatCurrency — appears in both banner and card
        const matches = screen.getAllByText((c) => c.includes('1.8k'));
        expect(matches.length).toBeGreaterThanOrEqual(2);
      });
    });

    it('should show "noImpact" when emotionCostPercent is 0', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(DATA_NO_EMOTIONS);

      render(<WhatIfDisciplinedSimulator />);

      await waitFor(() => {
        expect(screen.getByText('noImpact')).toBeInTheDocument();
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // RE-RENDER ON ACCOUNT TYPE CHANGE
  // ──────────────────────────────────────────────────────────────────
  describe('re-fetching', () => {
    it('should re-fetch when accountType prop changes', async () => {
      mockGetWhatIfDiscipline.mockResolvedValue(EMPTY_DATA);

      const { rerender } = render(<WhatIfDisciplinedSimulator accountType="live" />);

      await waitFor(() => {
        expect(mockGetWhatIfDiscipline).toHaveBeenCalledWith({ account_type: 'live' });
      });

      mockGetWhatIfDiscipline.mockClear();

      rerender(<WhatIfDisciplinedSimulator accountType="demo" />);

      await waitFor(() => {
        expect(mockGetWhatIfDiscipline).toHaveBeenCalledWith({ account_type: 'demo' });
      });
    });
  });
});
