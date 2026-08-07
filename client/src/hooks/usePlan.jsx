import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import { getSetting, saveSetting } from '../api';

const STORAGE_KEY = 'trade-tracker-plan';
const VALID_PLANS = ['free', 'pro', 'elite'];

const PlanContext = createContext(null);

/**
 * Plan management for the monetization UI — shared via context so an upgrade
 * in one place (e.g. the UpgradeModal) instantly unlocks Pro gates everywhere
 * else (Journal voice, Playbook reports, PropRules).
 *
 * Plans: 'free' | 'pro' | 'elite'
 *
 * This is a local, simulated plan store: upgrading sets the plan locally and
 * persists it through the settings API so it survives restarts. In production
 * this should be replaced by a real billing provider (see TODO.md).
 */
export function PlanProvider({ children }) {
  const [plan, setPlanState] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) || 'free'; } catch { return 'free'; }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSetting('plan')
      .then(value => {
        if (value && VALID_PLANS.includes(value)) {
          setPlanState(value);
          try { localStorage.setItem(STORAGE_KEY, value); } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const setPlan = useCallback((next) => {
    if (!VALID_PLANS.includes(next)) return;
    setPlanState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    saveSetting('plan', next).catch(() => {});
  }, []);

  const upgrade = useCallback((to = 'pro') => setPlan(to), [setPlan]);
  const downgrade = useCallback(() => setPlan('free'), [setPlan]);

  const value = useMemo(() => ({
    plan,
    loading,
    isPro: plan === 'pro' || plan === 'elite',
    isElite: plan === 'elite',
    setPlan,
    upgrade,
    downgrade,
  }), [plan, loading, setPlan, upgrade, downgrade]);

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

const FALLBACK_PLAN = {
  plan: 'free', loading: true, isPro: false, isElite: false,
  setPlan: () => {}, upgrade: () => {}, downgrade: () => {},
};

export function usePlan() {
  // Safe fallback when rendered outside PlanProvider (e.g. in isolated tests)
  return useContext(PlanContext) ?? FALLBACK_PLAN;
}
