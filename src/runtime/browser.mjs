import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, isAbsolute, join, normalize, relative, sep } from "node:path";
import createDebug from "../debug.mjs";

const dbg = createDebug("repotown:browser");

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

export function serve(root) {
  const server = createServer((req, res) => {
    let p;
    try {
      p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return res.writeHead(400).end();
    }
    if (p.endsWith("/")) p += "index.html";
    const file = normalize(join(root, p));
    // A bare startsWith(root) would also accept a sibling such as `<root>-secret`; %2f survives URL normalization.
    const rel = relative(root, file);
    if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`) || !existsSync(file)) return res.writeHead(404).end();
    try {
      res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }).end(readFileSync(file));
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok(server)));
}

export function findChrome(explicit) {
  const candidates = [
    explicit,
    process.env.CHROME_PATH,
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ];
  return candidates.find(c => c && existsSync(c));
}

// Minimal CDP client over --remote-debugging-pipe (fd 3 in, fd 4 out, NUL-delimited JSON).
// Every command fails after timeoutMs, so a Chrome that never answers cannot hang the run.
export function launch(chrome, extra, timeoutMs = 60000) {
  const profile = mkdtempSync(join(tmpdir(), "repotown-perf-"));
  const args = [
    "--headless=new",
    "--remote-debugging-pipe",
    "--no-sandbox",
    "--enable-unsafe-swiftshader",
    "--use-gl=swiftshader",
    "--ignore-gpu-blocklist",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--hide-scrollbars",
    "--disable-extensions",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--window-size=1920,1080",
    ...extra,
    "about:blank",
  ];
  dbg("launch %s (%d extra args, cdp timeout %dms)", chrome, extra.length, timeoutMs);
  const proc = spawn(chrome, args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let id = 0,
    buf = "",
    stderrHead = "",
    stderrTail = "";
  const pending = new Map(),
    listeners = [];
  proc.stderr.on("data", d => {
    const text = d.toString();
    const remaining = 4000 - stderrHead.length;
    stderrHead += text.slice(0, remaining);
    stderrTail = (stderrTail + text.slice(remaining)).slice(-4000);
  });
  proc.stdio[4].on("data", d => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\0")) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (msg.id && pending.has(msg.id)) {
        const { ok, fail, method } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? fail(new Error(`${method}: ${msg.error.message}`)) : ok(msg.result);
      } else if (msg.method) listeners.forEach(l => l(msg));
    }
  });
  let dead = null;
  const exited = new Promise(ok => proc.on("close", (code, signal) => ok({ code, signal })));
  proc.on("error", e => (dbg("chrome spawn error: %s", e.message), (dead = e)));
  proc.stdio[3].on("error", () => {});
  exited.then(({ code, signal }) => {
    dbg("chrome exited code=%s signal=%s", code, signal);
    const stderr = [stderrHead.trim(), stderrTail.trim()].filter(Boolean).join(" ... ").replace(/\s*\n\s*/g, " ");
    dead ??= new Error(`Chrome exited (${signal ? `signal ${signal}` : code}): ${stderr}`);
    pending.forEach(p => p.fail(dead));
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      if (dead) return fail(dead);
      const n = ++id;
      const timer = setTimeout(() => {
        pending.delete(n);
        dbg("cdp timeout: %s (no reply after %dms)", method, timeoutMs);
        fail(new Error(`${method}: no reply from Chrome after ${timeoutMs / 1000}s`));
      }, timeoutMs);
      pending.set(n, { ok: v => (clearTimeout(timer), ok(v)), fail: e => (clearTimeout(timer), fail(e)), method });
      const input = /** @type {import("node:stream").Writable} */ (proc.stdio[3]);
      input.write(JSON.stringify({ id: n, method, params, sessionId }) + "\0");
    });
  const close = async () => {
    if (!dead) await Promise.race([send("Browser.close").catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
    dbg("closing chrome (already dead: %s)", !!dead);
    proc.kill();
    await Promise.race([exited, new Promise(r => setTimeout(r, 2000))]);
    // Chrome helper processes can outlive the browser and briefly keep writing to the profile.
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  return { send, on: l => listeners.push(l), close };
}
