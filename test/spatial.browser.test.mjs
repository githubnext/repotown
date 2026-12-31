import assert from "node:assert/strict";
import town from "../public/engine/city.js";
import { cityTest } from "./city-browser.mjs";

cityTest("remote work progresses while walking and matches headless execution with either motion setting", async ({ evaluate, navigate, send }) => {
  const data = {
    ...town.emptyCity("sample/remote"),
    people: [{ id: "eli", avatar: "mona", script: "idle" }],
    pulls: [{ id: "p", author: "copilot", checks: "success", health: 100, size: 1 }],
  };
  const game = { seed: "remote", step: 1 / 72, simulation: {
    meetings: [], setupMinutes: 0, focusMinutes: 1, manualMinutes: 0, workTransition: { version: 1, mode: "remote" },
  } };
  const manifest = structuredClone(town.playbooks.find(book => book.id === "town.review"));
  const model = manifest.contributes.find(c => c.id === "review").rule.model;
  model.startDelayHours = [[0, 100]];
  model.workHours = [[1, 100]];
  const developers = ["eli"];
  const headless = town.createWorld(data, game, { scientific: true });
  headless.playbooks.enable(manifest, developers);
  for (let i = 0; i < 90; i++) headless.step();
  assert.deepEqual(headless.errors, []);
  const expected = JSON.parse(JSON.stringify(headless.playbooks.snapshot()));
  assert.equal(expected.stats.reviews, 1);
  assert.equal(expected.stats.travelSeconds, 0);
  const draw = headless.random();

  for (const value of ["reduce", "no-preference"]) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });
    await navigate("?demo&cityTime");
    const result = await evaluate(async ({ RepoTown, document }, data, game, manifest, developers) => {
      const w = RepoTown.createWorld(data, game, { scientific: true });
      w.playbooks.enable(manifest, developers);
      const box = document.body.appendChild(document.createElement("div"));
      box.style.cssText = "position:fixed;inset:0";
      const v = RepoTown.view(box, null, { world: w, active: false, sound: false });
      await v.ui.ready;
      const advance = ticks => {
        for (let i = 0; i < ticks; i++) w.step();
        v.snapshot();
        const { x, z } = w.npc("eli");
        return { x, z, screen: v.locate("eli") };
      };
      const first = advance(10);
      const next = advance(30);
      const { walking, target } = w.npc("eli");
      const { reviewSeconds } = w.playbooks.snapshot().stats;
      v.rotate();
      v.fit();
      advance(50);
      const result = { renderer: v.stats().renderer, first, next, walking, target, reviewSeconds,
        board: w.playbooks.snapshot(), draw: w.random(), errors: w.errors };
      v.destroy();
      box.remove();
      return result;
    }, data, game, manifest, developers);
    assert.deepEqual(result.errors, []);
    assert.equal(result.renderer, "webgl");
    assert.ok(result.walking && result.target === "p" && result.reviewSeconds > 0);
    const { first, next } = result;
    assert.ok(Math.hypot(next.x - first.x, next.z - first.z) > 0);
    assert.ok(Math.hypot(next.screen.x - first.screen.x, next.screen.y - first.screen.y) > 1);
    assert.deepEqual(result.board, expected);
    assert.equal(result.draw, draw);
  }
});
