// Optional standalone presenter: multiplex room channels over one connection.
(function (root, factory) {
  if (root.CracktroRoom?.pipe || root.RepoTownRoom?.pipe) return;
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RepoTownRoom = api;
})(globalThis, function (root) {
  "use strict";
  const API = "/.repotown/room/api/";
  const TOKEN_KEY = "repotown.room.host";
  const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
  const RECENT = 24;
  const LOCKED_POLL_MS = 3000;
  const PIPE = /^[a-z][a-z0-9_.-]{0,31}$/;
  const PIPE_BATCH = 960 * 1024; // UTF-8 bytes of JSON per pipe POST, under the server's 1 MiB body limit
  const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;
  const SVG = "http://www.w3.org/2000/svg";
  const AVATARS = "https://avatars.githubusercontent.com/";
  const SELF_URL = (() => { try { return root.document?.currentScript?.src || ""; } catch { return ""; } })();
  const MASCOTS = ["mona", "ducky"];
  const doc = root.document;

  const CSS = `
.crr-pill { position: fixed; top: max(12px, env(safe-area-inset-top)); right: calc(24px + env(safe-area-inset-right, 0px)); z-index: 5;
  display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px 0 12px; border: 1px solid var(--ui-line, #3d444d);
  border-radius: 17px; background: var(--ui-bg, #151b23cc); color: #f0f6fc; font: 600 14px/1 var(--mono, ui-monospace, Menlo, monospace);
  cursor: pointer; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); transition: border-color .2s; }
.crr-pill:hover { border-color: #4493f8; }
.crr-pill:focus-visible { outline: 2px solid #4493f8; outline-offset: 2px; }
.crr-pill svg { width: 12px; height: 12px; flex: none; }
.crr-pill circle { fill: #4493f8; stroke: #4493f8; stroke-width: 2; }
.crr-pill[data-status="offline"] circle, .crr-pill[data-status="connecting"] circle { fill: none; stroke: #9198a1; }
.crr-pill[data-status="offline"], .crr-pill[data-status="connecting"] { color: #9198a1; }
.crr-pill[data-status="locked"] circle { fill: none; }
@media print { .crr-pill { display: none !important; } }
.crr-join { width: min(1180px, calc(100vw - 48px)); max-width: none; max-height: calc(100vh - 48px); padding: 0; overflow: auto;
  border: 1px solid #3d444d; border-radius: 16px; background: #0d1117; color: #f0f6fc; font: 400 18px/1.4 var(--sans, system-ui, sans-serif); }
.crr-join::backdrop { background: #010409d9; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); }
.crr-join-body { display: grid; grid-template-columns: auto minmax(280px, 1fr); gap: 48px; align-items: center; padding: 44px 48px 24px; }
.crr-qr { display: block; width: min(62vh, 50vw); height: auto; border-radius: 12px; background: #fff; }
.crr-qr rect { fill: #fff; }
.crr-qr path { fill: #000; }
.crr-join h2 { margin: 0 0 20px; font: 700 48px/1.1 var(--display, var(--sans, system-ui, sans-serif)); }
.crr-label { margin: 18px 0 4px; font: 600 15px/1.2 var(--mono, ui-monospace, Menlo, monospace); color: #9198a1; letter-spacing: .04em; text-transform: uppercase; }
.crr-url, .crr-code { margin: 0; font: 600 26px/1.3 var(--mono, ui-monospace, Menlo, monospace); overflow-wrap: anywhere; }
.crr-url { color: #4493f8; }
.crr-code { font-size: 44px; letter-spacing: .12em; }
.crr-paused { margin: 6px 0 0; color: #f0883e; font-size: 16px; }
.crr-hint { margin: 0; max-width: 46ch; color: #9198a1; }
.crr-join.crr-locked :is(.crr-qr, .crr-joinonly), .crr-join:not(.crr-locked) .crr-hint { display: none; }
.crr-join.crr-locked { width: min(680px, calc(100vw - 48px)); }
.crr-join.crr-locked .crr-join-body { grid-template-columns: 1fr; }
.crr-count { display: flex; align-items: baseline; gap: 12px; margin: 28px 0 0; }
.crr-count strong { font: 700 72px/1 var(--display, var(--sans, system-ui, sans-serif)); }
.crr-nicks { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 0; padding: 0; list-style: none; }
.crr-nicks li { display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px; border: 1px solid #3d444d; border-radius: 999px; background: #151b23; font-size: 17px; }
.crr-nicks li:has(img) { padding-left: 5px; }
.crr-nicks img { width: 24px; height: 24px; border-radius: 50%; background: #3d444d; }
.crr-nicks li.crr-more { border-style: dashed; color: #9198a1; }
.crr-actions { display: flex; justify-content: flex-end; gap: 12px; padding: 0 48px 32px; }
.crr-actions button { min-height: 40px; padding: 0 18px; border: 1px solid #3d444d; border-radius: 8px; background: #212830; color: #f0f6fc;
  font: 600 16px/1 var(--sans, system-ui, sans-serif); cursor: pointer; }
.crr-actions button:hover { border-color: #4493f8; }
.crr-actions button:focus-visible { outline: 2px solid #4493f8; outline-offset: 2px; }
.crr-actions .crr-close { background: #1f6feb; border-color: #1f6feb; }
.crr-status { margin: 0 auto 0 0; align-self: center; color: #9198a1; font-size: 16px; }
@media (max-height: 640px) and (min-width: 761px) {
  .crr-join-body { gap: 32px; padding: 24px 32px 12px; }
  .crr-qr { width: min(50vw, calc(100vh - 170px)); }
  .crr-join h2 { margin-bottom: 8px; font-size: 34px; }
  .crr-label { margin-top: 10px; }
  .crr-count { margin-top: 14px; }
  .crr-count strong { font-size: 48px; }
  .crr-actions { padding: 0 32px 20px; }
}
@media (max-width: 760px) {
  .crr-join-body { grid-template-columns: 1fr; gap: 24px; padding: 28px 24px 16px; }
  .crr-qr { width: min(70vw, 52vh); margin: 0 auto; }
  .crr-join h2 { font-size: 34px; }
  .crr-actions { padding: 0 24px 24px; }
}
:root[data-scheme="light"] .crr-pill { color: #1f2328; background: #ffffffe6; border-color: #d1d9e0; }
:root[data-scheme="light"] .crr-join { background: #ffffff; color: #1f2328; border-color: #d1d9e0; }
:root[data-scheme="light"] .crr-url { color: #0969da; }
:root[data-scheme="light"] .crr-paused { color: #bc4c00; }
:root[data-scheme="light"] .crr-nicks li { background: #f6f8fa; border-color: #d1d9e0; }
:root[data-scheme="light"] .crr-actions button { background: #f6f8fa; color: #1f2328; border-color: #d1d9e0; }
:root[data-scheme="light"] .crr-actions .crr-close { background: #0969da; border-color: #0969da; color: #ffffff; }
@media (prefers-reduced-motion: reduce) { .crr-pill { transition: none; } }
`;

  /** @type {Set<(state: any, status: string) => void>} */
  const listeners = new Set();
  let token = null,
    state = null,
    status = "off", // off (no room) | locked (room, no token) | connecting | live | offline | denied
    lockedCount = 0;

  function readToken() {
    if (!doc || !root.location) return null;
    const parts = root.location.hash.slice(1).split("&");
    const i = parts.findIndex(p => p.startsWith("room="));
    if (i >= 0) {
      let value = "";
      try {
        value = decodeURIComponent(parts[i].slice(5));
      } catch {}
      parts.splice(i, 1);
      try {
        if (TOKEN.test(value)) root.sessionStorage.setItem(TOKEN_KEY, value);
      } catch {}
      const rest = parts.filter(Boolean).join("&");
      root.history?.replaceState(root.history.state, "", root.location.pathname + root.location.search + (rest ? `#${rest}` : ""));
    }
    try {
      const saved = root.sessionStorage.getItem(TOKEN_KEY);
      return saved && TOKEN.test(saved) ? saved : null;
    } catch {
      return null;
    }
  }

  function emit() {
    for (const fn of listeners) {
      try {
        fn(state, status);
      } catch (error) {
        root.console?.error(error);
      }
    }
    render();
  }
  function accept(next) {
    if (!next || typeof next !== "object") return;
    if (state && typeof next.version === "number" && next.version < state.version) return;
    state = next;
  }
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  const auth = () => ({ authorization: `Bearer ${token}` });

  // The preview serves the shared room transport; older previews only support SSE.
  let post;
  function request(op, data) {
    const body = JSON.stringify(data);
    return post ? post(op, body) : fetch(`${API}${op}`, {
      method: "POST", cache: "no-store", headers: { ...auth(), "content-type": "application/json" }, body,
    });
  }
  // The stream carries the pipe channels this window owns (?pipe=a,b); changing them reopens it at once.
  async function connect() {
    const transport = await import("/.repotown/room/api/transport.js").then(m => m.default, () => null);
    let delay = 1000, busy = 0, restart = false;
    while (token) {
      if (!restart) {
        status = state ? "offline" : "connecting";
        emit();
      }
      restart = false;
      const mine = (stream = new AbortController()), chans = [...pipes.keys()];
      try {
        const url = `${API}events${chans.length ? `?pipe=${chans.join(",")}` : ""}`;
        const res = transport ? await transport(url, token, mine.signal)
          : await fetch(url, { headers: auth(), cache: "no-store", signal: mine.signal });
        if (mine.signal.aborted) continue;
        if (res.status === 401) {
          deny();
          return;
        }
        if (res.status === 409 && chans.length) {
          // A channel this window owned stays held by its previous stream until the server notices that it closed:
          // retry briefly. Then another window owns a channel: refuse the pipes this window just asked for.
          const fresh = chans.filter(ch => !pipes.get(ch).live);
          const error = new Error(`RepoTownRoom: ${(await res.json().catch(() => ({}))).error || "pipe channel in use"}`);
          if (fresh.length < chans.length && busy++ < 8) {
            await sleep(250);
            restart = true;
            continue;
          }
          busy = 0;
          for (const ch of fresh) {
            const p = pipes.get(ch);
            pipes.delete(ch);
            call(p.handlers.error, error);
          }
          if (fresh.length) continue;
          throw error;
        }
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        post = res.post;
        for (const ch of chans) {
          const p = pipes.get(ch);
          p.live = true;
          if (p.queue.length) drain(ch, p);
        }
        delay = 1000;
        busy = 0;
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value.replace(/\r\n?/g, "\n");
          for (let end; (end = buffer.indexOf("\n\n")) >= 0;) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const lines = block.split("\n"), type = lines.find(l => l.startsWith("event:"))?.slice(6).trim() || "message";
            const data = lines.filter(l => l.startsWith("data:")).map(l => l.slice(5).replace(/^ /, "")).join("\n");
            if (!data) continue;
            if (type === "pipe") {
              route(JSON.parse(data));
              continue;
            }
            if (type !== "message") continue;
            accept(JSON.parse(data));
            status = "live";
            emit();
          }
        }
      } catch {}
      post = null;
      // Frames in flight on the old stream are lost: every participant link on its channels starts over.
      for (const ch of chans) if (pipes.has(ch)) call(pipes.get(ch).handlers.reset);
      if (!token) return;
      // pipe() and close() abort the stream to reopen it with the new channel list
      if (mine.signal.aborted) {
        restart = true;
        continue;
      }
      status = "offline";
      emit();
      await sleep(delay);
      delay = Math.min(delay * 2, 10000);
    }
  }
  function deny() {
    token = null;
    for (const p of pipes.values()) call(p.handlers.error, new Error("RepoTownRoom: presenter token rejected"));
    pipes.clear();
    state = null;
    status = "denied";
    try {
      root.sessionStorage.removeItem(TOKEN_KEY);
    } catch {}
    root.console?.warn("RepoTownRoom: the room rejected the presenter token; open the presenter URL printed by node src/runtime/serve.mjs --room");
    closeJoin();
    emit();
  }

  /** Sends a presenter command (rotate, kick) and returns the new room state. */
  async function command(body) {
    if (!token) throw new Error("RepoTownRoom: no presenter token; open the presenter URL printed by node src/runtime/serve.mjs --room");
    const res = await request("command", body);
    if (res.status === 401) {
      deny();
      throw new Error("RepoTownRoom: presenter token rejected");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`RepoTownRoom: ${data.error || `HTTP ${res.status}`}`);
    accept(data);
    emit();
    return data;
  }

  // ---------- pipe ----------
  /** @type {Map<string, { handlers: any, live: boolean, queue: [string, string][], busy: boolean }>} */
  const pipes = new Map();
  const encoder = new TextEncoder();
  const utf8 = s => encoder.encode(s).length;
  let stream = null;
  function call(fn, ...args) {
    try {
      fn?.(...args);
    } catch (error) {
      root.console?.error(error);
    }
  }
  function route(event) {
    const p = event && typeof event.ch === "string" ? pipes.get(event.ch) : null;
    if (!p || typeof event.from !== "string") return;
    if (event.closed) call(p.handlers.leave, event.from);
    else if (Array.isArray(event.data)) for (const frame of event.data) if (typeof frame === "string") call(p.handlers.message, event.from, frame);
  }
  // One batch in flight per channel keeps frames in order; everything queued meanwhile goes in the next one.
  async function drain(ch, p) {
    if (p.busy || !p.live) return;
    p.busy = true;
    while (p.queue.length && pipes.get(ch) === p && token) {
      let size = 0, n = 0;
      // Measure each message as it is sent: JSON escaping and UTF-8 can make it much larger than the frame string.
      for (; n < p.queue.length; n++) {
        const len = utf8(JSON.stringify(p.queue[n])) + 1;
        if (n && size + len > PIPE_BATCH) break;
        size += len;
      }
      const messages = p.queue.splice(0, n);
      let gone;
      try {
        const res = await request("pipe", { ch, messages });
        if (res.status === 401) {
          deny();
          break;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        ({ gone } = await res.json());
      } catch {
        gone = messages.map(m => m[0]);
      }
      for (const id of new Set(gone)) call(p.handlers.leave, id);
    }
    p.busy = false;
  }
  /**
   * Owns pipe channel `ch` for this window: handlers.message(from, frame) receives each participant frame,
   * handlers.leave(from) says a participant's link is gone (it left, was removed or frames were lost),
   * handlers.reset() says every link is gone (the stream reconnected) and handlers.error(err) that the channel was
   * refused. Returns { send(to, frame), close() }. Frames are strings; the room never reads them.
   */
  function pipe(ch, handlers = {}) {
    if (!token) throw new Error("RepoTownRoom: no presenter token; open the presenter URL printed by node src/runtime/serve.mjs --room");
    if (typeof ch !== "string" || !PIPE.test(ch)) throw new Error("RepoTownRoom: pipe channel must be 1-32 lowercase letters, digits, '_', '.' or '-', starting with a letter");
    if (pipes.has(ch)) throw new Error(`RepoTownRoom: this window already pipes channel ${ch}`);
    const p = { handlers, live: false, queue: [], busy: false };
    pipes.set(ch, p);
    stream?.abort();
    return {
      send(to, frame) {
        if (pipes.get(ch) !== p || typeof to !== "string" || typeof frame !== "string") return false;
        p.queue.push([to, frame]);
        if (p.queue.length === 1) queueMicrotask(() => drain(ch, p));
        return true;
      },
      close() {
        if (pipes.get(ch) !== p) return;
        pipes.delete(ch);
        stream?.abort();
      },
    };
  }

  // ---------- presence pill and join dialog ----------
  let pill = null,
    pillText = null,
    dialog = null,
    view = null,
    channel = null,
    fromPeer = false,
    // dialog close events fire after the peer message is handled, so a peer-driven close is remembered until then
    peerClose = false;
  const el = (tag, attrs = {}, ...kids) => {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "onclick") node.addEventListener("click", v);
      else node.setAttribute(k, v);
    }
    node.append(...kids.filter(k => k != null));
    return node;
  };
  const svg = (tag, attrs = {}) => {
    const node = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  function mountUI() {
    if (pill || !doc?.body) return;
    doc.head.append(Object.assign(doc.createElement("style"), { id: "repotown-room-css", textContent: CSS }));
    const dot = svg("svg", { viewBox: "0 0 12 12", "aria-hidden": "true" });
    dot.append(svg("circle", { cx: 6, cy: 6, r: 4.5 }));
    pillText = el("span");
    pill = el("button", { class: "crr-pill", type: "button", "aria-haspopup": "dialog", "aria-controls": "repotown-room-join", onclick: e => {
      e.stopPropagation();
      openJoin();
    } }, dot, pillText);

    const qr = svg("svg", { class: "crr-qr", role: "img", "aria-label": "QR code that opens the join page", "shape-rendering": "crispEdges" });
    const qrPath = svg("path");
    qr.append(svg("rect", { x: -4, y: -4, width: "100%", height: "100%" }), qrPath);
    const url = el("p", { class: "crr-url" }), code = el("p", { class: "crr-code" });
    const paused = el("p", { class: "crr-paused", role: "status" });
    const hint = el("p", { class: "crr-hint" },
      "This window has no presenter link, so it cannot show the join code. Open the presenter URL printed by node src/runtime/serve.mjs --room in the terminal.");
    const count = el("strong"), countLabel = el("span");
    const nicks = el("ul", { class: "crr-nicks", "aria-label": "Recently joined" });
    const note = el("p", { class: "crr-status", role: "status" });
    const rotate = el("button", { type: "button", class: "crr-joinonly", title: "Issue a new join code; people already in the room stay in", onclick: () => {
      rotate.disabled = true;
      command({ op: "rotate" }).catch(error => root.console?.error(error)).finally(() => (rotate.disabled = false));
    } }, "New join code");
    const close = el("button", { class: "crr-close", type: "button", onclick: () => closeJoin() }, "Close");
    dialog = el("dialog", { id: "repotown-room-join", class: "crr-join", "aria-labelledby": "repotown-room-join-t" },
      el("div", { class: "crr-join-body" },
        qr,
        el("div", {},
          el("h2", { id: "repotown-room-join-t" }, "Join the room"),
          hint,
          el("div", { class: "crr-joinonly" },
            el("p", { class: "crr-label" }, "Scan the code or open"), url,
            el("p", { class: "crr-label" }, "Join code"), code, paused),
          el("p", { class: "crr-count", "aria-live": "polite" }, count, countLabel),
          nicks)),
      el("div", { class: "crr-actions" }, note, rotate, close));
    view = { qr, qrPath, url, code, paused, count, countLabel, nicks, note, close };
    dialog.addEventListener("keydown", e => e.stopPropagation());
    dialog.addEventListener("click", e => e.target === dialog && closeJoin());
    dialog.addEventListener("close", () => (peerClose ? (peerClose = false) : share(false)));
    if (typeof root.BroadcastChannel === "function") {
      channel = new root.BroadcastChannel(`repotown-room:${root.location.pathname}`);
      channel.onmessage = ({ data }) => {
        if (data?.t !== "join") return;
        fromPeer = true;
        try {
          data.open ? openJoin() : closeJoin();
        } finally {
          fromPeer = false;
        }
      };
    }
  }
  function share(open) {
    if (!fromPeer) channel?.postMessage({ t: "join", open });
  }

  function render() {
    if (!doc) return;
    const locked = status === "locked";
    if (!token && !locked) {
      pill?.remove();
      return;
    }
    mountUI();
    if (!pill) return;
    if (!pill.isConnected) doc.body.append(pill);
    if (!dialog.isConnected) doc.body.append(dialog);
    const n = locked ? lockedCount : state?.count ?? 0;
    const people = `${n} ${n === 1 ? "person" : "people"}`;
    pill.dataset.status = status;
    dialog.classList.toggle("crr-locked", locked);
    pillText.textContent = status === "live" || locked ? `${n} joined` : status === "connecting" ? "room…" : "room offline";
    pill.setAttribute("aria-label", status === "live"
      ? `Live room: ${people} joined. Open the join dialog`
      : locked ? `Live room: ${people} joined. This window has no presenter link`
      : `Live room ${status === "connecting" ? "connecting" : "offline, reconnecting"}. Open the join dialog`);
    if (locked) {
      view.count.textContent = String(n);
      view.countLabel.textContent = `${n === 1 ? "person" : "people"} joined`;
      view.nicks.replaceChildren();
      view.note.textContent = "";
      return;
    }
    if (!state?.join) return;
    const { qr, url, code } = state.join;
    const size = qr.size + 8;
    view.qr.setAttribute("viewBox", `-4 -4 ${size} ${size}`);
    view.qrPath.setAttribute("d", qr.path);
    view.qr.setAttribute("aria-label", `QR code that opens ${url.split("#")[0]}`);
    view.url.textContent = state.join.base.replace(/\/$/, "");
    view.code.textContent = typeof code === "string" ? `${code.slice(0, 3)} ${code.slice(3)}` : "";
    view.code.setAttribute("aria-label", typeof code === "string" ? `Join code ${[...code].join(" ")}` : "Join code");
    view.paused.textContent = state.join.paused
      ? "Too many wrong codes were typed, so typed codes are paused. Scan the QR code, or pick New join code."
      : "";
    view.count.textContent = String(n);
    view.countLabel.textContent = `${n === 1 ? "person" : "people"} joined${state.max ? ` (room for ${state.max})` : ""}`;
    const recent = state.participants.slice(-RECENT).reverse();
    view.nicks.replaceChildren(...recent.map(chip),
      ...(state.participants.length > RECENT ? [el("li", { class: "crr-more" }, `+${state.participants.length - RECENT} more`)] : []));
    view.note.textContent = status === "live" ? "" : "Reconnecting to the room server…";
  }

  function mascot(name) {
    try { return MASCOTS.includes(name) ? new URL(`assets/avatars/${name}.jpg`, SELF_URL || doc.baseURI).href : null; } catch { return null; }
  }

  function chip(p) {
    const src = p.anonymous ? mascot(p.login) : typeof p.avatar === "string" && p.avatar.startsWith(AVATARS) ? p.avatar : null;
    const face = src ? el("img", { src, alt: "", width: "24", height: "24", loading: "lazy", referrerpolicy: "no-referrer" }) : null;
    return el("li", {}, face, p.anonymous ? p.login.charAt(0).toUpperCase() + p.login.slice(1) : `@${p.login}`);
  }

  /** Opens the join dialog (QR code, URL, join code, who joined); a linked window opens it too. */
  function openJoin() {
    if (!token && status !== "locked") return false;
    render();
    if (!dialog || dialog.open) return !!dialog;
    dialog.showModal();
    if (!fromPeer) view.close.focus({ preventScroll: true });
    // initial focus may scroll a short window's dialog; the QR code comes first
    dialog.scrollTop = 0;
    share(true);
    return true;
  }
  /** Closes the join dialog here and in a linked window. */
  function closeJoin() {
    if (!dialog?.open) return;
    peerClose = fromPeer;
    dialog.close();
  }

  /** Calls `fn(state, status)` on every room update (and once now); returns a function that unsubscribes. */
  function on(fn) {
    listeners.add(fn);
    if (status !== "off") fn(state, status);
    return () => listeners.delete(fn);
  }

  if (doc && typeof fetch === "function") {
    token = readToken();
    const renderSoon = () => {
      if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", () => render(), { once: true });
      else render();
    };
    if (token) {
      status = "connecting";
      renderSoon();
      connect();
    } else if (/^https?:$/.test(root.location?.protocol || "") && LOOPBACK.test(root.location.host.replace(/:\d+$/, ""))) {
      watchLocked(renderSoon);
    }
  }

  // Without the token, the loopback preview server still says whether a room runs and how many joined (no secrets).
  async function watchLocked(first) {
    for (let shown = false; ;) {
      let next = null;
      try {
        const res = await fetch(`${API}status`, { cache: "no-store" });
        const data = res.ok ? await res.json() : null;
        if (data?.room === true && Number.isInteger(data.count)) next = data.count;
      } catch {}
      if (next === null && !shown) return;
      if (next !== null && (!shown || next !== lockedCount)) {
        lockedCount = next;
        status = "locked";
        if (!shown) first();
        else emit();
        shown = true;
      }
      await sleep(LOCKED_POLL_MS);
    }
  }

  return {
    /** The latest presenter view of the room (null without a presenter token or before the first update). */
    state: () => state,
    /** off (no room) | locked (room, no presenter token here) | connecting | live | offline (reconnecting) | denied (token rejected) */
    status: () => status,
    on,
    command,
    pipe,
    openJoin,
    closeJoin,
    /** True while the join dialog is open in this window. */
    joinOpen: () => !!dialog?.open,
  };
});
