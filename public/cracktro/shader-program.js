// Shared by the WebGL1 layer and Cracktro3D. The caller owns the context.
export const materialUniforms = ["viewProjection", "world", "instanced", "lit", "light", "color", "opacity", "pointSize"];

export function createProgram(gl, sources, name, version) {
  const handle = gl.createProgram();
  if (!handle) throw new Error(`${name}: cannot allocate program`);
  const uniforms = new Map(), attributes = new Map();
  // Reflection lists only the first array element. Keep indexed lookup for native callers.
  const indexed = new Map();
  function uniform(key) {
    if (uniforms.has(key)) return uniforms.get(key).location;
    if (!key.includes("[")) return null;
    if (!indexed.has(key)) indexed.set(key, gl.getUniformLocation(handle, key));
    return indexed.get(key);
  }
  function dispose() { gl.deleteProgram(handle); }
  try {
    for (const [stage, type] of [["vertex", gl.VERTEX_SHADER], ["fragment", gl.FRAGMENT_SHADER]]) {
      const source = sources[stage];
      const directive = source.match(/^\s*#version\s+(\d+(?:[ \t]+es)?)/m)?.[1].replace(/\s+/, " ") ?? "100";
      if (directive !== version) throw new Error(`${name} ${stage}: expected GLSL ES ${version}, got ${directive}`);
      const shader = gl.createShader(type);
      if (!shader) throw new Error(`${name}: cannot allocate ${stage} shader`);
      gl.attachShader(handle, shader);
      gl.deleteShader(shader); // attached until program deletion, including on failure
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        const line = /ERROR:\s*\d+:(\d+)/.exec(log)?.[1];
        const node = sources.lines?.[stage]?.[line];
        throw new Error(`${name} ${stage}${node ? ` node ${node}` : ""}: ${log}`);
      }
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(`${name} link: ${gl.getProgramInfoLog(handle)}`);
    const widths = new Map([[gl.FLOAT, 1], [gl.FLOAT_VEC2, 2], [gl.FLOAT_VEC3, 3], [gl.FLOAT_VEC4, 4]]);
    const uniformCount = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < uniformCount; i++) {
      const info = gl.getActiveUniform(handle, i);
      const key = info.name.replace(/\[0\]$/, "");
      const location = gl.getUniformLocation(handle, info.name);
      const width = widths.get(info.type);
      uniforms.set(key, { location, type: info.type, size: info.size, width });
    }
    const attributeCount = gl.getProgramParameter(handle, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < attributeCount; i++) {
      const info = gl.getActiveAttrib(handle, i);
      attributes.set(info.name, { location: gl.getAttribLocation(handle, info.name), type: info.type, size: info.size });
    }
    function set(key, value, optional = false) {
      let slot = uniforms.get(key);
      if (!slot && optional && key.includes("[") && uniform(key)) {
        const base = uniforms.get(key.replace(/\[\d+\]$/, ""));
        if (base) slot = { ...base, size: 1, location: uniform(key) };
      }
      if (!slot && optional) return; // legacy layers may supply optimized-out uniforms
      if (!slot) throw new Error(`${name}: no active uniform ${key}`);
      const { width, size, location } = slot;
      const count = width * size;
      if (!width || count > 256) throw new Error(`${name}.${key}: use a native pass for this type or array size`);
      if (count === 1) {
        if (!finite(value)) throw new Error(`${name}.${key}: expected a finite float`);
        gl.uniform1f(location, value);
      } else {
        checkVector(value, count, `${name}.${key}`);
        gl[`uniform${width}fv`](location, value);
      }
    }
    return { handle, uniform, uniforms, attributes, set, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

export const finite = x => Number.isFinite(x) && Number.isFinite(Math.fround(x));
export function checkVector(value, length, path) {
  if (!(Array.isArray(value) || value instanceof Float32Array) || value.length !== length)
    throw new Error(`${path}: expected ${length} finite floats`);
  for (let i = 0; i < length; i++)
    if (!finite(value[i])) throw new Error(`${path}[${i}]: expected a finite float`);
}

export async function shaderSource(path, signal) {
  if (typeof path !== "string" || !path) throw new Error("Expected a reviewed shader file path");
  const url = new URL(path, document.baseURI);
  if (!["http:", "https:"].includes(url.protocol) || url.origin !== location.origin)
    throw new Error("Slide shaders must be loaded from the deck's HTTP(S) origin");
  const response = await fetch(url, { signal, mode: "same-origin", redirect: "error" });
  if (!response.ok) throw new Error(`Could not load ${url.pathname}: HTTP ${response.status}`);
  return response.text();
}

export function record(value, path, fields) {
  if (!value || typeof value !== "object" || Array.isArray(value) || ArrayBuffer.isView(value))
    throw new Error(`${path}: expected an object`);
  const keys = Object.keys(value);
  if (keys.length > 64) throw new Error(`${path}: maximum 64 entries`);
  for (const key of keys)
    if (!/^[A-Za-z_]\w{0,47}$/.test(key) || (fields && !fields.includes(key)))
      throw new Error(`${path}: unknown or invalid field ${key}`);
  return value;
}

// Only reviewed deck modules may supply file paths or adapters. Graphs never select files.
export async function prepareShader(spec, { signal, material = false, debug } = {}) {
  const { shader, params = {}, bind = {} } = record(spec, "effect", ["shader", "params", "bind"]);
  record(params, "params");
  record(bind, "bind");
  const native = shader && Object.hasOwn(shader, "fragment");
  let sources;
  if (native) {
    record(shader, "shader", material ? ["vertex", "fragment"] : ["fragment"]);
    const [fragment, vertex] = await Promise.all([shaderSource(shader.fragment, signal), material && shaderSource(shader.vertex, signal)]);
    sources = { fragment, vertex, params };
  } else {
    const { compileGraph } = await import("./shader-graph.js");
    const description = typeof shader === "string"
      ? (await import("./shader-presets.js")).preset(shader, params, material) : { graph: shader, params };
    sources = compileGraph(description, material);
  }
  signal?.throwIfAborted();
  debug?.(sources);
  const entries = Object.entries(bind);
  for (const [key, channel] of entries) {
    if (!native && !Object.hasOwn(sources.params, key)) throw new Error(`bind.${key}: unknown parameter`);
    if (!native && !finite(sources.params[key])) throw new Error(`bind.${key}: graph channels require a float parameter`);
    if (typeof channel !== "string" || !/^--[\w-]+$/.test(channel))
      throw new Error(`bind.${key}: expected --graph-channel`);
  }
  const keys = new Set([...Object.keys(sources.params), ...Object.keys(bind)]);
  for (const key of keys)
    if (key === "u_time" || key === "u_resolution" || (material && native && materialUniforms.includes(key)))
      throw new Error(`${key} is renderer-owned`);
  const resolution = [0, 0];
  sources.apply = (program, frame, w, h, values) => {
    const light = sources.light && globalThis.document?.body.classList.contains("light");
    if (values !== undefined) {
      if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Expected an adapter parameter map");
      for (const key in values) if (!keys.has(key)) throw new Error(`adapter: undeclared parameter ${key}`);
    }
    for (const key of keys) {
      let value = sources.params[key];
      if (Object.hasOwn(bind, key)) {
        const channel = bind[key];
        value = frame?.values?.[channel];
        if (value === undefined) throw new Error(`bind.${key}: unknown graph channel ${channel}`);
      }
      if (values && Object.hasOwn(values, key)) value = values[key];
      sources.validate?.(key, value);
      if (sources.light && light && value === sources.params[key]) value = sources.light[key] ?? value;
      program.set(native ? key : sources.names[key], value);
    }
    resolution[0] = w; resolution[1] = h;
    program.set("u_resolution", resolution, true);
    program.set("u_time", frame?.t ?? 0, true);
  };
  return sources;
}
