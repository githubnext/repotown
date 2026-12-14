import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createAnalytics } from "../src/engine/ui/analytics.js";
import { validate } from "../src/engine/ui/manifest.js";
import { validateDashboards } from "../src/server/dashboard-validation.mjs";
import { normalize } from "../src/engine/model.js";
import { defineGame } from "../src/engine/world.js";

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
  const sparse = dashboard();
  sparse.spec.panels.pulls.spec.queries.length = 2;
  assert.throws(() => validate(sparse), /queries\[1\]: missing array item/);
  const outside = dashboard();
  outside.spec.layouts[0].spec.items[0].x = 10;
  assert.throws(() => validate(outside), /exceeds the 12-column grid/);
  const wrongKind = dashboard();
  wrongKind.spec.panels.pulls.spec.plugin.spec["timeField"] = "time";
  assert.throws(() => validate(wrongKind), /timeField: requires TimeSeriesChart/);
  delete wrongKind.spec.panels.pulls.spec.plugin.spec["timeField"];
  wrongKind.spec.panels.pulls.spec.plugin.spec["transform"] = "rate";
  assert.throws(() => validate(wrongKind), /transform: requires TimeSeriesChart/);
  const duplicateColumns = dashboard();
  duplicateColumns.spec.panels.pulls.spec.plugin.kind = "Table";
  duplicateColumns.spec.panels.pulls.spec.plugin.spec["columns"] = [{ name: "value", label: "Value" }, { name: "value", label: "Other" }];
  assert.throws(() => validate(duplicateColumns), /duplicate column/);
});

test("panel field bindings are checked before committing replacement or approving Clover proposals", async () => {
  const runtime = createAnalytics();
  const first = runtime.dispatch({ op: "installDashboard", dashboard: "town:community", definition: dashboard() });
  for (const [kind, spec, sql, missing] of [
    ["Stat", {}, "SELECT COUNT(*) AS n FROM pulls", "value"],
    ["Stat", { valueField: "n" }, "SELECT COUNT(*) AS value FROM pulls", "n"],
    ["TimeSeriesChart", {}, "SELECT value FROM observations", "time"],
    ["TimeSeriesChart", { seriesField: "metric" }, "SELECT time, value FROM observations", "metric"],
    ["Table", { columns: [{ name: "state", label: "State" }] }, "SELECT title FROM pulls", "state"],
  ]) {
    const definition = dashboard(), panel = definition.spec.panels.pulls.spec;
    Object.assign(panel.plugin, { kind, spec });
    panel.queries[0].spec.plugin.spec.query = String(sql);
    const entries = [{ id: "community", definition }];
    const error = new RegExp(`panels.pulls.*queries\\[0\\].*requires column ${missing} `);
    assert.throws(() => runtime.dispatch({ op: "replaceExtension", extension: "town", dashboards: entries }), error);
    await assert.rejects(validateDashboards("town", entries), error);
  }
  const retained = runtime.dispatch({ op: "getDashboard", dashboard: "town:community" });
  assert.equal(retained["definitionRevision"], first["definitionRevision"]);
});

test("dashboards may choose which side of the town they dock to", () => {
  const runtime = createAnalytics();
  const docked = dashboard();
  docked.spec.dock = "left";
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition: docked });
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:default", definition: dashboard() });
  assert.deepEqual(runtime.dispatch({ op: "listDashboards" }).dashboards.map(item => [item.id, item.dock]),
    [["sample:community", "left"], ["sample:default", null]]);
  const invalid = dashboard();
  invalid.spec.dock = "top";
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: invalid }), /dock/);
});

test("dashboard reload is atomic and snapshots share query results with subscribers", () => {
  const runtime = createAnalytics();
  const definition = dashboard(), sql = definition.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query;
  const first = runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  assert.ok("definitionRevision" in first);
  const listing = runtime.dispatch({ op: "listDashboards" });
  assert.ok("dashboards" in listing && Array.isArray(listing.dashboards));
  assert.equal(listing.dashboards[0].name, "Community");
  assert.equal(listing.dashboards[0].extension, "sample");
  assert.equal(listing.dashboards[0].contribution, "community");
  assert.deepEqual(listing.schemaVersions, ["repotown.dev/v1alpha1"]);
  assert.deepEqual(listing.visualizations, ["Stat", "TimeSeriesChart", "Table"]);
  const panel = runtime.dispatch({ op: "getPanel", dashboard: "sample:community", panel: "pulls" });
  assert.ok("panel" in panel && "queries" in panel);
  assert.equal(panel.queries[0].sql, sql);
  assert.throws(() => runtime.dispatch({ op: "getPanel", dashboard: "sample:community", panel: "other" }), /unknown panel/);
  runtime.dispatch({ op: "subscribe", subscription: "other", sql });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 7, tables: { pulls: [{ id: "p", state: "open" }] } });
  const initial = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("results" in initial && "definitionRevision" in initial);
  assert.equal(initial.definitionRevision, first.definitionRevision);
  assert.equal(initial.simulation, "town");
  assert.deepEqual(initial.results[0].rows, [{ value: 1 }]);
  assert.deepEqual(initial.results[0].columns, [{ name: "value", type: "number", missing: false }]);
  assert.equal(initial.results[0].unit, "pulls");
  assert.deepEqual(initial.panels[0].values, [{ query: "count", value: 1, text: "1 pulls", missing: false }]);
  const performance = runtime.dispatch({ op: "diagnostics" });
  assert.ok("lastSnapshot" in performance);
  assert.equal(performance.lastSnapshot.resultRows, 1);
  assert.equal(performance.lastSnapshot.revision, 1);
  assert.ok(performance.lastSnapshot.durationMs >= performance.lastSnapshot.cloneMs);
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

test("dashboard snapshots retain the simulation revision across inspection transfers", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition: dashboard() });
  const state = (revision, frame, worldVersion) => runtime.dispatch({ op: "worldState", simulation: "town", revision,
    frame, worldVersion, time: 1, sample: false, entities: [{ id: "p", kind: "pull", label: "Pull", state: "open" }],
    people: [], npcs: [] });
  state(1, 10, 2);
  const first = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  state(2, 10, 2);
  const second = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("simulationStateRevision" in first && "simulationStateRevision" in second);
  assert.deepEqual(first.simulationStateRevision, { frame: 10, version: 2 });
  assert.deepEqual(second.simulationStateRevision, first.simulationStateRevision);
  state(3, 11, 2);
  const next = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("simulationStateRevision" in next);
  assert.deepEqual(next.simulationStateRevision, { frame: 11, version: 2 });
  assert.throws(() => state(4, -1, 2), /non-negative safe integers/);
});

test("dashboard text variables bind SQL safely and survive compatible reloads", () => {
  const runtime = createAnalytics(), definition = dashboard();
  definition.spec["variables"] = [
    { kind: "TextVariable", spec: { name: "state", value: "open" } },
    { kind: "TextVariable", spec: { name: "fixed", value: "yes", constant: true } },
  ];
  definition.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "SELECT COUNT(*) AS value FROM pulls WHERE state = :state";
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: {
    pulls: [{ id: "p", state: "open" }, { id: "q", state: "closed" }, { id: "r", state: "closed" }],
  } });
  runtime.dispatch({ op: "updateVariables", dashboard: "sample:community", variables: { state: "closed" } });
  const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("results" in snapshot && "variables" in snapshot);
  assert.equal(snapshot.variables.state, "closed");
  assert.deepEqual(snapshot.results[0].rows, [{ value: 2 }]);
  assert.throws(() => runtime.dispatch({ op: "updateVariables", dashboard: "sample:community", variables: { missing: "x" } }), /unknown variable/);
  assert.throws(() => runtime.dispatch({ op: "updateVariables", dashboard: "sample:community", variables: { fixed: "no" } }), /constant/);
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  const reloaded = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("variables" in reloaded);
  assert.equal(reloaded.variables.state, "closed");
});

test("dashboard time ranges bind simulation-time windows and expire old observations", () => {
  const runtime = createAnalytics(), definition = dashboard();
  definition.spec["duration"] = "5s";
  definition.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query =
    "SELECT time, value FROM observations WHERE metric = 'pulls' AND time >= :range_start AND time <= :range_end ORDER BY time";
  runtime.dispatch({ op: "registerMetric", metric: "pulls", sql: "SELECT COUNT(*) AS n FROM pulls", interval: 5, capacity: 10 });
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  for (const [revision, time] of [[1, 0], [2, 5], [3, 10], [4, 12]]) {
    runtime.dispatch({ op: "state", simulation: "town", revision, time, tables: revision === 1 ? { pulls: [{ id: "p" }] } : {} });
  }
  const panel = runtime.dispatch({ op: "getPanel", dashboard: "sample:community", panel: "pulls" });
  const plan = runtime.dispatch({ op: "getDashboard", dashboard: "sample:community" });
  const recent = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("timeRange" in recent);
  assert.deepEqual(recent.timeRange, { duration: 5, start: 7, end: 12 });
  assert.deepEqual(plan["range"], recent.timeRange);
  assert.equal(plan["queries"][0].ghql, recent.results[0].ghql);
  assert.equal(panel["queries"][0].ghql, recent.results[0].ghql);
  assert.deepEqual(recent.results[0].rows.map(row => row.time), [10]);
  runtime.dispatch({ op: "setTimeRange", dashboard: "sample:community", duration: 20 });
  const wider = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("timeRange" in wider);
  assert.deepEqual(wider.results[0].rows.map(row => row.time), [0, 5, 10]);
  assert.ok(wider.contextRevision > recent.contextRevision);
  assert.equal(wider.definitionRevision, recent.definitionRevision);
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  const reloaded = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("timeRange" in reloaded);
  assert.equal(reloaded.timeRange.duration, 20);
});

test("Clover pages large snapshots by UTF-8 bytes without losing evaluated rows", () => {
  const runtime = createAnalytics(), definition = dashboard();
  const panel = definition.spec.panels.pulls.spec;
  panel.plugin.kind = "Table";
  panel.queries[0].spec.plugin.spec.query = "SELECT title FROM pulls ORDER BY id";
  runtime.dispatch({ op: "installDashboard", dashboard: "town:community", definition });
  const pulls = Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, title: "界".repeat(900) }));
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 7, tables: { pulls } });
  const read = offset => runtime.dispatch({ op: "dashboardSnapshot", dashboard: "town:community", offset, limit: 500 });
  const full = read(undefined);
  assert.ok(Buffer.byteLength(JSON.stringify(full)) > 2 * 1024 * 1024);
  const first = read(0);
  assert.ok(first["nextOffset"] > 0 && first["nextOffset"] < 500);
  const second = read(first["nextOffset"]);
  assert.equal(second["nextOffset"], null);
  for (const result of [first, second]) {
    assert.ok(Buffer.byteLength(JSON.stringify({ chat: "chat", queryId: "query", result })) < 2 * 1024 * 1024);
    assert.equal(result["total"], pulls.length);
  }
  assert.deepEqual([...first["results"][0].rows, ...second["results"][0].rows], full["results"][0].rows);
});

test("extension-wide dashboard replacement is atomic and unloads only its own contributions", () => {
  const runtime = createAnalytics();
  const entries = [{ id: "first", definition: dashboard() }, { id: "second", definition: dashboard() }];
  runtime.dispatch({ op: "replaceExtension", extension: "sample", dashboards: entries });
  runtime.dispatch({ op: "replaceExtension", extension: "other", dashboards: [{ id: "first", definition: dashboard() }] });
  const invalid = dashboard();
  invalid.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "DELETE FROM pulls";
  assert.throws(() => runtime.dispatch({ op: "replaceExtension", extension: "sample", dashboards: [
    { id: "first", definition: dashboard() }, { id: "second", definition: invalid },
  ] }), /query syntax error/);
  const before = runtime.dispatch({ op: "listDashboards" });
  assert.ok("dashboards" in before && Array.isArray(before.dashboards));
  assert.deepEqual(before.dashboards.map(item => item.id), ["sample:first", "sample:second", "other:first"]);
  runtime.dispatch({ op: "replaceExtension", extension: "sample", dashboards: [] });
  const after = runtime.dispatch({ op: "listDashboards" });
  assert.ok("dashboards" in after && Array.isArray(after.dashboards));
  assert.deepEqual(after.dashboards.map(item => item.id), ["other:first"]);
});

test("dashboard contributions use extension identifiers and worker validation", async () => {
  const entry = { id: "community", point: "dashboards", view: dashboard() };
  const manifest = { version: 1, id: "example.town", contributes: [entry] };
  const checked = validate(manifest, new Set());
  assert.equal(checked.dashboards[0].id, "community");
  await validateDashboards(manifest.id, checked.dashboards);
  assert.throws(() => validate({ ...manifest, contributes: [entry, entry] }, new Set()), /duplicate contribution/);
  const invalid = dashboard();
  invalid.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "DELETE FROM pulls";
  await assert.rejects(validateDashboards(manifest.id, [{ id: "community", definition: invalid }]), /query syntax error/);
});

test("Clover proposal validates dashboard definitions before player review", () => {
  const invalid = dashboard();
  invalid.spec.panels.pulls.spec.queries[0].spec.plugin.spec.query = "DELETE FROM pulls";
  const request = definition => JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "propose_extension", arguments: { contributes: [{ id: "community", point: "dashboards", view: definition }] } } }) + "\n";
  const run = definition => JSON.parse(execFileSync(process.execPath, ["src/server/clover-plan.mjs"], {
    input: request(definition), encoding: "utf8",
  }));
  assert.match(run(dashboard()).result.content[0].text, /proposed for player review/);
  const failure = run(invalid);
  assert.equal(failure.result.isError, true);
  assert.match(failure.result.content[0].text, /query syntax error/);
});

test("community example is a valid synthetic town and contribution", async () => {
  const config = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  assert.equal(normalize(config.data).people.length, 24);
  defineGame(config.game);
  const checked = validate(config.extensions[0], new Set());
  await validateDashboards(checked.manifest.id, checked.dashboards, checked.metrics);
});
