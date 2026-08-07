const { contextBridge, ipcRenderer } = require('electron');

// Ask the main process for the backend URL over IPC. This is the most
// reliable way to pass the dynamically chosen port from main to renderer.
function getBackendUrl() {
  try {
    return ipcRenderer.sendSync('get-backend-url') || 'http://16.171.63.109:3001';
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Failed to get backend URL from main process:', err);
    return 'http://16.171.63.109:3001';
  }
}

// IPC-backed database bridge. Each method invokes a handler registered in
// app/db.js, which runs against the same SQLite database as the Express API.
// The frontend prefers these local calls and falls back to HTTP when running
// in a plain browser (development) without Electron.
const db = {
  // Trades
  getTrades: (filters) => ipcRenderer.invoke('db:get-trades', filters || {}),
  addTrade: (data) => ipcRenderer.invoke('db:add-trade', data),
  updateTrade: (id, data) => ipcRenderer.invoke('db:update-trade', id, data),
  deleteTrade: (id) => ipcRenderer.invoke('db:delete-trade', id),

  // Journal
  getJournal: () => ipcRenderer.invoke('db:get-journal'),
  addJournalEntry: (data) => ipcRenderer.invoke('db:add-journal-entry', data),

  // Trading Plan
  getPlan: () => ipcRenderer.invoke('db:get-plan'),
  savePlan: (data) => ipcRenderer.invoke('db:save-plan', data),

  // Stats
  getStats: (filters) => ipcRenderer.invoke('db:get-stats', filters || {}),

  // Settings
  getSetting: (key) => ipcRenderer.invoke('db:get-setting', key),
  saveSetting: (key, value) => ipcRenderer.invoke('db:save-setting', key, value),

  // Chat Messages
  getChatMessages: () => ipcRenderer.invoke('db:get-chat-messages'),
  addChatMessage: (data) => ipcRenderer.invoke('db:add-chat-message', data),
  clearChatMessages: () => ipcRenderer.invoke('db:clear-chat-messages'),
};

// Expose a minimal, safe API to the renderer process.
// This avoids enabling full Node.js integration in the frontend.
contextBridge.exposeInMainWorld('electronAPI', {
  // Backend base URL used by the renderer when running as a packaged app.
  backendUrl: getBackendUrl(),
  // Local SQLite access via IPC (same database as the Express API).
  db,
});
