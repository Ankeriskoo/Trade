import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { usePlan } from '../hooks/usePlan';
import { useToast } from '../context/ToastContext';

/**
 * Pricing / Upgrade page — Free, Pro ($9.99/mo or $79/yr) and Elite ($19.99/mo).
 * Plan selection is simulated locally until a real payment provider is
 * integrated (see TODO.md).
 */
export default function Pricing() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { plan, isPro, isElite, setPlan } = usePlan();
  const { toast } = useToast();
  const [billing, setBilling] = useState('yearly');
  const [busy, setBusy] = useState(null);

  const choosePlan = (target) => {
    setBusy(target);
    setTimeout(() => {
      setPlan(target);
      setBusy(null);
      toast(
        target === 'free'
          ? 'Downgraded to the Free plan.'
          : `${target === 'pro' ? 'Pro' : 'Elite'} plan activated — enjoy the full AI experience!`,
        'success'
      );
    }, 400);
  };

  const tiers = [
    {
      key: 'free',
      name: t('planFree'),
      sub: t('freePlanSub'),
      price: '$0',
      period: '',
      features: [
        t('featLocalJournal'),
        'Manual trade entry & basic stats',
        t('featGuardrail'),
      ],
      cta: plan === 'free' ? t('currentPlan') : t('upgrade'),
      highlighted: false,
    },
    {
      key: 'pro',
      name: t('planPro'),
      sub: t('proPlanSub'),
      price: billing === 'yearly' ? '$79' : '$9.99',
      period: billing === 'yearly' ? t('perYear') : t('perMonth'),
      features: [
        t('featLocalJournal'),
        t('featVoiceAI'),
        t('featGuardrail'),
        t('featProp'),
        t('featPlaybook'),
        t('featCloud'),
      ],
      cta: isPro ? t('currentPlan') : t('upgrade'),
      highlighted: true,
    },
    {
      key: 'elite',
      name: t('planElite'),
      sub: t('elitePlanSub'),
      price: '$19.99',
      period: t('perMonth'),
      features: [
        t('featLocalJournal'),
        t('featVoiceAI'),
        t('featGuardrail'),
        t('featProp'),
        t('featPlaybook'),
        t('featCloud'),
        t('featWeeklyReports'),
        t('featPriority'),
        t('featMultiAccount'),
      ],
      cta: isElite ? t('currentPlan') : t('upgrade'),
      highlighted: false,
    },
  ];

  const comparison = [
    { label: t('featLocalJournal'), free: true, pro: true, elite: true },
    { label: t('featGuardrail'), free: true, pro: true, elite: true },
    { label: t('featVoiceAI'), free: false, pro: true, elite: true },
    { label: t('featProp'), free: false, pro: true, elite: true },
    { label: t('featPlaybook'), free: false, pro: true, elite: true },
    { label: t('featCloud'), free: false, pro: true, elite: true },
    { label: t('featWeeklyReports'), free: false, pro: false, elite: true },
    { label: t('featMultiAccount'), free: false, pro: false, elite: true },
    { label: t('featPriority'), free: false, pro: false, elite: true },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      {/* Sticky top bar — quick way back to the app */}
      <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 mb-6 backdrop-blur-md border-b theme-mobile-header">
        <button
          onClick={() => navigate('/')}
          className="btn-3d btn-3d-secondary btn-3d-sm inline-flex items-center gap-1.5 text-xs px-3"
          aria-label={t('back')}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          {t('back')}
        </button>
      </div>

      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="text-center">
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center justify-center gap-3">
            ⭐ {t('pricing')}
          </h1>
          <p className="text-dark-400 mt-1 text-sm">{t('pricingDesc')}</p>
        </div>

        {/* Billing toggle */}
        <div className="flex items-center justify-center gap-3">
          <span className={`text-xs font-semibold ${billing === 'monthly' ? 'text-white' : 'text-dark-400'}`}>
            {t('billingMonthly')}
          </span>
          <button
            onClick={() => setBilling(billing === 'monthly' ? 'yearly' : 'monthly')}
            className={`relative w-12 h-6 rounded-full transition-colors duration-300 ${billing === 'yearly' ? 'bg-gold-500' : 'bg-dark-700'}`}
            aria-label="Toggle billing period"
          >
            <span
              className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all duration-300 ${billing === 'yearly' ? 'left-6' : 'left-0.5'}`}
            />
          </button>
          <span className={`text-xs font-semibold ${billing === 'yearly' ? 'text-white' : 'text-dark-400'}`}>
            {t('billingYearly')} <span className="text-emerald-400">-20%</span>
          </span>
        </div>

        {/* Tier cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tiers.map(tier => {
            const isCurrent = (tier.key === 'free' && plan === 'free') || (tier.key === 'pro' && isPro) || (tier.key === 'elite' && isElite);
            return (
              <div
                key={tier.key}
                className={`relative rounded-2xl p-6 border transition-all duration-300 ${
                  tier.highlighted
                    ? 'bg-gradient-to-b from-gold-500/10 to-transparent border-gold-500/40 shadow-[0_0_30px_rgba(245,158,11,0.12)]'
                    : 'bg-dark-800/40 border-dark-700 hover:border-dark-600'
                }`}
              >
                {tier.highlighted && (
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[9px] font-black uppercase tracking-wider bg-gold-500 text-black px-2.5 py-0.5 rounded-full">
                    {t('mostPopular')}
                  </span>
                )}
                <h3 className="text-lg font-bold text-white">{tier.name}</h3>
                <p className="text-[11px] text-dark-400 mb-4">{tier.sub}</p>
                <p className="font-mono text-3xl font-black text-white mb-1">
                  {tier.price}
                  <span className="text-sm font-normal text-dark-400"> {tier.period}</span>
                </p>
                <ul className="space-y-2 my-5 text-xs text-dark-200">
                  {tier.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-emerald-400 mt-0.5">✓</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => !isCurrent && choosePlan(tier.key)}
                  disabled={isCurrent || busy === tier.key}
                  className={`w-full btn-3d btn-3d-sm text-xs ${
                    tier.highlighted ? 'btn-3d-primary' : 'btn-3d-secondary'
                  } disabled:opacity-60 disabled:cursor-default inline-flex items-center justify-center gap-2`}
                >
                  {busy === tier.key && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  {tier.cta}
                </button>
              </div>
            );
          })}
        </div>

        {/* Feature comparison */}
        <div className="oled-card p-6">
          <h2 className="text-sm font-semibold text-white mb-4">{t('featureComparison')}</h2>
          <div className="overflow-x-auto">
            <table className="w-full table-cyber">
              <thead>
                <tr>
                  <th className="text-left text-dark-400">{t('featureComparison')}</th>
                  <th className="w-20 text-center">{t('planFree')}</th>
                  <th className="w-20 text-center text-gold-400">{t('planPro')}</th>
                  <th className="w-20 text-center">{t('planElite')}</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row, i) => (
                  <tr key={i} className="hover:bg-dark-800/40 transition-colors">
                    <td className="text-sm text-dark-200">{row.label}</td>
                    {['free', 'pro', 'elite'].map(col => (
                      <td key={col} className="text-center">
                        {row[col]
                          ? <span className="text-emerald-400 text-sm">✓</span>
                          : <span className="text-dark-600 text-sm">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-dark-500 mt-4">
            * Payments, subscriptions and cloud sync are scheduled for release — see TODO.md. Upgrades in this
            build are simulated locally so you can evaluate the full experience.
          </p>
        </div>
      </div>
    </div>
  );
}
