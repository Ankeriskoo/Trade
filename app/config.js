// Shared configuration for the Electron main process and preload script.
// Keep this file free of Node/Electron imports so it can be required safely.

const BACKEND_PORT = process.env.PORT || 3001;
const BACKEND_URL = `http://localhost:${BACKEND_PORT}`;

module.exports = {
  BACKEND_PORT,
  BACKEND_URL,
};
