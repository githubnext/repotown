import { random } from "../util.js";
import { sailingPosition } from "../islands.js";
import { flat, placed, WATER } from "./mesh.js";
import { drawBoat } from "./buildings.js";
import { hex, mix } from "./style.js";

// Project the viewport onto the ground and extend its far edge to include
// rooftops. Test both the camera axes and the island axes after rotation.
function visibleTowns(towns, camera, width, height) {
  const { x, z, yaw, pitch, k } = camera;
  const cos = Math.cos(yaw), sin = Math.sin(yaw), c = Math.abs(cos), s = Math.abs(sin);
  const halfWidth = (width / 2 + 12) / k, halfDepth = (height / 2 + 12) / (k * Math.sin(pitch));
  const lift = 0.5 / Math.tan(pitch);
  return towns.filter(t => {
    const extra = t.roof * lift, depth = halfDepth + extra;
    const dx = t.x - x - sin * extra, dz = t.z - z - cos * extra;
    return Math.abs(dx) <= t.w + c * halfWidth + s * depth &&
      Math.abs(dz) <= t.h + s * halfWidth + c * depth &&
      Math.abs(cos * dx - sin * dz) <= halfWidth + c * t.w + s * t.h &&
      Math.abs(sin * dx + cos * dz) <= depth + s * t.w + c * t.h;
  });
}

const seaColor = T => mix(T.info, T.ground, T.light ? 0.55 : 0.7);

function drawSea({ T, solid, c, born }, { tiles, lanes }) {
  const water = seaColor(T);
  const rand = random("sea");
  const surface = color => c(color, 1, WATER + 1);
  const foam = surface(mix(water, [1, 1, 1], T.light ? 0.48 : 0.22));
  const glint = surface(mix(water, [1, 1, 1], T.light ? 0.26 : 0.12));
  const trough = surface(mix(water, T.light ? T.info : T.ground, 0.28));
  const { x, z } = tiles[0];
  const reachX = Math.max(72.5, ...tiles.map(t => Math.abs(t.x - x) + t.w + 28));
  const reachZ = Math.max(72.5, ...tiles.map(t => Math.abs(t.z - z) + t.h + 28));
  // One surface under every harbor, just below the islands' ground at -0.02.
  flat(solid, x - reachX, z - reachZ, x + reachX, z + reachZ, -0.04, surface(water), born);
  // Broken crests and offset troughs share the same pattern across quays and open sea.
  for (let i = 0; i < 4200; i++) {
    const u = x + (rand() * 2 - 1) * reachX, v = z + (rand() * 2 - 1) * reachZ;
    const width = 0.28 + rand() * 0.82;
    flat(solid, u, v, u + width, v + 0.09, -0.033, trough, born);
    if (rand() < 0.35) continue;
    flat(solid, u + 0.12, v - 0.08, u + width + 0.12, v, -0.03, rand() < 0.4 ? foam : glint, born);
    if (width > 0.65) {
      flat(solid, u + width + 0.21, v - 0.08, u + width + 0.45, v, -0.03, glint, born);
      flat(solid, u - 0.18, v + 0.27, u + width * 0.4, v + 0.34, -0.03, glint, born);
    }
  }
  for (const { path } of lanes) for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 0; d < len; d += 0.66) {
      const x = a.x + (b.x - a.x) * d / len, z = a.z + (b.z - a.z) * d / len;
      flat(solid, x - 0.08, z - 0.08, x + 0.08, z + 0.08, -0.015, c(T.fg), born);
    }
  }
}

function drawSlots(ctx, project, T, tiles, active) {
  ctx.save();
  for (const tile of tiles) {
    if (tile.viewer) continue;
    const { x, z, w, h } = tile;
    ctx.beginPath();
    for (const [dx, dz] of [[-w, -h], [w, -h], [w, h], [-w, h]]) {
      const p = project(x + dx, z + dz);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (tile === active) {
      ctx.fillStyle = hex(T.accent);
      ctx.globalAlpha = 0.22;
      ctx.fill();
    }
    ctx.globalAlpha = tile === active ? 1 : 0.55;
    ctx.strokeStyle = hex(tile === active ? T.accent : T.fg);
    ctx.lineWidth = tile === active ? 2.5 : 1.25;
    ctx.setLineDash(tile === active ? [] : [6, 5]);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShipping(fx, lanes, zoom) {
  lanes.forEach((lane, i) => {
    let progress = fx.still ? 0.5 : (fx.time / 10 + i * 0.37) % 1;
    let wake = fx.still ? 0 : 1;
    if (lane.delivery) {
      const delivery = lane.delivery;
      delivery.start ??= fx.time;
      progress = fx.still || !delivery.event ? delivery.position : Math.min(delivery.position, Math.max(0, fx.time - delivery.start) / 4);
      if (progress === delivery.position) wake = 0;
    }
    const { x, z, angle } = lane.boat = sailingPosition(lane.path, progress);
    const boat = g => placed(g, x, z, angle, Math.min(1.8, Math.max(1, 24 / zoom)));
    drawBoat({ ...fx, solid: boat(fx.solid), alpha: boat(fx.alpha) }, lane.release || lane.dependency,
      { x: 0, z: 0, wake, opacity: 1 });
  });
}

export { seaColor, drawSea, drawSlots, drawShipping, visibleTowns };
