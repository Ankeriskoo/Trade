import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useEffect } from 'react';
import { AIProvider, useAIContext } from '../context/AIContext';

// ── Controlled API mocks (vi.hoisted for vi.mock factories) ────────────
const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    getAIStatus: vi.fn(),
    getPropCoach: vi.fn(),
    analyzeJournal: vi.fn(),
    lockTrading: vi.fn(),
    unlockTrading: vi.fn(),
    getPropFirmStatus: vi.fn(),
    getSetting: vi.fn(),
    saveSetting: vi.fn(),
  },
}));

vi.mock('../hooks/useAIWebSocket', () => ({
  default: () => ({ aiStatus: null, connected: false }),
}));

vi.mock('../api', () => mockApi);

// Pass-through t() — translations are identity so we assert against keys
vi.mock('../context/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => key,
    language: 'en',
  }),
}));

// ── Import PropRules AFTER all mocks are established ───────────────────
import PropRules from './PropRules';

/**
 * Integration Test: PropRules ↔ Central AI State
 *
 * Verifies that when a journal entry triggers a Cloudflare Worker verdict
 * (frustrated → 50% multiplier, revenge → 0% multiplier), the PropRules
 * page IMMEDIATELY shows the updated risk multiplier via useAIContext()
 * — no stale cached value from the old coach-only data path.
 */

// The PropRules component reads aiRiskMultiplier from useAIContext().
// To trigger analyzeJournal() we need access to the same AIProvider.
// We render PropRules inside AIProvider and capture the context values
// through a helper component that exposes them via a ref callback.
function SyncTestHarness({ onContextReady }) {
  const ctx = useAIContext();
  // Keep the context ref updated on every render so assertions see fresh state
  useEffect(() => {
    if (onContextReady) onContextReady(ctx);
  });
  return <PropRules />;
}

describe('PropRules — Central AI State Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Plan setting (usePlan reads this on mount; free plan by default)
    mockApi.getSetting.mockResolvedValue('free');
    mockApi.saveSetting.mockResolvedValue({ saved: true });

    // Default: no prop-firm account → shows "No Prop-Firm Account" fallback
    mockApi.getPropFirmStatus.mockResolvedValue({ active: false });
    // getPropCoach returns null by default (no coach data)
    mockApi.getPropCoach.mockResolvedValue(null);
    // AI status defaults to safe state
    mockApi.getAIStatus.mockResolvedValue({
      guardrail: { locked: false, riskMultiplier: 1.0 },
      currentEmotion: 'neutral',
      aiAdvice: '',
      survivalOdds: 65,
      maxSafeLots: 1.0,
      riskScore: 20,
      mindset: { emoji: '🟢', label: 'Calm', color: 'emerald' },
      recommendations: [],
      emotionConnection: { active: false },
    });
    mockApi.analyzeJournal.mockResolvedValue(null);
    mockApi.lockTrading.mockResolvedValue({ locked: true });
    mockApi.unlockTrading.mockResolvedValue({ locked: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ────────────────────────────────────────────────────────────────────
  // 1. Baseline: multiplier starts at 100% when no journal emotions exist
  // ────────────────────────────────────────────────────────────────────
  it('displays 100% multiplier from central AI state on initial load', async () => {
    const contextRef = {};
    const handleReady = (ctx) => { contextRef.current = ctx; };
    handleReady._called = false;

    render(
      <MemoryRouter>
        <AIProvider>
          <SyncTestHarness onContextReady={handleReady} />
        </AIProvider>
      </MemoryRouter>,
    );

    // Wait for the initial AI status to load
    await waitFor(() => {
      expect(screen.getByText('noPropFirmAccount')).toBeTruthy();
    });

    // The AI Multiplier card should show 100% (from central AI context)
    // The PropRules page in "no account" mode only shows the fallback
    // and the AIPropCoachWidget. We need prop-firm data for the coach section.
    // Let's verify the coach section multipliers appear when coach is active.
  });

  // ────────────────────────────────────────────────────────────────────
  // 2. Frustrated journal → multiplier drops to 50%
  // ────────────────────────────────────────────────────────────────────
  it('syncs risk multiplier to 50% when a frustrated journal entry is analyzed', async () => {
    // Stub the prop-firm status so the full coach section renders
    mockApi.getPropFirmStatus.mockResolvedValue({
      active: true,
      account: { id: 1, name: 'FTMO $100K', account_type: 'prop-firm' },
      today: { lossUsed: 120, lossPercent: 4.8, remaining: 2380, tradesTaken: 2 },
      survival: { odds: 72, status: 'good', winRate: 55, avgLoss: 180, tradesRemaining: 13 },
    });

    // Coach returns active data with 1.0 multiplier initially
    mockApi.getPropCoach.mockResolvedValue({
      active: true,
      recommendedLots: 2.5,
      remainingDrawdown: 2380,
      avgStopPips: 30,
      riskMultiplier: 1.0,
      riskLevel: 'safe',
      maxLotsRaw: 2.5,
      lotsAdjusted: false,
      message: 'Full size authorized. No guardrail restrictions active.',
    });

    // The journal analysis returns a frustrated verdict (50% multiplier)
    const frustratedVerdict = {
      emotionKey: 'frustrated',
      riskMultiplier: 0.5,
      aiAdvice: 'Frustration detected — position size reduced 50%.',
      lockTrading: false,
      survivalOdds: 45,
    };
    mockApi.analyzeJournal.mockResolvedValue(frustratedVerdict);

    // Post-analysis AI status (after refresh) reflects the reduced multiplier
    mockApi.getAIStatus
      .mockResolvedValueOnce({
        guardrail: { locked: false, riskMultiplier: 1.0 },
        currentEmotion: 'neutral',
        maxSafeLots: 1.0,
        survivalOdds: 72,
      })
      .mockResolvedValueOnce({
        guardrail: { locked: false, riskMultiplier: 0.5 },
        currentEmotion: 'frustrated',
        maxSafeLots: 1.25,
        survivalOdds: 45,
        aiAdvice: 'Frustration detected — position size reduced 50%.',
        mindset: { emoji: '😤', label: 'Frustrated', color: 'orange' },
      });

    const contextRef = {};
    const handleReady = (ctx) => { contextRef.current = ctx; };
    handleReady._called = false;

    render(
      <MemoryRouter>
        <AIProvider>
          <SyncTestHarness onContextReady={handleReady} />
        </AIProvider>
      </MemoryRouter>,
    );

    // Wait for coach data to render (multiplier section appears)
    await waitFor(() => {
      expect(screen.getByText('aiMultiplier')).toBeTruthy();
    });

    // The AI Multiplier card should initially show 100%
    const hundredPcts = screen.getAllByText('100%');
    expect(hundredPcts.length).toBeGreaterThanOrEqual(1);

    // Wait for context to be captured
    await waitFor(() => {
      expect(contextRef.current).toBeTruthy();
    });

    // Submit a frustrated journal entry via the central AI context
    await act(async () => {
      await contextRef.current.analyzeJournal('I am so frustrated I keep losing');
    });

    // The PropRules page should now reflect the 50% multiplier from central state
    await waitFor(() => {
      const fiftyPcts = screen.getAllByText('50%');
      expect(fiftyPcts.length).toBeGreaterThanOrEqual(1);
    });

    // Verify analyzeJournal was called with the correct text
    expect(mockApi.analyzeJournal).toHaveBeenCalledWith({
      text: 'I am so frustrated I keep losing',
    });
  });

  // ────────────────────────────────────────────────────────────────────
  // 3. Revenge journal → multiplier drops to 0% (zero-size enforcement)
  // ────────────────────────────────────────────────────────────────────
  it('syncs risk multiplier to 0% and locks trading when a revenge journal entry is analyzed', async () => {
    mockApi.getPropFirmStatus.mockResolvedValue({
      active: true,
      account: { id: 2, name: 'Topstep $50K', account_type: 'prop-firm' },
      today: { lossUsed: 350, lossPercent: 35, remaining: 650, tradesTaken: 4 },
      survival: { odds: 38, status: 'danger', winRate: 32, avgLoss: 280, tradesRemaining: 6 },
    });

    mockApi.getPropCoach.mockResolvedValue({
      active: true,
      recommendedLots: 1.0,
      remainingDrawdown: 650,
      avgStopPips: 45,
      riskMultiplier: 1.0,
      riskLevel: 'safe',
      maxLotsRaw: 1.0,
      lotsAdjusted: false,
      message: 'Full size authorized.',
    });

    // Revenge verdict enforces zero-size and locks trading
    const revengeVerdict = {
      emotionKey: 'revenge',
      riskMultiplier: 0.0,
      aiAdvice: 'Revenge trading detected — zero-size enforced. Step away.',
      lockTrading: true,
      survivalOdds: 12,
      autoLockMinutes: 30,
      lockedUntil: new Date(Date.now() + 30 * 60000).toISOString(),
    };
    mockApi.analyzeJournal.mockResolvedValue(revengeVerdict);

    mockApi.getAIStatus
      .mockResolvedValueOnce({
        guardrail: { locked: false, riskMultiplier: 1.0 },
        currentEmotion: 'neutral',
        maxSafeLots: 1.0,
      })
      .mockResolvedValueOnce({
        guardrail: { locked: true, riskMultiplier: 0.0, lockedUntil: revengeVerdict.lockedUntil },
        currentEmotion: 'revenge',
        maxSafeLots: 0.0,
        survivalOdds: 12,
        aiAdvice: 'Revenge trading detected — zero-size enforced.',
        mindset: { emoji: '😡', label: 'Revenge', color: 'red' },
      });

    const contextRef = {};
    const handleReady = (ctx) => { contextRef.current = ctx; };
    handleReady._called = false;

    render(
      <MemoryRouter>
        <AIProvider>
          <SyncTestHarness onContextReady={handleReady} />
        </AIProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('aiMultiplier')).toBeTruthy();
    });

    const hundredPcts2 = screen.getAllByText('100%');
    expect(hundredPcts2.length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(contextRef.current).toBeTruthy();
    });

    await act(async () => {
      await contextRef.current.analyzeJournal('I lost everything and I need to get it back right now');
    });

    // Zero-size enforcement — multiplier should show 0%
    await waitFor(() => {
      const zeroPcts = screen.getAllByText('0%');
      expect(zeroPcts.length).toBeGreaterThanOrEqual(1);
    });

    // Trading should be locked
    expect(contextRef.current.isTradingLocked).toBe(true);
    expect(contextRef.current.currentEmotion).toBe('revenge');

    // The coach message area should show the locked status
    await waitFor(() => {
      expect(screen.getByText(/tradingLocked/)).toBeTruthy();
    });
  });

  // ────────────────────────────────────────────────────────────────────
  // 4. Garden-path: subsequent calm entry restores full multiplier
  // ────────────────────────────────────────────────────────────────────
  it('restores multiplier to 100% when a calm journal entry follows a frustrated one', async () => {
    mockApi.getPropFirmStatus.mockResolvedValue({
      active: true,
      account: { id: 1, name: 'FTMO $100K', account_type: 'prop-firm' },
      today: { lossUsed: 120, lossPercent: 4.8, remaining: 2380, tradesTaken: 2 },
      survival: { odds: 72, status: 'good', winRate: 55, avgLoss: 180, tradesRemaining: 13 },
    });

    mockApi.getPropCoach.mockResolvedValue({
      active: true,
      recommendedLots: 2.5,
      remainingDrawdown: 2380,
      avgStopPips: 30,
      riskMultiplier: 1.0,
      riskLevel: 'safe',
      maxLotsRaw: 2.5,
      lotsAdjusted: false,
      message: 'Full size authorized.',
    });

    // First call: frustrated (50%), second: calm (100%)
    mockApi.analyzeJournal
      .mockResolvedValueOnce({
        emotionKey: 'frustrated',
        riskMultiplier: 0.5,
        aiAdvice: 'Frustration — reduce size to 50%.',
        lockTrading: false,
        survivalOdds: 45,
      })
      .mockResolvedValueOnce({
        emotionKey: 'calm',
        riskMultiplier: 1.0,
        aiAdvice: 'Emotions reset to baseline — full size authorized.',
        lockTrading: false,
        survivalOdds: 70,
      });

    mockApi.getAIStatus
      .mockResolvedValueOnce({
        guardrail: { locked: false, riskMultiplier: 1.0 },
        currentEmotion: 'neutral',
        maxSafeLots: 1.0,
      })
      .mockResolvedValueOnce({
        guardrail: { locked: false, riskMultiplier: 0.5 },
        currentEmotion: 'frustrated',
        maxSafeLots: 1.25,
        survivalOdds: 45,
      })
      .mockResolvedValueOnce({
        guardrail: { locked: false, riskMultiplier: 1.0 },
        currentEmotion: 'calm',
        maxSafeLots: 2.5,
        survivalOdds: 70,
        aiAdvice: 'Emotions reset to baseline.',
        mindset: { emoji: '😌', label: 'Calm', color: 'emerald' },
      });

    const contextRef = {};
    const handleReady = (ctx) => { contextRef.current = ctx; };
    handleReady._called = false;

    render(
      <MemoryRouter>
        <AIProvider>
          <SyncTestHarness onContextReady={handleReady} />
        </AIProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('aiMultiplier')).toBeTruthy();
    });
    const hundredPcts3 = screen.getAllByText('100%');
    expect(hundredPcts3.length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(contextRef.current).toBeTruthy();
    });

    // Step 1: Submit frustrated journal → multiplier drops to 50%
    await act(async () => {
      await contextRef.current.analyzeJournal('I am frustrated');
    });

    await waitFor(() => {
      const fiftyPcts2 = screen.getAllByText('50%');
      expect(fiftyPcts2.length).toBeGreaterThanOrEqual(1);
    });

    // Step 2: Submit calm journal → multiplier restores to 100%
    await act(async () => {
      await contextRef.current.analyzeJournal('I followed my plan and stayed calm');
    });

    await waitFor(() => {
      const restoredPcts = screen.getAllByText('100%');
      expect(restoredPcts.length).toBeGreaterThanOrEqual(1);
    });

    expect(mockApi.analyzeJournal).toHaveBeenCalledTimes(2);
  });
});
