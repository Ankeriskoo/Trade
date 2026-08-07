const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');

// Fix GPU cache errors ("Unable to move the cache: Access is denied") on
// Windows by disabling the GPU shader/program disk cache. This is safe for
// a dashboard-style app that doesn't render WebGL or heavy 3D content.
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-gpu-program-cache');

// Explicit cache path under userData so Chromium never tries to write to
// a locked or non-existent directory.
app.setPath('cache', path.join(app.getPath('userData'), 'Cache'));

// Set database path to user data directory before requiring the server.
// Packaged apps cannot reliably write to the install directory.
process.env.DB_PATH = path.join(app.getPath('userData'), 'trading.db');

// Expose the backend URL to the renderer through an IPC channel. This is
// more reliable than environment variables or command-line arguments.
// preload.js uses sendSync(), so register an `on` handler (sendSync needs
// event.returnValue, not a promise-based handle).
ipcMain.on('get-backend-url', (event) => {
  event.returnValue = BACKEND_URL;
});

// Backend URL points to the remote AWS server by default.
// Override with BACKEND_URL env var for local development.
const REMOTE_BACKEND = 'http://16.171.63.109:3001';
let BACKEND_URL = process.env.BACKEND_URL || REMOTE_BACKEND;
let BACKEND_PORT = process.env.BACKEND_PORT || process.env.PORT || 3001;

let mainWindow = null;

function getLogPath() {
  return path.join(app.getPath('userData'), 'trading-tracker.log');
}

function log(message) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(getLogPath(), `${line}\n`);
  } catch (err) {
    // Ignore logging errors
  }
}

function waitForBackend(url, serverEvents, timeout = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    let activeReq = null;
    let finished = false;

    const cleanup = () => {
      if (activeReq && !activeReq.destroyed) {
        activeReq.destroy();
        activeReq = null;
      }
    };

    const fail = (err) => {
      if (finished) return;
      finished = true;
      if (removeStartupListener) removeStartupListener();
      cleanup();
      reject(err);
    };

    const retryOrFail = (err) => {
      if (finished) return;
      cleanup();
      if (Date.now() - start > timeout) {
        fail(new Error(`Backend did not become ready at ${url}`));
      } else {
        setTimeout(tryConnect, 300);
      }
    };

    const tryConnect = () => {
      if (finished) return;
      activeReq = http.get(url, { timeout: 500 }, (res) => {
        // Always consume the response so the socket can be released.
        res.resume();
        if (res.statusCode >= 200 && res.statusCode < 300) {
          if (!finished) {
            finished = true;
            if (removeStartupListener) removeStartupListener();
            cleanup();
            resolve();
          }
        } else {
          log(`Health check returned status ${res.statusCode}`);
          retryOrFail();
        }
      });

      activeReq.on('error', (err) => {
        log(`Health check error: ${err.message}`);
        retryOrFail(err);
      });

      activeReq.on('timeout', () => {
        log('Health check request timed out');
        retryOrFail(new Error('Request timeout'));
      });
    };

    // If the server signals a startup failure (e.g. port in use), fail
    // immediately instead of waiting for the health check timeout.
    let removeStartupListener = null;
    if (serverEvents) {
      const onStartupError = (err) => {
        log(`Backend startup failure: ${err.message}`);
        fail(new Error(`Backend failed to start: ${err.message}`));
      };
      serverEvents.once('startup-error', onStartupError);
      removeStartupListener = () => {
        serverEvents.off('startup-error', onStartupError);
      };
    }

    tryConnect();
  });
}

function waitForBackendStartup(backend, timeout = 15000) {
  return new Promise((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      reject(new Error('Backend did not start within the timeout'));
    }, timeout);

    backend.serverEvents.once('ready', (port) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(port);
    });

    backend.serverEvents.once('startup-error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function createMainWindow(serverEvents, frontendUrl) {
  // Always load the frontend from a local (trustworthy) origin.
  // The frontend URL is either the local Express server (packaged) or Vite dev
  // server (development). API calls go to BACKEND_URL set by the preload.
  // Resolve it BEFORE the health check below so local-only mode (where no
  // explicit URL is passed) never probes an undefined host.
  if (!frontendUrl) {
    frontendUrl = app.isPackaged ? BACKEND_URL : 'http://127.0.0.1:5173';
  }

  // Wait for the local server that serves the frontend to be ready.
  // serverEvents is null only when connecting to a remote backend without
  // a local server; in that case we still validate the backend is reachable.
  if (serverEvents) {
    log(`Waiting for local backend at ${frontendUrl}/health`);
    await waitForBackend(`${frontendUrl}/health`, serverEvents);
  } else {
    log(`Waiting for backend at ${BACKEND_URL}/health`);
    await waitForBackend(`${BACKEND_URL}/health`, null);
  }
  log('Backend is ready');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    }
  });

  // Log renderer warnings/errors in the main process log for easier debugging.
  // Levels: 0 = verbose, 1 = info, 2 = warning, 3 = error
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    if (level >= 2) {
      log(`[renderer:${level === 3 ? 'error' : 'warn'}] ${message} (${sourceId}:${line})`);
    }
  });

  // If the renderer process crashes or is killed, show a useful error and
  // open DevTools so the actual cause can be inspected.
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    handleRendererCrash(details);
    openDevToolsForDiagnostics(mainWindow);
  });

  // Log when a page load fails and surface it as an error. Open DevTools so
  // the user/developer can see the exact failure reason.
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    log(`Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`);
    openDevToolsForDiagnostics(mainWindow);
    handleStartupError(new Error(`Failed to load page: ${errorDescription}`));
  });

  log(`Loading frontend from ${frontendUrl}`);
  await mainWindow.loadURL(frontendUrl);
}

function handleStartupError(err) {
  log(`Startup error: ${err.message}`);
  console.error('Failed to start Trading Tracker:', err);
  const isPortInUse = err.message?.includes('EADDRINUSE') || err.message?.includes('listen');
  const message = isPortInUse
    ? `Port ${BACKEND_PORT} is already in use. Please close the other application or set a different PORT.`
    : err.message || 'Could not start the application.';
  try {
    dialog.showErrorBox('Startup Error', `${message}\n\nLog file: ${getLogPath()}`);
  } catch (dialogErr) {
    console.error('Failed to show error dialog:', dialogErr);
  }
}

function handleRendererCrash(details) {
  const reason = typeof details === 'string' ? details : details?.reason || 'unknown';
  log(`Renderer process crashed: ${reason}`);
  try {
    dialog.showErrorBox('Renderer Error', `The application window crashed unexpectedly.\nReason: ${reason}\n\nLog file: ${getLogPath()}`);
  } catch (dialogErr) {
    console.error('Failed to show renderer error dialog:', dialogErr);
  }
}

function openDevToolsForDiagnostics(win) {
  try {
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.openDevTools({ mode: 'detach' });
    }
  } catch (err) {
    log(`Failed to open DevTools: ${err.message}`);
  }
}

// Catch any uncaught errors in the main process so the app doesn't silently hang.
process.on('uncaughtException', (err) => {
  log(`Uncaught exception: ${err.message}\n${err.stack}`);
  handleStartupError(err);
  setTimeout(() => app.quit(), 200);
});

process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  log(`Unhandled rejection: ${err.message}\n${err.stack}`);
  handleStartupError(err);
  setTimeout(() => app.quit(), 200);
});

app.whenReady()
  .then(() => {
    // Determine whether the API backend is remote (e.g. AWS) or local.
    // Regardless, we always start a local Express server to serve the static
    // frontend from a trustworthy (localhost) origin. This avoids HSTS /
    // upgrade-insecure-requests issues that plague non-localhost HTTP origins.
    const isRemote = BACKEND_URL && !BACKEND_URL.includes('localhost') && !BACKEND_URL.includes('127.0.0.1');

    // Validate the remote URL early so we fail fast on misconfiguration.
    if (isRemote) {
      log(`Remote API backend configured: ${BACKEND_URL}`);
      try {
        // eslint-disable-next-line no-new
        new URL(BACKEND_URL);
      } catch (urlErr) {
        handleStartupError(new Error(`Invalid remote backend URL: ${BACKEND_URL}`));
        app.quit();
        return;
      }
    }

    log('Electron ready, starting local frontend server...');
    log(`Database path: ${process.env.DB_PATH}`);

    // Always start the Express backend to serve the static frontend.
    // Native modules are resolved against the app's own node_modules.
    const serverPath = path.join(__dirname, 'server', 'index.js');
    log(`Server path: ${serverPath}`);

    // In packaged builds ask the OS for an available port so we never conflict
    // with another application or a previous instance of this app.
    if (app.isPackaged && !process.env.PORT) {
      process.env.PORT = '0';
    }

    let backend;
    try {
      backend = require(serverPath);
      log('Backend module loaded successfully');
    } catch (err) {
      log(`Failed to load backend module: ${err.message}`);
      handleStartupError(err);
      app.quit();
      return;
    }

    // Register IPC handlers backed by the SAME SQLite database used by the
    // Express server (shared module instance — single connection, no conflicts).
    try {
      const dbLayer = require('./db');
      dbLayer.registerDbHandlers();
      log('IPC database handlers registered');
    } catch (err) {
      log(`Failed to register IPC database handlers: ${err.message}`);
    }

    return waitForBackendStartup(backend, 15000)
      .then((port) => {
        BACKEND_PORT = String(port);

        if (isRemote) {
          // Load the frontend from the local server (trustworthy origin).
          // BACKEND_URL stays pointing to the remote API server so the preload
          // can expose it for API calls.
          const localUrl = `http://localhost:${BACKEND_PORT}`;
          // Validate the local URL we just constructed.
          try {
            // eslint-disable-next-line no-new
            new URL(localUrl);
          } catch (urlErr) {
            throw new Error(`Invalid local URL: ${localUrl}`);
          }
          process.env.BACKEND_PORT = BACKEND_PORT;
          process.env.BACKEND_URL = BACKEND_URL;
          log(`Local frontend: ${localUrl}, API backend: ${BACKEND_URL}`);
          return createMainWindow(backend.serverEvents, localUrl);
        }

        // Local-only mode: backend serves both frontend and API.
        BACKEND_URL = `http://localhost:${BACKEND_PORT}`;
        try {
          // eslint-disable-next-line no-new
          new URL(BACKEND_URL);
        } catch (urlErr) {
          throw new Error(`Invalid backend URL derived from server port: ${BACKEND_URL}`);
        }
        process.env.BACKEND_PORT = BACKEND_PORT;
        process.env.BACKEND_URL = BACKEND_URL;
        log(`Backend URL: ${BACKEND_URL}`);
        return createMainWindow(backend.serverEvents);
      });
  })
  .catch((err) => {
    handleStartupError(err);
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    // Local server is already running; no new serverEvents needed.
    createMainWindow(null).catch(handleStartupError);
  }
});
