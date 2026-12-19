import { flight, minimumJerk } from "./cinematography.js";
import { fail } from "./util.js";
import { pace } from "./broadcast.js";

function fields(value, allowed, path) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path}: expected an object`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${path}: unknown field ${key}`);
}

function pane(value, path, index) {
  fields(value, ["id", "rect", "camera", "target"], path);
  const { target, id = target === undefined ? undefined : `subject-${index + 1}`, rect = [0, 0, 1, 1], camera = {} } = value;
  if (typeof id !== "string" || !id.trim()) fail(`${path}: expected a nonempty id`);
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite) ||
      rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0 ||
      rect[0] + rect[2] > 1 || rect[1] + rect[3] > 1)
    fail(`${path}.rect: expected [x,y,width,height] within 0-1, with positive size and no overflow; use [0,0,0.5,1] for the left half`);
  if (target !== undefined && (typeof target !== "string" || !target.trim())) fail(`${path}: expected a tile or NPC reference`);
  fields(camera, target === undefined ? ["x", "z", "w", "yaw", "pitch"] : ["w", "yaw", "pitch"], `${path}.camera`);
  const { x = target ? 0 : undefined, z = target ? 0 : undefined, w = target ? 9 : undefined, yaw = 45, pitch = 30 } = camera;
  if (![x, z, w, yaw, pitch].every(Number.isFinite) || Math.max(Math.abs(x), Math.abs(z)) > 10000 ||
      w < 1 || w > 10000 || Math.abs(yaw) > 360 || pitch < 5 || pitch > 90) fail(`${path}: invalid camera`);
  return { id, rect: [...rect], camera: { x, z, w, yaw, pitch }, ...(target && { target }) };
}

const turn = (a, b) => (((b - a + 180) % 360 + 360) % 360) - 180;

function move(from, to) {
  const a = from.camera, b = to.camera, route = flight(a, b);
  const yaw = turn(a.yaw, b.yaw);
  return t => ({
    ...to,
    rect: from.rect.map((v, i) => v + (to.rect[i] - v) * t),
    camera: { ...route.at(t), yaw: a.yaw + yaw * t, pitch: a.pitch + (b.pitch - a.pitch) * t },
  });
}

// Project both ground targets through a shared camera. Nearby targets share the
// shot; as they separate the seam turns perpendicular to their screen direction.
function splitViews(views, angle, amount = 1) {
  if (angle === undefined) return views;
  if (angle === "auto") {
    const [a, b] = views.map(p => p.camera);
    const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w: (a.w + b.w) / 2,
      yaw: a.yaw + turn(a.yaw, b.yaw) / 2, pitch: (a.pitch + b.pitch) / 2 };
    const yaw = middle.yaw * Math.PI / 180, dx = b.x - a.x, dz = b.z - a.z;
    const x = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const y = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) * Math.sin(middle.pitch * Math.PI / 180);
    angle = Math.atan2(y, x) * 180 / Math.PI;
    amount = minimumJerk((Math.hypot(x, y) / middle.w - 0.25) / 0.25);
    if (!amount) return [{ ...views[0], camera: middle }];
    if (amount < 1) views = views.map(p => {
      const camera = { ...middle };
      for (const key of ["x", "z", "w", "pitch"]) camera[key] += (p.camera[key] - middle[key]) * amount;
      camera.yaw += turn(middle.yaw, p.camera.yaw) * amount;
      return { ...p, camera };
    });
  }
  return views.map((p, i) => ({ ...p, split: { angle, amount, side: i ? 1 : -1 } }));
}

function tiled(views) {
  let area = 0;
  for (const [i, { rect: [x, y, w, h] }] of views.entries()) {
    area += w * h;
    for (const { rect: [u, v, a, b] } of views.slice(0, i))
      if (Math.min(x + w, u + a) - Math.max(x, u) > 1e-9 && Math.min(y + h, v + b) - Math.max(y, v) > 1e-9) return false;
  }
  return Math.abs(1 - area) < 1e-9;
}

function wall(panes, layout, path) {
  fields(layout, ["principal", "slots", "principalWidth"], `${path}.layout`);
  const { principal = 0, principalWidth = 2 / 3 } = layout;
  const slots = layout.slots ?? panes.map((_, i) => i).filter(i => i !== principal);
  if (!Number.isInteger(principal) || principal < 0 || principal >= panes.length)
    fail(`${path}.layout.principal: expected a target index`);
  if (!Number.isFinite(principalWidth) || principalWidth <= 0 || principalWidth >= 1)
    fail(`${path}.layout.principalWidth: expected a fraction between 0 and 1`);
  if (!Array.isArray(slots) || slots.length !== panes.length - 1 ||
      new Set(slots).size !== slots.length ||
      slots.some(i => !Number.isInteger(i) || i < 0 || i >= panes.length || i === principal))
    fail(`${path}.layout.slots: expected each secondary target index exactly once`);
  const height = 1 / slots.length;
  return panes.map((p, i) => ({ ...p, rect: i === principal ? [0, 0, principalWidth, 1] :
    [principalWidth, slots.indexOf(i) * height, 1 - principalWidth, height] }));
}

// Start each tile on its exact crop of the shared shot, not a scaled copy of
// the whole town. Recompute for the current canvas aspect when resizing.
function crop(camera, rect, aspect) {
  const [x, y, w, h] = rect, yaw = camera.yaw * Math.PI / 180;
  const dx = (x + w / 2 - 0.5) * camera.w;
  const dy = (y + h / 2 - 0.5) * camera.w * aspect / Math.sin(camera.pitch * Math.PI / 180);
  return { rect, camera: { ...camera, w: w * camera.w,
    x: camera.x + dx * Math.cos(yaw) + dy * Math.sin(yaw),
    z: camera.z - dx * Math.sin(yaw) + dy * Math.cos(yaw) } };
}

function canFly(previous, next) {
  const from = previous.views, to = next.views;
  if (previous.wall && next.wall) {
    const order = views => [...views].sort((a, b) => a.rect[0] - b.rect[0] || a.rect[1] - b.rect[1]).map(p => p.id);
    const destination = order(to);
    if (order(from).some((id, i) => id !== destination[i])) return false;
  }
  if (from.length === 1 && to.length === 1 && (previous.live || next.live)) return true;
  if ((from.length === 1) !== (to.length === 1))
    return (previous.split !== undefined || tiled(from)) && (next.split !== undefined || tiled(to));
  return typeof previous.split === typeof next.split && from.length === to.length && to.every((p, j) => p.id === from[j].id);
}

function fly(previous, next) {
  const { views: from, split: start } = previous, { views, split } = next;
  if (previous.frame.length !== next.frame.length && (previous.frame.length === 1 || next.frame.length === 1)) {
    const opening = previous.frame.length === 1;
    const shared = opening ? previous.frame : next.frame, panes = opening ? next.frame : previous.frame;
    const sample = unfoldMosaic(shared[0].camera, panes);
    return opening ? sample : (t, aspect) => sample(1 - t, aspect);
  }
  if (previous.frame.length === 1 && next.frame.length === 1 && (start !== undefined || split !== undefined)) {
    const shared = move(previous.frame[0], next.frame[0]);
    return t => [shared(t)];
  }
  const moves = views.map((p, j) => move(from[j], p));
  return t => {
    const panes = moves.map(sample => sample(t));
    if (split === undefined) return panes;
    return splitViews(panes, start === "auto" ? start : start + turn(start, split) * t);
  };
}

// Use the same path in reverse when joining. The live viewer can resample both
// endpoints as subjects move or the player centers a new town view.
export function unfoldMosaic(camera, panes) {
  const shared = { camera, rect: [0, 0, 1, 1] };
  if (panes.length === 1) {
    const sample = move(shared, panes[0]);
    return t => [sample(t)];
  }
  const seam = panes[0].split;
  if (seam) {
    // Reapplying the distance threshold mid-flight compresses the split to a few frames.
    const moves = panes.map(p => move(shared, p));
    return t => splitViews(moves.map(sample => sample(t)), seam.angle, t * seam.amount);
  }
  return (t, aspect) => panes.map(p => ({ ...move(crop(camera, p.rect, aspect), p)(t), gutterScale: t }));
}

function resolveScene(scene, locate) {
  if (!scene.live) return scene;
  const views = scene.views.map(p => {
    if (!p.target) return p;
    const at = locate?.(p.target);
    if (!at) fail(`mosaic: no position for ${p.target}`);
    const yaw = p.camera.yaw * Math.PI / 180, lift = (at.y ?? 0) / Math.tan(p.camera.pitch * Math.PI / 180);
    return { ...p, camera: { ...p.camera, x: at.x - lift * Math.sin(yaw), z: at.z - lift * Math.cos(yaw) } };
  });
  return { ...scene, views, frame: splitViews(views, scene.split) };
}

// Whole target and text slots can be recast. Camera data and pane IDs stay literal.
export function defineCutScene({ title, defaults = {}, ...spec }, templates = undefined) {
  const names = new Set();
  const preview = compileMosaic(spec, (ref, path) => {
    if (!ref.trimStart().startsWith("$") && !/[{}]/.test(ref)) return;
    if (!/^\$[a-z][a-zA-Z0-9_-]{0,62}$/.test(ref)) {
      const name = /^\{([a-z][a-zA-Z0-9_-]{0,62})\}$/.exec(ref)?.[1] ?? "projectManager";
      fail(`${path}: invalid cut scene parameter ${ref}; use $${name} (lowercase first letter, then up to 62 letters, digits, _ or -; no spaces or braces)`);
    }
    names.add(ref.slice(1));
  }, templates);
  const parameters = [...names];
  fields(defaults, parameters, "cut scene defaults");
  function reference(ref, path) {
    if (typeof ref !== "string" || !ref.trim() || ref.trim().startsWith("$") || /[{}]/.test(ref))
      fail(`${path}: expected a literal tile or NPC reference such as #2 or mona, not a parameter`);
  }
  for (const [name, ref] of Object.entries(defaults)) reference(ref, `cut scene defaults.${name}`);
  function bind(args = {}, reading = {}) {
    fields(args, parameters, "cut scene arguments");
    const values = { ...defaults, ...args };
    for (const name of parameters) {
      if (!Object.hasOwn(values, name)) fail(`cut scene: missing argument ${name}; supply args.${name} or defaults.${name}`);
      reference(values[name], `cut scene arguments.${name}`);
    }
    const target = ref => ref?.startsWith("$") ? values[ref.slice(1)] : ref;
    const scenes = spec.scenes.map(scene => {
      if (scene.graphics) scene = { ...scene, graphics: scene.graphics.map(item => {
        const bound = { ...item };
        for (const key of ["subject", "eyebrow", "headline", "secondary", "body"]) if (item[key]) bound[key] = target(item[key]);
        return bound;
      }) };
      if (scene.targets) return { ...scene, targets: scene.targets.map(target) };
      if (scene.target) return { ...scene, target: target(scene.target) };
      return { ...scene, panes: scene.panes.map(p => p.target ? { ...p, target: target(p.target) } : p) };
    });
    return compileMosaic({ ...spec, scenes, reading: { ...spec.reading, ...reading } }, undefined, templates);
  }
  const analysis = parameters.length && parameters.every(name => Object.hasOwn(defaults, name)) ?
    bind().analysis : preview.analysis;
  return { title, parameters, defaults, bind, analysis, wpm: spec.reading?.wpm ?? 150 };
}

// Static flights compile once. Live flights resolve only their two endpoints at the current world instant.
export function compileMosaic(spec, checkTarget = undefined, templates = undefined) {
  fields(spec, ["scenes", "gutter", "reading", "pacing"], "mosaic");
  const { gutter = 6 } = spec;
  if (!Number.isFinite(gutter) || gutter < 0 || gutter > 64) fail("mosaic.gutter: expected 0-64 CSS pixels");
  if (!Array.isArray(spec.scenes) || !spec.scenes.length || spec.scenes.length > 256) fail("mosaic: expected 1-256 scenes");
  const scenes = [], targets = new Set();
  for (const [i, input] of spec.scenes.entries()) {
    const path = `mosaic.scenes[${i}]`, previous = scenes.at(-1);
    fields(input, ["at", "panes", "transition", "split", "target", "targets", "layout", "graphics"], path);
    const { at, transition } = input;
    let { panes, split } = input;
    if (input.target !== undefined || input.targets !== undefined) {
      if (panes !== undefined || input.target !== undefined && input.targets !== undefined)
        fail(`${path}: choose only one of target, targets or panes`);
      const refs = input.target !== undefined ? [input.target] : input.targets;
      if (!Array.isArray(refs) || !refs.length || refs.length > 8 || new Set(refs).size !== refs.length)
        fail(`${path}: expected 1-8 distinct targets`);
      panes = Array.from(refs, target => ({ target }));
      if (refs.length > 2) {
        if (split !== undefined) fail(`${path}: split requires two panes`);
        panes = wall(panes, input.layout === undefined ? {} : input.layout, path);
      }
    }
    if (input.layout !== undefined && (!Array.isArray(input.targets) || input.targets.length < 3))
      fail(`${path}.layout: requires 3-8 targets`);
    if (!Number.isFinite(at) || (i ? at <= previous.at || at < previous.end : at !== 0))
      fail(`${path}: start at zero, then increase without overlapping transitions`);
    if (!Array.isArray(panes) || !panes.length || panes.length > 8) fail(`${path}: expected 1-8 panes`);
    const views = Array.from(panes, (p, j) => pane(p, `${path}.panes[${j}]`, j));
    if (checkTarget) for (const [j, view] of views.entries()) {
      if (view.target) checkTarget(view.target, input.target !== undefined ? `${path}.target` :
        input.targets !== undefined ? `${path}.targets[${j}]` : `${path}.panes[${j}].target`);
    }
    const refs = views.filter(p => p.target).map(p => p.target);
    for (const ref of refs) targets.add(ref);
    if (split === undefined && refs.length === 2 && panes.length === 2 && panes.every(p => p.rect === undefined)) split = "auto";
    if (new Set(views.map(p => p.id)).size !== views.length) fail(`${path}: duplicate pane id`);
    if (split !== undefined && (views.length !== 2 || panes.some(p => p.rect !== undefined) ||
      split !== "auto" && (!Number.isFinite(split) || Math.abs(split) > 360)))
      fail(`${path}: split needs two panes without rect and an angle in degrees (-360 to 360) or "auto"`);
    const live = refs.length > 0;
    const scene = { at, end: at, views, split, live, wall: Array.isArray(input.targets) && input.targets.length > 2,
      frame: live ? null : splitViews(views, split), flightAt: null, wipe: false };
    if (transition !== undefined) {
      fields(transition, transition?.type === "cut" ? ["type"] : ["type", "duration"], `${path}.transition`);
      if (!i) fail(`${path}: the first scene cannot have a transition`);
      if (transition.type !== "cut") {
        const { type, duration } = transition;
        if (!["fly", "wipe"].includes(type) || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(at + duration))
          fail(`${path}: expected a cut, or a fly or wipe with positive duration`);
        scene.end = at + duration;
        scene.wipe = type === "wipe";
        if (!scene.wipe && !canFly(previous, scene)) fail(`${path}: fly requires compatible panes or a full-frame split; use wipe or cut`);
      }
    } else if (i && (live || previous.live || views.length > 1 || previous.views.length > 1)) {
      if (canFly(previous, scene)) scene.end = Math.min(at + 2, spec.scenes[i + 1]?.at ?? Infinity);
      else if (scene.wall || previous.wall) {
        scene.end = Math.min(at + 2, spec.scenes[i + 1]?.at ?? Infinity);
        scene.wipe = true;
      }
    }
    if (scene.end > at && !scene.wipe && !live && !previous.live) scene.flightAt = fly(previous, scene);
    scenes.push(scene);
  }
  function sample(time, still = false, aspect = 1, locate = undefined) {
    const i = scenes.findLastIndex(scene => scene.at <= time);
    const current = resolveScene(scenes[i], locate);
    const { at, end, frame, flightAt } = current;
    if (still || time >= end) return frame;
    const t = minimumJerk((time - at) / (end - at));
    const previous = resolveScene(scenes[i - 1], locate);
    if (t === 0) return previous.frame;
    if (flightAt) return flightAt(t, aspect);
    if (!current.wipe) return fly(previous, current)(t, aspect);
    // Reveal a new composition without squeezing either image into the moving mask.
    return [...previous.frame.map(p => ({ ...p, left: t })), ...frame.map(p => ({ ...p, right: t }))];
  }
  const analysis = pace(spec, scenes, targets, checkTarget, templates);
  return Object.assign(sample, { gutter, targets, analysis });
}
