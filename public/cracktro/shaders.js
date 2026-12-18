function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not allocate a slide shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  const log = gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(log || "Could not compile the slide shader");
}

/**
 * Load a same-origin GLSL ES 1.00 fragment file. Returns null without WebGL.
 * The slide owns the positioned host, clock, fallback content and cleanup.
 */
export async function loadShaderLayer(host, source, { signal } = {}) {
  const url = new URL(source, document.baseURI);
  if (!["http:", "https:"].includes(url.protocol) || url.origin !== location.origin) {
    throw new Error("Slide shaders must be loaded from the deck's HTTP(S) origin");
  }
  const response = await fetch(url, { signal, mode: "same-origin", redirect: "error" });
  if (!response.ok) throw new Error(`Could not load ${url.pathname}: HTTP ${response.status}`);
  const fragment = await response.text();
  signal?.throwIfAborted();

  const canvas = document.createElement("canvas");
  canvas.className = "cr-shader-layer";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  // PDF capture reads the canvas after the draw call has returned.
  const gl = canvas.getContext("webgl", {
    alpha: true, antialias: false, depth: false, premultipliedAlpha: false, preserveDrawingBuffer: true,
  });
  if (!gl) return null;

  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const locations = new Map();
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener("webglcontextlost", dispose);
    canvas.remove();
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  function uniform(name, value) {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    const loc = locations.get(name);
    if (loc === null) return;
    if (typeof value === "number") gl.uniform1f(loc, value);
    else if (value?.length === 2) gl.uniform2fv(loc, value);
    else if (value?.length === 3) gl.uniform3fv(loc, value);
    else if (value?.length === 4) gl.uniform4fv(loc, value);
    else throw new Error(`Expected a float or a vector of 2-4 floats for ${name}`);
  }

  let vertex, pixel;
  try {
    if (!program || !buffer) throw new Error("Could not allocate slide shader resources");
    vertex = compile(gl, gl.VERTEX_SHADER, "attribute vec2 a_position; void main() { gl_Position = vec4(a_position, 0., 1.); }");
    pixel = compile(gl, gl.FRAGMENT_SHADER, fragment);
    gl.attachShader(program, vertex);
    gl.attachShader(program, pixel);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "Could not link the slide shader");
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    canvas.addEventListener("webglcontextlost", dispose, { once: true });
    host.append(canvas);
  } catch (error) {
    dispose();
    throw new Error(`Slide shader ${url.pathname}: ${error.message}`, { cause: error });
  } finally {
    if (vertex) gl.deleteShader(vertex);
    if (pixel) gl.deleteShader(pixel);
  }

  return {
    draw(time = 0, uniforms = {}) {
      if (disposed || gl.isContextLost()) return;
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      const scale = Math.min(1, 1024 / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, w, h);
      for (const [name, value] of Object.entries(uniforms)) {
        if (name !== "u_resolution" && name !== "u_time") uniform(name, value);
      }
      uniform("u_resolution", [w, h]);
      uniform("u_time", time);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose,
  };
}
