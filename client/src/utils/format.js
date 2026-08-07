import { languageLocales } from '../i18n/translations';

const localeFor = (language) => languageLocales[language] || 'en-US';

/**
 * SQLite datetime('now') stores UTC as 'YYYY-MM-DD HH:MM:SS' WITHOUT a zone
 * marker — JS would read that as LOCAL time, skewing displayed times by the
 * timezone offset. Normalize it to an explicit UTC ISO string.
 */
function normalizeDate(value) {
  if (!value) return null;
  if (typeof value === 'string' && !value.includes('T') && !value.endsWith('Z')) {
    return value.replace(' ', 'T') + 'Z';
  }
  return value;
}

/**
 * Format a timestamp for display in the user's locale.
 * Example (EN): "Aug 5, 2026, 5:37 PM" · (SK/CZ): "5. 8. 2026, 17:37"
 */
export function formatTimestamp(value, language) {
  const d = new Date(normalizeDate(value));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(localeFor(language), {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

/**
 * Relative time for journal entries: "Today, 5:37 PM", "Yesterday, 3:15 PM",
 * otherwise the localized short date + time.
 */
export function formatRelativeTime(value, language, t) {
  if (!value) return '—';
  const d = new Date(normalizeDate(value));
  if (Number.isNaN(d.getTime())) return '—';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfEntryDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayDiff = Math.round((startOfToday - startOfEntryDay) / 86400000);

  const time = d.toLocaleTimeString(localeFor(language), { hour: '2-digit', minute: '2-digit' });

  if (dayDiff === 0) return `${t('relativeToday')}, ${time}`;
  if (dayDiff === 1) return `${t('relativeYesterday')}, ${time}`;

  return d.toLocaleString(localeFor(language), {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

/** mm:ss timer for the voice recording state. */
export function formatTimer(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
