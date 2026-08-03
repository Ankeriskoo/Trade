import axios from 'axios';

// In the packaged Electron app the frontend is served from the file:// protocol,
// so relative API paths do not work. Use the backend URL exposed by the preload
// script, or fall back to the Vite dev proxy.
const isElectronFile = window.location.protocol === 'file:';
const baseURL = isElectronFile && window.electronAPI?.backendUrl
  ? `${window.electronAPI.backendUrl}/api`
  : '/api';

const api = axios.create({
  baseURL,
});

// Local SQLite access via IPC (available only inside Electron).
// Prefer these fast local calls; fall back to the Express API in a plain browser.
const ipcDb = typeof window !== 'undefined' ? window.electronAPI?.db : null;

// Accounts
export const getAccounts = () => api.get('/accounts').then(r => r.data);
export const getAccount = (id) => api.get(`/accounts/${id}`).then(r => r.data);
export const createAccount = (data) => api.post('/accounts', data).then(r => r.data);
export const updateAccount = (id, data) => api.put(`/accounts/${id}`, data).then(r => r.data);
export const deleteAccount = (id) => api.delete(`/accounts/${id}`).then(r => r.data);
export const getAccountTypes = () => api.get('/accounts/types').then(r => r.data);

// Trades — prefer local SQLite via IPC, fall back to Express API
export const getTrades = (params) => ipcDb?.getTrades ? ipcDb.getTrades(params) : api.get('/trades', { params }).then(r => r.data);
export const getTrade = (id) => api.get(`/trades/${id}`).then(r => r.data);
export const createTrade = (data) => ipcDb?.addTrade ? ipcDb.addTrade(data) : api.post('/trades', data).then(r => r.data);
export const updateTrade = (id, data) => ipcDb?.updateTrade ? ipcDb.updateTrade(id, data) : api.put(`/trades/${id}`, data).then(r => r.data);
export const deleteTrade = (id) => ipcDb?.deleteTrade ? ipcDb.deleteTrade(id) : api.delete(`/trades/${id}`).then(r => r.data);
export const importTradesCSV = (formData) => api.post('/trades/import-csv', formData).then(r => r.data);
export const exportTrades = (format = 'json') => api.get(`/trades/export?format=${format}`, { responseType: format === 'csv' ? 'blob' : 'json' }).then(r => r.data);

// Stats — prefer local SQLite via IPC, fall back to Express API
export const getStats = (params) => ipcDb?.getStats ? ipcDb.getStats(params) : api.get('/stats', { params }).then(r => r.data);
export const getEquityCurve = (params) => api.get('/stats/equity-curve', { params }).then(r => r.data);

// Strategies
export const getStrategies = () => api.get('/strategies').then(r => r.data);
export const createStrategy = (data) => api.post('/strategies', data).then(r => r.data);
export const deleteStrategy = (id) => api.delete(`/strategies/${id}`).then(r => r.data);

// Profile
export const getProfile = () => api.get('/profile').then(r => r.data);
export const updateProfile = (data) => api.put('/profile', data).then(r => r.data);

// Trading Plan — prefer local SQLite via IPC, fall back to Express API
export const getTradingPlan = () => ipcDb?.getPlan ? ipcDb.getPlan() : api.get('/trading-plan').then(r => r.data);
export const updateTradingPlan = (data) => ipcDb?.savePlan ? ipcDb.savePlan(data) : api.put('/trading-plan', data).then(r => r.data);

// AI Brain
export const getAIStatus = () => api.get('/ai-brain/status').then(r => r.data);
export const analyzeJournal = (data) => api.post('/ai-brain/analyze-journal', data).then(r => r.data);
export const getJournal = () => ipcDb?.getJournal ? ipcDb.getJournal() : api.get('/ai-brain/journal').then(r => r.data);
export const addJournalEntry = (data) => ipcDb?.addJournalEntry ? ipcDb.addJournalEntry(data) : Promise.reject(new Error('addJournalEntry is only available via IPC in Electron'));
export const lockTrading = (minutes = 15) => api.post('/ai-brain/lock', { minutes }).then(r => r.data);
export const unlockTrading = () => api.post('/ai-brain/unlock').then(r => r.data);
export const getPlaybookInsights = () => api.get('/ai-brain/playbook-insights').then(r => r.data);
export const getPropFirmStatus = () => api.get('/ai-brain/prop-firm-status').then(r => r.data);
export const getPropCoach = () => api.get('/ai-brain/prop-coach').then(r => r.data);
export const getDisciplineScore = () => api.get('/ai-brain/discipline-score').then(r => r.data);
export const getWeeklyReport = () => api.get('/ai-brain/weekly-report').then(r => r.data);

export default api;
