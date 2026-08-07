import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { AIProvider } from './context/AIContext';
import { ToastProvider } from './context/ToastContext';
import { PlanProvider } from './hooks/usePlan';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Trades from './pages/Trades';
import Accounts from './pages/Accounts';
import Profile from './pages/Profile';
import Guardrail from './pages/Guardrail';
import PropRules from './pages/PropRules';
import Journal from './pages/Journal';
import Playbook from './pages/Playbook';
import TradingPlan from './pages/TradingPlan';
import Pricing from './pages/Pricing';
import Legal from './pages/Legal';
import Landing from './pages/Landing';
import OnboardingModal, { isOnboardingDone } from './components/OnboardingModal';

// First-launch onboarding — shown once on app pages (never on the landing page)
function OnboardingGate() {
  const location = useLocation();
  const [done, setDone] = useState(() => isOnboardingDone());

  if (done) return null;
  if (location.pathname === '/landing') return null;

  return <OnboardingModal onComplete={() => setDone(true)} />;
}

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <PlanProvider>
        <ToastProvider>
          <AIProvider>
            <Router>
              <OnboardingGate />
              <Routes>
                <Route path="/landing" element={<Landing />} />
                <Route path="/pricing" element={<Pricing />} />
                <Route path="/legal" element={<Legal />} />
                <Route path="/" element={<Layout />}>
                  <Route index element={<Dashboard />} />
                  <Route path="trades" element={<Trades />} />
                  <Route path="accounts" element={<Accounts />} />
                  <Route path="profile" element={<Profile />} />
                  <Route path="guardrail" element={<Guardrail />} />
                  <Route path="prop-rules" element={<PropRules />} />
                  <Route path="journal" element={<Journal />} />
                  <Route path="playbook" element={<Playbook />} />
                  <Route path="trading-plan" element={<TradingPlan />} />
                </Route>
              </Routes>
            </Router>
          </AIProvider>
        </ToastProvider>
        </PlanProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
