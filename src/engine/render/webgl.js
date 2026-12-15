import { fail } from "../util.js";
import { VERTEX, FRAGMENT } from "./atlas.js";
import { STRIDE } from "./mesh.js";

export function program(gl, vs, fs, attributes, uniforms) {
  function compile(type, source) {
    const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail(`shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  }
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail(`program: ${gl.getProgramInfoLog(p)}`);
  return { p, a: Object.fromEntries(attributes.map(n => [n, gl.getAttribLocation(p, n)])), u: Object.fromEntries(uniforms.map(n => [n, gl.getUniformLocation(p, n)])) };
}

export function meshProgram(gl) {
  const { p, a, u } = program(gl, VERTEX, FRAGMENT, ["aPos", "aNor", "aCol", "aGlow", "aBorn"],
    ["uMVP", "uLight", "uNight", "uNightTint", "uLamp", "uWaterLight", "uTime", "uGhost", "uHighlight"]);
  return { p, u,
    bind() {
      const F = Float32Array.BYTES_PER_ELEMENT;
      gl.enableVertexAttribArray(a.aPos); gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, STRIDE * F, 0);
      gl.enableVertexAttribArray(a.aNor); gl.vertexAttribPointer(a.aNor, 3, gl.FLOAT, false, STRIDE * F, 3 * F);
      gl.enableVertexAttribArray(a.aCol); gl.vertexAttribPointer(a.aCol, 4, gl.FLOAT, false, STRIDE * F, 6 * F);
      gl.enableVertexAttribArray(a.aGlow); gl.vertexAttribPointer(a.aGlow, 1, gl.FLOAT, false, STRIDE * F, 10 * F);
      gl.enableVertexAttribArray(a.aBorn); gl.vertexAttribPointer(a.aBorn, 1, gl.FLOAT, false, STRIDE * F, 11 * F);
    },
    use(mvp, now, night, layered, lamp) {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uMVP, false, mvp);
      const L = [-0.42, 0.82, 0.38], ll = Math.hypot(...L); gl.uniform3f(u.uLight, L[0] / ll, L[1] / ll, L[2] / ll);
      gl.uniform1f(u.uNight, night);
      gl.uniform3fv(u.uNightTint, layered ? [-0.05, -0.05, -0.05] : [-0.14, -0.04, 0.14]);
      gl.uniform1f(u.uWaterLight, 1 - 0.3 * night);
      gl.uniform3fv(u.uLamp, lamp);
      gl.uniform1f(u.uTime, now);
    },
  };
}
