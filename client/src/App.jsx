import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Trades from './pages/Trades';
import Accounts from './pages/Accounts';
import Profile from './pages/Profile';

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <Router>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="trades" element={<Trades />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="profile" element={<Profile />} />
          </Route>
        </Routes>
        </Router>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
