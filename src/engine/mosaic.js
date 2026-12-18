import { flight, minimumJerk } from "./cinematography.js";
import { fail } from "./util.js";

function fields(value, allowed, path) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path}: expected an object`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${path}: unknown field ${key}`);
}

function pane(value, path) {
  fields(value, ["id", "rect", "camera"], path);
  const { id, rect = [0, 0, 1, 1], camera } = value;
  if (typeof id !== "string" || !id.trim()) fail(`${path}: expected a nonempty id`);
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite) ||
      rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0 ||
      rect[0] + rect[2] > 1 || rect[1] + rect[3] > 1) fail(`${path}: invalid normalized rect`);
  fields(camera, ["x", "z", "w", "yaw", "pitch"], `${path}.camera`);
  const { x, z, w, yaw = 45, pitch = 30 } = camera;
  if (![x, z, w, yaw, pitch].every(Number.isFinite) || Math.max(Math.abs(x), Math.abs(z)) > 10000 ||
      w < 1 || w > 10000 || Math.abs(yaw) > 360 || pitch < 5 || pitch > 90) fail(`${path}: invalid camera`);
  return { id, rect: [...rect], camera: { x, z, w, yaw, pitch } };
}

function move(from, to) {
  const a = from.camera, b = to.camera, route = flight(a, b);
  const turn = ((b.yaw - a.yaw + 900) % 360) - 180;
  return t => ({
    id: to.id,
    rect: from.rect.map((v, i) => v + (to.rect[i] - v) * t),
    camera: { ...route.at(t), yaw: a.yaw + turn * t, pitch: a.pitch + (b.pitch - a.pitch) * t },
  });
}

// Compile once. Sampling is independent of frame rate and previous samples, including backwards seeks.
export function compileMosaic(spec) {
  fields(spec, ["scenes", "gutter"], "mosaic");
  const { gutter = 6 } = spec;
  if (!Number.isFinite(gutter) || gutter < 0 || gutter > 64) fail("mosaic.gutter: expected 0-64 CSS pixels");
  if (!Array.isArray(spec.scenes) || !spec.scenes.length || spec.scenes.length > 256) fail("mosaic: expected 1-256 scenes");
  const scenes = [];
  for (const [i, scene] of spec.scenes.entries()) {
    const path = `mosaic.scenes[${i}]`, previous = scenes.at(-1);
    fields(scene, ["at", "panes", "transition"], path);
    const { at, panes, transition } = scene;
    if (!Number.isFinite(at) || (i ? at <= previous.at || at < previous.end : at !== 0))
      fail(`${path}: start at zero, then increase without overlapping transitions`);
    if (!Array.isArray(panes) || !panes.length || panes.length > 8) fail(`${path}: expected 1-8 panes`);
    const views = Array.from(panes, (p, j) => pane(p, `${path}.panes[${j}]`));
    if (new Set(views.map(p => p.id)).size !== views.length) fail(`${path}: duplicate pane id`);
    let duration = 0, moves = null;
    if (transition !== undefined) {
      fields(transition, ["type", "duration"], `${path}.transition`);
      duration = transition.duration;
      if (!i || !["fly", "wipe"].includes(transition.type) || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(at + duration))
        fail(`${path}: expected a fly or wipe with positive duration after the first scene`);
      if (transition.type === "fly") {
        if (views.length !== previous.views.length || views.some((p, j) => p.id !== previous.views[j].id))
          fail(`${path}: fly requires the same pane ids in order; use wipe to change the cast`);
        moves = views.map((p, j) => move(previous.views[j], p));
      }
    }
    scenes.push({ at, end: at + duration, views, moves });
  }
  function sample(time, still = false) {
    const i = scenes.findLastIndex(scene => scene.at <= time);
    const { at, end, views, moves } = scenes[i];
    if (still || time >= end) return views;
    const t = minimumJerk((time - at) / (end - at));
    if (moves) return moves.map(sample => sample(t));
    // Reveal a new composition without squeezing either image into the moving mask.
    return [...scenes[i - 1].views.map(p => ({ ...p, left: t })), ...views.map(p => ({ ...p, right: t }))];
  }
  return Object.assign(sample, { gutter });
}
