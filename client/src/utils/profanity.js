/**
 * Optional content filter — blurs strong language in journal entries.
 * Only used when the user enables the "Content Filter" setting; journal
 * entries always remain private and are never shared.
 */

const STRONG_WORDS = [
  'fuck', 'fucking', 'fucker', 'shit', 'bitch', 'bastard', 'damn', 'crap',
  'asshole', 'dick', 'piss', 'cunt', 'whore', 'slut', 'bullshit', 'motherfucker',
  'f u c k', 'wanker', 'douche', 'arse',
];

const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9\s]/g, '');

/** Returns true when the text contains strong language. */
export function containsStrongLanguage(text) {
  if (!text) return false;
  const normalized = ` ${normalize(text)} `;
  return STRONG_WORDS.some(w => normalized.includes(` ${w} `) || normalized.includes(w));
}

/**
 * Replaces strong language with blurred asterisk placeholders for display.
 * The original text is never modified or stored differently.
 */
export function blurStrongLanguage(text) {
  if (!text) return text;
  const words = STRONG_WORDS.slice().sort((a, b) => b.length - a.length);
  let result = text;
  for (const w of words) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(${escaped})`, 'gi');
    result = result.replace(re, (match) => match.charAt(0) + '•'.repeat(Math.max(2, match.length - 2)) + match.charAt(match.length - 1));
  }
  return result;
}
