import { HEIGHT, WIDTH } from "./screen.js";

export const PALETTE = new Uint8Array([
  0x000000, 0xffffff, 0xff2121, 0xff93c4, 0xff8135, 0xfff609, 0x249ca3, 0x78dc52,
  0x003fad, 0x87f2ff, 0x8e2ec4, 0xa4839f, 0x5c406c, 0xe5cdc4, 0x91463d, 0x000000,
].flatMap((rgb, i) => [rgb >> 16, (rgb >> 8) & 255, rgb & 255, i ? 255 : 0]));

// Render at native resolution. CSS scales the finished canvas, never the packed texels.
const FRAGMENT = `
precision mediump float;
uniform sampler2D pixels;
uniform sampler2D palette;
void main() {
  vec2 p = floor(gl_FragCoord.xy);
  vec2 uv = (vec2(floor(p.x / 2.0), 119.0 - p.y) + 0.5) / vec2(80.0, 120.0);
  float b = floor(texture2D(pixels, uv).r * 255.0 + 0.5);
  float index = mod(p.x, 2.0) < 1.0 ? floor(b / 16.0) : mod(b, 16.0);
  vec4 color = texture2D(palette, vec2((index + 0.5) / 16.0, 0.5));
  gl_FragColor = vec4(color.rgb * color.a, 1.0);
}`;

/** @param {HTMLCanvasElement} canvas */
export function createDisplay(canvas, report) {
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL is unavailable.");
  let program, quad, pixels, palette, latest;
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
    gl.deleteShader(s);
  }
  function texture(name, unit, format, width, height, data) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, format, gl.UNSIGNED_BYTE, data);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
    return t;
  }
  function init() {
    program = gl.createProgram();
    shader(gl.VERTEX_SHADER, "attribute vec2 pos; void main(){gl_Position=vec4(pos,0.0,1.0);}");
    shader(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`TownByte shader: ${log}`);
    }
    gl.useProgram(program);
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, "pos");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    palette = texture("palette", 1, gl.RGBA, 16, 1, PALETTE);
    pixels = texture("pixels", 0, gl.LUMINANCE, WIDTH / 2, HEIGHT, null);
  }
  function draw(data) {
    latest = data;
    if (gl.isContextLost()) return;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDTH / 2, HEIGHT, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function lost(event) { event.preventDefault(); report("WebGL context lost."); }
  function restored() {
    try {
      init();
      if (latest) draw(latest);
      report(null);
    } catch (err) { report(err.message); }
  }
  function destroy(discardCanvas = false) {
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
    gl.deleteBuffer(quad);
    gl.deleteTexture(pixels); gl.deleteTexture(palette);
    gl.useProgram(null);
    gl.deleteProgram(program);
    if (discardCanvas) gl.getExtension("WEBGL_lose_context")?.loseContext();
    latest = null;
  }
  init();
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  return { draw, destroy };
}
