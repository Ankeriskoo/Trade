const { contextBridge } = require('electron');
const { BACKEND_URL } = require('./config');

// Expose a minimal, safe API to the renderer process.
// This avoids enabling full Node.js integration in the frontend.
contextBridge.exposeInMainWorld('electronAPI', {
  // Backend base URL used by the renderer when running as a packaged app.
  backendUrl: BACKEND_URL,
});
