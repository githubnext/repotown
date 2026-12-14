// Mesh building blocks: a growable interleaved vertex buffer and boxes, gables, pyramids and wireframes.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Growable interleaved vertex buffer: position 3, normal 3, rgba 4, glow 1, born 1.
const STRIDE = 12;
// Water uses the 2..3 range of the glow channel for shaded through unshaded surfaces.
export const WATER = 2;

export function packColor(rgb, alpha = 1, glow = 0) {
  return [rgb[0], rgb[1], rgb[2], alpha, glow];
}

export function grayscale(rgb, alpha = 1, glow = 0, dim = 0, light = false) {
  const value = dot(rgb, [0.2126, 0.7152, 0.0722]) * (1 - dim) + (light ? dim : 0);
  return [value, value, value, alpha, glow];
}

function buffer() {
  let data = new Float32Array(STRIDE * 4096), n = 0;
  return {
    reset() { n = 0; },
    get count() { return n / STRIDE; },
    view() { return data.subarray(0, n); },
    v(x, y, z, nx, ny, nz, c, born) {
      if (n + STRIDE > data.length) { const d = new Float32Array(data.length * 2); d.set(data); data = d; }
      data[n++] = x; data[n++] = y; data[n++] = z; data[n++] = nx; data[n++] = ny; data[n++] = nz;
      data[n++] = c[0]; data[n++] = c[1]; data[n++] = c[2]; data[n++] = c[3] ?? 1; data[n++] = c[4] ?? 0; data[n++] = born;
    },
  };
}
export function placed(g, x, z, angle = 0, scale = 1) {
  const a = Math.cos(angle), b = Math.sin(angle);
  return {
    v(u, y, v, nx, ny, nz, color, born) {
      g.v(x + scale * (a * u - b * v), y * scale, z + scale * (b * u + a * v),
        a * nx - b * nz, ny, b * nx + a * nz, color, born);
    },
  };
}

function tri(g, a, b, c, col, born, center) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const len = Math.hypot(...n) || 1; n = n.map(v => v / len);
  if (center) { const m = [(a[0] + b[0] + c[0]) / 3 - center[0], (a[1] + b[1] + c[1]) / 3 - center[1], (a[2] + b[2] + c[2]) / 3 - center[2]]; if (dot(n, m) < 0) n = n.map(v => -v); }
  else if (n[1] < 0) n = n.map(v => -v);
  for (const p of [a, b, c]) g.v(p[0], p[1], p[2], n[0], n[1], n[2], col, born);
}
const quad = (g, a, b, c, d, col, born, center) => { tri(g, a, b, c, col, born, center); tri(g, a, c, d, col, born, center); };
function box(g, x0, y0, z0, x1, y1, z1, col, born, top = col) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  quad(g, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], top, born, c);
  quad(g, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], col, born, c);
  quad(g, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, born, c);
  quad(g, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, born, c);
  quad(g, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], col, born, c);
}
const flat = (g, x0, z0, x1, z1, y, col, born) => quad(g, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], col, born);
function gable(g, x0, z0, x1, z1, y0, y1, col, born) {
  const zm = (z0 + z1) / 2, c = [(x0 + x1) / 2, y0, zm];
  quad(g, [x0, y0, z0], [x1, y0, z0], [x1, y1, zm], [x0, y1, zm], col, born, c);
  quad(g, [x0, y0, z1], [x1, y0, z1], [x1, y1, zm], [x0, y1, zm], col, born, c);
  tri(g, [x0, y0, z0], [x0, y0, z1], [x0, y1, zm], col, born, c);
  tri(g, [x1, y0, z0], [x1, y0, z1], [x1, y1, zm], col, born, c);
}
function pyramid(g, x, z, r, y0, y1, col, born) {
  const c = [x, y0, z], top = [x, y1, z], p = [[x - r, y0, z - r], [x + r, y0, z - r], [x + r, y0, z + r], [x - r, y0, z + r]];
  for (let i = 0; i < 4; i++) tri(g, p[i], p[(i + 1) % 4], top, col, born, c);
}
function edges(g, x0, y0, z0, x1, y1, z1, col, born) {
  const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4];
    for (const y of [y0, (y0 + y1) / 2, y1]) { g.v(ax, y, az, 0, 1, 0, col, born); g.v(bx, y, bz, 0, 1, 0, col, born); }
    g.v(ax, y0, az, 0, 1, 0, col, born); g.v(ax, y1, az, 0, 1, 0, col, born);
  }
}

// A raised ring (an annulus from radius r0 to r1, y0 to y1) around (x, z); r0 = 0 makes a disc. n segments.
function ring(g, x, z, r0, r1, y0, y1, col, born, n = 24) {
  const c = [x, (y0 + y1) / 2, z], at = (r, i) => [x + Math.cos(i / n * 2 * Math.PI) * r, z + Math.sin(i / n * 2 * Math.PI) * r];
  for (let i = 0; i < n; i++) {
    const [ax, az] = at(r1, i), [bx, bz] = at(r1, i + 1), [ix, iz] = at(r0, i), [jx, jz] = at(r0, i + 1);
    if (r0 > 0) quad(g, [ix, y1, iz], [ax, y1, az], [bx, y1, bz], [jx, y1, jz], col, born);
    else tri(g, [x, y1, z], [ax, y1, az], [bx, y1, bz], col, born);
    if (y0 === y1) continue;
    quad(g, [ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], col, born, c);
    if (r0 > 0) quad(g, [ix, y0, iz], [jx, y0, jz], [jx, y1, jz], [ix, y1, iz], col, born, [ix * 2 - x, c[1], iz * 2 - z]);
  }
}
// A raised bar of width w from (ax, az) to (bx, bz): an oriented box, for strokes such as a check mark.
function bar(g, ax, az, bx, bz, w, y0, y1, col, born) {
  const len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len * w / 2, nz = (bx - ax) / len * w / 2;
  const p = [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], c = [(ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2];
  quad(g, ...p.map(([px, pz]) => [px, y1, pz]), col, born, c);
  for (let i = 0; i < 4; i++) { const [px, pz] = p[i], [qx, qz] = p[(i + 1) % 4]; quad(g, [px, y0, pz], [qx, y0, qz], [qx, y1, qz], [px, y1, pz], col, born, c); }
}

// A square beam of width w between two 3D points a and b, at any angle: lattice legs, braces and cross arms.
function beam(g, a, b, w, col, born) {
  const k = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...k) || 1;
  const up = Math.abs(k[1] / len) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [k[1] * up[2] - k[2] * up[1], k[2] * up[0] - k[0] * up[2], k[0] * up[1] - k[1] * up[0]];
  const ul = Math.hypot(...u) || 1; u = u.map(n => n / ul * w / 2);
  let v = [k[1] * u[2] - k[2] * u[1], k[2] * u[0] - k[0] * u[2], k[0] * u[1] - k[1] * u[0]];
  const vl = Math.hypot(...v) || 1; v = v.map(n => n / vl * w / 2);
  const at = (p, su, sv) => [p[0] + u[0] * su + v[0] * sv, p[1] + u[1] * su + v[1] * sv, p[2] + u[2] * su + v[2] * sv];
  const sides = [[1, 1], [-1, 1], [-1, -1], [1, -1]], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  for (let i = 0; i < 4; i++) {
    const [su, sv] = sides[i], [tu, tv] = sides[(i + 1) % 4];
    quad(g, at(a, su, sv), at(a, tu, tv), at(b, tu, tv), at(b, su, sv), col, born, c);
  }
}

export { STRIDE, buffer, tri, quad, box, flat, gable, pyramid, edges, ring, bar, beam, dot };
