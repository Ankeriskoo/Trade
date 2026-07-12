import { useState, useMemo, useCallback } from 'react';
import { useLanguage } from '../context/LanguageContext';
import DayTradesModal from './DayTradesModal';

export default function ActivityCalendar({ trades = [] }) {
  const { t, language } = useLanguage();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthName = new Date(year, month, 1).toLocaleDateString(
    language === 'cz' ? 'cs-CZ' : language === 'sk' ? 'sk-SK' : language === 'de' ? 'de-DE' : language === 'ru' ? 'ru-RU' : 'en-US',
    { month: 'long', year: 'numeric' }
  );

  // Aggregate P&L by exit date for closed trades only
  const dailyMap = useMemo(() => {
    const map = {};
    trades.forEach((trade) => {
      if (trade.status !== 'closed') return;
      const dateKey = trade.exit_date;
      if (!dateKey) return;
      const pl = parseFloat(trade.profit_loss || 0);
      if (!map[dateKey]) {
        map[dateKey] = 0;
      }
      map[dateKey] += pl;
    });
    return map;
  }, [trades]);

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date().toISOString().split('T')[0];

  const emptyCells = Array.from({ length: firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1 }, (_, i) => i);

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const formatDayPL = (pl) => {
    const prefix = pl >= 0 ? '+' : '';
    return `${prefix}$${pl.toFixed(0)}`;
  };

  const weekDays = [t('mon'), t('tue'), t('wed'), t('thu'), t('fri'), t('sat'), t('sun')];

  const getTradesForDate = (dateStr) => {
    return trades.filter((trade) => trade.status === 'closed' && trade.exit_date === dateStr);
  };

  const handleDayClick = (dateStr) => {
    const dayTrades = getTradesForDate(dateStr);
    setSelectedDate({ date: dateStr, trades: dayTrades });
  };

  const handleCloseModal = useCallback(() => {
    setSelectedDate(null);
  }, []);

  return (
    <div className="glass-card p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="text-amber-400">🗓️</span> {t('activityCalendar')}
          </h3>
          <p className="text-dark-400 text-sm">{t('activityCalendarSubtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrevMonth}
            className="p-2 rounded-lg bg-dark-800/50 hover:bg-dark-700 text-dark-300 hover:text-white transition-colors"
            aria-label={t('previousMonth')}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <span className="text-white font-semibold min-w-[140px] text-center capitalize">{monthName}</span>
          <button
            onClick={handleNextMonth}
            className="p-2 rounded-lg bg-dark-800/50 hover:bg-dark-700 text-dark-300 hover:text-white transition-colors"
            aria-label={t('nextMonth')}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-2 mb-2">
        {weekDays.map((day) => (
          <div key={day} className="text-center text-xs font-medium text-dark-400 uppercase tracking-wider py-2">
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-2">
        {emptyCells.map((_, i) => (
          <div key={`empty-${i}`} className="aspect-square rounded-xl" />
        ))}

        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const pl = dailyMap[dateStr];
          const hasTrade = pl !== undefined;
          const isToday = dateStr === today;
          const isPositive = hasTrade && pl > 0;
          const isNegative = hasTrade && pl < 0;

          const dayLabel = hasTrade
            ? `${dateStr}: ${formatDayPL(pl)}`
            : `${dateStr}: ${t('noTradesDay')}`;

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => handleDayClick(dateStr)}
              aria-label={dayLabel}
              className={`
                aspect-square rounded-xl p-1 flex flex-col items-center justify-center relative
                transition-all duration-200 border cursor-pointer
                ${isToday ? 'border-amber-400/50' : 'border-transparent'}
                ${isPositive
                  ? 'bg-emerald-500/10 border-emerald-500/30 shadow-[0_0_10px_rgba(34,197,94,0.2)] hover:bg-emerald-500/20'
                  : isNegative
                    ? 'bg-red-500/10 border-red-500/30 shadow-[0_0_10px_rgba(239,68,68,0.2)] hover:bg-red-500/20'
                    : 'bg-dark-800/30 hover:bg-dark-800/50'
                }
              `}
            >
              <span className={`text-sm font-semibold ${
                isPositive ? 'text-emerald-400' : isNegative ? 'text-red-400' : 'text-dark-400'
              }`}>
                {day}
              </span>
              {hasTrade && pl !== 0 && (
                <span className={`text-[10px] font-medium mt-0.5 ${
                  isPositive ? 'text-emerald-300' : 'text-red-300'
                }`}>
                  {formatDayPL(pl)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-center gap-6 mt-6 text-xs text-dark-400">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-emerald-500/20 border border-emerald-500/30 shadow-[0_0_5px_rgba(34,197,94,0.3)]" />
          <span>{t('profitableDay')}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-red-500/20 border border-red-500/30 shadow-[0_0_5px_rgba(239,68,68,0.3)]" />
          <span>{t('losingDay')}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-dark-800/30" />
          <span>{t('noTradesDay')}</span>
        </div>
      </div>

      {selectedDate && (
        <DayTradesModal
          date={selectedDate.date}
          trades={selectedDate.trades}
          onClose={handleCloseModal}
        />
      )}
    </div>
  );
}
