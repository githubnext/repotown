import { createProgram, prepareShader } from "./shader-program.js";

const triangle = new Float32Array([-1, -1, 3, -1, -1, 3]);
const vertex = "attribute vec2 a_position; void main() { gl_Position = vec4(a_position, 0., 1.); }";
const stillFrame = { t: 0 };

/** Same-origin fragment path (legacy) or a reviewed effect. The host owns the fallback. */
export async function loadShaderLayer(host, source, { signal, debug, snapshot, adapt } = {}) {
  const legacy = typeof source === "string" || source instanceof URL;
  const effect = legacy ? { shader: { fragment: String(source) } } : source;
  const sources = await prepareShader(effect, { signal, debug });
  signal?.throwIfAborted();
  const label = typeof effect.shader === "string" ? effect.shader
    : effect.shader.fragment ? new URL(effect.shader.fragment, document.baseURI).pathname : "graph";
  const canvas = document.createElement("canvas");
  canvas.className = "cr-shader-layer";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  // PDF capture reads the canvas after the draw call has returned.
  const gl = canvas.getContext("webgl", {
    alpha: true, antialias: false, depth: false, premultipliedAlpha: false, preserveDrawingBuffer: true,
  });
  if (!gl) return null;

  const forced = matchMedia("(forced-colors: active)");
  const isolation = host.style.isolation;
  if (!legacy) {
    host.style.isolation = "isolate";
    canvas.style.zIndex = "-1";
  }
  let program, buffer, disposed = false, frame, data, overrides;
  function setup() {
    program = createProgram(gl, { ...sources, vertex }, `Slide shader ${label}`, "100");
    gl.useProgram(program.handle);
    buffer = gl.createBuffer();
    if (!buffer) throw new Error("Could not allocate slide shader buffer");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, triangle, gl.STATIC_DRAW);
    const position = program.attributes.get("a_position").location;
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  }
  function fallback() {
    canvas.hidden = true;
    if (!legacy) host.removeAttribute("data-rendered");
  }
  function lost(event) {
    event.preventDefault();
    fallback();
    program = buffer = undefined;
  }
  function restored() {
    try { setup(); refresh(); }
    catch (error) { dispose(); console.error("Could not restore slide shader", error); }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    fallback();
    observer.disconnect();
    forced.removeEventListener("change", refresh);
    window.removeEventListener("cracktro:scheme", refresh);
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
    canvas.remove();
    if (!legacy) host.style.isolation = isolation;
    gl.useProgram(null);
    if (buffer) gl.deleteBuffer(buffer);
    program?.dispose();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  function render() {
    if (!frame || !program || disposed || gl.isContextLost()) return;
    if (forced.matches) return fallback();
    canvas.hidden = false;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const scale = Math.min(1, 1024 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    gl.viewport(0, 0, w, h);
    if (legacy) for (const [key, value] of Object.entries(overrides ?? {}))
      if (key !== "u_resolution" && key !== "u_time") program.set(key, value, true);
    sources.apply(program, frame, w, h, legacy ? undefined : overrides);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!legacy && !host.hasAttribute("data-rendered")) host.setAttribute("data-rendered", "");
  }
  function refresh() {
    try { render(); }
    catch (error) { dispose(); console.error("Slide shader: using fallback", error); }
  }
  const observer = new ResizeObserver(refresh);
  try {
    setup();
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    forced.addEventListener("change", refresh);
    window.addEventListener("cracktro:scheme", refresh);
    host.append(canvas);
    observer.observe(host);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    draw(time = 0, uniforms = {}) {
      frame = { t: time };
      overrides = uniforms;
      render();
    },
    tick(_, sample = stillFrame) {
      if (disposed) return;
      const next = snapshot?.(sample);
      if (snapshot && next == null) {
        frame = data = overrides = undefined;
        return fallback();
      }
      if (frame && sample === frame && data === next) return;
      frame = sample;
      data = next;
      overrides = adapt?.(data, frame);
      render();
    },
    dispose,
  };
}

function slide(host, effect, options) {
  let controller, layer, latest;
  function leave() {
    controller?.abort();
    layer?.dispose();
    layer = controller = latest = undefined;
  }
  function tick(t, frame) {
    latest = frame;
    try { layer?.tick(t, frame); }
    catch (error) { leave(); console.error("Slide shader: using fallback", error); }
  }
  return {
    async enter() {
      leave();
      const { signal } = controller = new AbortController();
      try {
        const next = await loadShaderLayer(host, effect, { ...options, signal });
        if (signal.aborted) return next?.dispose();
        if (!next) console.warn("WebGL unavailable; using slide fallback");
        layer = next;
      } catch (error) {
        if (!signal.aborted) throw error;
      }
    },
    tick, leave, still: () => tick(0, latest),
  };
}
if (typeof window !== "undefined") window.CracktroShaders = { slide, loadShaderLayer };
