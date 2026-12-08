/**
 * Network + Auto-Reconnecting WebSocket Delta Client (`ui/net.js`).
 */

export async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { text }; }
  if (!res.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
  return data;
}

export class DeltaSocket {
  constructor(onMessage) {
    this.onMessage = onMessage;
    this.projectId = null;
    this.ws = null;
    this.closed = false;
    this.reconnectTimer = null;
  }

  connect(projectId) {
    this.projectId = projectId || null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: "subscribe", projectId: this.projectId }));
      } catch {}
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }
    this._open();
  }

  _open() {
    if (this.closed) return;
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try { old.close(); } catch {}
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const q = this.projectId ? `?project=${encodeURIComponent(this.projectId)}` : "";
    const ws = new WebSocket(`${proto}//${location.host}/ws${q}`);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      if (this.projectId) {
        try {
          ws.send(JSON.stringify({ type: "subscribe", projectId: this.projectId }));
        } catch {}
      }
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(ev.data);
        this.onMessage(msg);
      } catch {}
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      this.ws = null;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this._open(), 1200);
    };
    ws.onerror = () => {};
  }

  close() {
    this.closed = true;
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try { old.close(); } catch {}
    }
  }
}
