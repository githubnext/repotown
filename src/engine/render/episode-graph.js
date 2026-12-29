import { zoneOf } from "../catalog.js";
import { keyOf } from "../layout.js";
import { LOBBY } from "../model.js";
import { ALWAYS, drawBuildingShadow } from "./buildings.js";
import { drawDistrictLot } from "./lots.js";
import { buffer, flat, packColor, quad, STRIDE, tri, WATER } from "./mesh.js";
import { mix } from "./style.js";
import { tileGeometry } from "./tile-sample.js";
import { meshProgram } from "./webgl.js";

// One unit of paving per node. Fit even a wide factory or a single storey of
// a stacked PR onto it, keeping the contact plane and camera identical.
function graphTile({ town, e }) {
  const { T } = town;
  const lot = { ...town.plan.lots.get(e.id), x: 0, z: 0 };
  // The intervening storeys are separate PR nodes, not part of the feature.
  if (e.kind === "feature") e = { ...e, stack: { ...e.stack, top: LOBBY } };
  const buffers = tileGeometry(town, e, lot);
  let left = Infinity, right = -Infinity, back = Infinity, front = -Infinity, bottom = Infinity, top = -Infinity;
  for (const buf of buffers) {
    const v = buf.view();
    for (let i = 0; i < v.length; i += STRIDE) {
      left = Math.min(left, v[i]); right = Math.max(right, v[i]);
      bottom = Math.min(bottom, v[i + 1]); top = Math.max(top, v[i + 1]);
      back = Math.min(back, v[i + 2]); front = Math.max(front, v[i + 2]);
    }
  }
  const boat = e.kind === "dependency";
  if (boat) bottom = 0; // Keep the waterline, including a listing ship's submerged bow.
  const scale = 0.86 / Math.max(right - left, front - back, 0.86);
  const vertical = Math.min(scale, 0.92 / (top - bottom));
  for (const buf of buffers) {
    const v = buf.view();
    for (let i = 0; i < v.length; i += STRIDE) {
      v[i] = (v[i] - (left + right) / 2) * scale;
      v[i + 1] = (v[i + 1] - bottom) * vertical + 0.004;
      v[i + 2] = (v[i + 2] - (back + front) / 2) * scale;
    }
  }
  const district = town.plan.blocks.get(keyOf(lot.bx, lot.bz))?.kind ?? zoneOf(e.kind);
  const style = town.lotStyles.get(district), solid = buffers[0];
  flat(solid, -0.54, -0.54, 0.54, 0.54, 0, packColor(T.road), ALWAYS);
  if (boat) flat(solid, -0.49, -0.49, 0.49, 0.49, 0.001, packColor(mix(T.info, T.ground, 0.5), 1, WATER), ALWAYS);
  else if (style) drawDistrictLot({ T, solid, c: packColor, born: ALWAYS }, style, 0, 0, 0.5, true, district);
  else flat(solid, -0.49, -0.49, 0.49, 0.49, 0.001, packColor(mix(T.road, T.fg, 0.09)), ALWAYS);
  if (!boat && top > bottom) drawBuildingShadow(buffers[2], 0, 0, (right - left) * scale * 0.45, (front - back) * scale * 0.45,
    (top - bottom) * vertical, packColor([0, 0, 0], T.light ? 0.12 : 0.28));
  return buffers;
}

// Use the town shader for both the installed tile meshes and Cracktro's flattened
// splines. Expand segments to triangles: WebGL line widths are often capped at 1px.
function wires({ line, lineEdge, tri: arrows, triEdge }, edges, T, focus) {
  const mesh = buffer();
  const colors = edges.map(({ tone }, i) => packColor(T[tone], focus < 0 || focus === i ? 1 : 0.22, 1));
  // Store distance along each routed spline in Z. The far clip plane can then
  // draw every path from its source without rebuilding the mesh each frame.
  const total = new Float64Array(edges.length), distance = new Float64Array(edges.length);
  for (let i = 0; i < line.length; i += 4)
    total[lineEdge[i / 2]] += Math.hypot(line[i + 2] - line[i], line[i + 3] - line[i + 1]);
  for (let i = 0; i < arrows.length; i += 6) {
    const x = (arrows[i + 2] + arrows[i + 4]) / 2, y = (arrows[i + 3] + arrows[i + 5]) / 2;
    total[triEdge[i / 2]] += Math.hypot(arrows[i] - x, arrows[i + 1] - y);
  }
  for (let i = 0; i < line.length; i += 4) {
    const x = line[i], y = line[i + 1], u = line[i + 2], v = line[i + 3];
    const index = lineEdge[i / 2], length = Math.hypot(u - x, v - y);
    if (!length) continue;
    const scale = (index === focus ? 2.4 : 1.35) / length;
    const dx = (v - y) * scale, dy = (x - u) * scale;
    const a = distance[index] / total[index];
    distance[index] += length;
    const b = distance[index] / total[index];
    quad(mesh, [x - dx, y - dy, a], [u - dx, v - dy, b], [u + dx, v + dy, b], [x + dx, y + dy, a], colors[index], ALWAYS);
  }
  const point = (i, z) => [arrows[i], arrows[i + 1], z];
  for (let i = 0; i < arrows.length; i += 6) {
    const index = triEdge[i / 2], base = total[index] ? distance[index] / total[index] : 0;
    tri(mesh, point(i, 1), point(i + 2, base), point(i + 4, base), colors[index], ALWAYS);
  }
  return mesh;
}

export function graphRenderer(canvas) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl || gl.isContextLost()) throw new Error("WebGL unavailable");
  const program = meshProgram(gl), tiles = new Map();
  gl.depthFunc(gl.LEQUAL);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const routes = gl.createBuffer();
  let count = 0, theme, drawn;

  function upload(item) {
    const { town, e } = item;
    const buffers = graphTile(item);
    const { right, up, forward } = town.basis;
    const projection = right.flatMap((x, i) => [x * Math.SQRT2, up[i] * Math.SQRT2, forward[i] / 256, 0]);
    const handle = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, handle);
    gl.bufferData(gl.ARRAY_BUFFER, buffers.reduce((n, b) => n + b.view().byteLength, 0), gl.STATIC_DRAW);
    let offset = 0;
    for (const buf of buffers) {
      if (buf.count) gl.bufferSubData(gl.ARRAY_BUFFER, offset, buf.view());
      offset += buf.count * STRIDE * Float32Array.BYTES_PER_ELEMENT;
    }
    return { handle, projection, counts: buffers.map(b => b.count), e, rotation: town.rotation, tileFor: town.tileFor, lotStyles: town.lotStyles };
  }

  return {
    sync(items, T) {
      for (const [id, tile] of tiles) {
        const item = items.get(id);
        if (theme === T && item?.e === tile.e && item.town.rotation === tile.rotation &&
            item.town.tileFor === tile.tileFor && item.town.lotStyles === tile.lotStyles) continue;
        gl.deleteBuffer(tile.handle);
        tiles.delete(id);
      }
      theme = T;
      for (const [id, item] of items) if (!tiles.has(id)) tiles.set(id, upload(item));
    },
    draw(width, height, positions, { camera, geometry, edges, focus, progress }) {
      const dpr = Math.min(2, window.devicePixelRatio);
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const { x, y, k } = camera;
      const m = new Float32Array([2 * k / width, 0, 0, 0, 0, -2 * k / height, 0, 0, 0, 0, 1, 0,
        2 * x / width - 1, 1 - 2 * y / height, 1 - progress, 1]);
      program.use(m, 0, 0, false, theme.run);
      if (progress > 0) {
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
        gl.bindBuffer(gl.ARRAY_BUFFER, routes); program.bind();
        if (!drawn || drawn.geometry !== geometry || drawn.edges !== edges || drawn.focus !== focus || drawn.theme !== theme) {
          const mesh = wires(geometry, edges, theme, focus);
          count = mesh.count;
          gl.bufferData(gl.ARRAY_BUFFER, mesh.view(), gl.STATIC_DRAW);
          drawn = { geometry, edges, focus, theme };
        }
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
      m[14] = 0;
      gl.enable(gl.DEPTH_TEST);
      for (const [id, { x, y, size }] of positions) {
        if (!size || x + size < 0 || x - size > width || y + size < 0 || y - size > height) continue;
        const { handle, projection, counts: [solid, lines, alpha] } = tiles.get(id);
        for (let i = 0; i < 12; i += 4) {
          m[i] = projection[i] * size / width;
          m[i + 1] = projection[i + 1] * size / height;
          m[i + 2] = projection[i + 2];
        }
        m[12] = 2 * x / width - 1;
        m[13] = 1 - 2 * y / height;
        gl.uniformMatrix4fv(program.u.uMVP, false, m);
        gl.bindBuffer(gl.ARRAY_BUFFER, handle); program.bind();
        gl.depthMask(true); gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, solid);
        if (lines) gl.drawArrays(gl.LINES, solid, lines);
        if (alpha) {
          gl.enable(gl.BLEND); gl.depthMask(false);
          gl.drawArrays(gl.TRIANGLES, solid + lines, alpha);
        }
      }
    },
    destroy() {
      for (const tile of tiles.values()) gl.deleteBuffer(tile.handle);
      gl.deleteBuffer(routes);
      gl.deleteProgram(program.p);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
