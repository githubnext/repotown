// Free lots: every lot without a building shows a small scene (a lawn, trees, a pond, a garden or a parking lot) picked
// by its hash, so the open city reads as varied parkland rather than one repeated pattern. Park terrain is always wooded.
"use strict";

const { hash } = require("../util.js");
const { box, flat, pyramid, ring } = require("./mesh.js");
const { mix } = require("./style.js");

const LOT_SCENES = ["lawn", "trees", "pond", "garden", "parking"];
// r in [0, 1) picks the scene; trees stay the most common.
const lotSceneOf = r => (r < 0.45 ? "trees" : r < 0.58 ? "lawn" : r < 0.72 ? "pond" : r < 0.86 ? "garden" : "parking");

const SCENES = {
  lawn() {},
  trees({ T, solid, c, born }, x, z, r) {
    const trees = r < 0.2 ? 1 : 2;
    for (let i = 0; i < trees; i++) {
      const tx = x + (hash(`${r}${i}x`) - 0.5) * 0.5, tz = z + (hash(`${r}${i}z`) - 0.5) * 0.5, s = 0.14 + hash(`${r}${i}s`) * 0.08;
      box(solid, tx - 0.03, 0, tz - 0.03, tx + 0.03, 0.1, tz + 0.03, c(mix(T.building, T.bg, 0.3)), born);
      pyramid(solid, tx, tz, s, 0.08, 0.08 + s * 2.8, c(mix(T.park, T.ok, T.light ? 0.3 : 0.24)), born);
    }
  },
  // A round pond in a stone rim, with a lily pad and a clump of reeds.
  pond({ T, solid, c, born }, x, z, r) {
    const px = x + (hash(`${r}px`) - 0.5) * 0.12, pz = z + (hash(`${r}pz`) - 0.5) * 0.12;
    ring(solid, px, pz, 0.27, 0.33, 0, 0.02, c(mix(T.road, T.fg, 0.25)), born);
    ring(solid, px, pz, 0, 0.27, 0, 0.008, c(mix(T.info, T.ground, T.light ? 0.35 : 0.5)), born);
    ring(solid, px - 0.08, pz + 0.06, 0, 0.05, 0, 0.012, c(mix(T.park, T.ok, 0.45)), born, 10);
    const reed = c(mix(T.park, T.ok, T.light ? 0.4 : 0.32));
    for (let i = 0; i < 3; i++) {
      const rx = px + 0.27 - i * 0.04, rz = pz - 0.24 + i * 0.03, h = 0.1 + hash(`${r}${i}reed`) * 0.08;
      box(solid, rx - 0.008, 0, rz - 0.008, rx + 0.008, h, rz + 0.008, reed, born);
    }
  },
  // A community garden: rows of crops on dark soil, with a flower bed along one edge.
  garden({ T, solid, c, born }, x, z, r) {
    flat(solid, x - 0.36, z - 0.34, x + 0.36, z + 0.3, 0.005, c(mix(T.building, T.ground, 0.55)), born);
    const crop = c(mix(T.park, T.ok, T.light ? 0.45 : 0.38));
    for (let i = 0; i < 4; i++) {
      const rx = x - 0.27 + i * 0.18;
      box(solid, rx - 0.035, 0, z - 0.28, rx + 0.035, 0.04 + hash(`${r}${i}crop`) * 0.03, z + 0.18, crop, born);
    }
    const blooms = [T.warn, T.done, T.fail, T.run];
    for (let i = 0; i < 6; i++) {
      const fx = x - 0.32 + i * 0.13, fz = z + 0.25, bloom = c(blooms[(i + Math.floor(r * 97)) % blooms.length]);
      box(solid, fx - 0.025, 0, fz - 0.025, fx + 0.025, 0.05, fz + 0.025, bloom, born);
    }
  },
  // A small parking lot: striped asphalt with a car or two.
  parking({ T, solid, c, born }, x, z, r) {
    flat(solid, x - 0.42, z - 0.42, x + 0.42, z + 0.42, 0.005, c(mix(T.road, T.bg, 0.15)), born);
    const stripe = c(mix(T.road, T.fg, 0.45));
    for (let i = 0; i < 5; i++) {
      const sx = x - 0.38 + i * 0.19;
      flat(solid, sx - 0.008, z - 0.38, sx + 0.008, z - 0.08, 0.007, stripe, born);
      flat(solid, sx - 0.008, z + 0.08, sx + 0.008, z + 0.38, 0.007, stripe, born);
    }
    const paints = [T.info, T.fail, T.idle, T.run, T.done];
    for (let i = 0; i < 8; i++) {
      if (hash(`${r}${i}car`) > 0.3) continue;
      const cx = x - 0.285 + (i % 4) * 0.19, cz = z + (i < 4 ? -0.23 : 0.23), paint = c(mix(paints[Math.floor(hash(`${r}${i}paint`) * paints.length)], T.bg, 0.15));
      box(solid, cx - 0.06, 0.01, cz - 0.11, cx + 0.06, 0.06, cz + 0.11, paint, born);
      box(solid, cx - 0.045, 0.06, cz - 0.06, cx + 0.045, 0.095, cz + 0.05, c(mix(T.building, T.fg, 0.2)), born);
    }
  },
};

/** Draws the free lot centred at (x, z): its grass and the scene r picks (or the one named by scene). */
function drawFreeLot(ctx, x, z, r, scene = lotSceneOf(r)) {
  flat(ctx.solid, x - 0.48, z - 0.48, x + 0.48, z + 0.48, 0.003, ctx.c(ctx.T.park), ctx.born);
  SCENES[scene](ctx, x, z, r);
  return scene;
}

module.exports = { LOT_SCENES, lotSceneOf, drawFreeLot };
