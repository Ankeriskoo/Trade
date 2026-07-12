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

// Accounts
export const getAccounts = () => api.get('/accounts').then(r => r.data);
export const getAccount = (id) => api.get(`/accounts/${id}`).then(r => r.data);
export const createAccount = (data) => api.post('/accounts', data).then(r => r.data);
export const updateAccount = (id, data) => api.put(`/accounts/${id}`, data).then(r => r.data);
export const deleteAccount = (id) => api.delete(`/accounts/${id}`).then(r => r.data);
export const getAccountTypes = () => api.get('/accounts/types').then(r => r.data);

// Trades
export const getTrades = (params) => api.get('/trades', { params }).then(r => r.data);
export const getTrade = (id) => api.get(`/trades/${id}`).then(r => r.data);
export const createTrade = (data) => api.post('/trades', data).then(r => r.data);
export const updateTrade = (id, data) => api.put(`/trades/${id}`, data).then(r => r.data);
export const deleteTrade = (id) => api.delete(`/trades/${id}`).then(r => r.data);
export const importTradesCSV = (formData) => api.post('/trades/import-csv', formData).then(r => r.data);
export const exportTrades = (format = 'json') => api.get(`/trades/export?format=${format}`, { responseType: format === 'csv' ? 'blob' : 'json' }).then(r => r.data);

// Stats
export const getStats = (params) => api.get('/stats', { params }).then(r => r.data);
export const getEquityCurve = (params) => api.get('/stats/equity-curve', { params }).then(r => r.data);

// Strategies
export const getStrategies = () => api.get('/strategies').then(r => r.data);
export const createStrategy = (data) => api.post('/strategies', data).then(r => r.data);
export const deleteStrategy = (id) => api.delete(`/strategies/${id}`).then(r => r.data);

// Profile
export const getProfile = () => api.get('/profile').then(r => r.data);
export const updateProfile = (data) => api.put('/profile', data).then(r => r.data);

export default api;
