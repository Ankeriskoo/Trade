// WebSocket broadcast module — pushes AI status updates to all connected clients
// in real-time, eliminating the need for 30-second polling.

const { WebSocketServer } = require('ws');

let wss = null;
let broadcastInterval = null;
let getStatusFn = null;

// Clients connected
const clients = new Set();

function init(server, getAIStatusCallback) {
  wss = new WebSocketServer({ server, path: '/ws/ai-status' });
  getStatusFn = getAIStatusCallback;

  wss.on('connection', (ws, req) => {
    clients.add(ws);
    const clientIp = req.socket.remoteAddress;
    console.log(`[WS] Client connected (${clientIp}), total: ${clients.size}`);

    // Send initial status immediately
    sendCurrentStatus(ws);

    ws.on('close', () => {
      clients.delete(ws);
      console.log(`[WS] Client disconnected, total: ${clients.size}`);
    });

    ws.on('error', () => {
      clients.delete(ws);
    });
  });

  // Auto-broadcast every 5 seconds (instead of 30s polling)
  broadcastInterval = setInterval(broadcast, 5000);

  // Make sure the interval doesn't keep the process alive
  if (broadcastInterval.unref) {
    broadcastInterval.unref();
  }

  console.log('[WS] WebSocket server ready at /ws/ai-status');
}

async function sendCurrentStatus(ws) {
  if (!getStatusFn) return;
  try {
    const status = await getStatusFn();
    if (ws.readyState === 1) { // WebSocket.OPEN
      ws.send(JSON.stringify({ type: 'ai-status', data: status }));
    }
  } catch (err) {
    // Silently ignore — status endpoint may not be ready yet
  }
}

async function broadcast() {
  if (!getStatusFn || clients.size === 0) return;
  try {
    const status = await getStatusFn();
    const message = JSON.stringify({ type: 'ai-status', data: status });
    for (const ws of clients) {
      if (ws.readyState === 1) {
        ws.send(message);
      }
    }
  } catch (err) {
    // Silently ignore
  }
}

// Force an immediate broadcast (called after mutations like journal/lock/unlock)
function broadcastImmediate() {
  if (!getStatusFn) return;
  // Clear the interval timer and broadcast now, then resume
  broadcast();
}

// Send a custom event to all clients
function sendEvent(type, data) {
  const message = JSON.stringify({ type, data });
  for (const ws of clients) {
    if (ws.readyState === 1) {
      ws.send(message);
    }
  }
}

function getClientCount() {
  return clients.size;
}

function shutdown() {
  if (broadcastInterval) clearInterval(broadcastInterval);
  if (wss) wss.close();
}

module.exports = { init, broadcast, broadcastImmediate, sendEvent, getClientCount, shutdown };
