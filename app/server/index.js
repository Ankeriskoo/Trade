const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { EventEmitter } = require('events');
const helmet = require('helmet');
const compression = require('compression');
const { setCacheHeaders } = require('./cache-headers');
const wsBroadcast = require('./ws-broadcast');

const serverEvents = new EventEmitter();
const accountsRouter = require('./routes/accounts');
const tradesRouter = require('./routes/trades');
const statsRouter = require('./routes/stats');
const strategiesRouter = require('./routes/strategies');
const profileRouter = require('./routes/profile');
const tradingPlanRouter = require('./routes/trading-plan');
const aiBrainRouter = require('./routes/ai-brain');
const settingsRouter = require('./routes/settings');

const app = express();
// Use an explicit PORT env var when set. For packaged Electron builds the
// main process can request port 0 to bind to any free port, then read the
// actual port from server.address().
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "http://16.171.63.109:3001", "ws://localhost:*", "ws://127.0.0.1:*"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: null,
    },
  },
  crossOriginEmbedderPolicy: false,
  hsts: false,
}));

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(compression());

// Lightweight health check for Electron readiness probe
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Routes
app.use('/api/accounts', accountsRouter);
app.use('/api/trades', tradesRouter);
app.use('/api/stats', statsRouter);
app.use('/api/strategies', strategiesRouter);
app.use('/api/profile', profileRouter);
app.use('/api/trading-plan', tradingPlanRouter);
app.use('/api/ai-brain', aiBrainRouter);
app.use('/api/settings', settingsRouter);

// Serve static files from the client/dist folder (if present).
// On standalone API servers the frontend may not be deployed; skip gracefully.
const staticDir = path.join(__dirname, '..', 'client', 'dist');
const hasStatic = fs.existsSync(staticDir) && fs.existsSync(path.join(staticDir, 'index.html'));

if (hasStatic) {
  console.log(`Serving static frontend from ${staticDir}`);
  app.use(express.static(staticDir, {
    setHeaders: setCacheHeaders,
  }));

  // SPA fallback: all non-API routes return client/dist/index.html
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(staticDir, 'index.html'));
  });
} else {
  console.log(`Static frontend not found at ${staticDir} — running in API-only mode`);
}

const server = app.listen(PORT, () => {
  const address = server.address();
  const actualPort = address?.port || PORT;
  console.log(`Server running on http://localhost:${actualPort}`);
  serverEvents.emit('ready', actualPort);
});

server.on('error', (err) => {
  console.error(`Server failed to start on port ${PORT}:`, err.message);
  serverEvents.emit('startup-error', err);
  // In Electron the main process handles the error; do not exit here.
  // When running standalone, exit cleanly so the user sees the failure.
  if (!process.versions.electron) {
    process.exit(1);
  }
});

// Initialize WebSocket broadcast for real-time AI status
const aiBrain = require('./routes/ai-brain');
wsBroadcast.init(server, aiBrain.getStatusPayload);
aiBrain.setWsBroadcast(wsBroadcast);

module.exports = { app, server, serverEvents, wsBroadcast };
