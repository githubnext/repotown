import { MAX_FLOWS } from "../catalog.js";
import { heightOf, lengthOf, pathAt, route } from "../layout.js";
import { resolveRef } from "../refs.js";
import { hash } from "../util.js";
import { box, flat, quad, ring, tri } from "./mesh.js";
import { mix } from "./style.js";
import { readable } from "./palette.js";

const ALWAYS = -1000;

// Follow immediate work links only. Mentions, blockers and arbitrary flows aren't ancestry.
export function descendantLinks(model, plan) {
  const links = new Map();
  function connect(from, to) {
    const a = plan.lots.get(from), b = plan.lots.get(to);
    if (!a || !b || (a.x === b.x && a.z === b.z) || links.size >= MAX_FLOWS) return;
    links.set(JSON.stringify([from, to]), { from, to });
  }
  for (const item of model.entities) {
    if (item.for) connect(item.for, item.id);
    for (const link of item.related ?? []) {
      if (link.relation === "parent" || link.relation === "closes") connect(link.id, item.id);
    }
    if (links.size >= MAX_FLOWS) break;
  }
  for (const flow of model.flows) {
    if (flow.label === "about" && model.byId.get(flow.from)?.kind === "issue") connect(flow.to, flow.from);
  }
  return [...links.values()];
}

export function buildDescendantLinks({ alpha, T, c }, model, plan) {
  const links = descendantLinks(model, plan);
  if (!links.length) return;
  const tint = mix(T.accent, T.fg, 0.45);
  const opacity = 0.35 * Math.min(1, Math.sqrt(24 / links.length));
  const line = c(tint, opacity, 1), tip = c(tint, opacity * 1.5, 1);
  for (const { from, to } of links) {
    const a = plan.lots.get(from), b = plan.lots.get(to);
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    const start = heightOf(model.byId.get(from), a), end = heightOf(model.byId.get(to), b);
    // Keep short hops between adjacent plots below their floating status icons.
    const lift = Math.min(0.85, length * length * 0.06);
    const point = (t, side) => [
      a.x + dx * t - dz / length * side,
      start + (end - start) * t + 4 * lift * t * (1 - t),
      a.z + dz * t + dx / length * side,
    ];
    // A single translucent surface avoids bright seams where the sides of a beam overlap.
    const endT = 1 - Math.min(0.25, 0.42 / length), head = endT - 0.2 / length;
    let left = point(0, -0.018), right = point(0, 0.018);
    for (let i = 1; i <= 12; i++) {
      const t = head * i / 12, nextLeft = point(t, -0.018), nextRight = point(t, 0.018);
      quad(alpha, left, right, nextRight, nextLeft, line, ALWAYS);
      left = nextLeft; right = nextRight;
    }
    tri(alpha, point(head, -0.085), point(head, 0.085), point(endT, 0), tip, ALWAYS);
  }
}

// End the trace at the curb, not underneath the centre of the building.
function terminal(lot, toward) {
  if (lot.airport) return { x: lot.x, z: lot.z - lot.airport.depth / 2 };
  const radius = lot.hall ? lot.hall.width / 2 : lot.kind === "release" || lot.kind === "dependency" ? 0.65 : 0.5;
  return { x: lot.x + Math.sign(toward.x - lot.x) * radius, z: lot.z + Math.sign(toward.z - lot.z) * radius };
}

export function layerPaths(layer, model, plan) {
  const paths = new Map();
  function connect(from, to) {
    if (!from || !to || from === to || !plan.lots.has(from) || !plan.lots.has(to)) return;
    const key = JSON.stringify([from, to]);
    if (paths.has(key) || paths.size > MAX_FLOWS) return;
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
    paths.set(key, { from, to, path, length: lengthOf(path) });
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

export function buildLayer({ solid, T, c }, paths, tone, selected, signals) {
  const rim = c(T.bg, 1, 1), ink = c(T[tone], 1, 1);
  const muted = c(readable(mix(T.road, T[tone], 0.32), T.bg, 3), 1, 1);
  const light = c(T[tone], 0.5, ink[4]);
  for (const { from, to, path, length } of paths) {
    const dim = selected && selected !== from && selected !== to;
    const color = dim ? muted : ink;
    if (!dim) {
      const distance = length || Math.abs(path[1].y - path[0].y);
      const count = Math.min(6, Math.max(1, Math.round(distance / 2.5)));
      if (distance) signals.push({ path, vertical: !length, distance, count, phase: hash(`${from}:${to}`), light });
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
      flat(solid, x0 - 0.075, z0 - 0.075, x1 + 0.075, z1 + 0.075, y - 0.004, rim, ALWAYS);
      flat(solid, x0 - 0.045, z0 - 0.045, x1 + 0.045, z1 + 0.045, y, color, ALWAYS);
    }
    for (const { x, z } of path) box(solid, x - 0.085, 0, z - 0.085, x + 0.085, y + 0.024, z + 0.085, rim, ALWAYS, color);
    const { x, z, dx, dz } = pathAt(path, length - 0.12);
    const wing = side => [x - dx * 0.24 + dz * side, y + 0.004, z - dz * 0.24 - dx * side];
    tri(solid, [x, y + 0.004, z], wing(-0.14), wing(0.14), color, ALWAYS);
  }
}

export function drawSignals({ alpha, time }, signals) {
  for (const { path, vertical, distance, count, phase, light } of signals) {
    const spacing = distance / count;
    const offset = (time * Math.min(1.2, spacing / 1.6) + phase * spacing) % spacing;
    for (let i = 0; i < count; i++) {
      const d = offset + i * spacing;
      const { x, z } = vertical ? path[0] : pathAt(path, d);
      const y = vertical ? path[0].y + (path[1].y - path[0].y) * d / distance : 0.045;
      // Ease dots into and out of each terminal instead of blinking at the wrap.
      const radius = 0.062 * Math.min(1, d / 0.16, (distance - d) / 0.16);
      // A single face keeps the translucent dot from blending with its own sides.
      ring(alpha, x, z, 0, radius, y, y, light, ALWAYS, 8);
    }
  }
}
