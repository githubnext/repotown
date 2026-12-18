// Free lots: every lot without a building shows a small scene (a lawn, trees, a meadow, a garden or a parking lot) picked
// by its hash. Terrain stays quiet, mostly lawn with a few low-contrast accents, so buildings and districts lead.
import { hash, random } from "../util.js";
import { box, flat, pyramid, WATER } from "./mesh.js";
import { mix } from "./style.js";
import { readable } from "./palette.js";
import { factionOfDistrict } from "./factions.js";

const LOT_SCENES = ["lawn", "trees", "meadow", "garden", "parking"];
// r in [0, 1) picks the scene; plain lawn is the most common.
const lotSceneOf = r => (r < 0.62 ? "lawn" : r < 0.84 ? "trees" : r < 0.92 ? "meadow" : r < 0.96 ? "garden" : "parking");

// Reserve full-strength state colours for buildings and signs.
const tint = (T, colour) => mix(T.road, colour, 0.18);

// A lot's hue: its explicit tone, else its district's faction hue, else none.
function districtHue(T, tone, district) {
  return tone ? T[tone] : T.factions?.[factionOfDistrict(district)] ?? null;
}

function districtColor(T, tone, base = T.ground, district) {
  const hue = districtHue(T, tone, district);
  return hue ? mix(base, hue, 0.34) : null;
}

// Keep the markings at the lot edges so they remain visible around buildings.
/** @param {{ tone?: string, pattern?: string, scenes?: string[] }} style */
function drawDistrictLot(ctx, style, x, z, r, occupied, district) {
  const { tone, pattern, scenes } = style;
  const { T, solid, c, born } = ctx;
  const ground = c(districtColor(T, tone, T.ground, district) ?? T.park);
  // Check contrast after applying the layer, bypassing shading on both surfaces.
  ground[4] = 1;
  const ink = [...readable(c(districtHue(T, tone, district) ?? T.ok).slice(0, 3), ground, 3), 1, 1];
  flat(solid, x - 0.49, z - 0.49, x + 0.49, z + 0.49, 0.001, ground, born);
  const mark = (u, v, w, h) => flat(solid, x + u, z + v, x + u + w, z + v + h, 0.003, ink, born);
  switch (pattern) {
    case "corners":
      for (const u of [-0.48, 0.32]) for (const v of [-0.48, 0.32]) {
        mark(u, v < 0 ? v : 0.43, 0.16, 0.05);
        mark(u < 0 ? u : 0.43, v, 0.05, 0.16);
      }
      break;
    case "grid":
      for (const u of [-0.26, -0.01, 0.24]) {
        mark(u, -0.49, 0.02, 0.98);
        mark(-0.49, u, 0.98, 0.02);
      }
      break;
    case "stripes":
      for (let i = 0; i < 5; i++) for (const v of [-0.48, 0.38]) mark(-0.45 + i * 0.2, v, 0.1, 0.1);
      break;
    case "circuit":
      for (const s of [-1, 1]) {
        mark(-0.49, s * 0.44 - 0.02, 0.98, 0.04);
        mark(s * 0.24 - 0.06, s * 0.42 - 0.06, 0.12, 0.12);
      }
      break;
    case "rails":
      for (const u of [-0.47, -0.37, 0.33, 0.43]) mark(u, -0.49, 0.04, 0.98);
      break;
    case "checkerboard":
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if ((i + j) % 2 === 0) mark(-0.48 + i * 0.32, -0.48 + j * 0.32, 0.32, 0.32);
      }
      break;
    case "boardwalk":
      for (let i = 1; i < 6; i++) mark(-0.49, -0.49 + i * 0.16, 0.98, 0.025);
      break;
  }
  if (occupied) return;
  // The first scene dominates; split the remaining lots between the alternatives.
  const scene = !scenes ? lotSceneOf(r) : scenes.length === 1 || r < 0.65 ? scenes[0] :
    scenes[1 + Math.floor((r - 0.65) / 0.35 * (scenes.length - 1))];
  ctx.tile(scene, x, z, r);
}

export const SCENES = {
  open(ctx, x, z, r) {
    if (ctx.openStyle) drawDistrictLot(ctx, ctx.openStyle, x, z, r, false, "open");
    else drawFreeLot(ctx, x, z, r);
  },
  park(ctx, x, z) { drawFreeLot(ctx, x, z, 0.5, "trees"); },
  lawn() {},
  trees({ T, solid, c, born }, x, z, r) {
    const trees = r < 0.7 ? 1 : 2;
    for (let i = 0; i < trees; i++) {
      const tx = x + (hash(`${r}${i}x`) - 0.5) * 0.5, tz = z + (hash(`${r}${i}z`) - 0.5) * 0.5, s = 0.11 + hash(`${r}${i}s`) * 0.06;
      box(solid, tx - 0.025, 0, tz - 0.025, tx + 0.025, 0.08, tz + 0.025, c(mix(T.building, T.bg, 0.5)), born);
      pyramid(solid, tx, tz, s, 0.07, 0.07 + s * 2.4, c(mix(T.park, T.ok, 0.06)), born);
    }
  },
  // Wildflowers scattered among tufts of tall grass.
  meadow({ T, solid, c, born }, x, z, r) {
    const rand = random(`meadow:${r}`), grass = c(mix(T.park, T.ok, 0.08));
    const blooms = [c(tint(T, T.run)), c(tint(T, T.done))];
    for (let i = 0; i < 9; i++) {
      const fx = x - 0.33 + (i % 3) * 0.26 + rand() * 0.14, fz = z - 0.33 + Math.floor(i / 3) * 0.26 + rand() * 0.14;
      const h = 0.04 + rand() * 0.05;
      pyramid(solid, fx, fz, 0.05, 0, h, grass, born);
      if (i % 4 === 0) box(solid, fx - 0.025, h - 0.015, fz - 0.025, fx + 0.025, h + 0.015, fz + 0.025, blooms[i % 2], born);
    }
  },
  // A community garden: rows of crops on dark soil, with a flower bed along one edge.
  garden({ T, solid, c, born }, x, z, r) {
    flat(solid, x - 0.36, z - 0.34, x + 0.36, z + 0.3, 0.005, c(mix(T.building, T.ground, 0.55)), born);
    const crop = c(mix(T.park, T.ok, 0.08));
    for (let i = 0; i < 4; i++) {
      const rx = x - 0.27 + i * 0.18;
      box(solid, rx - 0.035, 0, z - 0.28, rx + 0.035, 0.04 + hash(`${r}${i}crop`) * 0.03, z + 0.18, crop, born);
    }
    const blooms = [T.warn, T.done, T.fail, T.run];
    for (let i = 0; i < 6; i++) {
      const fx = x - 0.32 + i * 0.13, fz = z + 0.25, bloom = c(tint(T, blooms[(i + Math.floor(r * 97)) % blooms.length]));
      box(solid, fx - 0.025, 0, fz - 0.025, fx + 0.025, 0.05, fz + 0.025, bloom, born);
    }
  },
  // A small parking lot: striped asphalt with a car or two.
  parking({ T, solid, c, born }, x, z, r) {
    flat(solid, x - 0.42, z - 0.42, x + 0.42, z + 0.42, 0.005, c(mix(T.road, T.bg, 0.15)), born);
    const stripe = c(mix(T.road, T.fg, 0.08));
    for (let i = 0; i < 5; i++) {
      const sx = x - 0.38 + i * 0.19;
      flat(solid, sx - 0.008, z - 0.38, sx + 0.008, z - 0.08, 0.007, stripe, born);
      flat(solid, sx - 0.008, z + 0.08, sx + 0.008, z + 0.38, 0.007, stripe, born);
    }
    const paints = [T.info, T.fail, T.idle, T.run, T.done];
    for (let i = 0; i < 8; i++) {
      if (hash(`${r}${i}car`) > 0.2) continue;
      const cx = x - 0.285 + (i % 4) * 0.19, cz = z + (i < 4 ? -0.23 : 0.23), paint = c(tint(T, paints[Math.floor(hash(`${r}${i}paint`) * paints.length)]));
      box(solid, cx - 0.06, 0.01, cz - 0.11, cx + 0.06, 0.06, cz + 0.11, paint, born);
      box(solid, cx - 0.045, 0.06, cz - 0.06, cx + 0.045, 0.095, cz + 0.05, c(mix(T.building, T.fg, 0.2)), born);
    }
  },
};

/** Draws the free lot centred at (x, z): its grass and the scene r picks (or the one named by scene). */
function drawFreeLot(ctx, x, z, r, scene = lotSceneOf(r)) {
  ctx.tile("grass", x, z, r);
  ctx.tile(scene, x, z, r);
  return scene;
}

function drawRiver({ T, solid, c, born }, { x0, x1, z0, z1, bank }, coast = false) {
  const stone = c(mix(T.road, T.fg, 0.3));
  if (bank > z1) {
    flat(solid, x0, z1, x1, bank, -0.01, c(T.ground), born);
    flat(solid, x0 + 0.2, z1, x1 - 0.2, bank, 0, c(mix(T.road, T.fg, 0.1)), born);
  }
  box(solid, x0, 0, z1, x1, 0.06, z1 + 0.15, stone, born);
  for (let x = x0 + 0.5; x < x1; x += 1.5) box(solid, x - 0.05, 0.06, z1, x + 0.05, 0.18, z1 + 0.14, c(T.building), born, stone);
  if (coast) return;
  const water = mix(T.info, T.ground, T.light ? 0.45 : 0.5);
  flat(solid, x0, z0, x1, z1, 0, c(water, 1, WATER), born);
  flat(solid, x0, z0 - 0.32, x1, z0, 0, c(T.park), born);
  const rand = random("river"), ripple = c(mix(water, [1, 1, 1], 0.45), 1, WATER);
  for (let z = z0 + 0.12; z < z1 - 0.12; z += 0.28) {
    for (let x = x0 + rand(); x < x1 - 0.5; x += 0.65 + rand()) flat(solid, x, z, x + 0.12 + rand() * 0.36, z + 0.03, 0.004, ripple, born);
  }
}

export { LOT_SCENES, lotSceneOf, drawFreeLot, drawDistrictLot, districtColor, drawRiver };
