import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { AIProvider, useAIContext } from './AIContext';

// Controlled mocks (vi.hoisted so the vi.mock factories can reference them).
// The WebSocket stream and the HTTP API are external dependencies — mocking
// them keeps the tests deterministic and offline.
const { mockWs, mockApi } = vi.hoisted(() => ({
  mockWs: { aiStatus: null, connected: false },
  mockApi: {
    getAIStatus: vi.fn(),
    getPropCoach: vi.fn(),
    analyzeJournal: vi.fn(),
    lockTrading: vi.fn(),
    unlockTrading: vi.fn(),
  },
}));

vi.mock('../hooks/useAIWebSocket', () => ({
  default: () => ({ aiStatus: mockWs.aiStatus, connected: mockWs.connected }),
}));

vi.mock('../api', () => mockApi);

const wrapper = ({ children }) => <AIProvider>{children}</AIProvider>;

describe('AIContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWs.aiStatus = null;
    mockWs.connected = false;
    mockApi.getAIStatus.mockResolvedValue(null);
    mockApi.getPropCoach.mockResolvedValue(null);
    mockApi.analyzeJournal.mockResolvedValue(null);
    mockApi.lockTrading.mockResolvedValue({ locked: true });
    mockApi.unlockTrading.mockResolvedValue({ locked: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should expose safe defaults before any AI state loads', async () => {
    const { result } = renderHook(() => useAIContext(), { wrapper });
    await act(async () => {});

    expect(result.current.riskMultiplier).toBe(1.0);
    // null (not 0.01) — no data yet, the UI must render '--' instead of a scary placeholder
    expect(result.current.maxSafeLots).toBeNull();
    expect(result.current.isTradingLocked).toBe(false);
    // null (not 50) — no data yet, the UI must render '--' instead of 20%/50% survival odds
    expect(result.current.survivalOdds).toBeNull();
    expect(result.current.hasPropData).toBe(false);
    expect(result.current.aiAdvice).toBe('');
    expect(result.current.currentEmotion).toBe('neutral');
    expect(result.current.analyzing).toBe(false);
  });

  it('should mirror the AI status payload fetched from the API', async () => {
    mockApi.getAIStatus.mockResolvedValue({
      mindset: { emoji: '🟣', label: 'Greedy', color: 'purple' },
      mindsetKey: 'greedy',
      riskScore: 75,
      consecutiveLosses: 2,
      guardrail: { locked: true, lockedUntil: '2026-08-03T12:00:00.000Z', riskMultiplier: 0.6 },
      currentEmotion: 'greedy',
      aiAdvice: 'Greed signals detected — reduce size.',
      survivalOdds: 42,
      maxSafeLots: 1.25,
      emotionConnection: { active: true, lastEmotion: 'greedy' },
    });

    const { result } = renderHook(() => useAIContext(), { wrapper });
    await waitFor(() => expect(result.current.riskMultiplier).toBe(0.6));

    expect(result.current.isTradingLocked).toBe(true);
    expect(result.current.currentEmotion).toBe('greedy');
    expect(result.current.aiAdvice).toContain('Greed');
    expect(result.current.survivalOdds).toBe(42);
    expect(result.current.maxSafeLots).toBe(1.25);
    expect(result.current.consecutiveLosses).toBe(2);
    expect(result.current.riskScore).toBe(75);
    expect(result.current.emotionConnection.active).toBe(true);
  });

  it('should apply a Cloudflare Worker verdict to central state immediately', async () => {
    // Keep the background status refresh pending so the assertions isolate the
    // verdict that applyAnalysis applied synchronously (before any refetch lands).
    let resolveStatus;
    mockApi.getAIStatus.mockReturnValue(new Promise((r) => { resolveStatus = r; }));

    const verdict = {
      emotionKey: 'revenge',
      riskMultiplier: 0.0, // zero-size enforcement must survive, not be treated as falsy
      aiAdvice: 'Revenge detected — step away from the charts.',
      lockTrading: true,
      survivalOdds: 12,
      lockedUntil: '2026-08-03T12:30:00.000Z',
    };
    mockApi.analyzeJournal.mockResolvedValue(verdict);

    const { result } = renderHook(() => useAIContext(), { wrapper });
    await act(async () => {
      await result.current.analyzeJournal('I lost it all and need to make it back');
    });

    expect(mockApi.analyzeJournal).toHaveBeenCalledWith({ text: 'I lost it all and need to make it back' });
    // 1) Verdict applied immediately — refresh is still pending
    expect(result.current.riskMultiplier).toBe(0.0);
    expect(result.current.isTradingLocked).toBe(true);
    expect(result.current.currentEmotion).toBe('revenge');
    expect(result.current.survivalOdds).toBe(12);
    expect(result.current.aiAdvice).toContain('Revenge');
    // refresh() re-fetches the status payload right after applying the verdict
    expect(mockApi.getAIStatus.mock.calls.length).toBeGreaterThanOrEqual(2);

    // 2) The post-analysis refresh resolves with the server-persisted state
    await act(async () => {
      resolveStatus({
        guardrail: { locked: true, riskMultiplier: 0.0 },
        currentEmotion: 'revenge',
        aiAdvice: 'Revenge detected — step away from the charts.',
        survivalOdds: 12,
      });
    });
    expect(result.current.riskMultiplier).toBe(0.0);
    expect(result.current.isTradingLocked).toBe(true);
    expect(result.current.currentEmotion).toBe('revenge');
  });

  it('should gracefully fall back to safe defaults when the worker analysis fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockApi.analyzeJournal.mockRejectedValue(new Error('Worker down'));

    const { result } = renderHook(() => useAIContext(), { wrapper });
    const returned = await act(async () => result.current.analyzeJournal('I am frustrated'));

    expect(returned).toBeNull();
    expect(result.current.riskMultiplier).toBe(1.0);
    expect(result.current.isTradingLocked).toBe(false);
    expect(result.current.aiAdvice).toBe('');
    expect(result.current.currentEmotion).toBe('neutral');
    expect(result.current.analyzing).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
  });

  it('should preserve previously loaded AI state when a later analysis fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // A guardrail verdict is already live in the central state…
    mockApi.getAIStatus.mockResolvedValue({
      guardrail: { locked: true, lockedUntil: '2026-08-03T12:00:00.000Z', riskMultiplier: 0.6 },
      currentEmotion: 'greedy',
      aiAdvice: 'Greed signals detected — reduce size.',
      survivalOdds: 42,
    });
    // …then the next worker call fails — the UI must NOT reset to defaults.
    mockApi.analyzeJournal.mockRejectedValue(new Error('Worker down'));

    const { result } = renderHook(() => useAIContext(), { wrapper });
    await waitFor(() => expect(result.current.riskMultiplier).toBe(0.6));

    const returned = await act(async () => result.current.analyzeJournal('I am frustrated'));

    expect(returned).toBeNull();
    expect(result.current.riskMultiplier).toBe(0.6);
    expect(result.current.isTradingLocked).toBe(true);
    expect(result.current.currentEmotion).toBe('greedy');
    expect(result.current.survivalOdds).toBe(42);
    expect(result.current.analyzing).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
  });

  it('should expose analyzing=true while a journal request is in flight', async () => {
    let resolveAnalysis;
    mockApi.analyzeJournal.mockReturnValue(new Promise((r) => { resolveAnalysis = r; }));
    // Keep the background status refresh pending so it cannot clobber the verdict
    mockApi.getAIStatus.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useAIContext(), { wrapper });

    let pending;
    act(() => {
      pending = result.current.analyzeJournal('I am frustrated');
    });
    expect(result.current.analyzing).toBe(true);

    await act(async () => {
      resolveAnalysis({ emotionKey: 'frustrated', riskMultiplier: 0.5, aiAdvice: 'Reduce size.', lockTrading: false, survivalOdds: 45 });
      await pending;
    });
    expect(result.current.analyzing).toBe(false);
    expect(result.current.riskMultiplier).toBe(0.5);
  });

  it('should lock and unlock trading through the API and refresh state', async () => {
    const { result } = renderHook(() => useAIContext(), { wrapper });

    await act(async () => {
      await result.current.lock(30);
    });
    expect(mockApi.lockTrading).toHaveBeenCalledWith(30);

    await act(async () => {
      await result.current.unlock();
    });
    expect(mockApi.unlockTrading).toHaveBeenCalled();

    // mount refresh + lock refresh + unlock refresh
    expect(mockApi.getAIStatus.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('should react to live WebSocket status updates', async () => {
    const { result, rerender } = renderHook(() => useAIContext(), { wrapper });
    await act(async () => {});
    expect(result.current.connected).toBe(false);

    // Simulate the stream connecting and a real-time broadcast arriving
    mockWs.connected = true;
    mockWs.aiStatus = {
      guardrail: { locked: true, lockedUntil: '2026-08-03T13:00:00.000Z', riskMultiplier: 0.5 },
      currentEmotion: 'anxious',
      aiAdvice: 'Anxiety detected — take a break.',
      survivalOdds: 35,
      maxSafeLots: 0.4,
    };

    await act(async () => {
      rerender();
    });

    expect(result.current.connected).toBe(true);
    expect(result.current.isTradingLocked).toBe(true);
    expect(result.current.riskMultiplier).toBe(0.5);
    expect(result.current.currentEmotion).toBe('anxious');
    expect(result.current.aiAdvice).toContain('Anxiety');
    expect(result.current.survivalOdds).toBe(35);
    expect(result.current.maxSafeLots).toBe(0.4);
  });
});
