import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react';
import UnlockGuardrailModal from './UnlockGuardrailModal';

// ── Hoisted mocks ──────────────────────────────────────────────────
const { mockApi, mockAIContext } = vi.hoisted(() => ({
  mockApi: {
    addJournalEntry: vi.fn(),
  },
  mockAIContext: {
    unlock: vi.fn(),
  },
}));

vi.mock('../api', () => mockApi);
vi.mock('../context/AIContext', () => ({
  useAIContext: () => mockAIContext,
}));

// A real LanguageContext would need the provider wrapper — for component
// tests a simple stub t() that returns the key itself is enough.
vi.mock('../context/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key) => key,
    language: 'sk',
  }),
}));

// ── Helpers ────────────────────────────────────────────────────────
const DEFAULT_PROPS = {
  onClose: vi.fn(),
  onUnlocked: vi.fn(),
};

/** Returns the Slovak override phrase used by the real component. */
function getPhrase() {
  return 'Chápem, že obchádzam AI Guardrail a beriem plnú zodpovednosť za svoje riziko.';
}

describe('UnlockGuardrailModal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockApi.addJournalEntry.mockResolvedValue({ id: 1 });
    mockAIContext.unlock.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ──────────────────────────────────────────────────────────────────
  // TIMER COUNTDOWN
  // ──────────────────────────────────────────────────────────────────
  describe('timer countdown', () => {
    it('should start at 10 seconds', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      expect(screen.getByText('10')).toBeInTheDocument();
    });

    it('should count down by 1 every second', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      act(() => { vi.advanceTimersByTime(1000); });
      expect(screen.getByText('9')).toBeInTheDocument();

      act(() => { vi.advanceTimersByTime(2000); });
      expect(screen.getByText('7')).toBeInTheDocument();
    });

    it('should reach 0 after 10 seconds', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      act(() => { vi.advanceTimersByTime(10000); });
      expect(screen.getByText('0')).toBeInTheDocument();
      // The "cooldown complete" message should appear
      expect(screen.getByText(/cooldownComplete/)).toBeInTheDocument();
    });

    it('should never go below 0', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      act(() => { vi.advanceTimersByTime(15000); });
      expect(screen.getByText('0')).toBeInTheDocument();
    });

    it('should show the timer-ready status indicator when timer reaches 0', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      act(() => { vi.advanceTimersByTime(10000); });
      expect(screen.getByText(/timerReady/)).toBeInTheDocument();
    });

    it('should render the SVG progress ring', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      const circles = document.querySelectorAll('circle');
      expect(circles.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // PHRASE MATCHING
  // ──────────────────────────────────────────────────────────────────
  describe('phrase matching', () => {
    function getInput() {
      return screen.getByPlaceholderText('typePhraseHere');
    }

    it('should show a mismatch message when the typed text does not match', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      fireEvent.change(getInput(), { target: { value: 'wrong phrase' } });
      expect(screen.getByText(/phraseMismatch/)).toBeInTheDocument();
    });

    it('should show a match message when the exact phrase is typed', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      fireEvent.change(getInput(), { target: { value: getPhrase() } });
      expect(screen.getByText(/phraseMatch/)).toBeInTheDocument();
    });

    it('should correctly detect mismatch when only whitespace differs (trim check)', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      // Type phrase with leading/trailing spaces — trim should make it match
      fireEvent.change(getInput(), { target: { value: `  ${getPhrase()}  ` } });
      expect(screen.getByText(/phraseMatch/)).toBeInTheDocument();
    });

    it('should show the phrase-verified status indicator when phrase matches', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      fireEvent.change(getInput(), { target: { value: getPhrase() } });
      expect(screen.getByText(/phraseVerified/)).toBeInTheDocument();
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // CONFIRM BUTTON ENABLE/DISABLE LOGIC
  // ──────────────────────────────────────────────────────────────────
  describe('confirm button', () => {
    function getConfirmButton() {
      return screen.getByRole('button', { name: /confirm|locked/i });
    }

    it('should be disabled initially (timer > 0, phrase not matching)', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      expect(getConfirmButton()).toBeDisabled();
    });

    it('should be disabled when the timer has elapsed but the phrase does not match', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      act(() => { vi.advanceTimersByTime(10000); });
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: 'gibberish' },
      });
      expect(getConfirmButton()).toBeDisabled();
    });

    it('should be disabled when the phrase matches but the timer has not expired', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: getPhrase() },
      });
      // Timer is still counting — only a few seconds elapsed
      act(() => { vi.advanceTimersByTime(3000); });

      expect(getConfirmButton()).toBeDisabled();
    });

    it('should be enabled only when BOTH timer = 0 AND phrase matches', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      // Type the correct phrase first
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: getPhrase() },
      });
      // Timer still running — button should be disabled
      expect(getConfirmButton()).toBeDisabled();

      // Advance timer to completion
      act(() => { vi.advanceTimersByTime(10000); });
      expect(getConfirmButton()).toBeEnabled();
    });

    it('should call unlock when clicked with all gates passed', async () => {
      const onClose = vi.fn();
      const onUnlocked = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={onUnlocked} />);

      // Satisfy both gates
      act(() => { vi.advanceTimersByTime(10000); });
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: getPhrase() },
      });

      await act(async () => {
        fireEvent.click(getConfirmButton());
      });

      // unlock() is called immediately
      expect(mockAIContext.unlock).toHaveBeenCalled();
    });

    it('should not call unlock when clicked while disabled', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      // Button is disabled — clicking should have no effect
      const btn = getConfirmButton();
      expect(btn).toBeDisabled();

      fireEvent.click(btn);
      expect(mockAIContext.unlock).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // ESC KEY DISMISSAL
  // ──────────────────────────────────────────────────────────────────
  describe('ESC dismissal', () => {
    it('should call onClose when ESC is pressed', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} />);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('should NOT call unlock when dismissed via ESC', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={vi.fn()} />);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      expect(mockAIContext.unlock).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });

    it('should remove the keydown listener on unmount', () => {
      const onClose = vi.fn();
      const { unmount } = render(<UnlockGuardrailModal onClose={onClose} />);

      unmount();

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      expect(onClose).not.toHaveBeenCalled();
    });

    it('should NOT call onClose for non-Escape keys', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} />);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      });

      expect(onClose).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // BACKDROP CLICK DISMISSAL
  // ──────────────────────────────────────────────────────────────────
  describe('backdrop dismissal', () => {
    it('should call onClose when the backdrop (outer div) is clicked', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} />);

      // The outer div is the backdrop — it has role="dialog"
      // (portal renders into document.body, not the test container)
      const backdrop = document.querySelector('[role="dialog"]');
      expect(backdrop).toBeInTheDocument();

      fireEvent.click(backdrop);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('should NOT close when clicking INSIDE the modal card', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} />);

      // Click the timer display (clearly inside the card)
      const timerText = screen.getByText('10');
      fireEvent.click(timerText);

      expect(onClose).not.toHaveBeenCalled();
    });

    it('should NOT unlock when dismissed via backdrop click', () => {
      const onClose = vi.fn();
      render(
        <UnlockGuardrailModal onClose={onClose} onUnlocked={vi.fn()} />
      );

      // Portal renders into document.body
      const backdrop = document.querySelector('[role="dialog"]');
      fireEvent.click(backdrop);

      expect(onClose).toHaveBeenCalled();
      expect(mockAIContext.unlock).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // OVERRIDE FLOW (HAPPY PATH)
  // ──────────────────────────────────────────────────────────────────
  describe('override flow', () => {
    it('should log an AI_OVERRIDE journal entry on successful override', async () => {
      const onClose = vi.fn();
      const onUnlocked = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={onUnlocked} />);

      // Complete timer + type phrase
      act(() => { vi.advanceTimersByTime(10000); });
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: getPhrase() },
      });

      // Click confirm — wrap in act to flush async React state updates
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
      });

      // The unlock() should have been called
      expect(mockAIContext.unlock).toHaveBeenCalled();

      // Journal entry is logged synchronously (best-effort, fire-and-forget)
      expect(mockApi.addJournalEntry).toHaveBeenCalled();

      const journalCall = mockApi.addJournalEntry.mock.calls[0][0];
      expect(journalCall.rawText).toContain('AI_OVERRIDE');
      expect(journalCall.lockTrading).toBe(false);
      expect(journalCall.riskMultiplier).toBe(1.0);
    });

    it('should NOT call onUnlocked or onClose immediately — it waits 1.5s for notification', async () => {
      const onClose = vi.fn();
      const onUnlocked = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={onUnlocked} />);

      act(() => { vi.advanceTimersByTime(10000); });
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: getPhrase() },
      });

      // Wrap click in act to flush async state updates (unlock + setNotification)
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
      });

      // Right after click, onUnlocked/onClose should NOT have been called yet
      expect(onUnlocked).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();

      // Notification toast should be visible
      expect(screen.getByText(/guardrailOverridden/)).toBeInTheDocument();

      // Advance past the 1.5s notification delay
      act(() => { vi.advanceTimersByTime(1600); });

      expect(onUnlocked).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // RENDER & ACCESSIBILITY
  // ──────────────────────────────────────────────────────────────────
  describe('render & accessibility', () => {
    it('should render the modal with correct dialog role and ARIA attributes', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveAttribute('aria-label', 'overrideGuardrail');
    });

    it('should render all key UI elements', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      // Header
      expect(screen.getByText('overrideGuardrail')).toBeInTheDocument();
      expect(screen.getByText(/unlockAuditNote/)).toBeInTheDocument();

      // Warning banner
      expect(screen.getByText('unlockRiskWarning')).toBeInTheDocument();

      // Timer label
      expect(screen.getByText('cooldownTimer')).toBeInTheDocument();
    });

    it('should render the copy-phrase button and verification input', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      expect(screen.getByTitle('copyPhrase')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('typePhraseHere')).toBeInTheDocument();
    });

    it('should render the close (✕) button in the header', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} />);

      const closeBtn = screen.getByLabelText('cancel');
      expect(closeBtn).toBeInTheDocument();
      expect(closeBtn.textContent).toContain('✕');
    });

    it('should lock body scroll while the modal is open', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      expect(document.body.style.overflow).toBe('hidden');
    });

    it('should restore body scroll on unmount', () => {
      document.body.style.overflow = 'auto';
      const { unmount } = render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);
      unmount();
      expect(document.body.style.overflow).toBe('auto');
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // CLOSE (✕) BUTTON DISMISSAL
  // ──────────────────────────────────────────────────────────────────
  describe('close button dismissal', () => {
    it('should call onClose when the header ✕ button is clicked', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={vi.fn()} />);

      fireEvent.click(screen.getByLabelText('cancel'));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('should NOT unlock when dismissed via close button', () => {
      const onClose = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={vi.fn()} />);

      fireEvent.click(screen.getByLabelText('cancel'));
      expect(mockAIContext.unlock).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // COPY PHRASE BUTTON
  // ──────────────────────────────────────────────────────────────────
  describe('copy phrase button', () => {
    it('should fill the input with the exact override phrase when clicked', () => {
      render(<UnlockGuardrailModal {...DEFAULT_PROPS} />);

      const input = screen.getByPlaceholderText('typePhraseHere');
      expect(input.value).toBe('');

      fireEvent.click(screen.getByTitle('copyPhrase'));

      expect(input.value).toBe(getPhrase());
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // UNLOCK FAILURE HANDLING
  // ──────────────────────────────────────────────────────────────────
  describe('unlock failure', () => {
    it('should show an error notification when unlock() rejects', async () => {
      mockAIContext.unlock.mockRejectedValue(new Error('API down'));
      const onClose = vi.fn();
      const onUnlocked = vi.fn();
      render(<UnlockGuardrailModal onClose={onClose} onUnlocked={onUnlocked} />);

      act(() => { vi.advanceTimersByTime(10000); });
      fireEvent.change(screen.getByPlaceholderText('typePhraseHere'), {
        target: { value: getPhrase() },
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
      });

      // Error notification should be visible
      expect(screen.getByText(/Failed to unlock/)).toBeInTheDocument();

      // Should NOT call onUnlocked or onClose
      expect(onUnlocked).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();

      // Should NOT log an audit entry
      expect(mockApi.addJournalEntry).not.toHaveBeenCalled();
    });
  });
});
