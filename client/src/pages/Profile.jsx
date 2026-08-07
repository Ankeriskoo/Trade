import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { getProfile, updateProfile, exportTrades, loadDemoData, clearAllData, getSetting, saveSetting } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { usePlan } from '../hooks/usePlan';
import { getInitials } from '../utils/profile';

export default function Profile() {
  const { t } = useLanguage();
  const { theme, setTheme, THEMES } = useTheme();
  const { toast } = useToast();
  const { plan, isPro } = usePlan();
  const [profile, setProfile] = useState({ display_name: '', email: '', avatar: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [contentFilter, setContentFilter] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    getSetting('content_filter').then(v => setContentFilter(v === 'true')).catch(() => {});
  }, []);

  useEffect(() => {
    getProfile()
      .then((data) => {
        setProfile({
          display_name: data.display_name || '',
          email: data.email || '',
          avatar: data.avatar || '',
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setProfile((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const data = await updateProfile(profile);
      setProfile({
        display_name: data.display_name || '',
        email: data.email || '',
        avatar: data.avatar || '',
      });
      setMessage({ type: 'success', text: t('profileSaved') });
    } catch (err) {
      const errorText = err?.response?.data?.error || err?.message || t('profileSaveError');
      setMessage({ type: 'error', text: errorText });
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setMessage({ type: 'error', text: t('invalidImage') });
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setMessage({ type: 'error', text: t('imageTooLarge') });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setProfile((prev) => ({ ...prev, avatar: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setProfile((prev) => ({ ...prev, avatar: '' }));
  };

  const handleExport = async (format) => {
    try {
      const data = await exportTrades(format);
      let blob;
      let filename;
      if (format === 'csv') {
        blob = new Blob([data], { type: 'text/csv' });
        filename = 'trades-export.csv';
      } else {
        blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        filename = 'trades-export.json';
      }
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast(t('exportComplete'), 'success');
    } catch {
      toast(t('exportError'), 'error');
    }
  };

  const handleLoadDemo = async () => {
    setDemoBusy(true);
    try {
      await loadDemoData();
      toast(t('demoDataLoaded'), 'success');
    } catch {
      toast(t('exportError'), 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearData = async () => {
    if (!confirm(t('clearDataConfirm'))) return;
    setDemoBusy(true);
    try {
      await clearAllData();
      toast(t('dataCleared'), 'success');
    } catch {
      toast(t('exportError'), 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex items-center gap-3 text-dark-400">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin"></div>
          <span className="text-sm">{t('loadingProfile')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in max-w-2xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
          <span className="animate-icon-pulse">👤</span>
          {t('myProfile')}
        </h1>
        <p className="text-dark-400 mt-1">{t('manageProfile')}</p>
      </div>

      <div className="glass-card p-6 md:p-8">
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Avatar */}
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={handleAvatarClick}
              aria-label={t('changeAvatar')}
              className="group relative w-32 h-32 rounded-full overflow-hidden border-4 border-dark-700/50 hover:border-emerald-500/50 transition-all duration-300 focus:outline-none focus:ring-4 focus:ring-emerald-500/30"
            >
              {profile.avatar ? (
                <img
                  src={profile.avatar}
                  alt={t('avatar')}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-dark-800 to-dark-900 flex items-center justify-center">
                  <span className="text-3xl font-bold text-emerald-400 drop-shadow-[0_0_8px_rgba(34,197,94,0.6)]">
                    {getInitials(profile.display_name, profile.email)}
                  </span>
                </div>
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                <span className="text-white text-sm font-medium">{t('changeAvatar')}</span>
              </div>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-3 mt-4">
              <button
                type="button"
                onClick={handleAvatarClick}
                className="text-sm text-emerald-400 hover:text-emerald-300 font-medium transition-colors"
              >
                {t('uploadAvatar')}
              </button>
              {profile.avatar && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="text-sm text-red-400 hover:text-red-300 font-medium transition-colors"
                >
                  {t('removeAvatar')}
                </button>
              )}
            </div>
            <p className="text-xs text-dark-500 mt-2">{t('avatarHint')}</p>
          </div>

          {/* Display Name */}
          <div className="space-y-2">
            <label htmlFor="display_name" className="block text-sm font-medium text-dark-300">
              {t('displayName')}
            </label>
            <input
              id="display_name"
              name="display_name"
              type="text"
              value={profile.display_name}
              onChange={handleChange}
              placeholder={t('displayNamePlaceholder')}
              className="w-full input-cyber"
            />
          </div>

          {/* Email */}
          <div className="space-y-2">
            <label htmlFor="email" className="block text-sm font-medium text-dark-300">
              {t('email')}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={profile.email}
              onChange={handleChange}
              placeholder={t('emailPlaceholder')}
              className="w-full input-cyber"
            />
          </div>

          {message && (
            <div
              className={`rounded-xl p-4 text-sm ${
                message.type === 'success'
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/10 text-red-400 border border-red-500/20'
              }`}
            >
              {message.text}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="btn-3d btn-3d-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? t('saving') : t('saveProfile')}
            </button>
          </div>
        </form>
      </div>

      {/* Theme Settings */}
      <div className="glass-card p-6 md:p-8">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-4">
          <span className="text-amber-400">🎨</span> {t('themeSettings')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { key: THEMES.CYBERPUNK, icon: '⚡', color: 'text-emerald-400' },
            { key: THEMES.OLED, icon: '🖤', color: 'text-yellow-400' },
            { key: THEMES.CLASSIC_BLUE, icon: '📊', color: 'text-blue-400' },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setTheme(item.key)}
              className={`p-4 rounded-xl border text-left transition-all duration-200 ${
                theme === item.key
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-dark-800/30 border-dark-700 hover:border-dark-600'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-xl ${item.color}`}>{item.icon}</span>
                <span className="text-white font-semibold">{t(`theme_${item.key}`)}</span>
              </div>
              <p className="text-dark-400 text-xs">{t(`theme_${item.key}_desc`)}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Data & Sync */}
      <div className="glass-card p-6 md:p-8">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="text-purple-400">💾</span> {t('dataAndSync')}
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wider text-dark-400 border border-dark-600 rounded-full px-2.5 py-1">
            {t('cloudSyncComingSoon')}
          </span>
        </div>

        {/* Local storage notice — builds trust about where data lives */}
        <div className="flex items-start gap-2.5 rounded-xl bg-blue-500/5 border border-blue-500/20 px-4 py-3 mb-5">
          <span className="text-sm">💻</span>
          <div>
            <p className="text-xs font-semibold text-blue-300">{t('dataLocalLabel')}</p>
            <p className="text-[10px] text-dark-400 mt-0.5">{t('lastSyncNever')}</p>
          </div>
        </div>

        {/* Export buttons */}
        <p className="text-dark-400 text-sm mb-3">{t('exportDataSubtitle')}</p>
        <div className="flex flex-wrap gap-3 mb-5">
          <button
            onClick={() => handleExport('json')}
            className="btn-3d btn-3d-secondary inline-flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {t('exportJson')}
          </button>
          <button
            onClick={() => handleExport('csv')}
            className="btn-3d btn-3d-secondary inline-flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {t('exportCsv')}
          </button>
        </div>

        {/* Cloud sync — not yet implemented, clearly labeled */}
        <div className="flex items-center justify-between rounded-xl bg-dark-800/40 border border-dark-700 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="text-base">☁️</span>
            <div>
              <p className="text-sm font-medium text-white">{t('cloudSync')}</p>
              <p className="text-[10px] text-dark-400">{t('cloudSyncDesc')}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-gold-400 border border-gold-500/30 rounded-full px-2.5 py-1">
            {t('cloudSyncComingSoon')}
          </span>
        </div>
      </div>

      {/* Demo Data */}
      <div className="glass-card p-6 md:p-8">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-2">
          <span className="text-emerald-400">🧪</span> {t('demoData')}
        </h3>
        <p className="text-dark-400 text-sm mb-4">{t('demoDataDesc')}</p>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleLoadDemo}
            disabled={demoBusy}
            className="btn-3d btn-3d-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            {demoBusy && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            {t('loadDemoData')}
          </button>
          <button
            onClick={handleClearData}
            disabled={demoBusy}
            className="btn-3d btn-3d-danger inline-flex items-center gap-2 disabled:opacity-50"
          >
            {t('clearAllData')}
          </button>
        </div>
      </div>

      {/* Content Filter — optional strong-language blurring */}
      <div className="glass-card p-6 md:p-8">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-2">
          <span className="text-amber-400">🛡️</span> {t('contentFilter')}
        </h3>
        <p className="text-dark-400 text-sm mb-3">{t('contentFilterDesc')}</p>
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={contentFilter}
            onChange={(e) => {
              setContentFilter(e.target.checked);
              saveSetting('content_filter', String(e.target.checked)).catch(() => {});
            }}
            className="w-4 h-4 rounded border-dark-600 bg-dark-800 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 cursor-pointer"
          />
          <span className={`text-xs font-bold uppercase tracking-wider ${contentFilter ? 'text-emerald-400' : 'text-dark-400'}`}>
            {contentFilter ? '✓ On' : 'Off'}
          </span>
        </label>
      </div>

      {/* Plan / Upgrade */}
      <div className="glass-card p-6 md:p-8">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="text-gold-400">⭐</span> {t('currentPlan')}
          </h3>
          <span className="text-xs font-bold uppercase tracking-wider text-gold-400 border border-gold-500/30 rounded-full px-3 py-1">
            {plan === 'free' ? t('planFree') : plan === 'pro' ? t('planPro') : t('planElite')}
            {isPro && ' ✓'}
          </span>
        </div>
        <p className="text-dark-400 text-sm mt-2 mb-4">
          {t('pricingDesc')}
        </p>
        <Link to="/pricing" className="btn-3d btn-3d-primary inline-flex items-center gap-2">
          ⭐ {t('upgrade')}
        </Link>
      </div>

      {/* Legal */}
      <div className="glass-card p-6 md:p-8">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-4">
          <span className="text-blue-400">⚖️</span> {t('legal')}
        </h3>
        <div className="space-y-2">
          <Link to="/legal?section=terms" className="block text-sm text-dark-200 hover:text-gold-400 transition-colors">
            📜 {t('termsOfService')}
          </Link>
          <Link to="/legal?section=privacy" className="block text-sm text-dark-200 hover:text-gold-400 transition-colors">
            🔒 {t('privacyPolicy')}
          </Link>
          <Link to="/legal?section=disclaimer" className="block text-sm text-dark-200 hover:text-gold-400 transition-colors">
            ⚠️ {t('financialDisclaimer')}
          </Link>
        </div>
      </div>

    </div>
  );
}
