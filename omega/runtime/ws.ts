/**
 * Zero-Dependency RFC 6455 WebSocket Hub (`omega/runtime/ws.ts`).
 *
 * Streams atomic `DomainEvent` deltas and live leaf-impulse output to UI clients
 * in <1ms over a single persistent loopback socket — zero HTTP polling.
 */

import crypto from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

export interface WsClient {
  id: string;
  socket: Duplex;
  projectId: string | null;
  alive: boolean;
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

export class WsHub {
  private readonly clients = new Set<WsClient>();
  private heartbeat: NodeJS.Timeout;

  constructor() {
    this.heartbeat = setInterval(() => {
      for (const c of this.clients) {
        if (c.socket.destroyed) {
          this.clients.delete(c);
          continue;
        }
        try {
          c.socket.write(encodeFrame(0x9, Buffer.alloc(0))); // ping
        } catch {
          this.clients.delete(c);
        }
      }
    }, 25000);
    this.heartbeat.unref();
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex): void {
    const key = req.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
    const url = new URL(req.url || "/ws", "http://127.0.0.1");
    const projectId = url.searchParams.get("project");

    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const client: WsClient = {
      id: crypto.randomBytes(6).toString("hex"),
      socket,
      projectId,
      alive: true,
    };
    this.clients.add(client);

    let buf = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let payloadLen = buf[1] & 0x7f;
        let offset = 2;
        if (payloadLen === 126) {
          if (buf.length < 4) return;
          payloadLen = buf.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buf.length < 10) return;
          payloadLen = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskLen = masked ? 4 : 0;
        if (buf.length < offset + maskLen + payloadLen) return;

        let payload = buf.subarray(offset + maskLen, offset + maskLen + payloadLen);
        if (masked) {
          const mask = buf.subarray(offset, offset + 4);
          const unmasked = Buffer.alloc(payloadLen);
          for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i & 3];
          payload = unmasked;
        }
        buf = buf.subarray(offset + maskLen + payloadLen);

        if (opcode === 0x8) {
          // close
          try { socket.write(encodeFrame(0x8, Buffer.alloc(0))); } catch { /* ignore */ }
          socket.end();
          this.clients.delete(client);
          return;
        } else if (opcode === 0x9) {
          // ping -> pong
          try { socket.write(encodeFrame(0xa, payload)); } catch { /* ignore */ }
        } else if (opcode === 0x1) {
          // client text message (e.g. subscribe to another project)
          try {
            const msg = JSON.parse(payload.toString("utf8")) as { type?: string; projectId?: string | null };
            if (msg.type === "subscribe") {
              client.projectId = msg.projectId ?? null;
            }
          } catch { /* ignore */ }
        }
      }
    });

    const cleanup = () => this.clients.delete(client);
    socket.on("close", cleanup);
    socket.on("error", cleanup);
    socket.on("end", cleanup);

    this.sendTo(client, { type: "hello", clientId: client.id, projectId });
  }

  sendTo(client: WsClient, data: unknown): void {
    if (client.socket.destroyed) {
      this.clients.delete(client);
      return;
    }
    try {
      const frame = encodeFrame(0x1, Buffer.from(JSON.stringify(data), "utf8"));
      client.socket.write(frame);
    } catch {
      this.clients.delete(client);
    }
  }

  broadcast(projectId: string | null, data: unknown): void {
    if (this.clients.size === 0) return;
    const frame = encodeFrame(0x1, Buffer.from(JSON.stringify(data), "utf8"));
    for (const c of this.clients) {
      if (projectId && c.projectId && c.projectId !== projectId) continue;
      if (c.socket.destroyed) {
        this.clients.delete(c);
        continue;
      }
      try {
        c.socket.write(frame);
      } catch {
        this.clients.delete(c);
      }
    }
  }

  count(): number {
    return this.clients.size;
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const c of this.clients) {
      try { c.socket.destroy(); } catch { /* ignore */ }
    }
    this.clients.clear();
  }
}
