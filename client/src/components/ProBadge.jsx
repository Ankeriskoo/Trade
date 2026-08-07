import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { usePlan } from '../hooks/usePlan';
import UpgradeModal from './UpgradeModal';

/**
 * Small "PRO" badge shown on locked features. Clicking it opens the paywall
 * modal for free users; Pro/Elite users see it as a passive badge.
 */
export default function ProBadge({ featureLabel }) {
  const { t } = useLanguage();
  const { isPro } = usePlan();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => !isPro && setOpen(true)}
        title={isPro ? undefined : t('proBadgeTooltip')}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider transition-all duration-200 ${
          isPro
            ? 'bg-gold-500/15 text-gold-400 border border-gold-500/30 cursor-default'
            : 'bg-gold-500/20 text-gold-300 border border-gold-500/40 cursor-pointer hover:bg-gold-500/30 hover:shadow-[0_0_10px_rgba(245,158,11,0.25)]'
        }`}
      >
        ⭐ {t('planPro')}
      </button>
      {open && <UpgradeModal featureLabel={featureLabel} onClose={() => setOpen(false)} />}
    </>
  );
}
