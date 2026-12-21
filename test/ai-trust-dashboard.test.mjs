import assert from "node:assert/strict";
import { test } from "node:test";
import { aiTrustRows, createCityDatabase } from "../src/engine/minimap.js";
import { compile, rows } from "../src/engine/query.js";
import { AI_TRUST } from "../src/engine/ui/ai-trust.js";
import manifest from "../src/engine/ui/ai-trust.json" with { type: "json" };
import { createAnalytics } from "../src/engine/ui/analytics.js";
import { validate } from "../src/engine/ui/manifest.js";

test("AI trust separates absent opportunities from non-use and charts board seconds rather than viewer time", () => {
  const sample = {
    residents: [{ id: "a", opportunities: 0, delegations: 0, events: [{ work: "not in SQL" }] },
      { id: "b", opportunities: 3, delegations: 0 }, { id: "c", opportunities: 2, delegations: 1 }],
    timeline: [{ time: 32400, delegationRate: null }, { time: 86400, delegationRate: 0 }, { time: 172800, delegationRate: 0.5 }],
    economy: { net: -4.5 },
  };
  const runtime = createAnalytics();
  runtime.dispatch({ op: "replaceExtension", extension: manifest.id, dashboards: validate(manifest, []).dashboards });
  const sql = "SELECT usage FROM aiResidents";
  const local = createCityDatabase({ model: () => ({ entities: [], people: [] }), people: () => [], aiTrust: () => sample })([]);
  const expected = [{ id: "a", usage: null }, { id: "b", usage: 0 }, { id: "c", usage: 0.5 }];
  assert.deepEqual(rows(compile(sql), local), expected);
  const aiTrust = aiTrustRows(sample);
  assert.doesNotMatch(JSON.stringify(aiTrust), /not in SQL/);
  const state = { simulation: "demo", time: 5, entities: [], people: [], npcs: [] };
  runtime.dispatch({ op: "worldState", ...state, revision: 1, aiTrust });
  runtime.dispatch({ op: "subscribe", sql, subscription: "usage" });
  const result = runtime.dispatch({ op: "snapshot", subscriptions: ["usage"] });
  assert.ok("results" in result);
  assert.deepEqual(result.results[0].rows, expected);
  function snapshot() {
    const data = runtime.dispatch({ op: "dashboardSnapshot", dashboard: AI_TRUST });
    assert.ok("panelsById" in data);
    for (const panel of data.panels) assert.equal(panel.error, null);
    return data.panelsById;
  }
  const { usage, economy } = snapshot();
  assert.deepEqual(usage.series.find(line => line.label === "Delegation").points.map(p => [p.time, p.value]),
    [[32400, null], [86400, 0], [172800, 50]]);
  assert.deepEqual(economy.tables[0].rows.at(-1), ["Net benefit", "-4.50", "coins"]);
  runtime.dispatch({ op: "worldState", ...state, revision: 2, aiTrust: null });
  assert.deepEqual(snapshot().usage.series, []);
});
