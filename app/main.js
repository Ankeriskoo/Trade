const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const http = require('http');
const { BACKEND_URL, BACKEND_PORT } = require('./config');

// Set database path to user data directory before requiring the server.
// Packaged apps cannot reliably write to the install directory.
process.env.DB_PATH = path.join(app.getPath('userData'), 'trading.db');

let splashWindow = null;
let mainWindow = null;

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 400,
    height: 300,
    center: true,
    frame: false,
    alwaysOnTop: true,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    skipTaskbar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
    splashWindow = null;
  }
}

function waitForBackend(url, timeout = 10000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const retryOrFail = () => {
      if (Date.now() - start > timeout) {
        reject(new Error(`Backend did not become ready at ${url}`));
      } else {
        setTimeout(tryConnect, 300);
      }
    };

    const tryConnect = () => {
      http.get(url, { timeout: 500 }, (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          retryOrFail();
        }
      }).on('error', retryOrFail);
    };

    tryConnect();
  });
}

async function createMainWindow() {
  await waitForBackend(`${BACKEND_URL}/health`);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.once('ready-to-show', () => {
    closeSplashWindow();
    mainWindow.show();
  });

  try {
    if (app.isPackaged) {
      await mainWindow.loadFile(path.join(__dirname, 'client', 'dist', 'index.html'));
    } else {
      await mainWindow.loadURL('http://localhost:5173');
    }
  } catch (err) {
    closeSplashWindow();
    throw err;
  }
}

function handleStartupError(err) {
  console.error('Failed to start Trading Tracker:', err);
  closeSplashWindow();
  const isPortInUse = err.message?.includes('EADDRINUSE') || err.message?.includes('listen');
  const message = isPortInUse
    ? `Port ${BACKEND_PORT} is already in use. Please close the other application or set a different PORT.`
    : err.message || 'Could not start the application.';
  dialog.showErrorBox('Startup Error', message);
}

app.whenReady()
  .then(() => {
    createSplashWindow();

    // Start the Express backend inside the ready handler so startup errors can be
    // reported to the user instead of crashing the process at module load time.
    const serverPath = app.isPackaged
      ? path.join(__dirname, 'server', 'index.js')
      : path.join(__dirname, '..', 'server', 'index.js');
    try {
      require(serverPath);
    } catch (err) {
      handleStartupError(err);
      app.quit();
      return;
    }

    return createMainWindow();
  })
  .catch(handleStartupError);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow().catch(handleStartupError);
  }
});
