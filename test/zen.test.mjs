import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../public/engine/city.js";
import { enableStarters, randomWorld } from "../public/random-world.js";
import { GUIDES, createRig, flight, measure, minimumJerk } from "../src/engine/cinematography.js";
import { SHOT, createDirector } from "../src/engine/director.js";
import { compileMosaic } from "../src/engine/mosaic.js";

test("mosaic flights preserve screen direction, ease the split and seek without history", () => {
  const split = (edge, x, yaw) => [
    { id: "a", rect: [0, 0, edge, 1], camera: { x, z: 0, w: 8, yaw } },
    { id: "b", rect: [edge, 0, 1 - edge, 1], camera: { x: 10, z: 0, w: 4 } },
  ];
  const sample = compileMosaic({ scenes: [
    { at: 0, panes: split(0.25, 0, 350) },
    { at: 2, panes: split(0.75, 30, 10), transition: { type: "fly", duration: 2 } },
  ] });
  const [a, b] = sample(3);
  assert.equal(a.rect[2], 0.5);
  assert.equal(b.rect[0], a.rect[2]);
  assert.equal(a.camera.yaw, 360);
  assert.ok(Math.abs(a.camera.x - 15) < 1e-6 && a.camera.w > 8);
  assert.deepEqual(sample(2, true), sample(4));
  assert.deepEqual(sample(1), sample(0));
  assert.deepEqual(sample(3), [a, b]);
});

test("mosaic rejects ambiguous timelines, unsafe cameras and invalid layouts before rendering", () => {
  const p = { id: "a", camera: { x: 0, z: 0, w: 10 } };
  const first = { at: 0, panes: [p] };
  for (const gutter of [-1, 65, "6", null]) assert.throws(() => compileMosaic({ scenes: [first], gutter }), /mosaic.gutter/);
  const next = { at: 1, panes: [p], transition: { type: "fly", duration: 2 } };
  for (const scenes of [
    [], [next], [first, next, { ...first, at: 2 }], [first, { ...next, panes: [{ ...p, id: "b" }] }],
    [{ ...first, panes: [p, p] }], [{ ...first, panes: Array(9).fill(p) }],
    [{ ...first, panes: [{ ...p, rect: [0.5, 0, 1, 1] }] }],
    ...[NaN, 0, Infinity].map(w => [{ ...first, panes: [{ ...p, camera: { ...p.camera, w } }] }]),
  ]) assert.throws(() => compileMosaic({ scenes }), /mosaic/);
});

const FPS = 60;
// Runs the rig against goal(t) and samples it the way the view does, with the goal as the subject.
function film(goal, seconds, cuts = new Set(), start = goal(0)) {
  const rig = createRig(), camera = { ...start }, samples = [];
  let shot = 0;
  for (let i = 0; i <= seconds * FPS; i++) {
    const t = i / FPS, g = goal(t), cut = cuts.has(i);
    if (cut) shot++;
    rig.step(camera, g, 1 / FPS, { cut });
    const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw), dx = (g.x - camera.x) / camera.w, dz = (g.z - camera.z) / camera.w;
    samples.push({ t, ...camera, shot, flying: rig.flying, subjects: [{ x: 0.5 + dx * c - dz * s, y: 0.5 + (dx * s + dz * c) * 16 / 9 }] });
  }
  return { camera, samples, metrics: measure(samples) };
}

test("van Wijk–Nuij flights start and end on their shots and ease with minimum jerk", () => {
  const from = { x: 0, z: 0, w: 10 }, to = { x: 120, z: -40, w: 6 }, route = flight(from, to);
  for (const [f, want] of [[0, from], [1, to]]) {
    const at = route.at(f);
    for (const key of ["x", "z", "w"]) assert.ok(Math.abs(at[key] - want[key]) < 1e-6, `${key} at ${f}`);
  }
  // Long flights zoom out on the way rather than panning across at full zoom.
  assert.ok(route.at(0.5).w > 12, "zooms out mid-flight");
  assert.equal(minimumJerk(0), 0);
  assert.equal(minimumJerk(1), 1);
  assert.equal(minimumJerk(0.5), 0.5);
  // Velocity is zero at both ends.
  assert.ok(minimumJerk(1e-3) < 1e-6 && 1 - minimumJerk(1 - 1e-3) < 1e-6);
});

test("the rig tracks a walking subject within the pan-speed guide, smoothly and in frame", () => {
  // A walker at up to 0.28 frame widths per second, slowing and speeding up.
  const goal = t => ({ x: 2 * (t - 0.4 * Math.sin(t)), z: 0, w: 10, yaw: 0 });
  const { metrics } = film(goal, 30);
  // The background flows with the walker; corrections on top stay within the guide and the walker barely drifts.
  assert.ok(metrics.flow.trackPeak <= 0.28 + GUIDES.trackFlow, `pan ${metrics.flow.trackPeak}`);
  assert.ok(metrics.drift.p95 <= GUIDES.trackFlow, `drift ${metrics.drift.p95}`);
  assert.ok(metrics.jerk.p95 < 0.5, `jerk ${metrics.jerk.p95}`);
  assert.equal(metrics.flow.p95 > 0.1, true, "the camera follows the walker rather than holding still");
  assert.ok(metrics.safe > 0.95, `safe ${metrics.safe}`);
  // A subject standing still inside the dead zone does not move the camera at all.
  const still = film(() => ({ x: 0.3, z: 0, w: 10, yaw: 0 }), 4, undefined, { x: 0, z: 0, w: 10, yaw: 0 });
  assert.equal(still.camera.x, 0, "dead zone holds the frame");
});

test("a cut across town flies there in a bounded time and lands on the new shot", () => {
  const cuts = new Set([1]);
  const goal = t => (t < 1 / FPS ? { x: 0, z: 0, w: 10, yaw: 0 } : { x: 90, z: 30, w: 8, yaw: 0.3 });
  const { camera, samples } = film(goal, 8, cuts);
  const flying = samples.filter(s => s.flying);
  const duration = flying.at(-1).t - flying[0].t;
  assert.ok(duration >= GUIDES.minFlight - 0.05 && duration <= GUIDES.maxFlight + 0.05, `flight ${duration}s`);
  assert.ok(measure(samples).yawRate <= GUIDES.yawRate + 0.5, "turns within the yaw-rate guide");
  assert.ok(Math.abs(camera.x - 90) < 0.5 && Math.abs(camera.z - 30) < 0.5 && Math.abs(camera.w - 8) < 0.1, "lands on the shot");
  // Reduced motion cuts instead of flying.
  const rig = createRig(), still = { x: 0, z: 0, w: 10, yaw: 0 };
  rig.step(still, { x: 90, z: 30, w: 8, yaw: 0.3 }, 1 / FPS, { cut: true, still: true });
  assert.equal(still.x, 90);
  assert.equal(rig.flying, false);
});

test("measure reports flow, shot lengths and framing", () => {
  const samples = [0, 1, 2, 3, 4].map(t => ({ t, x: t, z: 0, w: 10, yaw: 0, shot: t < 3 ? 1 : 2, flying: false, subjects: [{ x: 0.5, y: 0.5 }] }));
  const m = measure(samples);
  assert.equal(m.flow.peak, 0.1);
  assert.equal(m.shots.count, 2);
  assert.equal(m.shots.shortest, 2);
  assert.equal(m.safe, 1);
  assert.equal(m.centre, 0);
});

test("the director follows one story from issue to merge before cutting to another", () => {
  const town = randomWorld({ seed: 5, repos: 1, size: 6, affinity: 50, experience: 50, workload: 2 }, 1);
  const world = C.createWorld(town.data, town.game);
  enableStarters(world);
  const director = createDirector(world), shots = [];
  for (let i = 0; i < 30 * 240; i++) {
    world.step();
    const shot = director.update(i / 30);
    if (shot && shot.id !== shots.at(-1)?.id) shots.push(shot);
  }
  assert.ok(shots.length > 10, `${shots.length} shots`);
  for (let i = 1; i < shots.length; i++) assert.ok(shots[i].at - shots[i - 1].at >= SHOT.min - 1e-9, "holds each beat");
  // Some story is followed through several different people: the opener, the one who assigns Copilot and a reviewer.
  const stories = new Map();
  for (const s of shots) stories.set(s.story, [...stories.get(s.story) ?? [], s]);
  const arc = [...stories.values()].find(list => list.some(s => /assigning .* to Copilot/.test(s.line)) && list.some(s => /merged/.test(s.line)));
  assert.ok(arc, "a story runs from assignment to merge");
  const lines = arc.map(s => s.line).join("\n");
  assert.match(lines, /opened the issue[\s\S]*to Copilot[\s\S]*Copilot opened the pull request[\s\S]*(approved|reviewing)[\s\S]*merged/);
  assert.ok(new Set(arc.map(s => s.actor).filter(Boolean)).size >= 2, "the camera moves between actors");
  // Beats of a story are shown together rather than interleaved with others.
  const runs = shots.reduce((n, s, i) => n + (i && s.story !== shots[i - 1].story ? 1 : 0), 0);
  assert.ok(runs < shots.length / 2, `${runs} story switches in ${shots.length} shots`);
  director.destroy();
});

test("the director names residents by their display label", () => {
  const world = C.createWorld({ name: "demo/labels", people: [{ id: "dev01", avatar: "mona", label: "Ada", visits: [] }] }, { game: "town", seed: "labels" });
  const director = createDirector(world);
  world.fileIssue({ title: "Fix the timetable" }, "dev01");
  world.step();
  assert.equal(director.update(0)?.line, "Ada opened the issue");
  director.destroy();
});
