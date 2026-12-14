import { architectureOf } from "../architecture.js";
import { hash } from "../util.js";
import { beam as meshBeam, box, dot, gable, pyramid, quad, tri } from "./mesh.js";
import { mix } from "./style.js";

function frustum(sink, x, z, r0, r1, y0, y1, col, t0, segments = 16, cap = true) {
  const center = [x, (y0 + y1) / 2, z];
  for (let i = 0; i < segments; i++) {
    const a = i * Math.PI * 2 / segments, b = (i + 1) * Math.PI * 2 / segments;
    const point = (r, y, angle) => [x + r * Math.cos(angle), y, z + r * Math.sin(angle)];
    if (r0) tri(sink, point(r0, y0, a), point(r0, y0, b), point(r1, y1, b), col, t0, center);
    if (r1) tri(sink, point(r0, y0, a), point(r1, y1, b), point(r1, y1, a), col, t0, center);
    if (cap && r1) tri(sink, [x, y1, z], point(r1, y1, a), point(r1, y1, b), col, t0);
  }
}

function dome(sink, x, z, r, y0, y1, col, t0) {
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI / 2, b = (i + 1) / 5 * Math.PI / 2;
    frustum(sink, x, z, r * Math.cos(a), r * Math.cos(b), y0 + (y1 - y0) * Math.sin(a), y0 + (y1 - y0) * Math.sin(b), col, t0);
  }
}

function sphere(sink, x, y, z, radius, col, t0) {
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const a = i * Math.PI / bands, b = (i + 1) * Math.PI / bands;
    frustum(sink, x, z, i ? radius * Math.sin(a) : 0, i < bands - 1 ? radius * Math.sin(b) : 0,
      y - radius * Math.cos(a), y - radius * Math.cos(b), col, t0, 10, false);
  }
}

function foldedGlass(sink, slices, wall, roof, glass, t0) {
  const corners = ([y, x, z, w, d]) => [[x - w, y, z - d], [x + w, y, z - d], [x + w, y, z + d], [x - w, y, z + d]];
  const pane = mix(wall, glass, 0.38), grid = mix(roof, glass, 0.28);
  const ring = slices.map(corners);
  for (let j = 1; j < ring.length; j++) for (let i = 0; i < 4; i++) {
    const k = (i + 1) % 4, a = ring[j - 1][i], b = ring[j - 1][k], c = ring[j][k], d = ring[j][i];
    const center = slices[j], outward = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i];
    quad(sink, a, b, c, d, pane, t0, [center[1], center[0], center[2]]);
    const point = (u, v) => a.map((n, axis) => (1 - v) * (n + (b[axis] - n) * u)
      + v * (d[axis] + (c[axis] - d[axis]) * u) + outward[axis] * 0.0015);
    const slope = (c[1] - a[1]) * 1.4;
    for (const flip of [false, true]) for (let offset = -1; offset <= 1; offset += 0.16) {
      const v0 = Math.max(0, -offset / slope), v1 = Math.min(1, (1 - offset) / slope);
      if (v0 >= v1) continue;
      const u = (v, width) => {
        const x = Math.max(0, Math.min(1, offset + slope * v + width));
        return flip ? 1 - x : x;
      };
      quad(sink, point(u(v0, -0.006), v0), point(u(v0, 0.006), v0), point(u(v1, 0.006), v1), point(u(v1, -0.006), v1),
        grid, t0, [center[1], center[0], center[2]]);
    }
  }
  quad(sink, ...ring.at(-1), roof, t0);
}

function beam(sink, x0, z0, x1, z1, y0, y1, r, col, t0) {
  const a = [[x0 - r, y0, z0 - r], [x0 + r, y0, z0 - r], [x0 + r, y0, z0 + r], [x0 - r, y0, z0 + r]];
  const b = [[x1 - r, y1, z1 - r], [x1 + r, y1, z1 - r], [x1 + r, y1, z1 + r], [x1 - r, y1, z1 + r]];
  const center = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  for (let i = 0; i < 4; i++) quad(sink, a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i], col, t0, center);
}

// Local coordinates fit a unit-height lot. The same complete silhouettes fit standalone sites or stack platforms.
const PREFABS = {
  house(b, g, _p, wall, roof, glass) {
    b(-0.3, 0, -0.26, 0.3, 0.58, 0.26, wall);
    g(-0.35, -0.31, 0.35, 0.31, 0.58, 0.94, roof);
    b(0.17, 0.62, -0.13, 0.24, 1, -0.05, wall);
    for (const x of [-0.21, 0.12]) b(x, 0.22, 0.261, x + 0.09, 0.42, 0.27, glass);
    b(-0.05, 0, 0.261, 0.05, 0.34, 0.275, roof, true);
    b(-0.32, 0.07, 0.27, 0.32, 0.11, 0.36, roof, true);
  },
  "high-rise"(b, _g, _p, wall, roof, glass) {
    for (let i = 0; i < 3; i++) {
      const r = 0.34 - i * 0.065, y = i * 0.3;
      b(-r, y, -r, r, y + 0.3, r, wall);
      b(-r - 0.015, y + 0.28, -r - 0.015, r + 0.015, y + 0.3, r + 0.015, roof);
      for (const h of [0.07, 0.18]) {
        b(-r + 0.04, y + h, r, r - 0.04, y + h + 0.04, r + 0.008, glass);
        b(r, y + h, -r + 0.04, r + 0.008, y + h + 0.04, r - 0.04, glass);
        b(-r + 0.04, y + h, -r - 0.008, r - 0.04, y + h + 0.04, -r, glass);
        b(-r - 0.008, y + h, -r + 0.04, -r, y + h + 0.04, r - 0.04, glass);
      }
    }
    b(-0.018, 0.9, -0.018, 0.018, 1, 0.018, roof);
  },
  "empire-state-building"(b, _g, _p, wall, roof, glass) {
    b(-0.35, 0, -0.34, 0.35, 0.2, 0.34, wall);
    for (const y of [0.05, 0.13]) for (const x of [-0.27, -0.16, -0.05, 0.06, 0.17, 0.28]) {
      b(x, y, 0.341, x + 0.045, y + 0.04, 0.35, glass);
      b(x, y, -0.35, x + 0.045, y + 0.04, -0.341, glass);
    }
    for (const [r, y, h] of [[0.29, 0.2, 0.24], [0.22, 0.44, 0.18], [0.15, 0.62, 0.14], [0.095, 0.76, 0.12]]) {
      b(-r, y, -r, r, y + h, r, wall);
      b(-r - 0.02, y + h - 0.025, -r - 0.02, r + 0.02, y + h, r + 0.02, roof);
      for (const face of [-1, 1]) for (let i = -1; i <= 1; i++) {
        const x = i * r * 0.48;
        b(x - 0.025, y + 0.06, face * (r + 0.006), x + 0.025, y + h - 0.05, face * (r + 0.014), glass);
        b(face * (r + 0.006), y + 0.06, x - 0.025, face * (r + 0.014), y + h - 0.05, x + 0.025, glass);
      }
    }
    b(-0.055, 0.88, -0.055, 0.055, 0.94, 0.055, roof);
    b(-0.018, 0.94, -0.018, 0.018, 0.98, 0.018, roof);
    b(-0.008, 0.98, -0.008, 0.008, 1, 0.008, roof);
  },
  warehouse(b, g, _p, wall, roof, glass) {
    b(-0.36, 0, -0.3, 0.36, 0.68, 0.3, wall);
    for (let i = 0; i < 3; i++) g(-0.36, -0.3 + i * 0.2, 0.36, -0.1 + i * 0.2, 0.68, 1, roof);
    for (const x of [-0.26, 0.02]) {
      b(x, 0.02, 0.301, x + 0.23, 0.48, 0.31, glass);
      b(x - 0.02, 0.02, 0.31, x + 0.25, 0.08, 0.38, roof);
    }
  },
  apartment(b, _g, _p, wall, roof, glass) {
    b(-0.34, 0, -0.27, 0.34, 0.92, 0.27, wall);
    b(-0.36, 0.92, -0.29, 0.36, 1, 0.29, roof);
    for (const y of [0.12, 0.38, 0.64]) for (const x of [-0.25, 0, 0.25]) {
      for (const z of [-0.28, 0.28]) {
        b(x - 0.055, y, z - 0.005, x + 0.055, y + 0.16, z + 0.005, glass);
        b(x - 0.08, y - 0.02, z - 0.055, x + 0.08, y + 0.02, z + 0.055, roof, true);
      }
    }
  },
  eiffel(b, _g, p, wall, roof, _glass, s) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      s.beam(x * 0.34, z * 0.34, x * 0.15, z * 0.15, 0, 0.4, 0.034, wall);
      s.beam(x * 0.15, z * 0.15, x * 0.055, z * 0.055, 0.4, 0.74, 0.025, wall);
    }
    for (const [r, y] of [[0.22, 0.35], [0.14, 0.57], [0.075, 0.76]]) b(-r, y, -r, r, y + 0.035, r, roof);
    for (const z of [-1, 1]) {
      s.beam(-0.28, z * 0.28, 0.15, z * 0.15, 0.12, 0.4, 0.012, roof);
      s.beam(0.28, z * 0.28, -0.15, z * 0.15, 0.12, 0.4, 0.012, roof);
    }
    p(0, 0, 0.07, 0.74, 0.94, wall);
    b(-0.012, 0.92, -0.012, 0.012, 1, 0.012, roof);
  },
  "big-ben"(b, _g, p, wall, roof, glass) {
    b(-0.29, 0, -0.29, 0.29, 0.12, 0.29, roof);
    b(-0.18, 0.12, -0.18, 0.18, 0.7, 0.18, wall);
    b(-0.23, 0.66, -0.23, 0.23, 0.84, 0.23, roof);
    for (const z of [-0.241, 0.231]) {
      b(-0.1, 0.68, z, 0.1, 0.82, z + 0.01, glass);
      b(-0.008, 0.735, z - 0.002, 0.008, 0.8, z + 0.012, roof);
      b(-0.008, 0.735, z - 0.002, 0.065, 0.75, z + 0.012, roof);
    }
    p(0, 0, 0.26, 0.84, 1, roof);
  },
  "taj-mahal"(b, _g, _p, wall, roof, glass, s) {
    b(-0.39, 0, -0.39, 0.39, 0.07, 0.39, roof);
    b(-0.24, 0.07, -0.22, 0.24, 0.5, 0.22, wall);
    s.dome(0, 0, 0.23, 0.5, 0.9, roof);
    b(-0.009, 0.88, -0.009, 0.009, 1, 0.009, roof);
    b(-0.065, 0.08, 0.221, 0.065, 0.36, 0.23, glass);
    for (const x of [-0.33, 0.33]) for (const z of [-0.33, 0.33]) {
      s.round(x, z, 0.035, 0.027, 0.07, 0.64, wall, 8);
      s.dome(x, z, 0.05, 0.64, 0.73, roof);
    }
  },
  colosseum(b, _g, _p, wall, roof, glass, s) {
    for (let tier = 0; tier < 3; tier++) {
      const y = tier * 0.31, r = 0.35 - tier * 0.012;
      s.ring(r, r - 0.065, y + 0.22, y + 0.28, roof);
      for (let i = 0; i < 20; i++) {
        const a = i * Math.PI / 10, x = Math.cos(a) * r, z = Math.sin(a) * r;
        b(x - 0.022, y, z - 0.022, x + 0.022, y + 0.24, z + 0.022, wall);
      }
    }
    // A hollow arena, not a capped cylinder.
    b(-0.21, 0, -0.21, 0.21, 0.025, 0.21, glass);
  },
  "opera-house"(b, _g, _p, wall, roof, glass, s) {
    b(-0.39, 0, -0.32, 0.39, 0.14, 0.32, wall);
    b(-0.35, 0.14, -0.28, 0.35, 0.27, 0.28, glass);
    for (const z of [-0.16, 0.14]) for (let i = 0; i < 3; i++) {
      const x = -0.26 + i * 0.23, peak = 0.7 + (1 - i) * 0.14;
      s.sail([x - 0.1, 0.27, z - 0.13], [x + 0.16, 0.27, z - 0.13], [x + 0.08, peak, z],
        [x - 0.1, 0.27, z + 0.13], [x + 0.16, 0.27, z + 0.13], roof);
    }
  },
  giza(b, _g, p, wall, roof) {
    b(-0.39, 0, -0.39, 0.39, 0.06, 0.39, wall);
    p(0, 0, 0.38, 0.06, 1, roof);
    for (let i = 1; i < 7; i++) {
      const y = i * 0.12, r = 0.38 * (1 - (y - 0.06) / 0.94);
      b(-r, y, -r, r, y + 0.012, r, wall);
    }
  },
  pisa(b, _g, _p, wall, roof, glass, s) {
    for (let i = 0; i < 7; i++) {
      const y = i * 0.125, x = y * 0.16, r = i === 6 ? 0.13 : 0.19;
      s.round(x, 0, r + 0.025, r + 0.025, y, y + 0.025, roof);
      s.round(x, 0, r * 0.75, r * 0.75, y + 0.025, y + 0.125, glass);
      for (let j = 0; j < 12; j++) {
        const a = j * Math.PI / 6, dx = x + r * Math.cos(a), z = r * Math.sin(a);
        b(dx - 0.012, y + 0.025, z - 0.012, dx + 0.012, y + 0.125, z + 0.012, wall);
      }
    }
    s.round(0.14, 0, 0.15, 0.15, 0.875, 1, roof);
  },
  brandenburg(b, _g, _p, wall, roof) {
    for (let i = 0; i < 6; i++) for (const z of [-0.16, 0.16]) {
      const x = -0.32 + i * 0.128;
      b(x - 0.03, 0, z - 0.03, x + 0.03, 0.65, z + 0.03, wall);
    }
    b(-0.39, 0.65, -0.24, 0.39, 0.82, 0.24, wall);
    b(-0.4, 0.82, -0.25, 0.4, 0.86, 0.25, roof);
    b(-0.12, 0.86, -0.08, 0.12, 0.91, 0.08, roof);
    for (const x of [-0.09, -0.03, 0.03, 0.09]) b(x - 0.02, 0.91, -0.04, x + 0.02, 1, 0.04, roof);
  },
  "space-needle"(b, _g, _p, wall, roof, glass, s) {
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      s.beam(Math.cos(a) * 0.2, Math.sin(a) * 0.2, Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0, 0.68, 0.02, wall);
    }
    s.round(0, 0, 0.09, 0.32, 0.65, 0.72, roof);
    s.round(0, 0, 0.32, 0.28, 0.72, 0.79, glass);
    s.round(0, 0, 0.33, 0.06, 0.79, 0.9, roof);
    b(-0.01, 0.9, -0.01, 0.01, 1, 0.01, roof);
  },
  "burj-khalifa"(b, _g, p, wall, roof, glass, s) {
    for (let i = 0; i < 7; i++) {
      const r = 0.28 - i * 0.035, y = i * 0.12;
      for (let wing = 0; wing < 3; wing++) {
        const a = wing * Math.PI * 2 / 3, x = Math.cos(a) * r * 0.5, z = Math.sin(a) * r * 0.5;
        s.round(x, z, r * 0.65, r * 0.65, y, y + 0.12, wall, 8);
        s.round(x, z, r * 0.67, r * 0.67, y + 0.08, y + 0.095, glass, 8);
      }
    }
    p(0, 0, 0.035, 0.84, 0.95, roof);
    b(-0.009, 0.94, -0.009, 0.009, 1, 0.009, roof);
  },
  atomium(_b, _g, _p, wall, roof, glass, s) {
    const corners = Array.from({ length: 8 }, (_, i) => {
      const [x, y, z] = [1, 2, 4].map(bit => i & bit ? 1 : -1);
      return [(x - y) * 0.128, 0.56 + (x + y + z) * 0.117, (x + y - 2 * z) * 0.073];
    });
    const hub = [0, 0.56, 0], radius = 0.089;
    s.round(0, 0, 0.15, 0.12, 0, 0.07, roof, 10);
    s.round(0, 0, 0.065, 0.045, 0.07, 0.18, wall, 10);
    /** @param {number[]} a @param {number[]} b */
    const link = ([ax, ay, az], [bx, by, bz]) => s.beam(ax, az, bx, bz, ay, by, 0.018, wall);
    // The cube's twelve edges and eight spokes surround the center atom.
    corners.forEach((corner, i) => {
      for (const bit of [1, 2, 4]) if (!(i & bit)) link(corner, corners[i | bit]);
      link(corner, hub);
      s.sphere(...corner, radius, roof);
    });
    s.sphere(...hub, radius, glass);
  },
  "seattle-central-library"(b, _g, _p, wall, roof, glass, s) {
    b(-0.36, 0, -0.3, 0.36, 0.08, 0.3, wall);
    // Height, plan center, half width and half depth at each crease of the glass shell.
    s.foldedGlass([
      [0.08, -0.04, 0.02, 0.27, 0.23],
      [0.31, 0.055, 0.02, 0.29, 0.245],
      [0.52, -0.04, 0, 0.345, 0.3],
      [0.73, 0.035, -0.035, 0.355, 0.3],
      [1, -0.07, -0.07, 0.255, 0.205],
    ], wall, roof, glass);
  },
};

function architecture(ctx, e, lot, y0, y1, t0) {
  const { T, c } = ctx, seed = hash(`${e.id}:finish`), scale = 0.88 + seed * 0.1, height = y1 - y0;
  const turn = Math.floor(hash(`${e.id}:orientation`) * 4), sin = [0, 1, 0, -1][turn], cos = [1, 0, -1, 0][turn];
  const wall = mix(e.health == null || e.health >= 75 ? T.building : mix(T.building, T.fail, (75 - e.health) / 125), T.info, seed * 0.24);
  const roof = mix(T.roof, T.accent, seed * 0.4), lit = e.state === "merged" && (e.health == null || e.health >= 50);
  const cols = [c(wall), c(lit ? mix(roof, T.done, 0.3) : roof), c(lit ? mix(T.done, T.fg, 0.4) : mix(wall, T.bg, 0.55), 1, lit ? 0.8 : 0)];
  // Each pane's light comes from a hash of the building and the pane's position, so the same city always looks the
  // same. On a lit building some panes are dark and the rest are warm, purple, white or blue at different
  // brightness, so a district of merged buildings does not read as one colour.
  const dark = mix(wall, T.bg, 0.55);
  const pane = (...at) => {
    const key = at.map(n => n.toFixed(3)).join(","), h = hash(`${e.id}:pane:${key}`), dim = hash(`${e.id}:dim:${key}`);
    if (!lit || h < 0.22) return c(mix(dark, T.bg, dim * 0.35));
    const tint = h < 0.5 ? T.run : h < 0.7 ? T.done : h < 0.88 ? T.fg : T.info;
    return c(mix(tint, T.fg, 0.25 + dim * 0.35), 1, 0.4 + dim * 0.6);
  };
  const draft = e.state === "draft", glass = col => !draft && col === cols[2];
  const triangle = [], edges = draft ? new Map() : null;
  const sink = {
    v(x, y, z, nx, ny, nz, col, born) {
      const point = [lot.x + (x * cos - z * sin) * scale, y0 + y * height, lot.z + (x * sin + z * cos) * scale];
      if (edges) {
        triangle.push(point);
        if (triangle.length === 3) {
          const normal = [nx, ny, nz];
          for (let i = 0; i < 3; i++) {
            const a = triangle[i], b = triangle[(i + 1) % 3], ka = a.join(","), kb = b.join(",");
            if (ka === kb) continue;
            const key = ka < kb ? `${ka}:${kb}` : `${kb}:${ka}`;
            const edge = edges.get(key);
            if (edge) {
              edge.shared = true;
              if (Math.abs(dot(edge.normal, normal)) < 1 - 1e-6) edge.crease = true;
            } else edges.set(key, { a, b, normal, shared: false, crease: false });
          }
          triangle.length = 0;
        }
        return;
      }
      const normal = [nx / scale, ny / height, nz / scale], length = Math.hypot(...normal) || 1;
      ctx.solid.v(point[0], point[1], point[2],
        (normal[0] * cos - normal[2] * sin) / length, normal[1] / length, (normal[0] * sin + normal[2] * cos) / length, col, born);
    },
  };
  PREFABS[architectureOf(e).id](
    (x0, y0, z0, x1, y1, z1, col, trim = false) => {
      if (draft && (trim || col === cols[2])) return;
      box(sink, x0, y0, z0, x1, y1, z1, glass(col) ? pane(x0, y0, z0) : col, t0);
    },
    (...args) => gable(sink, ...args, t0),
    (...args) => pyramid(sink, ...args, t0),
    ...cols,
    {
      round: (x, z, r0, r1, a, b, col, n) => frustum(sink, x, z, r0, r1, a, b, glass(col) ? pane(x, a, z) : col, t0, n),
      ring(outer, inner, y0, y1, col) {
        frustum(sink, 0, 0, outer, outer, y0, y1, col, t0, 20, false);
        for (let i = 0; i < 20; i++) {
          const a = i * Math.PI / 10, b = (i + 1) * Math.PI / 10;
          const point = (r, angle) => [r * Math.cos(angle), y1, r * Math.sin(angle)];
          quad(sink, point(outer, a), point(outer, b), point(inner, b), point(inner, a), col, t0);
        }
      },
      dome: (...args) => dome(sink, ...args, t0),
      beam: (...args) => beam(sink, ...args, t0),
      sphere: (...args) => sphere(sink, ...args, t0),
      foldedGlass: (...args) => foldedGlass(sink, ...args, t0),
      sail(a, b, peak, d, e, col) {
        const center = [(a[0] + b[0]) / 2, a[1], (a[2] + d[2]) / 2];
        tri(sink, a, b, peak, col, t0, center);
        tri(sink, d, e, peak, col, t0, center);
        tri(sink, a, d, peak, col, t0, center);
        tri(sink, b, e, peak, col, t0, center);
      },
    });
  if (edges) {
    const outline = c(mix(T.line, T.fg, 0.4));
    // Keep boundaries and corners, not the diagonals that split flat faces into triangles.
    for (const { a, b, shared, crease } of edges.values()) {
      if (!shared || crease) meshBeam(ctx.solid, a, b, 0.02, outline, t0);
    }
  }
}

export { architecture, PREFABS, dome, sphere };
