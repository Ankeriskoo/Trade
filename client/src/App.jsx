import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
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
import Landing from './pages/Landing';

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <Router>
        <Routes>
          <Route path="/landing" element={<Landing />} />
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
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
