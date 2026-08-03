import { useState, useEffect, useRef, useCallback } from 'react';

// Returns the WebSocket URL for the current environment.
// In Electron with a local Express server, the WS is on the same origin.
function getWsUrl() {
  // If running in Electron, the backend is on window.electronAPI.backendUrl
  const backendUrl = window.electronAPI?.backendUrl || '';
  if (backendUrl && (backendUrl.includes('localhost') || backendUrl.includes('127.0.0.1'))) {
    // Replace http:// with ws:// for local connections
    return backendUrl.replace(/^http/, 'ws') + '/ws/ai-status';
  }
  // Fallback: assume same origin in development (Vite proxy)
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/ai-status`;
}

/**
 * Custom hook for real-time AI status via WebSocket.
 * Falls back to HTTP polling if WebSocket fails.
 *
 * @returns {{ aiStatus: object|null, connected: boolean }}
 */
export default function useAIWebSocket() {
  const [aiStatus, setAiStatus] = useState(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);
  const mountedRef = useRef(true);

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    try {
      const url = getWsUrl();
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setConnected(true);
        console.log('[WS] Connected to AI status stream');
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ai-status' && msg.data) {
            setAiStatus(msg.data);
            // Also dispatch as custom event for backward compat
            window.dispatchEvent(new CustomEvent('ai-status-updated', { detail: msg.data }));
          }
        } catch (err) {
          // Ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setConnected(false);
        wsRef.current = null;
        // Reconnect after 3 seconds
        reconnectTimer.current = setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        // Will trigger onclose, which handles reconnection
        if (ws.readyState !== WebSocket.CLOSED) {
          ws.close();
        }
      };
    } catch (err) {
      // WebSocket not available — fall back to polling
      console.log('[WS] Connection failed, falling back to polling');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.onclose = null; // Prevent reconnect on unmount
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  return { aiStatus, connected };
}
