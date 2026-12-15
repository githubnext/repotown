import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("slice replay scrubs an isolated WebGL city and updates filters and layers", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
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
    const player = RepoTown.replayTrace(host, trace.snapshot(), { minimap: { layer: "status" } });
    try {
      await player.ready;
      await frames2();
      const el = player.viewer.el, slider = el.querySelector('input[aria-label="Replay time"]');
      const first = player.viewer.model.byId.has(pull);
      slider.value = slider.max;
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      await frames2();
      const last = player.viewer.model.byId.has(pull);
      const layer = el.querySelector('select[aria-label="Replay layer"]');
      layer.value = "activity";
      layer.dispatchEvent(new Event("change", { bubbles: true }));
      const actualLayer = player.viewer.minimapLayer();
      const query = el.querySelector('input[aria-label="Trace query"]');
      query.value = "not SQL";
      el.querySelector("form.ccity-trace").requestSubmit();
      const error = el.querySelector('[role="alert"]').textContent;
      player.configure({ query: "SELECT id FROM issues WHERE id = 'other'", derived: false });
      const visible = player.viewer.model.entities.map(e => e.id);
      const npcCount = player.viewer.world.npcs.length;
      player.seek(0);
      const sourceUnchanged = world.model.byId.has(pull);
      return { first, last, actualLayer, error, visible, npcCount, sourceUnchanged, renderer: player.viewer.stats().renderer };
    } finally { player.destroy(); host.remove(); }
  });
  assert.equal(result.first, false);
  assert.equal(result.last, true);
  assert.equal(result.actualLayer, "activity");
  assert.match(result.error, /syntax/);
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
