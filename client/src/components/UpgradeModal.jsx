import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { usePlan } from '../hooks/usePlan';
import { useToast } from '../context/ToastContext';

/**
 * Paywall modal shown when a free user clicks a Pro-locked feature.
 * Offers an immediate "Try Pro" (simulated upgrade) or a link to the
 * full Pricing page. In production the upgrade path goes through a real
 * payment provider (see TODO.md).
 */
export default function UpgradeModal({ onClose, featureLabel }) {
  const { t } = useLanguage();
  const { plan, upgrade } = usePlan();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const handleTryPro = () => {
    setBusy(true);
    // Simulated upgrade — replace with a Stripe checkout in production.
    setTimeout(() => {
      upgrade('pro');
      setBusy(false);
      toast('Pro plan activated — enjoy the full AI experience!', 'success');
      onClose?.();
    }, 500);
  };

  const goToPricing = () => {
    onClose?.();
    navigate('/pricing');
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="oled-card border border-gold-500/40 p-6 max-w-md w-full animate-slide-up shadow-[0_0_40px_rgba(245,158,11,0.15)]">
        <div className="text-center mb-4">
          <span className="text-4xl">⭐</span>
          <h2 className="text-lg font-bold text-white mt-2">{t('paywallTitle')}</h2>
          <p className="text-dark-300 text-xs mt-1 leading-relaxed">
            {t('paywallDesc')}
            {featureLabel && (
              <span className="block mt-1 text-gold-400 font-semibold">“{featureLabel}”</span>
            )}
          </p>
        </div>

        <div className="space-y-2 mb-5">
          <div className="flex items-center justify-between bg-gold-500/10 border border-gold-500/30 rounded-lg px-4 py-3">
            <div>
              <p className="text-sm font-bold text-gold-400">{t('planPro')}</p>
              <p className="text-[10px] text-dark-400">{t('proPriceMonthly')} · {t('proPriceYearly')}</p>
            </div>
            <button
              onClick={handleTryPro}
              disabled={busy || plan !== 'free'}
              className="btn-3d btn-3d-primary btn-3d-sm text-xs disabled:opacity-50"
            >
              {busy ? (
                <span className="flex items-center gap-1.5">
                  <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ...
                </span>
              ) : plan === 'free' ? 'Try Pro' : t('currentPlan')}
            </button>
          </div>
          <div className="flex items-center justify-between bg-dark-800/50 border border-dark-700 rounded-lg px-4 py-3">
            <div>
              <p className="text-sm font-bold text-white">{t('planElite')}</p>
              <p className="text-[10px] text-dark-400">{t('elitePrice')}</p>
            </div>
            <button onClick={goToPricing} className="btn-3d btn-3d-secondary btn-3d-sm text-xs">
              {t('upgrade')}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <button onClick={goToPricing} className="text-xs text-gold-400 hover:text-gold-300 transition-colors underline underline-offset-2">
            {t('pricing')}
          </button>
          <button onClick={onClose} className="text-xs text-dark-400 hover:text-white transition-colors">
            {t('cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
