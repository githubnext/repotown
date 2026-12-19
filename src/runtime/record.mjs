import { createServer } from "node:http";
import { once } from "node:events";

// Five minutes at 24 fps; frames stay in memory as JPEGs until the recording stops.
export const MAX_FRAMES = 7200;
const KEY_INTERVAL = 2000;

/**
 * Records one page target as a WebM movie. Screencast frames follow real time between commands;
 * play() steps a ?cityTime clock and captures one frame per step, so movies stay smooth on slow renderers.
 * @param {{ send: (method: string, params?: object) => Promise<any>, on: (listener: (event: any) => void) => void, sessionId?: string, browser: { send: Function }, fps?: number }} options
 */
export function createRecorder({ send, on, sessionId, browser, fps = 24 }) {
  if (!Number.isInteger(fps) || fps < 1 || fps > 60) throw new Error("Expected fps between 1 and 60");
  const step = 1000 / fps;
  /** @type {{ data: string, t: number }[]} */
  let frames = [];
  let clock = 0, streaming = false, segment = 0, recording = false, playbackRate = 1;
  const broadcasts = [];
  on(({ sessionId: id, method, params }) => {
    if (id !== sessionId || method !== "Page.screencastFrame" || !streaming) return;
    void send("Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => {});
    // This runs in the CDP pipe's data handler, where a throw would crash the process; past the cap, drop frames.
    try { push(params.data, clock + performance.now() - segment); } catch { /* capped */ }
  });
  function push(data, t, force = false) {
    t = Math.round(t);
    const last = frames.at(-1);
    // Keep the newest picture when frames arrive faster than the movie's rate, so the final state is never lost.
    if (!force && last && t - last.t < step - 1) { last.data = data; return; }
    if (frames.length >= MAX_FRAMES) throw new Error(`Recording exceeds ${MAX_FRAMES} frames`);
    frames.push({ data, t });
  }
  const capture = async () => (await send("Page.captureScreenshot", { format: "jpeg", quality: 90 })).data;
  async function resume() {
    segment = performance.now();
    streaming = true;
    await send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1 });
  }
  async function pause() {
    if (!streaming) return;
    streaming = false;
    clock += performance.now() - segment;
    await send("Page.stopScreencast");
  }
  return {
    get recording() { return recording; },
    get frames() { return frames.length; },
    /** Start real-time capture from the current picture. */
    async start(rate = 1) {
      if (recording) throw new Error("Already recording");
      recording = true;
      frames = [];
      broadcasts.length = 0;
      playbackRate = rate;
      clock = 0;
      push(await capture(), 0);
      await resume();
      return { recording: true, fps };
    },
    get startedAt() { return segment; },
    async broadcast(text) {
      // Render in the preview's own module graph, without touching its DOM, focus or camera.
      const data = await evaluate(send, `(async headline => {
        const { pace } = await import("./engine/modules/broadcast.js");
        const { broadcastRenderer } = await import("./engine/modules/render/broadcast.js");
        const canvas = document.createElement("canvas");
        canvas.width = innerWidth;
        canvas.height = 88;
        const item = { template: "lower-third", placement: "bottom", headline };
        const [shot] = pace({ scenes: [{ graphics: [item] }] }, [{ at: 0, end: 0, views: [{}] }]);
        const renderer = broadcastRenderer();
        renderer.draw(canvas.getContext("2d"), 0, true,
          { x: 0, y: 0, w: canvas.width, h: canvas.height, inset: 4 }, [], [], shot.graphics);
        if (!renderer.inspect()[0].placement) throw new Error("Shorten the broadcast or widen the viewport");
        return canvas.toDataURL();
      })(${JSON.stringify(text)})`);
      const t = Math.round(performance.now() - segment);
      // A static tab may not produce another screencast frame when only the goal changes.
      const picture = await capture();
      if (t - frames.at(-1).t >= playbackRate) push(picture, t, true);
      broadcasts.push({ t, data });
      return t;
    },
    /**
     * Let the world run for `seconds` of movie time. With ?cityTime, advance `speed` wall seconds per movie second
     * one frame at a time; otherwise wait in real time while the screencast continues.
     */
    async play({ seconds, speed = 1, city = null, stream = recording }) {
      if (playbackRate !== 1) throw new Error("Playtest recordings use real time");
      if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 300) throw new Error("Expected 0 to 300 seconds");
      if (!Number.isFinite(speed) || speed <= 0 || speed > 1000) throw new Error("Expected speed between 0 and 1000");
      if (city !== null && typeof city !== "string") throw new Error("Expected a city ID");
      const manual = await evaluate(send, `(async city => {
        await window.town?.loading;
        if (window.town?.error) throw window.town.error;
        return RepoTown.query(city, { what: "state" }).wallTime != null;
      })(${JSON.stringify(city)})`);
      if (!manual) {
        if (speed !== 1) throw new Error("speed requires ?cityTime");
        if (!streaming) throw new Error("play without ?cityTime requires an active recording");
        await new Promise(resolve => setTimeout(resolve, seconds * 1000));
        return { frames: frames.length, seconds: Math.round(clock + performance.now() - segment) / 1000 };
      }
      await pause();
      const count = Math.max(1, Math.round(seconds * fps)), wall = speed / fps;
      try {
        for (let i = 0; i < count; i++) {
          await evaluate(send, `RepoTown.advanceTime(${JSON.stringify(city)}, { wall: ${wall} })`);
          push(await capture(), clock);
          clock += step;
        }
      } finally {
        if (stream) await resume();
      }
      return { frames: frames.length, seconds: Math.round(clock) / 1000 };
    },
    /** Stop recording and return the encoded WebM. */
    async stop() {
      if (!recording && !frames.length) throw new Error("Not recording");
      await pause();
      recording = false;
      const last = frames.at(-1);
      // Hold the final picture for the rest of the timeline: WebM blocks carry no durations.
      if (last && clock - last.t > step + 1) push(await capture(), clock);
      const recorded = frames;
      frames = [];
      const duration = Math.max(clock, (recorded.at(-1)?.t ?? 0) + step) / playbackRate;
      for (const frame of recorded) frame.t = Math.round(frame.t / playbackRate);
      return encodeWebM(browser, recorded, { fps: fps * playbackRate, duration, broadcasts, playbackRate });
    },
  };
}

async function evaluate(send, expression) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

// WebCodecs needs a secure context, which about:blank is not; a blank loopback page is.
const ENCODER = `window.rec = {
  chunks: [], error: null, encoder: null, canvas: null,
  async captions(items) {
    this.broadcasts = await Promise.all(items.map(async ({ t, data }) =>
      ({ t, bitmap: await createImageBitmap(await (await fetch(data)).blob()) })));
  },
  async add(frames, fps) {
    for (const { data, t, key } of frames) {
      const bitmap = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + data)).blob());
      if (!this.encoder) {
        const width = bitmap.width & ~1, height = (bitmap.height & ~1) + (this.broadcasts[0]?.bitmap.height ?? 0);
        this.canvas = new OffscreenCanvas(width, height);
        this.encoder = new VideoEncoder({
          output: chunk => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); this.chunks.push({ t: chunk.timestamp, key: chunk.type === "key", data }); },
          error: error => { this.error = error; },
        });
        this.encoder.configure({ codec: "vp8", width, height, framerate: fps, bitrate: Math.round(width * height * fps * 0.15), latencyMode: "quality" });
      }
      if (this.error) throw this.error;
      const { width, height } = this.canvas;
      const ctx = this.canvas.getContext("2d");
      const strip = this.broadcasts[0]?.bitmap.height ?? 0;
      ctx.drawImage(bitmap, 0, 0, width, height - strip);
      if (strip) {
        ctx.clearRect(0, height - strip, width, strip);
        const caption = this.broadcasts.findLast(item => item.t <= t);
        if (caption) ctx.drawImage(caption.bitmap, 0, height - strip);
      }
      bitmap.close();
      const frame = new VideoFrame(this.canvas, { timestamp: t * 1000 });
      this.encoder.encode(frame, { keyFrame: key });
      frame.close();
      while (this.encoder.encodeQueueSize > 4) await new Promise(resolve => this.encoder.addEventListener("dequeue", resolve, { once: true }));
    }
  },
  async finish() {
    await this.encoder.flush();
    if (this.error) throw this.error;
    return { width: this.canvas.width, height: this.canvas.height };
  },
  take(n) { return this.chunks.splice(0, n).map(c => ({ t: c.t, key: c.key, data: c.data.toBase64() })); },
};`;

async function encodeWebM(browser, frames, { fps, duration, broadcasts, playbackRate }) {
  if (!frames.length) throw new Error("Recording has no frames");
  const server = createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>encoder</title>"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Encoder did not bind a TCP port");
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", background: true });
  try {
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    await send("Page.enable");
    const loaded = new Promise(resolve => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") resolve(undefined); }));
    const { errorText } = await send("Page.navigate", { url: `http://127.0.0.1:${address.port}/` });
    if (errorText) throw new Error(`Encoder page: ${errorText}`);
    await loaded;
    await evaluate(send, ENCODER);
    const captions = broadcasts.map(({ t, data }) => ({ t: Math.round(t / playbackRate), data }));
    await evaluate(send, `rec.captions(${JSON.stringify(captions)})`);
    let lastKey = -Infinity;
    const keyed = frames.map(({ data, t }) => {
      const key = t - lastKey >= KEY_INTERVAL;
      if (key) lastKey = t;
      return { data, t, key };
    });
    for (let i = 0; i < keyed.length; i += 8)
      await evaluate(send, `rec.add(${JSON.stringify(keyed.slice(i, i + 8))}, ${fps})`);
    const { width, height } = await evaluate(send, "rec.finish()");
    const chunks = [];
    for (let batch; (batch = await evaluate(send, "rec.take(64)")).length;)
      chunks.push(...batch.map(c => ({ t: Math.round(c.t / 1000), key: c.key, data: Buffer.from(c.data, "base64") })));
    return muxWebM(chunks, { width, height, duration });
  } finally {
    await browser.send("Target.closeTarget", { targetId }).catch(() => {});
    server.close();
  }
}

// Minimal Matroska writer: one VP8 track, millisecond timecodes, a cluster per keyframe and cues for seeking.
const idBytes = id => Buffer.from(id.toString(16).padStart(2, "0").replace(/^(.(..)*)$/, "0$1"), "hex");
function vint(n) {
  let len = 1;
  while (n >= 2 ** (7 * len) - 1) len++;
  const out = Buffer.alloc(len);
  for (let i = len - 1, v = n; i >= 0; i--, v = Math.floor(v / 256)) out[i] = v % 256;
  out[0] |= 0x80 >> (len - 1);
  return out;
}
function uint(n, size = 0) {
  const bytes = [];
  for (let v = n; v > 0 || !bytes.length; v = Math.floor(v / 256)) bytes.unshift(v % 256);
  while (bytes.length < size) bytes.unshift(0);
  return Buffer.from(bytes);
}
const float = n => { const b = Buffer.alloc(8); b.writeDoubleBE(n); return b; };
const el = (id, ...parts) => {
  const body = Buffer.concat(parts.map(p => typeof p === "number" ? uint(p) : typeof p === "string" ? Buffer.from(p) : p));
  return Buffer.concat([idBytes(id), vint(body.length), body]);
};

/**
 * @param {{ t: number, key: boolean, data: Buffer }[]} chunks Encoded VP8 frames with millisecond timestamps.
 * @param {{ width: number, height: number, duration: number }} video
 */
export function muxWebM(chunks, { width, height, duration }) {
  const header = el(0x1A45DFA3, el(0x4286, 1), el(0x42F7, 1), el(0x42F2, 4), el(0x42F3, 8),
    el(0x4282, "webm"), el(0x4287, 2), el(0x4285, 2));
  const info = el(0x1549A966, el(0x2AD7B1, 1000000), el(0x4489, float(duration)), el(0x4D80, "RepoTown"), el(0x5741, "RepoTown"));
  const tracks = el(0x1654AE6B, el(0xAE, el(0xD7, 1), el(0x73C5, 1), el(0x83, 1), el(0x9C, 0), el(0x86, "V_VP8"),
    el(0xE0, el(0xB0, width), el(0xBA, height))));
  const seekHead = position => el(0x114D9B74, el(0x4DBB, el(0x53AB, idBytes(0x1C53BB6B)), el(0x53AC, uint(position, 8))));
  const clusters = [], cues = [];
  let offset = seekHead(0).length + info.length + tracks.length, start = 0, blocks = [];
  const flush = () => {
    if (!blocks.length) return;
    const cluster = el(0x1F43B675, el(0xE7, start), ...blocks);
    cues.push(el(0xBB, el(0xB3, start), el(0xB7, el(0xF7, 1), el(0xF1, offset))));
    clusters.push(cluster);
    offset += cluster.length;
    blocks = [];
  };
  for (const { t, key, data } of chunks) {
    if (key || t - start > 30000) { flush(); start = t; }
    const relative = Buffer.alloc(2);
    relative.writeInt16BE(t - start);
    blocks.push(el(0xA3, vint(1), relative, Buffer.from([key ? 0x80 : 0]), data));
  }
  flush();
  return Buffer.concat([header, el(0x18538067, seekHead(offset), info, tracks, ...clusters, el(0x1C53BB6B, ...cues))]);
}
