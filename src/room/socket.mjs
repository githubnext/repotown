import { createHash } from "node:crypto";

// Browsers answer our pings and never ping on their own, so a small control-frame budget only stops floods.
const CONTROL_BURST = 8, CONTROL_REFILL = 1, MAX_PONG_BACKLOG = 64 * 1024;

// RFC 6455, text messages only, no extensions. Bound the whole message, including continuations.
export function acceptSocket(req, socket, head, limit, receive) {
  const key = req.headers["sec-websocket-key"];
  if (req.method !== "GET" || req.headers.upgrade?.toLowerCase() !== "websocket" ||
      req.headers["sec-websocket-version"] !== "13" || !/^[A-Za-z0-9+/]{22}==$/.test(key)) return socket.destroy();
  const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const authTimer = setTimeout(() => socket.destroy(), 5000);
  socket.once("close", () => clearTimeout(authTimer));
  socket.on("timeout", () => socket.destroy());
  socket.on("error", () => socket.destroy());
  socket.on("end", () => socket.destroy());
  function write(text, opcode = 1) {
    if (!socket.writable) return;
    const data = Buffer.from(text), n = data.length;
    const header = Buffer.alloc(n < 126 ? 2 : n <= 65535 ? 4 : 10);
    header[0] = 128 | opcode;
    header[1] = n < 126 ? n : n <= 65535 ? 126 : 127;
    if (header.length === 4) header.writeUInt16BE(n, 2);
    if (header.length === 10) header.writeBigUInt64BE(BigInt(n), 2);
    socket.write(Buffer.concat([header, data]));
  }
  let awaitingPong = false;
  const peer = {
    get writableLength() { return socket.writableLength; },
    write(text) {
      if (text === ": ping\n\n") {
        if (awaitingPong) return socket.destroy();
        awaitingPong = true;
        write(Buffer.alloc(0), 9);
      }
      write(text);
    },
    destroy: () => socket.destroy(),
    end(text) {
      if (text) write(text);
      write(Buffer.alloc(0), 8);
      socket.end();
      socket.setTimeout(1000);
    },
    onClose(fn) {
      clearTimeout(authTimer);
      socket.once("close", fn);
    },
  };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = Buffer.alloc(0), fragments = [], size = 0, controls = CONTROL_BURST, controlAt = Date.now();
  function read(chunk) {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    while (buffer.length >= 2 && socket.writable) {
      const fin = buffer[0] & 128, op = buffer[0] & 15, len = buffer[1] & 127;
      if ((buffer[0] & 112) || !(buffer[1] & 128) || (op >= 8 && (!fin || len > 125))) return socket.destroy();
      const offset = len < 126 ? 2 : len === 126 ? 4 : 10;
      if (buffer.length < offset + 4) return;
      const n = len < 126 ? len : len === 126 ? buffer.readUInt16BE(2) : Number(buffer.readBigUInt64BE(2));
      if ((len === 126 && n < 126) || (len === 127 && n < 65536) || (op < 8 && size + n > limit)) return socket.destroy();
      if (buffer.length < offset + 4 + n) return;
      const data = buffer.subarray(offset + 4, offset + 4 + n);
      for (let i = 0; i < n; i++) data[i] ^= buffer[offset + (i & 3)];
      buffer = buffer.subarray(offset + 4 + n);
      if (op === 8) return peer.end();
      if (op >= 9) {
        const now = Date.now();
        controls = Math.min(CONTROL_BURST, controls + ((now - controlAt) / 1000) * CONTROL_REFILL);
        controlAt = now;
        if (--controls < 0) return socket.destroy();
      }
      if (op === 9) {
        if (socket.writableLength > MAX_PONG_BACKLOG) return socket.destroy();
        write(data, 10);
        continue;
      }
      if (op === 10) { awaitingPong = false; continue; }
      if (op !== (fragments.length ? 0 : 1) || fragments.length >= 1024) return socket.destroy();
      fragments.push(data);
      size += n;
      if (!fin) continue;
      let text;
      try { text = decoder.decode(Buffer.concat(fragments, size)); } catch { return socket.destroy(); }
      fragments = [];
      size = 0;
      receive(peer, text);
    }
  }
  socket.on("data", read);
  if (head.length) read(head);
}
