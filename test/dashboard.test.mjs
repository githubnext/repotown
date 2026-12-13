import assert from "node:assert/strict";
import { test } from "node:test";
import { createAnalytics } from "../src/engine/ui/analytics.js";

const dashboard = () => ({
  apiVersion: "repotown.dev/v1alpha1",
  kind: "Dashboard",
  metadata: { name: "community" },
  spec: {
    display: { name: "Community", description: "Current repository activity" },
    panels: {
      pulls: {
        kind: "Panel",
        spec: {
          display: { name: "Open pull requests" },
          plugin: { kind: "Stat", spec: { unit: "pulls", decimals: 0 } },
          queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery",
            spec: { id: "count", query: "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'" } } } }],
        },
      },
    },
    layouts: [{ kind: "Grid", spec: { items: [
      { x: 0, y: 0, width: 4, height: 2, content: { $ref: "#/spec/panels/pulls" } },
    ] } }],
  },
});

test("worker dashboard validation compiles the Perses-shaped SQL queries", () => {
  const runtime = createAnalytics(), definition = dashboard();
  const result = runtime.dispatch({ op: "validateDashboard", definition });
  assert.ok("queries" in result && Array.isArray(result.queries));
  assert.equal(result.queries[0].panel, "pulls");
  assert.deepEqual(result.queries[0].dependencies, ["pulls"]);
  assert.match(result.queries[0].ghql, /pulls\(where:/);
  definition.spec.display.name = "Changed";
  assert.equal(result.definition.spec.display.name, "Community");
});

test("dashboard validation reports actionable schema, query and layout errors", () => {
  const runtime = createAnalytics();
  const validate = definition => runtime.dispatch({ op: "validateDashboard", definition });
  const wrongVersion = dashboard();
  wrongVersion.apiVersion = "repotown.dev/v2";
  assert.throws(() => validate(wrongVersion), /dashboard.apiVersion: expected repotown.dev\/v1alpha1/);
  const unknown = dashboard();
  unknown.spec.panels.pulls.spec.plugin.spec["script"] = "run()";
  assert.throws(() => validate(unknown), /plugin.spec: unknown property script/);
  const badQuery = dashboard();
  badQuery.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "DELETE FROM pulls";
  assert.throws(() => validate(badQuery), /queries\[0\].*query: query syntax error/);
  const invalidRef = dashboard();
  invalidRef.spec.layouts[0].spec.items[0].content.$ref = "#/spec/panels/missing";
  assert.throws(() => validate(invalidRef), /unknown panel missing/);
  const duplicate = dashboard();
  duplicate.spec.panels.pulls.spec.queries.push(duplicate.spec.panels.pulls.spec.queries[0]);
  assert.throws(() => validate(duplicate), /duplicate query count/);
  const outside = dashboard();
  outside.spec.layouts[0].spec.items[0].x = 10;
  assert.throws(() => validate(outside), /exceeds the 12-column grid/);
});

test("dashboard reload is atomic and snapshots share query results with subscribers", () => {
  const runtime = createAnalytics();
  const definition = dashboard(), sql = definition.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query;
  const first = runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  assert.ok("definitionRevision" in first);
  runtime.dispatch({ op: "subscribe", subscription: "other", sql });
  runtime.dispatch({ op: "state", revision: 1, time: 7, tables: { pulls: [{ id: "p", state: "open" }] } });
  const initial = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("results" in initial && "definitionRevision" in initial);
  assert.equal(initial.definitionRevision, first.definitionRevision);
  assert.deepEqual(initial.results[0].rows, [{ value: 1 }]);
  const other = runtime.dispatch({ op: "snapshot", subscriptions: ["other"] });
  assert.ok("results" in other);
  assert.deepEqual(other.results[0].rows, initial.results[0].rows);
  const invalid = dashboard();
  invalid.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "DELETE FROM pulls";
  assert.throws(() => runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition: invalid }), /query syntax error/);
  const retained = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("definitionRevision" in retained);
  assert.equal(retained.definitionRevision, first.definitionRevision);
  definition.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "SELECT COUNT(*) AS value FROM pulls";
  const second = runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  assert.ok("definitionRevision" in second);
  assert.ok(second.definitionRevision > first.definitionRevision);
  runtime.dispatch({ op: "removeDashboard", dashboard: "sample:community" });
  assert.throws(() => runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" }), /unknown dashboard/);
  const reinstalled = runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  assert.ok("definitionRevision" in reinstalled);
  assert.ok(reinstalled.definitionRevision > second.definitionRevision);
});
