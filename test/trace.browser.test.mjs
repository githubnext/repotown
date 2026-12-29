import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { pipelineSample } from "./fixtures/pipeline.mjs";

async function mountTeam(window) {
  const { document, RepoTown } = window;
  const world = RepoTown.createWorld({
    name: "octo/team", host: false,
    people: ["dev", "ops"].map(id => ({ id, avatar: "mona", script: "idle" })),
  }, { economy: false, seed: 1 }, { playbooks: false });
  const trace = RepoTown.createTrace(world, { query: "SELECT id FROM people" });
  world.step();
  trace.stop();
  const recording = trace.snapshot();
  recording.frames[1].npcs[0].x = -10;
  recording.frames[1].npcs[1].x = 10;
  const host = document.createElement("div");
  host.style.cssText = "width:1000px;height:720px";
  document.body.append(host);
  window.player = RepoTown.replayTrace(host, recording);
  await window.player.ready;
}

cityTest("replay follows walkers, reframes query results and yields to manual zoom", async ({ evaluate }) => {
  await evaluate(mountTeam);
  const result = await evaluate(async ({ player, frames2 }) => {
    try {
      const v = player.viewer, camera = v.el.querySelector('select[aria-label="Replay camera"]');
      const choose = value => {
        camera.value = value;
        camera.dispatchEvent(new Event("change", { bubbles: true }));
      };
      choose("npc:dev");
      await frames2();
      const first = v.camera();
      player.seek(1);
      await frames2();
      const solo = v.camera();
      choose("team");
      await frames2();
      const team = v.camera(), canvas = v.el.querySelector(".ccity-gl").getBoundingClientRect();
      const bottom = v.el.querySelector(".ccity-trace").getBoundingClientRect().top - canvas.top;
      const framed = ["dev", "ops"].every(id => {
        const p = v.locate(id);
        return p.x > 10 && p.x < canvas.width - 10 && p.y > 10 && p.y < bottom - 10;
      });
      choose("matches");
      player.configure({ query: "SELECT id FROM people WHERE id = 'ops'" });
      await frames2();
      const other = v.camera();
      player.configure({ query: "SELECT id FROM people WHERE id = 'absent'" });
      await frames2();
      const empty = v.camera();
      player.configure({ query: "SELECT id FROM people" });
      player.seek(0);
      await frames2();
      const back = v.camera();
      v.zoom(0.8);
      const manual = v.camera();
      player.seek(1);
      await frames2();
      return { first, solo, team, framed, other, empty, back, manual, after: v.camera(), mode: camera.value };
    } finally { player.destroy(); }
  });
  assert.ok(result.solo.x < result.first.x - 10);
  assert.ok(result.team.zoom < result.solo.zoom);
  assert.equal(result.team.yaw, result.first.yaw);
  assert.ok(result.framed);
  assert.ok(result.other.x > result.team.x);
  assert.deepEqual(result.empty, result.other);
  assert.ok(Math.abs(result.back.x - result.first.x) < 0.01);
  assert.equal(result.mode, "");
  assert.deepEqual(result.after, result.manual);
});

cityTest("playing a trace gently turns toward a spreading team", async ({ evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await evaluate(mountTeam);
  const result = await evaluate(async ({ player, frames2 }) => {
    try {
      const v = player.viewer, camera = v.el.querySelector('select[aria-label="Replay camera"]');
      camera.value = "team";
      camera.dispatchEvent(new Event("change"));
      const before = v.camera();
      [...v.el.querySelectorAll(".ccity-trace button")].find(b => b.textContent === "Play").click();
      const start = v.camera();
      await frames2();
      const turn = v.camera();
      await new Promise(resolve => setTimeout(resolve, 650));
      await frames2();
      return { before, start, turn, end: v.camera(), position: player.replay.position };
    } finally { player.destroy(); }
  });
  assert.equal(result.position, 1);
  assert.deepEqual(result.before, result.start);
  assert.ok(result.turn.yaw <= result.start.yaw);
  assert.ok(result.end.yaw < result.start.yaw && result.end.yaw >= result.start.yaw - 23);
  assert.ok(result.end.zoom < result.start.zoom);
});

cityTest("slice replay scrubs an isolated WebGL city and updates filters and layers", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }, sample) => {
    const world = RepoTown.createWorld({
      name: "octo/replay", host: false,
      issues: [{ id: "seed", title: "Fix seed" }, { id: "other", title: "Unrelated" }],
    }, { economy: false, seed: 1 }, { playbooks: false });
    const trace = RepoTown.createTrace(world, { query: "SELECT id FROM issues WHERE id = 'seed'", derived: true });
    world.step();
    const pull = world.code("seed");
    world.step();
    trace.stop();
    const host = document.createElement("div");
    host.style.cssText = "width:1000px;height:720px";
    document.body.append(host);
    const recording = trace.snapshot();
    sample.items[0].id = pull;
    recording.frames.at(-1).pipeline = sample;
    const player = RepoTown.replayTrace(host, recording, { minimap: { layer: "status" } });
    try {
      await player.ready;
      await frames2();
      const el = player.viewer.el, slider = el.querySelector('input[aria-label="Replay time"]');
      const first = player.viewer.model.byId.has(pull);
      slider.value = slider.max;
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      await frames2();
      const last = player.viewer.model.byId.has(pull);
      const status = () => el.querySelector(".ccity-trace output").textContent;
      const detail = status();
      const layer = el.querySelector('select[aria-label="Replay layer"]');
      layer.value = "activity";
      layer.dispatchEvent(new Event("change", { bubbles: true }));
      const actualLayer = player.viewer.minimapLayer();
      const form = el.querySelector("form.ccity-trace");
      const query = form.querySelector('input[aria-label="Trace query"]');
      const alert = form.querySelector('[role="alert"]');
      query.value = "not SQL";
      form.requestSubmit();
      const error = alert.textContent;
      const errorVisible = alert.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      const unchangedQuery = player.replay.config.query;
      player.configure({ query: "SELECT id FROM issues WHERE id = 'other'", derived: false });
      const filtered = status();
      const visible = player.viewer.model.entities.map(e => e.id);
      const npcCount = player.viewer.world.npcs.length;
      player.seek(0);
      const sourceUnchanged = world.model.byId.has(pull);
      return { first, last, actualLayer, error, errorVisible, unchangedQuery, clearedError: alert.textContent,
        visible, npcCount, sourceUnchanged, detail, filtered, baseline: status(), renderer: player.viewer.stats().renderer };
    } finally { player.destroy(); host.remove(); }
  }, pipelineSample(2, 300));
  assert.equal(result.first, false);
  assert.equal(result.last, true);
  assert.match(result.detail, /Town: 1 open PRs · Filtered targets: 1 · Partial detail · Gap: 268 missing decisions/);
  assert.match(result.filtered, /Town: 1 open PRs · Filtered targets: 0/);
  assert.doesNotMatch(result.baseline, /Town:|Gap:/);
  assert.equal(result.actualLayer, "activity");
  assert.match(result.error, /syntax/);
  assert.equal(result.errorVisible, true);
  assert.equal(result.unchangedQuery, "SELECT id FROM issues WHERE id = 'seed'");
  assert.equal(result.clearedError, "");
  assert.ok(result.visible.includes("other"));
  assert.ok(!result.visible.includes("seed"));
  assert.equal(result.sourceUnchanged, true);
  assert.equal(result.renderer, "webgl");
});

cityTest("Trace slice records and opens a replay from the local city toolbar", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, frames2, document }) => {
    const renderErrors = [];
    document.defaultView.addEventListener("error", event => renderErrors.push(event.error?.stack ?? event.message));
    const viewer = town.viewer;
    const button = [...viewer.el.querySelectorAll("button")].find(b => b.textContent === "Trace slice");
    button.click();
    const dialog = viewer.el.querySelector(".ccity-trace-dialog");
    const form = dialog.querySelector("form");
    form.requestSubmit();
    const issue = viewer.world.fileIssue({ title: "Trace toolbar action" });
    RepoTown.advanceTime(viewer.debugId, { game: 0.1 });
    const pull = viewer.world.code(issue);
    RepoTown.advanceTime(viewer.debugId, { game: 0.1 });
    [...form.querySelectorAll("button")].find(b => b.textContent === "Stop and replay").click();
    for (let i = 0; i < 80 && !form.querySelector('[role="status"]').textContent.includes("Read-only"); i++) await frames2();
    const slider = dialog.querySelector('input[aria-label="Replay time"]');
    slider.value = slider.max;
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    await frames2();
    const visible = dialog.querySelector(".ccity-trace output").textContent;
    const themes = [];
    for (const [bg, fg] of [["#0d1117", "#f0f6fc"], ["#ffffff", "#1f2328"]]) {
      viewer.el.style.setProperty("--city-bg", bg);
      viewer.el.style.setProperty("--city-fg", fg);
      await frames2();
      const style = document.defaultView.getComputedStyle(dialog.querySelector(".ccity-trace"));
      themes.push({ background: style.backgroundColor, color: style.color });
    }
    const error = form.querySelector('[role="alert"]').textContent;
    dialog.close();
    await frames2();
    return { open: dialog.open, visible, error, replayRemoved: !dialog.querySelector(".ccity-trace"),
      sourcePresent: viewer.world.model.byId.has(pull), themes, renderErrors };
  });
  assert.deepEqual(result.renderErrors, []);
  assert.equal(result.open, false);
  assert.match(result.visible, /tracked/);
  assert.equal(result.error, "");
  assert.equal(result.replayRemoved, true);
  assert.equal(result.sourcePresent, true);
  assert.notDeepEqual(result.themes[0], result.themes[1]);
});
