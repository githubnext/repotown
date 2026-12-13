// Opt in after building: node --test test/analytics.bench.mjs
// Synthetic table rows only; this does not benchmark a running town.
import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("synthetic analytics worker query cost", async ({ evaluate }) => {
  const results = await evaluate(`(async () => {
    const worker = new Worker("/engine/modules/ui/worker.js", { type: "module" });
    const pending = new Map(); let request = 0;
    worker.onmessage = ({ data }) => {
      const callbacks = pending.get(data.request);
      if (!callbacks) return;
      pending.delete(data.request);
      data.error ? callbacks.reject(new Error(data.error)) : callbacks.resolve(data.result);
    };
    const send = payload => new Promise((resolve, reject) => {
      const id = ++request;
      pending.set(id, { resolve, reject });
      worker.postMessage({ protocol: "repotown.analytics/1", id: 1, request: id, ...payload });
    });
    const sql = "SELECT COUNT(*) AS value FROM people WHERE busy";
    const definition = { apiVersion: "repotown.dev/v1alpha1", kind: "Dashboard", metadata: { name: "bench" },
      spec: { display: { name: "Bench" }, panels: { count: { kind: "Panel", spec: {
        display: { name: "Busy" }, plugin: { kind: "Stat", spec: {} },
        queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: { id: "count", query: sql } } } }]
      } } }, layouts: [{ kind: "Grid", spec: { items: [
        { x: 0, y: 0, width: 4, height: 2, content: { $ref: "#/spec/panels/count" } }
      ] } }] } };
    const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
    try {
      const output = [];
      for (const count of [100, 1000, 5000]) {
        await send({ op: "reset" });
        await send({ op: "removeDashboard", dashboard: "bench:community" });
        for (let i = 0; i < 4; i++) await send({ op: "unsubscribe", subscription: "p" + i });
        const people = Array.from({ length: count }, (_, i) => ({ id: "p" + i, busy: i % 2 === 0 }));
        let revision = 0;
        const state = () => send({ op: "state", simulation: "synthetic", revision: ++revision, time: revision, tables: { people } });
        const measure = async action => {
          const samples = [];
          for (let i = 0; i < 15; i++) { const start = performance.now(); await action(); if (i >= 3) samples.push(performance.now() - start); }
          return median(samples);
        };
        const baseline = await measure(state);
        const install = await measure(() => send({ op: "installDashboard", dashboard: "bench:community", definition }));
        const closed = await measure(state);
        const active = await measure(async () => { await state(); await send({ op: "dashboardSnapshot", dashboard: "bench:community" }); });
        for (let i = 0; i < 4; i++) await send({ op: "subscribe", subscription: "p" + i, sql });
        const shared = await measure(async () => { await state(); await send({ op: "snapshot", subscriptions: ["p0", "p1", "p2", "p3"] }); });
        const diagnostics = await send({ op: "diagnostics" });
        const snapshot = await send({ op: "dashboardSnapshot", dashboard: "bench:community" });
        output.push({ count, baseline, install, closed, active, shared, hits: diagnostics.hits, misses: diagnostics.misses,
          workerQuery: snapshot.results[0].durationMs, value: snapshot.results[0].rows[0].value });
      }
      return output;
    } finally { worker.terminate(); }
  })()`);
  for (const row of results) {
    assert.equal(row.value, row.count / 2);
    console.log(JSON.stringify(row));
  }
});
