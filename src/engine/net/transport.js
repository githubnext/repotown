// Also served as a standalone module to the presenter and included in the phone script.
// Keep the event bytes identical across transports; never replay an unacknowledged write.
/** @param {new (url: string) => Pick<WebSocket, "send" | "close"> & Partial<Pick<WebSocket, "readyState" | "onopen" | "onerror" | "onmessage" | "onclose">>} [Socket] */
async function roomTransport(url, token, signal, request = globalThis.fetch, Socket = globalThis.WebSocket) {
  const target = new URL(url, globalThis.location?.href);
  const headers = { authorization: `Bearer ${token}` };
  /** @type {RequestInit} */
  const options = { headers, signal, cache: "no-store", credentials: "omit" };
  const encode = new TextEncoder();
  const post = (op, body) => request(new URL(op, target).href, { ...options, method: "POST",
    headers: { ...headers, "content-type": "application/json" }, body });
  const timeout = 4000;
  signal.throwIfAborted();
  if (Socket && /^https?:$/.test(target.protocol)) {
    const connection = await new Promise(resolve => {
      const address = new URL(target);
      address.protocol = target.protocol === "https:" ? "wss:" : "ws:";
      let ws;
      try { ws = new Socket(address.href); } catch { return resolve(null); }
      let stream, ready = false, ended = false, seq = 0;
      const pending = new Map();
      const body = new ReadableStream({ start(c) { stream = c; } });
      function stop() {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
        ws.close();
        stream.close();
        for (const { reject } of pending.values()) reject(new Error("Room socket closed"));
        pending.clear();
        resolve(null);
      }
      let timer = setTimeout(stop, timeout);
      signal.addEventListener("abort", stop, { once: true });
      ws.onopen = () => { if (!ended) ws.send(token); };
      ws.onclose = ws.onerror = stop;
      ws.onmessage = ({ data }) => {
        if (ended) return;
        if (typeof data !== "string") return stop();
        if (data.startsWith("{")) {
          let reply;
          try { reply = JSON.parse(data); } catch { return stop(); }
          if (!Number.isInteger(reply?.status) || reply.status < 200 || reply.status > 599) return stop();
          const { id, status, result, retry } = reply;
          const response = new Response(JSON.stringify(result), { status, headers: retry ? { "Retry-After": retry } : {} });
          if (!ready) { resolve(response); return stop(); }
          pending.get(id)?.resolve(response);
          pending.delete(id);
          return;
        }
        if (!ready && !data.startsWith("retry:")) return stop();
        clearTimeout(timer);
        timer = setTimeout(stop, 45000);
        stream.enqueue(encode.encode(data));
        if (ready) return;
        ready = true;
        resolve({ ok: true, status: 200, body, post(op, text) {
          return new Promise((resolve, reject) => {
            if (ended || ws.readyState !== 1) return reject(new Error("Room socket closed"));
            const id = ++seq;
            ws.send(`${id} ${op}\n${text}`);
            pending.set(id, { resolve, reject });
          });
        } });
      };
    });
    if (connection) return connection;
    signal.throwIfAborted();
  }

  // A buffering proxy can return SSE headers without ever delivering the first event.
  const sse = new AbortController();
  const abort = () => sse.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, timeout);
  try {
    const response = await request(target.href, { ...options, headers: { ...headers, accept: "text/event-stream" }, signal: sse.signal });
    if (!response.ok && ![405, 406, 500, 501, 502, 504].includes(response.status)) return response;
    const type = response.headers.get("content-type");
    if (response.ok && response.body && (!type || type.startsWith("text/event-stream"))) {
      const reader = response.body.getReader();
      const first = await reader.read();
      if (!first.done) {
        const body = new ReadableStream({
          start(c) { c.enqueue(first.value); },
          async pull(c) {
            const next = await reader.read();
            if (next.done) c.close();
            else c.enqueue(next.value);
          },
        });
        return { ok: true, status: 200, body, post };
      }
    }
  } catch (error) {
    if (signal.aborted) throw error;
  } finally {
    clearTimeout(timer);
  }
  sse.abort();
  signal.removeEventListener("abort", abort);
  signal.throwIfAborted();
  let key = "new";
  const poll = () => request(target.href, { ...options, headers: { ...headers, "X-Room-Poll": key } });
  const first = await poll();
  if (!first.ok) return first;
  key = first.headers.get("X-Room-Poll");
  if (!key) throw new Error("Room long polling unavailable");
  signal.addEventListener("abort", () => {
    request(target.href, { ...options, signal: undefined, headers: { ...headers, "X-Room-Poll": key, "X-Room-Close": "1" } })
      .catch(() => { /* disconnected subscriptions expire on the server */ });
  }, { once: true });
  const body = new ReadableStream({
    async start(c) { c.enqueue(encode.encode(await first.text())); },
    async pull(c) {
      const response = await poll();
      if (!response.ok) throw new Error(`Room poll failed (${response.status})`);
      c.enqueue(encode.encode(await response.text()));
    },
  });
  return { ok: true, status: 200, body, post };
}

export default roomTransport;
