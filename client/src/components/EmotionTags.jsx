import { useLanguage } from '../context/LanguageContext';

const EMOTIONS = [
  { key: 'fomo', color: 'red', bg: 'bg-red-500/15', border: 'border-red-500/30', text: 'text-red-400', glow: 'shadow-[0_0_10px_rgba(239,68,68,0.3)]' },
  { key: 'revenge', color: 'orange', bg: 'bg-orange-500/15', border: 'border-orange-500/30', text: 'text-orange-400', glow: 'shadow-[0_0_10px_rgba(249,115,22,0.3)]' },
  { key: 'greed', color: 'yellow', bg: 'bg-yellow-500/15', border: 'border-yellow-500/30', text: 'text-yellow-400', glow: 'shadow-[0_0_10px_rgba(234,179,8,0.3)]' },
  { key: 'disciplined', color: 'green', bg: 'bg-emerald-500/15', border: 'border-emerald-500/30', text: 'text-emerald-400', glow: 'shadow-[0_0_10px_rgba(34,197,94,0.3)]' },
];

export default function EmotionTags({ value = [], onChange, disabled = false }) {
  const { t } = useLanguage();
  const selected = Array.isArray(value) ? value : [];

  const toggle = (key) => {
    if (disabled) return;
    if (selected.includes(key)) {
      onChange(selected.filter(k => k !== key));
    } else {
      onChange([...selected, key]);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {EMOTIONS.map((emotion) => {
        const isSelected = selected.includes(emotion.key);
        return (
          <button
            key={emotion.key}
            type="button"
            onClick={() => toggle(emotion.key)}
            disabled={disabled}
            className={`
              px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-200
              ${isSelected ? `${emotion.bg} ${emotion.border} ${emotion.text} ${emotion.glow}` : 'bg-dark-800/50 border-dark-700 text-dark-400 hover:border-dark-600'}
              ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:scale-105'}
            `}
          >
            {t(`emotion_${emotion.key}`)}
          </button>
        );
      })}
    </div>
  );
}

export { EMOTIONS };
