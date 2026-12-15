// Opt in with node --test test/ui.bench.mjs after building the engine.
import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("HUD worker evaluation and DOM update cost", async ({ evaluate }) => {
  const results = await evaluate(async ({ document, RepoTown }) => {
    const results = [];
    for (const count of [10, 100, 1000]) {
      const box = document.body.appendChild(document.createElement("div"));
      const data = { name: "sample/bench", issues: [] };
      const v = RepoTown.view(box, data, { renderer: "none", sound: false, active: false });
      try {
        await v.ui.ready;
        const base = v.ui.metrics.subscriptions;
        const start = performance.now();
        v.ui.install({ version: 1, id: "bench", contributes: Array.from({ length: count }, (_, i) => ({
          id: "counter-" + i, point: "hud.widgets", widget: {
            type: "counter", value: { aggregate: "count", filter: { kind: "issue" } }, label: { template: i + ": {openIssues}" }
          }
        })) });
        await v.ui.ready;
        const stats = v.el.querySelector(".ccity-stats");
        stats.getBoundingClientRect();
        const install = performance.now() - start;
        const samples = [];
        for (let i = 0; i < 25; i++) {
          const issues = i % 2 ? [] : [{ id: "one" }];
          v.update({ ...data, issues });
          await v.ui.ready;
          const { evaluationMs, renderMs } = v.ui.metrics;
          const layout = performance.now();
          stats.getBoundingClientRect();
          if (i >= 5) samples.push([evaluationMs, renderMs, performance.now() - layout]);
          if (stats.lastElementChild.textContent !== issues.length + "" + (count - 1) + ": " + issues.length) throw Error("stale counter");
        }
        const median = k => samples.map(row => row[k]).sort((a,b) => a-b)[10];
        results.push({ count, subscriptions: v.ui.metrics.subscriptions - base, install, evaluation: median(0), render: median(1), layout: median(2) });
      } finally { v.destroy(); box.remove(); }
    }
    return results;
  });
  for (const row of results) {
    assert.equal(row.subscriptions, row.count + 1);
    console.log(`${row.count} counters: install ${row.install.toFixed(2)} ms; median worker ${row.evaluation.toFixed(2)} ms, DOM ${row.render.toFixed(2)} ms, layout ${row.layout.toFixed(2)} ms`);
  }
});
