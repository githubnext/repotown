// Opt in after building: node --test test/dashboard-town.bench.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cityTest } from "./city-browser.mjs";

cityTest("dashboard cost in a 64-person simulated town", async ({ evaluate, navigate }) => {
  const example = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  example.data.people = Array.from({ length: 64 }, (_, i) => ({
    id: `npc${i}`, label: `Contributor ${i}`, avatar: i % 2 ? "ducky" : "mona",
  }));
  const manifest = example.extensions[0];
  delete example.extensions;
  await navigate(`?config=${encodeURIComponent(JSON.stringify(example))}&cityTime`);
  const result = await evaluate(async ({ town, RepoTown }, manifest) => {
    const viewer = town.viewer;
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const measure = async action => {
      const times = [];
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        await action();
        if (i >= 2) times.push(performance.now() - start);
      }
      return median(times);
    };
    const tick = async (wall = 0.2) => { RepoTown.advanceTime(viewer.debugId, { wall }); await frame(); };
    const snapshot = () => RepoTown.query(viewer.debugId, { what: "dashboardSnapshot", ref: "community:overview" });
    const baseline = await measure(() => tick());
    const installAt = performance.now();
    const extension = viewer.ui.install(manifest);
    await extension.ready;
    const install = performance.now() - installAt;
    await snapshot();
    const closed = await measure(() => tick());
    const button = () => viewer.el.querySelector('[data-dashboard="community:overview"]');
    for (let i = 0; i < 120 && !button(); i++) await frame();
    button().click();
    const dialog = viewer.el.querySelector(".ccity-dashboard");
    for (let i = 0; i < 120 && !dialog.querySelector(".ccity-dashboard-card"); i++) await frame();
    const active = await measure(() => tick());
    const accelerated = await measure(() => tick(5));
    const concurrent = await measure(async () => { await tick(); await Promise.all([snapshot(), snapshot(), snapshot(), snapshot()]); });
    const retrieval = await measure(snapshot);
    const hotReload = await measure(async () => { await extension.reload(manifest); });
    const data = await snapshot();
    const diagnostics = await RepoTown.query(viewer.debugId, { what: "dashboardPerformance" });
    const history = await RepoTown.query(viewer.debugId, { what: "dashboardHistory", ref: "community:open-pulls" });
    dialog.close();
    await extension.dispose();
    return { population: viewer.world.model.people.length, baseline, install, closed, active, accelerated,
      concurrent, retrieval, hotReload, snapshotBytes: new Blob([JSON.stringify(data)]).size,
      historySamples: history.samples.length, cacheHits: diagnostics.hits, cacheMisses: diagnostics.misses };
  }, manifest);
  assert.equal(result.population, 64);
  assert.ok(result.historySamples > 0);
  console.log(JSON.stringify(result));
}, null, 120000);
