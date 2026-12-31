import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { cityTest } from "./city-browser.mjs";
import { continuationCases } from "../public/cracktro/studies/continuation-panel.js";
import { portable } from "../src/engine/checkpoint.js";

async function transport({ location }) {
  const { continuationCases } = await import(new URL("cracktro/studies/continuation-panel.js", location.href).href);
  const results = {};
  for (const [name, fixture] of Object.entries(continuationCases(19))) {
    const model = fixture.start();
    const advance = fixture.step ?? (m => m.step());
    const capture = fixture.save ?? (m => m.checkpoint());
    for (let i = 1; i <= fixture.boundary; i++) advance(model, i);
    const cut = capture(model);
    // Native learning depends on platform Math. Compare the transfer itself
    // across browser versions and the entire suffix on matching engines.
    const end = name === "town" && location.protocol !== "file:" ? fixture.boundary : fixture.horizon;
    for (let i = fixture.boundary + 1; i <= end; i++) advance(model, i);
    results[name] = { cut, end, terminal: (fixture.observe ?? capture)(model) };
    if (name === "server") model.close();
  }
  return JSON.parse(JSON.stringify(results));
}

function verify(cuts) {
  for (const [name, fixture] of Object.entries(continuationCases(19))) {
    const { cut, terminal, end } = cuts[name];
    const model = fixture.restore(cut);
    const advance = fixture.step ?? (m => m.step());
    for (let i = fixture.boundary + 1; i <= end; i++) advance(model, i);
    const observe = fixture.observe ?? fixture.save ?? (m => m.checkpoint());
    assert.deepEqual(portable(observe(model)), terminal, name);
    if (name === "server") model.close();
  }
}

test("fresh Node process restores all eight continuation families", () => {
  const url = new URL("../public/", import.meta.url);
  const source = `console.log(JSON.stringify(await (${transport})({ location: new URL("${url}") })))`;
  verify(JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", source], { maxBuffer: 8 << 20 }).toString()));
});

cityTest("browser cuts transfer to Node and compatible simulations continue exactly", async ({ evaluate }) => {
  verify(await evaluate(transport));
});

cityTest("a settled production worker resumes without republishing deployment effects", async ({ evaluate }) => {
  const result = await evaluate(async ({ RepoTown }) => {
    const game = { seed: 42, step: .25, defaultScript: "wander",
      production: { baseline: 0, order: ["mona"], monitoring: .5 } };
    const settled = world => new Promise(resolve => {
      const off = world.onProductionSettled(() => { off(); resolve(); });
    });
    const a = RepoTown.createWorld({ ...RepoTown.emptyCity(), deployments: [{ id: "site" }] }, game);
    await settled(a);
    a.setWeather("storm");
    a.freezeDeploys(true);
    a.step();
    const gap = a.continuationGap();
    await settled(a);
    const b = RepoTown.createWorld(null, game, { checkpoint: a.checkpoint() });
    await settled(b);
    for (const world of [a, b]) {
      world.freezeDeploys(false);
      for (let i = 0; i < 12; i++) world.step();
      await settled(world);
    }
    const cuts = [a, b].map(w => [w.checkpoint(), w.production, w.productionTruth()]);
    a.disposeProduction(); b.disposeProduction();
    return { cuts, gap };
  });
  assert.equal(result.gap, "incomplete tick");
  assert.deepEqual(result.cuts[0], result.cuts[1]);
});
