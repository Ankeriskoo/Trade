import { useSearchParams, Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

/**
 * Legal pages — Terms of Service, Privacy Policy and Financial Disclaimer.
 * Legal documents are authored in English (the default product language);
 * the page chrome is localized through the i18n system.
 */
export default function Legal() {
  const { t } = useLanguage();
  const [params] = useSearchParams();
  const active = params.get('section') || 'terms';

  const sections = [
    { id: 'terms', label: t('termsOfService'), emoji: '📜' },
    { id: 'privacy', label: t('privacyPolicy'), emoji: '🔒' },
    { id: 'disclaimer', label: t('financialDisclaimer'), emoji: '⚠️' },
  ];

  return (
    <div className="space-y-4 animate-fade-in max-w-3xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
          <span>⚖️</span> {t('legal')}
        </h1>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-2">
        {sections.map(s => (
          <Link
            key={s.id}
            to={`/legal?section=${s.id}`}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all duration-200 border ${
              active === s.id
                ? 'bg-gold-500/15 border-gold-500/40 text-gold-400'
                : 'bg-dark-800/50 border-dark-700 text-dark-300 hover:border-dark-600 hover:text-white'
            }`}
          >
            {s.emoji} {s.label}
          </Link>
        ))}
      </div>

      <div className="oled-card p-6 md:p-8 prose-sm">
        {active === 'terms' && (
          <div className="space-y-5 text-sm leading-relaxed text-dark-200">
            <h2 className="text-lg font-bold text-white">1. Acceptance of Terms</h2>
            <p>
              By downloading, installing or using TradeTracker ("the App") you agree to be bound by these
              Terms of Service. If you do not agree with any part of these terms, please do not use the App.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">2. License & Usage</h2>
            <p>
              TradeTracker grants you a personal, non-exclusive, non-transferable license to use the App
              for your own trading journaling and analytics. You may not resell, sublicense, reverse
              engineer, or redistribute the App or its AI services without prior written consent.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">3. No Financial Advice</h2>
            <p>
              TradeTracker is a journaling and analytics tool. Nothing in the App constitutes investment,
              financial, legal or tax advice. The AI insights, risk scores, survival odds and position size
              recommendations are statistical estimates generated from your own data and general heuristics.
              They are provided for informational purposes only and must not be relied upon when making
              trading decisions. Always consult a qualified financial professional.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">4. AI Services & Limitations</h2>
            <p>
              AI-powered features (emotion analysis, guardrail verdicts, reports) are provided on a
              best-effort basis and may be unavailable, delayed or inaccurate. AI output can be wrong.
              You are solely responsible for verifying any output before acting on it.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">5. Liability</h2>
            <p>
              To the maximum extent permitted by law, TradeTracker shall not be liable for any direct,
              indirect, incidental, consequential or special damages arising from the use of, or inability
              to use, the App — including trading losses. The App is provided "as is" without warranties
              of any kind.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">6. Changes</h2>
            <p>
              We may update these terms from time to time. Continued use of the App after changes are
              published constitutes acceptance of the updated terms.
            </p>
          </div>
        )}

        {active === 'privacy' && (
          <div className="space-y-5 text-sm leading-relaxed text-dark-200">
            <h2 className="text-lg font-bold text-white">1. What We Collect</h2>
            <p>
              TradeTracker processes the following data locally on your device:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Journal text</strong> — your typed journal entries and AI emotion analysis of them.</li>
              <li><strong>Voice recordings</strong> — transcribed locally in your browser/device for emotion analysis.</li>
              <li><strong>Trade data</strong> — symbols, prices, quantities, P&L and notes you enter.</li>
              <li><strong>Profile data</strong> — your display name and email address.</li>
            </ul>

            <h2 className="text-lg font-bold text-white pt-2">2. How Data Is Stored</h2>
            <p>
              All data is stored in a local SQLite database on your device. Your data is never uploaded to
              a server unless you explicitly enable cloud sync (currently not available — see "Coming Soon").
            </p>

            <h2 className="text-lg font-bold text-white pt-2">3. AI Processing</h2>
            <p>
              When you analyze a journal entry, the raw text is sent to our AI provider for emotion
              detection and guardrail analysis. <strong>Voice recordings are analyzed but never retained
              or stored</strong> — only the transcribed text and the analysis result are saved locally.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">4. Analytics</h2>
            <p>
              With your consent we may collect anonymous, aggregated usage statistics (feature usage,
              error reports). These statistics contain no personal or trading data and are used solely
              to improve the product.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">5. Your Rights (GDPR)</h2>
            <p>
              You can export all of your data as JSON or CSV at any time from Profile → Data &amp; Sync.
              You can delete all local data with the "Clear All Data" action in Profile → Demo Data.
              These actions work entirely offline — no request to a third party is required.
            </p>

            <h2 className="text-lg font-bold text-white pt-2">6. Contact</h2>
            <p>
              For any privacy questions, contact support through the app or the website listed in the
              app store listing.
            </p>
          </div>
        )}

        {active === 'disclaimer' && (
          <div className="space-y-5 text-sm leading-relaxed text-dark-200">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <p className="text-amber-300 font-medium">
                {t('disclaimer')}
              </p>
            </div>
            <h2 className="text-lg font-bold text-white pt-2">Risk Warning</h2>
            <p>
              Trading foreign exchange, commodities, indices, stocks and other financial instruments on
              margin carries a high level of risk and may not be suitable for all investors. The high
              degree of leverage can work against you as well as for you. Before deciding to trade, you
              should carefully consider your investment objectives, level of experience and risk appetite.
            </p>
            <p>
              The AI-generated figures in TradeTracker — including survival odds, risk multipliers, max
              safe lots and guardrail verdicts — are heuristic estimates, not guarantees of outcomes.
              They are based on historical data entered by you and general risk models. Past performance
              is not indicative of future results.
            </p>
            <h2 className="text-lg font-bold text-white pt-2">No Liability for Trading Decisions</h2>
            <p>
              You are solely responsible for every trade you place. TradeTracker does not execute trades,
              does not provide personalized investment advice, and is not a licensed financial advisor.
              Always do your own research and consult a qualified professional before trading.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
