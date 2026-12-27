import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createAnalytics } from "../src/engine/ui/analytics.js";
import creative from "../src/engine/ui/creative-dashboard.json" with { type: "json" };
import workflowDashboards from "../src/engine/ui/workflow-dashboards.json" with { type: "json" };
import studies from "../src/engine/ui/study-dashboard.json" with { type: "json" };
import delivery from "../src/engine/ui/delivery.json" with { type: "json" };
import { validate } from "../src/engine/ui/manifest.js";
import { validateDashboards } from "../src/server/dashboard-validation.mjs";
import { normalize } from "../src/engine/model.js";
import { createWorld, defineGame } from "../src/engine/world.js";
import { createCityDatabase } from "../src/engine/minimap.js";
import { projectColumns } from "../src/engine/ui/project.js";
import { rows } from "../src/engine/query.js";

const dashboard = () => ({
  apiVersion: "repotown.dev/v1alpha2",
  title: "Community", description: "Current repository activity",
  panels: [{
    id: "pulls", title: "Open pull requests", type: "stat", options: { unit: "pulls", decimals: 0 },
    targets: [{ refId: "count", rawSql: "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'" }],
  }],
});

const crowded = () => {
  const definition = dashboard();
  definition.panels = Array.from({ length: 11 }, (_, i) => ({ ...definition.panels[0], id: `p${i}`,
    targets: Array.from({ length: 3 }, (_, j) => ({ refId: `q${j}`, rawSql: "SELECT COUNT(*) AS value FROM pulls" })) }));
  return definition;
};

test("study results install beside Creative, workflow and delivery dashboards; only one dashboard's queries count and replace fixed results without stale rows", () => {
  const worker = createAnalytics();
  for (const manifest of [workflowDashboards, creative, delivery, studies]) {
    for (const { id, point, view } of manifest.contributes) if (point === "dashboards")
      worker.dispatch({ op: "installDashboard", dashboard: `${manifest.id}:${id}`, definition: view });
  }
  assert.throws(() => worker.dispatch({ op: "installDashboard", dashboard: "town:crowded", definition: crowded() }), /at most 32 queries/);
  worker.dispatch({ op: "state", simulation: "town", time: 0, revision: 1, tables: {} });
  const dashboard = "repotown.studies:results";
  const load = rows => worker.dispatch({ op: "loadStudy", report: { id: "test", steps: 4, seeds: 1, metrics: ["reviews"], rows } });
  const read = () => worker.dispatch({ op: "dashboardSnapshot", dashboard });
  const means = Array.from({ length: 8 }, (_, i) => ({ id: String(i), arm: `Arm ${i}`, kind: "mean", metric: "reviews", value: i + 1, peak: 8 }));
  const trials = means.map(({ arm, value }, i) => ({
    id: `trial-${i}`, kind: "trial", arm, seed: 1, metric: "reviews", value: i ? value : null,
  }));
  load([...means, ...trials]);
  worker.dispatch({ op: "updateVariables", dashboard, variables: { metric: "reviews" } });
  const first = read();
  const { bars } = first.panelsById.comparison;
  assert.equal(bars.length, 8);
  assert.equal(bars[0].count, 0);
  assert.equal(bars[0].end, null);
  assert.equal(bars[3].end, 0.5);
  assert.throws(() => load([{ ...means[0], value: "invalid" }]), /Invalid study/);
  assert.equal(read().contextRevision, first.contextRevision);
  load([means.at(-1), trials.at(-1)]);
  const next = read();
  assert.ok(next.contextRevision > first.contextRevision);
  assert.deepEqual(next.panelsById.comparison.bars.map(item => item.label), ["Arm 7"]);
});

test("contextual dashboards bind the selected id and invalidate results when selection changes", () => {
  const runtime = createAnalytics(), id = "sample:issue";
  const definition = { ...dashboard(), context: "issue" };
  definition.panels[0].targets[0].rawSql = "SELECT COUNT(*) AS value FROM issues WHERE id = :selection_id";
  runtime.dispatch({ op: "installDashboard", dashboard: id, definition });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: { issues: [{ id: "a' OR '1' = '1" }, { id: "b" }] } });
  const select = (id, kind = "issue") => runtime.dispatch({ op: "selectDashboardItem", item: { id, kind } });
  const read = () => runtime.dispatch({ op: "dashboardSnapshot", dashboard: id });
  assert.throws(read, /selection of kind issue/);
  select("a' OR '1' = '1");
  const first = read();
  assert.equal(first.results[0].rows[0].value, 1);
  select("missing");
  const second = read();
  assert.equal(second.results[0].rows[0].value, 0);
  assert.ok(second.contextRevision > first.contextRevision);
  select("b", "pull");
  assert.throws(read, /selection of kind issue/);
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: {
    ...definition, variables: [{ name: "selection_id", value: "b" }],
  } }), /reserved for the selected item/);
});

test("workflow dashboards use completed jobs, runner minutes and actual charged credits", async () => {
  const world = createWorld({
    runs: [{ id: "r", status: "success", workflow: { jobs: [{ id: "build" }, { id: "test", needs: ["build"] }, { id: "lint" }] } }],
    agents: [{ id: "a", engine: "copilot" }],
  }, { seed: 13 });
  const charged = [];
  world.on("economy:charged", event => charged.push(event.aic));
  assert.equal(world.dispatchRun("r"), true);
  assert.equal(world.dispatch("a"), true);
  assert.equal(world.dispatch("a"), true);
  assert.deepEqual(world.workflowRuns, []);
  while (world.time < 12) world.step();
  assert.equal(world.runStatus("r").jobs.find(job => job.id === "test").state, "skipped");
  const { dashboards } = validate(workflowDashboards);
  await validateDashboards(workflowDashboards.id, dashboards);
  const runtime = createAnalytics();
  runtime.dispatch({ op: "replaceExtension", extension: workflowDashboards.id, dashboards });
  runtime.dispatch({ op: "worldState", simulation: "town", revision: 1, time: world.time, entities: [], people: [], npcs: [], workflowRuns: world.workflowRuns });
  const read = (kind, id, name) => {
    runtime.dispatch({ op: "selectDashboardItem", item: { id, kind } });
    return runtime.dispatch({ op: "dashboardSnapshot", dashboard: `${workflowDashboards.id}:${name}` }).results;
  };
  const [success, minutes] = read("run", "r", "actions-history");
  assert.equal(success.rows[0].value, 50);
  assert.ok(Math.abs(minutes.rows[0].value - 5.2 / 60) < 1e-10, "sum both parallel jobs but not the skipped job or queue");
  const [, execution, credits, stats] = read("agent", "a", "agentic-history");
  assert.deepEqual(execution.rows.map(row => row.value), [2 / 60, 2 / 60]);
  assert.deepEqual(credits.rows.map(row => row.value), charged);
  assert.deepEqual(stats.rows, [{ workflow: "a", samples: 2, mean: (charged[0] + charged[1]) / 2, low: Math.min(...charged), high: Math.max(...charged) }]);
  assert.deepEqual(read("agent", "other", "agentic-history").map(result => result.rows), [[], [], [], [], []]);
});

test("the agentic workflows project and history track execution, delivery and adoption", () => {
  const shipped = createWorld({ agents: [{ id: "f", engine: "copilot", workflow: { outputs: ["create-issue", "create-pull-request"] } }] }, { economy: false });
  assert.equal(shipped.dispatch("f"), true);
  while (shipped.time < 12) shipped.step();
  assert.deepEqual(shipped.model.entities.filter(e => e.kind === "issue" || e.kind === "pull").map(e => [e.kind, e.agentWorkflow]), [["issue", "f"], ["pull", "f"]]);

  const world = createWorld({
    agents: [{ id: "f", name: "Triage", engine: "copilot", status: "running" }, { id: "g", engine: "claude", status: "failure" },
      { id: "lab", engine: "copilot", status: "running", lab: true }],
    issues: [{ id: "i1", agentWorkflow: "f" }, { id: "i2", state: "closed", closeReason: "completed", agentWorkflow: "f" },
      { id: "i3", state: "closed", closeReason: "not planned", agentWorkflow: "f" }, { id: "i4", state: "closed", agentWorkflow: "f" }, { id: "human" }],
    pulls: [{ id: "p1", state: "merged", agentWorkflow: "f" }, { id: "p2", state: "closed", agentWorkflow: "g" }, { id: "p3", state: "draft", agentWorkflow: "g" }],
  }, { economy: false });
  const { projects, dashboards } = validate(workflowDashboards);
  const [project] = projects, database = createCityDatabase({ model: () => world.model, people: () => [] });
  const columns = projectColumns(project, world.model, () => database());
  assert.deepEqual(Object.fromEntries(columns.map(column => [column.id, column.items.map(item => item.id)])), {
    running: ["f"], failed: ["g"], delivered: ["i1", "p3"], adopted: ["i2", "p1"], declined: ["i3", "i4", "p2"],
  });
  assert.equal(rows(project.whenCompiled, database()).length, 2, "show the board while the town has agentic workflows");
  const labOnly = createWorld({ agents: [{ id: "lab", engine: "copilot", lab: true }] });
  assert.equal(rows(project.whenCompiled, createCityDatabase({ model: () => labOnly.model, people: () => [] })()).length, 0);

  const runtime = createAnalytics();
  runtime.dispatch({ op: "replaceExtension", extension: workflowDashboards.id, dashboards });
  runtime.dispatch({ op: "worldState", simulation: "town", revision: 1, time: 0, entities: world.model.entities, people: [], npcs: [], workflowRuns: [] });
  runtime.dispatch({ op: "selectDashboardItem", item: { id: "f", kind: "agent" } });
  const adoption = runtime.dispatch({ op: "dashboardSnapshot", dashboard: `${workflowDashboards.id}:agentic-history` }).results.at(-1);
  assert.deepEqual(adoption.rows, [{ agentWorkflow: "f", delivered: 5, pending: 1, adopted: 2, rate: 200 / 3 }]);
});

test("worker dashboard validation compiles TownSignal SQL targets", () => {
  const runtime = createAnalytics(), definition = dashboard();
  const result = runtime.dispatch({ op: "validateDashboard", definition });
  assert.ok("queries" in result && Array.isArray(result.queries));
  assert.equal(result.queries[0].panel, "pulls");
  assert.deepEqual(result.queries[0].dependencies, ["pulls"]);
  assert.match(result.queries[0].ghql, /pulls\(where:/);
  definition.title = "Changed";
  assert.equal(result.definition.title, "Community");
});

test("dashboard validation reports actionable panel, target and option errors", () => {
  const runtime = createAnalytics();
  const validate = definition => runtime.dispatch({ op: "validateDashboard", definition });
  const wrongVersion = dashboard();
  wrongVersion.apiVersion = "repotown.dev/v1alpha1";
  assert.throws(() => validate(wrongVersion), /dashboard.apiVersion: expected repotown.dev\/v1alpha2/);
  assert.throws(() => validate({ ...dashboard(), layouts: [] }), /dashboard\.layouts: unknown property/);
  assert.throws(() => validate({ ...dashboard(), panels: { pulls: dashboard().panels[0] } }), /panels: expected array/);
  const unknown = dashboard();
  unknown.panels[0].options["columns.label"] = "Title";
  assert.throws(() => validate(unknown), /dashboard\.panels\[0\]\.options\["columns\.label"\]: unknown property/);
  const badQuery = dashboard();
  badQuery.panels[0].targets[0].rawSql = "DELETE FROM pulls";
  assert.throws(() => validate(badQuery), /targets\[0\].rawSql: query syntax error/);
  const duplicatePanel = dashboard();
  duplicatePanel.panels.push(duplicatePanel.panels[0]);
  assert.throws(() => validate(duplicatePanel), /panels\[1\].id: duplicate panel pulls/);
  const duplicate = dashboard();
  duplicate.panels[0].targets.push(duplicate.panels[0].targets[0]);
  assert.throws(() => validate(duplicate), /targets\[1\].refId: duplicate target count/);
  const sparse = dashboard();
  sparse.panels[0].targets.length = 2;
  assert.throws(() => validate(sparse), /targets\[1\]: missing array item/);
  const oversized = dashboard();
  oversized.panels.length = 33;
  assert.throws(() => validate(oversized), /panels: invalid number of items/);
  const wrongKind = dashboard();
  wrongKind.panels[0].options["timeField"] = "time";
  assert.throws(() => validate(wrongKind), /timeField: requires timeseries/);
  delete wrongKind.panels[0].options["timeField"];
  wrongKind.panels[0].options["transform"] = "rate";
  assert.throws(() => validate(wrongKind), /transform: requires timeseries/);
  const duplicateColumns = dashboard();
  duplicateColumns.panels[0].type = "table";
  duplicateColumns.panels[0].options["columns"] = [{ name: "value", label: "Value" }, { name: "value", label: "Other" }];
  assert.throws(() => validate(duplicateColumns), /dashboard\.panels\[0\]\.options\.columns\[1\]\.name: duplicate column value/);
  duplicateColumns.panels[0].options["columns"] = [{ name: "value", label: "Value", labels: { HIGH: "danger" } }];
  assert.throws(() => validate(duplicateColumns), /columns\[0\]\.labels\.HIGH: expected one of open, ok/);
  duplicateColumns.panels[0].options["columns"][0].labels = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`v${i}`, "ok"]));
  assert.throws(() => validate(duplicateColumns), /columns\[0\]\.labels: too many properties/);
  const bar = dashboard();
  bar.panels[0].options["progress"] = { max: 10, maxField: "total" };
  assert.throws(() => validate(bar), /options\.progress: set exactly one of max or maxField/);
  bar.panels[0].options["progress"] = { max: 10, thresholds: [{ min: 101, tone: "fail" }] };
  assert.throws(() => validate(bar), /thresholds\[0\]\.min/);
  bar.panels[0].type = "table";
  bar.panels[0].options["progress"] = { max: 10 };
  assert.throws(() => validate(bar), /options\.progress: requires stat/);
});

test("activity panels validate their options and follow the simulation time range", () => {
  const runtime = createAnalytics();
  const view = options => ({ ...dashboard(), duration: "1d", panels: [{
    id: "runs", title: "Workflow runs", type: "activity", options,
    targets: [{ refId: "A", rawSql: "SELECT time FROM workflow_runs WHERE time >= :range_start" }],
  }] });
  runtime.dispatch({ op: "validateDashboard", definition: view({ bucket: "1h", rows: 7, tone: "ok" }) });
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({ aggregate: "max" }) }),
    /activity requires column value in every SELECT/);
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({ xUnit: "bin" }) }), /xUnit: requires timeseries/);
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({ rows: 25 }) }), /options\.rows: out of range/);
  const stat = dashboard();
  stat.panels[0].options.bucket = "1h";
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: stat }), /options\.bucket: requires activity/);
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:activity", definition: view({ bucket: "1h" }) });
  const runs = [3600, 3700, 7200, 172000].map((time, id) => ({ id, workflow: "ci", kind: "run", time, conclusion: "success", successRate: 100, minutes: 1, aic: null }));
  runtime.dispatch({ op: "worldState", simulation: "town", revision: 1, time: 172800, entities: [], people: [], npcs: [], workflowRuns: runs });
  const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:activity" });
  const [grid] = snapshot.panelsById.runs.grids;
  assert.equal(grid.cells.length, 25, "the last day spans 25 zero-aligned hours");
  assert.deepEqual(grid.cells.filter(cell => cell.value).map(cell => [cell.time, cell.value]), [[169200, 1]]);
  runtime.dispatch({ op: "setTimeRange", dashboard: "sample:activity", duration: 2592000 });
  const month = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:activity" }).panelsById.runs.grids[0];
  assert.deepEqual(month.cells.filter(cell => cell.value).map(cell => [cell.time, cell.value]), [[3600, 2], [7200, 1], [169200, 1]]);
});

test("calendar activity validates an explicit UTC clock and fixed daily cells", () => {
  const runtime = createAnalytics(), options = { layout: "calendar", calendar: { startDate: "2026-12-25T16:00:00Z", dayLength: 20 } };
  const view = opts => ({ ...dashboard(), panels: [{ id: "events", title: "Events", type: "activity", options: opts,
    targets: [{ refId: "A", rawSql: "SELECT time FROM workflow_runs" }] }] });
  runtime.dispatch({ op: "validateDashboard", definition: view(options) });
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({ layout: "calendar" }) }), /valid UTC/);
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({
    ...options, calendar: { ...options.calendar, startDate: "2026-02-30T00:00:00Z" },
  }) }), /valid UTC/);
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({ ...options, bucket: "1h" }) }), /daily cells/);
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: view({ calendar: options.calendar }) }), /requires calendar layout/);
});

test("fixed plots only need a time range when SQL uses it, and bin settings are histogram-only", () => {
  const { dispatch } = createAnalytics(), definition = dashboard();
  const install = (type, options, rawSql = "SELECT health AS value FROM pulls") => {
    Object.assign(definition.panels[0], { type, options, targets: [{ refId: "A", rawSql }] });
    dispatch({ op: "installDashboard", dashboard: "town:plots", definition });
    return dispatch({ op: "getDashboard", dashboard: "town:plots" })["fixed"];
  };
  assert.equal(install("histogram", { bins: 8 }), true);
  assert.equal(install("boxplot", { meanInterval: true }), true);
  assert.throws(() => install("histogram", { meanInterval: true }), /meanInterval: requires boxplot/);
  assert.equal(install("line", {}, "SELECT time AS x, value FROM observations WHERE time >= :range_start"), false);
  assert.throws(() => install("histogram", { bins: 65 }), /bins: out of range/);
  assert.throws(() => install("histogram", { bins: 1.5 }), /bins: expected integer/);
  assert.throws(() => install("bar", { bins: 2 }), /bins: requires histogram/);
  assert.throws(() => install("histogram", { xField: "x" }), /xField: requires/);
});

test("panel field bindings are checked before committing replacement or approving Clover proposals", async () => {
  const runtime = createAnalytics();
  const first = runtime.dispatch({ op: "installDashboard", dashboard: "town:community", definition: dashboard() });
  for (const [type, options, sql, missing] of [
    ["stat", {}, "SELECT COUNT(*) AS n FROM pulls", "value"],
    ["stat", { valueField: "n" }, "SELECT COUNT(*) AS value FROM pulls", "n"],
    ["timeseries", {}, "SELECT value FROM observations", "time"],
    ["timeseries", { seriesField: "metric" }, "SELECT time, value FROM observations", "metric"],
    ["line", {}, "SELECT value FROM observations", "x"],
    ["logline", { xField: "step" }, "SELECT time, value FROM observations", "step"],
    ["bar", {}, "SELECT COUNT(*) AS value FROM pulls", "label"],
    ["scatter", { seriesField: "team" }, "SELECT time AS x, value FROM observations", "team"],
    ["histogram", { valueField: "size" }, "SELECT health FROM pulls", "size"],
    ["boxplot", { seriesField: "state" }, "SELECT health AS value FROM pulls", "state"],
    ["table", { columns: [{ name: "state", label: "State" }] }, "SELECT title FROM pulls", "state"],
  ]) {
    const definition = dashboard(), panel = definition.panels[0];
    Object.assign(panel, { type, options });
    panel.targets[0].rawSql = String(sql);
    const entries = [{ id: "community", definition }];
    const error = new RegExp(`panels\\[0\\].targets\\[0\\].rawSql: .*requires column ${missing} `);
    assert.throws(() => runtime.dispatch({ op: "replaceExtension", extension: "town", dashboards: entries }), error);
    await assert.rejects(validateDashboards("town", entries), error);
  }
  const retained = runtime.dispatch({ op: "getDashboard", dashboard: "town:community" });
  assert.equal(retained["definitionRevision"], first["definitionRevision"]);
});

test("reordering panels preserves lookup by id and scopes target refs to each panel", () => {
  const runtime = createAnalytics(), definition = dashboard();
  definition.panels[0].targets[0].refId = "A";
  definition.panels.push({ id: "people", title: "People", type: "stat", options: { unit: "people", decimals: 0 },
    targets: [{ refId: "A", rawSql: "SELECT COUNT(*) AS value FROM people" }] });
  const install = () => runtime.dispatch({ op: "installDashboard", dashboard: "town:overview", definition });
  install();
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: { pulls: [], people: [{ id: "a" }] } });
  definition.panels.reverse();
  install();
  const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "town:overview" });
  assert.ok("panels" in snapshot);
  assert.deepEqual(snapshot.panels.map(p => p.id), ["people", "pulls"]);
  assert.deepEqual(snapshot.results.map(r => [r.id, r.unit, r.rows[0].value]), [["A", "people", 1], ["A", "pulls", 0]]);
  const inspected = runtime.dispatch({ op: "getPanel", dashboard: "town:overview", panel: "pulls" });
  assert.deepEqual(inspected["definition"], definition.panels[1]);
});

test("dashboards may choose which side of the town they dock to", () => {
  const runtime = createAnalytics();
  const docked = dashboard();
  docked.dock = "left";
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition: docked });
  runtime.dispatch({ op: "installDashboard", dashboard: "sample:default", definition: dashboard() });
  assert.deepEqual(runtime.dispatch({ op: "listDashboards" }).dashboards.map(item => [item.id, item.dock]),
    [["sample:community", "left"], ["sample:default", null]]);
  const invalid = dashboard();
  invalid.dock = "top";
  assert.throws(() => runtime.dispatch({ op: "validateDashboard", definition: invalid }), /dock/);
});

test("dashboard reload is atomic and snapshots share query results with subscribers", () => {
  const runtime = createAnalytics();
  const definition = dashboard(), sql = definition.panels[0].targets[0].rawSql;
  const first = runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition });
  assert.ok("definitionRevision" in first);
  const listing = runtime.dispatch({ op: "listDashboards" });
  assert.ok("dashboards" in listing && Array.isArray(listing.dashboards));
  assert.equal(listing.dashboards[0].name, "Community");
  assert.equal(listing.dashboards[0].extension, "sample");
  assert.equal(listing.dashboards[0].contribution, "community");
  assert.equal(listing.language, "TownSignal");
  assert.deepEqual(listing.schemaVersions, ["repotown.dev/v1alpha2"]);
  assert.deepEqual(listing.visualizations, ["stat", "timeseries", "table", "activity", "line", "logline", "bar", "scatter", "histogram", "boxplot"]);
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
  invalid.panels[0].targets[0].rawSql = "DELETE FROM pulls";
  assert.throws(() => runtime.dispatch({ op: "installDashboard", dashboard: "sample:community", definition: invalid }), /query syntax error/);
  const retained = runtime.dispatch({ op: "dashboardSnapshot", dashboard: "sample:community" });
  assert.ok("definitionRevision" in retained);
  assert.equal(retained.definitionRevision, first.definitionRevision);
  definition.panels[0].targets[0].rawSql = "SELECT COUNT(*) AS value FROM pulls";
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
  definition["variables"] = [
    { name: "state", value: "open" },
    { name: "fixed", value: "yes", constant: true },
  ];
  definition.panels[0].targets[0].rawSql = "SELECT COUNT(*) AS value FROM pulls WHERE state = :state";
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
  definition["duration"] = "5s";
  definition.panels[0].type = "timeseries";
  definition.panels[0].targets[0].rawSql =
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
  const panel = definition.panels[0];
  panel.type = "table";
  panel.targets[0].rawSql = "SELECT title FROM pulls ORDER BY id";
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
  invalid.panels[0].targets[0].rawSql = "DELETE FROM pulls";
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
  invalid.panels[0].targets[0].rawSql = "DELETE FROM pulls";
  await assert.rejects(validateDashboards(manifest.id, [{ id: "community", definition: invalid }]), /query syntax error/);
});

test("Clover proposal reports the dashboard field in the original contributes array before player review", () => {
  const request = (definition, name) => JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name, arguments: { contributes: [
      { id: "first", point: "dashboards", view: dashboard() },
      { id: "notice", point: "hud.widgets", widget: { type: "text", value: "Town analytics" } },
      { id: "community", point: "dashboards", view: definition },
    ] } } }) + "\n";
  const run = (definition, name = "propose_extension") => JSON.parse(execFileSync(process.execPath, ["src/server/clover-plan.mjs"], {
    input: request(definition, name), encoding: "utf8",
  })).result;
  assert.match(run(dashboard()).content[0].text, /proposed for player review/);

  const base = dashboard();
  const panel = {
    id: "tracking", title: "PR tracking", type: "table",
    options: { columns: [{ name: "title", label: "Title" }, { name: "state" }] },
    targets: [{ refId: "A", rawSql: "SELECT title, state FROM pulls" }],
  };
  const invalid = { ...base, panels: [...base.panels, panel] };
  const reject = (definition, error) => {
    const failure = run(definition);
    assert.equal(failure.isError, true);
    assert.match(failure.content[0].text, error);
  };
  reject(undefined, /extension\.contributes\[2\]\.view: missing required property/);
  const missingLabel = /extension\.contributes\[2\]\.view\.panels\[1\]\.options\.columns\[1\]\.label: missing required property \(required: name, label; optional: unit, decimals, labels\)/;
  reject(invalid, missingLabel);
  const validation = run(invalid, "validate_extension").structuredContent;
  assert.equal(validation.valid, false);
  assert.match(validation.error, missingLabel);
  panel.options.columns[1].label = "State";
  panel.targets[0].rawSql = "SELECT title, state FROM pulls".padEnd(513);
  reject(invalid, /extension\.contributes\[2\]\.view\.panels\[1\]\.targets\[0\]\.rawSql: string exceeds 512 characters/);
  panel.targets[0].rawSql = "DELETE FROM pulls";
  reject(invalid, /extension\.contributes\[2\]\.view\.panels\[1\]\.targets\[0\]\.rawSql: query syntax error at \d+/);
});

test("community example is a valid synthetic town and contribution", async () => {
  const config = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  assert.equal(normalize(config.data).people.length, 24);
  defineGame(config.game);
  const checked = validate(config.extensions[0], new Set());
  await validateDashboards(checked.manifest.id, checked.dashboards, checked.metrics);
});

test("Repairs counts retired PRs once, separates human capacity and refreshes independently of buildings", () => {
  const { dashboards, metrics } = validate(creative, new Set());
  const { dispatch } = createAnalytics();
  dispatch({ op: "replaceExtension", extension: creative.id, dashboards, metrics });
  const repairs = [
    { id: "retired", state: "merged", initialSize: 500, initialQuality: 75, reviews: 5, revisions: 3, activeMinutes: 60, regressions: 2, escaped: 1,
      humanMinutes: 30, agentMinutes: 30, flowMinutes: 10, debtMinutes: 90, completedMinutes: 80, remainingMinutes: 0, queued: false, queueAgeMinutes: 0, capacityMinutes: 480 },
    { id: "current", state: "open", initialSize: 40, initialQuality: 100, reviews: 1, revisions: 0, activeMinutes: 0,
      humanMinutes: 0, agentMinutes: 0, flowMinutes: 0, debtMinutes: 0, completedMinutes: 0, remainingMinutes: 25, queued: true, queueAgeMinutes: 12, capacityMinutes: 480 },
  ];
  function read(revision, rows) {
    dispatch({ op: "worldState", simulation: "town", revision, time: revision * 2, entities: [], people: [], npcs: [], repairs: rows });
    const snapshot = dispatch({ op: "dashboardSnapshot", dashboard: "creative:repairs" });
    assert.ok("panels" in snapshot);
    for (const panel of snapshot.panels) assert.equal(panel.error, null, panel.id);
    return Object.fromEntries(snapshot.results.map(r => [r.panel, r.rows]));
  }
  const first = read(1, repairs);
  assert.equal(first.capacity[0].value, 6.25);
  assert.deepEqual(first.labor, [{ human: 30, agent: 30, flow: 10 }]);
  assert.deepEqual(first.outcomes, [{ repairSource: "Both", n: 1, regressions: 2, escaped: 1 }]);
  assert.deepEqual(first.quality.map(row => [row.qualityBand, row.work, row.rate]), [["75–89", 80, 1], ["90–100", 25, 0]]);
  assert.deepEqual(first.size.map(row => [row.sizeBand, row.work, row.active]), [["<100", 25, 0], ["500+", 80, 60]]);
  assert.deepEqual(first.debt.map(row => [row.debtBand, row.active]), [["60+", 60]]);
  assert.deepEqual(first.effort.map(row => [row.effortBand, row.n]), [["0", 1], ["60–<240", 1]]);
  assert.deepEqual(first.iterations.map(row => [row.reviewBand, row.revisions]), [["1", 0], ["4+", 3]]);
  assert.equal(first.age[0].value, 12);
  repairs[1].queued = false;
  repairs[1].remainingMinutes = 0;
  const next = read(2, repairs);
  assert.deepEqual(next.pressure.map(row => row.value), [1, 0]);
  assert.equal(next.workload[0].value, 0);
  assert.equal(next.age[0].value, null);
  assert.equal(read(3, repairs.map(row => ({ ...row, capacityMinutes: 0 }))).capacity[0].value, null);
  assert.equal(read(4, []).queue[0].value, 0);
});
