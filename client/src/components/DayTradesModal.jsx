import { useEffect, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function DayTradesModal({ date, trades, onClose }) {
  const { t, language } = useLanguage();
  const closeButtonRef = useRef(null);
  const modalRef = useRef(null);

  const locale =
    language === 'cz' ? 'cs-CZ'
    : language === 'sk' ? 'sk-SK'
    : language === 'de' ? 'de-DE'
    : language === 'ru' ? 'ru-RU'
    : 'en-US';

  // Validate and parse YYYY-MM-DD without timezone shift
  const dateParts = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.split('-').map(Number)
    : [NaN, NaN, NaN];
  const [year, month, dayNum] = dateParts;
  const formattedDate = Number.isNaN(year) ? date : new Date(year, month - 1, dayNum).toLocaleDateString(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const safeTrades = Array.isArray(trades) ? trades : [];
  const totalPL = safeTrades.reduce((sum, trade) => sum + parseFloat(trade.profit_loss || 0), 0);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    const handleFocusIn = (e) => {
      if (modalRef.current && !modalRef.current.contains(e.target)) {
        closeButtonRef.current?.focus();
      }
    };
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [onClose]);

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="day-trades-title"
    >
      <div
        className="glass-card w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 border-b border-dark-700/50">
          <div>
            <h3 id="day-trades-title" className="text-lg font-semibold text-white">
              {formattedDate}
            </h3>
            <p className={`text-sm ${totalPL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {t('dailyTotal')}: {totalPL >= 0 ? '+' : ''}${totalPL.toFixed(2)}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            onClick={onClose}
            className="p-2 rounded-lg bg-dark-800/50 hover:bg-dark-700 text-dark-300 hover:text-white transition-colors"
            aria-label={t('close')}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-3">
          {safeTrades.length === 0 ? (
            <p className="text-dark-400 text-center py-8">{t('noTradesForDay')}</p>
          ) : (
            trades.map((trade) => (
              <div
                key={trade.id}
                className="bg-dark-800/50 rounded-xl p-4 border border-dark-700/50 hover:border-dark-600 transition-colors"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-white font-semibold">{trade.symbol}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      trade.type === 'buy' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                    }`}>
                      {trade.type.toUpperCase()}
                    </span>
                  </div>
                  <span className={`font-bold ${
                    parseFloat(trade.profit_loss || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}>
                    {parseFloat(trade.profit_loss || 0) >= 0 ? '+' : ''}
                    ${parseFloat(trade.profit_loss || 0).toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm text-dark-400">
                  <div>
                    <span className="text-dark-500">{t('account')}:</span>{' '}
                    {trade.account_name}
                  </div>
                  <div>
                    <span className="text-dark-500">{t('entry')}:</span>{' '}
                    ${parseFloat(trade.entry_price || 0).toFixed(2)}
                  </div>
                  <div>
                    <span className="text-dark-500">{t('exit')}:</span>{' '}
                    ${parseFloat(trade.exit_price || 0).toFixed(2)}
                  </div>
                  <div>
                    <span className="text-dark-500">{t('qty')}:</span>{' '}
                    {trade.quantity}
                  </div>
                </div>
                {trade.notes && (
                  <p className="mt-2 text-sm text-dark-400 line-clamp-2">{trade.notes}</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
