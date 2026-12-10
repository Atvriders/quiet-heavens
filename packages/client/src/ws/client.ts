export type WorldSocketMessage = Record<string, unknown> & { t: string };

/** WebSocket client with reconnect and backoff (C-WS). */
export class WorldSocket {
  private ws: WebSocket | null = null;
  private closed = false;
  private backoff = 500;
  private handlers = new Set<(msg: WorldSocketMessage) => void>();

  constructor(private worldId: string) {}

  connect(): void {
    if (this.closed) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?world=${this.worldId}`);
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 500;
    };
    ws.onmessage = (ev) => {
      let msg: WorldSocketMessage;
      try {
        msg = JSON.parse(String(ev.data)) as WorldSocketMessage;
      } catch {
        return;
      }
      for (const h of this.handlers) h(msg);
    };
    ws.onclose = () => {
      this.ws = null;
      if (this.closed) return;
      setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(15_000, Math.round(this.backoff * 1.7));
    };
  }

  subscribe(cb: (msg: WorldSocketMessage) => void): () => void {
    this.handlers.add(cb);
    return () => this.handlers.delete(cb);
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
    this.ws = null;
  }
}
