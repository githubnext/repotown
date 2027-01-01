// Shared single-context 3D WebGL renderer for Printables piece previews.
// One offscreen WebGL context renders any number of cards without hitting browser context limits,
// while supporting real-time pointer-drag and keyboard orbiting on every card.

const VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uMvp;
varying vec3 vNormal;
varying vec3 vColor;
void main() {
  gl_Position = uMvp * vec4(aPos, 1.0);
  vNormal = aNormal;
  vColor = aColor;
}`;

const FRAG = `
precision mediump float;
uniform vec3 uViewDir;
varying vec3 vNormal;
varying vec3 vColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uViewDir);
  vec3 key = normalize(vec3(0.55, 0.85, 0.65));
  vec3 fill = normalize(vec3(-0.7, 0.35, -0.55));
  float diffKey = max(dot(n, key), 0.0);
  float diffFill = max(dot(n, fill), 0.0);
  float hemi = mix(0.36, 0.62, n.y * 0.5 + 0.5);
  vec3 halfVec = normalize(key + v);
  float spec = pow(max(dot(n, halfVec), 0.0), 32.0) * 0.16;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.09;
  vec3 lit = vColor * (hemi + diffKey * 0.64 + diffFill * 0.22) + vec3(spec + rim);
  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}`;

const DEFAULT_YAW = -Math.PI / 4;
const DEFAULT_PITCH = Math.atan(Math.SQRT1_2);
const CACHE_LIMIT = 16;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(info || "Shader compile failed");
  }
  return shader;
}

function ortho(halfW, halfH, near, far) {
  const nf = 1 / (near - far);
  return new Float32Array([
    1 / halfW, 0, 0, 0,
    0, 1 / halfH, 0, 0,
    0, 0, 2 * nf, 0,
    0, 0, (far + near) * nf, 1,
  ]);
}

function lookAt(eye) {
  let zx = eye[0], zy = eye[1], zz = eye[2];
  const zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen; zy /= zLen; zz /= zLen;
  let xx = zz, xy = 0, xz = -zx;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen; xy /= xLen; xz /= xLen;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] =
      a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}

/** Parse a RepoTown 3MF archive (DEFLATE-compressed 3D/3dmodel.model) into a renderable mesh. */
export async function meshFrom3mf(arrayBuffer) {
  const view = new DataView(arrayBuffer), bytes = new Uint8Array(arrayBuffer);
  const decoder = new TextDecoder();
  let xml = "";
  for (let pos = 0; pos + 30 <= bytes.length && view.getUint32(pos, true) === 0x04034b50;) {
    const method = view.getUint16(pos + 8, true);
    const size = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const start = pos + 30 + nameLen + extraLen, end = start + size;
    if (end <= pos || end > bytes.length) break;
    if (decoder.decode(bytes.subarray(pos + 30, pos + 30 + nameLen)) === "3D/3dmodel.model") {
      const payload = bytes.subarray(start, end);
      xml = method === 0
        ? decoder.decode(payload)
        : await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      break;
    }
    pos = end;
  }
  if (!xml) throw new Error("Missing 3D/3dmodel.model in 3MF archive");
  const rgb = [...xml.matchAll(/<m:color color="(.+?)"/g)].map(([, hex]) => [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ]);
  const pts = [...xml.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"/g)].map(m => m.slice(1).map(Number));
  const tris = [...xml.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"(?:.*? p1="(\d+)")?/g)].map(m => m.slice(1).map(v => Number(v ?? 0)));
  if (!pts.length || !tris.length) throw new Error("Empty 3MF mesh");
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const width = maxX - minX, depth = maxY - minY, height = maxZ - minZ;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  const vertices = new Float32Array(tris.length * 27);
  let offset = 0;
  for (const [ia, ib, ic, p1] of tris) {
    const a = pts[ia], b = pts[ib], c = pts[ic];
    if (!a || !b || !c) continue;
    const ax = a[0] - cx, ay = a[2] - cz, az = cy - a[1];
    const bx = b[0] - cx, by = b[2] - cz, bz = cy - b[1];
    const cxp = c[0] - cx, cyp = c[2] - cz, czp = cy - c[1];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cxp - ax, vy = cyp - ay, vz = czp - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const [r, g, bl] = rgb[p1] ?? [0.6, 0.6, 0.6];
    vertices[offset++] = ax;  vertices[offset++] = ay;  vertices[offset++] = az;
    vertices[offset++] = nx;  vertices[offset++] = ny;  vertices[offset++] = nz;
    vertices[offset++] = r;   vertices[offset++] = g;   vertices[offset++] = bl;
    vertices[offset++] = bx;  vertices[offset++] = by;  vertices[offset++] = bz;
    vertices[offset++] = nx;  vertices[offset++] = ny;  vertices[offset++] = nz;
    vertices[offset++] = r;   vertices[offset++] = g;   vertices[offset++] = bl;
    vertices[offset++] = cxp; vertices[offset++] = cyp; vertices[offset++] = czp;
    vertices[offset++] = nx;  vertices[offset++] = ny;  vertices[offset++] = nz;
    vertices[offset++] = r;   vertices[offset++] = g;   vertices[offset++] = bl;
  }
  return { vertices, count: offset / 9, width, depth, height, radius: Math.hypot(width, depth, height) / 2 };
}

/**
 * Create one shared WebGL renderer that draws and interactively orbits any piece canvas.
 * @param {{ signal?: AbortSignal }} [options]
 */
export function createPieceViewer({ signal } = {}) {
  const stage = document.createElement("canvas");
  stage.width = 480;
  stage.height = 480;
  const gl = stage.getContext("webgl", { alpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return null;

  let program, buffer;
  try {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Link failed");
    buffer = gl.createBuffer();
  } catch {
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const aPos = gl.getAttribLocation(program, "aPos");
  const aNormal = gl.getAttribLocation(program, "aNormal");
  const aColor = gl.getAttribLocation(program, "aColor");
  const uMvp = gl.getUniformLocation(program, "uMvp");
  const uViewDir = gl.getUniformLocation(program, "uViewDir");
  const stride = 9 * 4;
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aNormal);
  gl.enableVertexAttribArray(aColor);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, stride, 0);
  gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, stride, 3 * 4);
  gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, stride, 6 * 4);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.clearColor(0, 0, 0, 0);

  const cache = new Map();
  let uploaded = null;

  function loadMesh(key, build) {
    if (cache.has(key)) {
      const mesh = cache.get(key);
      cache.delete(key);
      cache.set(key, mesh);
      return mesh;
    }
    const mesh = build();
    cache.set(key, mesh);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    return mesh;
  }

  function renderTo(target, mesh, yaw, pitch) {
    if (signal?.aborted) return false;
    const w = target.width || 320, h = target.height || 320;
    if (stage.width !== w || stage.height !== h) {
      stage.width = w;
      stage.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (uploaded !== mesh) {
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      uploaded = mesh;
    }
    const radius = mesh.radius || 1;
    const aspect = w / h;
    const extent = radius * 1.12;
    const halfW = aspect >= 1 ? extent * aspect : extent;
    const halfH = aspect >= 1 ? extent : extent / aspect;
    const dist = radius * 3;
    const viewDir = [
      Math.cos(pitch) * Math.sin(yaw),
      Math.sin(pitch),
      Math.cos(pitch) * Math.cos(yaw),
    ];
    const eye = [viewDir[0] * dist, viewDir[1] * dist, viewDir[2] * dist];
    const mvp = multiply(ortho(halfW, halfH, 0.1, dist * 2), lookAt(eye));
    gl.uniformMatrix4fv(uMvp, false, mvp);
    gl.uniform3fv(uViewDir, viewDir);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    const ctx = target.getContext("2d");
    if (!ctx) return false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(stage, 0, 0, w, h);
    return true;
  }

  function attach(canvas, key, build) {
    let yaw = DEFAULT_YAW, pitch = DEFAULT_PITCH;
    let dragging = false, pointerId = null, lastX = 0, lastY = 0, frame = 0;
    const clampPitch = v => Math.max(0.14, Math.min(1.42, v));
    const paint = () => {
      frame = 0;
      if (!canvas.isConnected || signal?.aborted) return;
      renderTo(canvas, loadMesh(key, build), yaw, pitch);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    signal?.addEventListener("abort", () => { if (frame) cancelAnimationFrame(frame); frame = 0; }, { once: true });
    if (!renderTo(canvas, loadMesh(key, build), yaw, pitch)) return false;
    canvas.dataset.renderer = "webgl";
    canvas.tabIndex = 0;
    canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      dragging = true;
      pointerId = event.pointerId;
      lastX = event.clientX;
      lastY = event.clientY;
      try { canvas.setPointerCapture?.(pointerId); } catch {}
      canvas.dataset.dragging = "true";
    }, { signal });
    canvas.addEventListener("pointermove", event => {
      if (!dragging || event.pointerId !== pointerId) return;
      yaw -= (event.clientX - lastX) * 0.012;
      pitch = clampPitch(pitch + (event.clientY - lastY) * 0.012);
      lastX = event.clientX;
      lastY = event.clientY;
      schedule();
    }, { signal });
    const endDrag = event => {
      if (!dragging || event.pointerId !== pointerId) return;
      dragging = false;
      pointerId = null;
      delete canvas.dataset.dragging;
    };
    canvas.addEventListener("pointerup", endDrag, { signal });
    canvas.addEventListener("pointercancel", endDrag, { signal });
    canvas.addEventListener("dblclick", () => {
      yaw = DEFAULT_YAW;
      pitch = DEFAULT_PITCH;
      schedule();
    }, { signal });
    canvas.addEventListener("keydown", event => {
      const step = 0.2;
      if (event.key === "ArrowLeft") yaw -= step;
      else if (event.key === "ArrowRight") yaw += step;
      else if (event.key === "ArrowUp") pitch = clampPitch(pitch + step);
      else if (event.key === "ArrowDown") pitch = clampPitch(pitch - step);
      else if (event.key === "Home" || event.key === "0") { yaw = DEFAULT_YAW; pitch = DEFAULT_PITCH; }
      else return;
      event.preventDefault();
      schedule();
    }, { signal });
    return true;
  }

  signal?.addEventListener("abort", () => {
    cache.clear();
    uploaded = null;
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }, { once: true });

  return { attach };
}
