import { MAX_FLOWS } from "../catalog.js";
import { heightOf, lengthOf, pathAt, PITCH, route } from "../layout.js";
import { resolveRef } from "../refs.js";
import { hash } from "../util.js";
import { box, flat, ring, tri } from "./mesh.js";
import { mix } from "./style.js";
import { readable } from "./palette.js";

const ALWAYS = -1000;

// Follow immediate work links only. Mentions, blockers and arbitrary flows aren't ancestry.
export function descendantPaths(model, plan) {
  const connections = [];
  for (const item of model.entities) if (item.for) connections.push({ from: item.for, to: item.id });
  for (const flow of model.flows) {
    if (flow.label === "about" && model.byId.get(flow.from)?.kind === "issue") connections.push({ from: flow.to, to: flow.from });
  }
  const { paths } = layerPaths({ connections, relations: ["subIssue", "closedBy"] }, model, plan);
  return paths.filter(p => p.length);
}

export function buildDescendantLinks({ solid, T, c }, model, plan) {
  const paths = descendantPaths(model, plan);
  if (!paths.length) return;
  // Tint the road itself so shared segments stay quiet even where many paths overlap.
  buildLayer({ solid, T, c: rgb => c(mix(T.road, rgb, 0.32)) }, paths, "accent", null, null);
}

// End the trace at the curb, not underneath the centre of the building.
function terminal(lot, toward) {
  if (lot.airport) return { x: lot.x, z: lot.z - lot.airport.depth / 2 };
  const radius = lot.hall ? lot.hall.width / 2 : lot.kind === "release" || lot.kind === "dependency" ? 0.65 : 0.5;
  return { x: lot.x + Math.sign(toward.x - lot.x) * radius, z: lot.z + Math.sign(toward.z - lot.z) * radius };
}

// Both views use the same resolved, directed pairs and the same per-layer limit.
export function layerLinks(layer, model, plan) {
  const paths = new Map();
  function connect(from, to) {
    if (!from || !to || from === to || !plan.lots.has(from) || !plan.lots.has(to)) return;
    const key = JSON.stringify([from, to]);
    if (paths.has(key) || paths.size > MAX_FLOWS) return;
    paths.set(key, { from, to });
  }
  for (const { from, to } of layer.connections ?? []) connect(resolveRef(model, from)?.id, resolveRef(model, to)?.id);
  if (layer.flow) for (const flow of model.flows) if (flow.label === layer.flow) connect(flow.from, flow.to);
  if (layer.relations) for (const item of model.entities) {
    if (layer.relations.includes("for")) connect(item.id, item.for);
    for (const link of item.related ?? []) if (layer.relations.includes(link.relation)) connect(item.id, link.id);
    if (paths.size > MAX_FLOWS) break;
  }
  return { paths: [...paths.values()].slice(0, MAX_FLOWS), limited: paths.size > MAX_FLOWS };
}

export function layerPaths(layer, model, plan) {
  const { paths, limited } = layerLinks(layer, model, plan);
  return { limited, paths: paths.map(({ from, to }) => {
    const a = plan.lots.get(from), b = plan.lots.get(to);
    let path;
    if (a.x === b.x && a.z === b.z) {
      // Floors sharing a tower connect along its outside wall.
      path = [from, to].map(id => ({ x: a.x + 0.43, z: a.z, y: heightOf(model.byId.get(id)) }));
    } else {
      path = route(plan, from, to);
      const start = terminal(a, path[1]), end = terminal(b, path.at(-2));
      path[0] = start;
      path[path.length - 1] = end;
    }
    return { from, to, path, length: lengthOf(path) };
  }) };
}

export function buildLayer({ solid, T, c }, paths, tone, selected, signals, directed = false) {
  const rim = c(T.bg, 1, 1), ink = c(T[tone], 1, 1);
  const muted = c(readable(mix(T.road, T[tone], 0.32), T.bg, 3), 1, 1);
  const light = directed ? c(T.fg, 1, ink[4]) : c(T[tone], 0.5, ink[4]);
  const width = directed ? 0.075 : 0.045, border = directed ? 0.125 : 0.075;
  for (const { from, to, path, length, moving = true } of paths) {
    const dim = selected && selected !== from && selected !== to;
    const color = dim ? muted : ink;
    if (!dim && signals && moving) {
      const distance = length || Math.abs(path[1].y - path[0].y);
      const count = Math.min(6, Math.max(1, Math.round(distance / 2.5)));
      if (distance) signals.push({ path, vertical: !length, distance, count, phase: hash(`${from}:${to}`), light, directed });
    }
    if (!length) {
      const [a, b] = path;
      box(solid, a.x - 0.035, Math.min(a.y, b.y), a.z - 0.035, a.x + 0.035, Math.max(a.y, b.y), a.z + 0.035, color, ALWAYS);
      box(solid, b.x - 0.06, b.y - 0.06, b.z - 0.06, b.x + 0.06, b.y + 0.06, b.z + 0.06, rim, ALWAYS, color);
      continue;
    }
    // The road markings reach 0.004. Lay the circuit just above them, below the selection ring.
    const y = dim ? 0.012 : 0.018;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
      flat(solid, x0 - border, z0 - border, x1 + border, z1 + border, y - 0.004, rim, ALWAYS);
      flat(solid, x0 - width, z0 - width, x1 + width, z1 + width, y, color, ALWAYS);
      if (directed) {
        // Align arrows from the receiving end so shared streets read as one
        // inbound route, including at low zoom and with motion disabled.
        const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
        for (let d = PITCH / 2; d < x1 - x0 + z1 - z0 - .5; d += PITCH) {
          const x = b.x - dx * d, z = b.z - dz * d;
          const point = (along, side, up) => [x + dx * along + dz * side, y + up, z + dz * along - dx * side];
          tri(solid, point(.42, 0, .006), point(-.32, -.38, .006), point(-.32, .38, .006), rim, ALWAYS);
          tri(solid, point(.3, 0, .01), point(-.24, -.27, .01), point(-.24, .27, .01), color, ALWAYS);
        }
      }
    }
    for (const { x, z } of path) box(solid, x - 0.085, 0, z - 0.085, x + 0.085, y + 0.024, z + 0.085, rim, ALWAYS, color);
    const { x, z, dx, dz } = pathAt(path, length - 0.12);
    const wing = side => [x - dx * 0.24 + dz * side, y + 0.004, z - dz * 0.24 - dx * side];
    tri(solid, [x, y + 0.004, z], wing(-0.14), wing(0.14), color, ALWAYS);
  }
}

export function drawSignals({ alpha, time }, signals) {
  for (const { path, vertical, distance, count, phase, light, directed } of signals) {
    const spacing = distance / count;
    const offset = (time * Math.min(1.2, spacing / 1.6) + phase * spacing) % spacing;
    for (let i = 0; i < count; i++) {
      const d = offset + i * spacing;
      const { x, z } = vertical ? path[0] : pathAt(path, d);
      const y = vertical ? path[0].y + (path[1].y - path[0].y) * d / distance : 0.045;
      // Ease dots into and out of each terminal instead of blinking at the wrap.
      const radius = (directed ? .11 : .062) * Math.min(1, d / 0.16, (distance - d) / 0.16);
      // A single face keeps the translucent dot from blending with its own sides.
      ring(alpha, x, z, 0, radius, y, y, light, ALWAYS, 8);
    }
  }
}
