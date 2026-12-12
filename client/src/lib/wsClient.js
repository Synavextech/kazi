function getOrCreateClientId() {
  try {
    let id = localStorage.getItem('hiremetoday_client_id');
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : `cid_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      localStorage.setItem('hiremetoday_client_id', id);
    }
    return id;
  } catch {
    return `cid_${Date.now()}`;
  }
}

function resolveWsUrl() {
  const clientId = getOrCreateClientId();
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?clientId=${encodeURIComponent(clientId)}`;
}

class HireMeTodayWsClient {
  constructor() {
    this.ws = null;
    this.listeners = new Map();
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.connected = false;
    this.manualClose = false;
    this.pendingQueue = [];
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.manualClose = false;
    const url = resolveWsUrl();

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this.reconnectAttempts = 0;
      this.emit('ws:status', { connected: true });

      while (this.pendingQueue.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(this.pendingQueue.shift());
      }

      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = setInterval(() => {
        this.send('ping', {});
      }, 25000);
    };

    this.ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (parsed?.event) {
          this.emit(parsed.event, parsed.payload);
        }
      } catch {
        // Ignore malformed frames
      }
    };

    this.ws.onclose = () => {
      this.connected = false;
      clearInterval(this.heartbeatTimer);
      this.emit('ws:status', { connected: false });
      if (!this.manualClose) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  reconnect() {
    this.disconnect();
    this.connect();
  }

  disconnect() {
    this.manualClose = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.heartbeatTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.connected = false;
  }

  scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    const delay = Math.min(1000 * Math.pow(1.6, this.reconnectAttempts), 15000);
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  send(event, payload = {}) {
    const frame = JSON.stringify({ event, payload });
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(frame);
    } else if (this.pendingQueue.length < 30 && event !== 'ping') {
      this.pendingQueue.push(frame);
    }
  }

  on(event, handler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(handler);
    return () => {
      this.listeners.get(event)?.delete(handler);
    };
  }

  emit(event, payload) {
    const handlers = this.listeners.get(event);
    if (!handlers) return;
    for (const fn of handlers) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[WS handler error:${event}]`, err);
      }
    }
  }
}

export const wsClient = new HireMeTodayWsClient();
