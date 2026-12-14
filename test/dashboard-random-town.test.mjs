import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import City from "../public/engine/city.js";
import { enableStarters, randomWorld } from "../public/random-world.js";
import { compile, rows, table } from "../src/engine/query.js";
import { KIND_TABLES, cityRows } from "../src/engine/minimap.js";
import { createAnalytics } from "../src/engine/ui/analytics.js";

const example = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
const communityExtension = example.extensions[0];
const communityDashboards = communityExtension.contributes
  .filter(entry => entry.point === "dashboards")
  .map(entry => ({ id: entry.id, definition: entry.view }));
const communityMetrics = communityExtension.contributes
  .filter(entry => entry.point === "metrics")
  .map(entry => ({ id: entry.id, sql: entry.view.query, interval: entry.view.interval, capacity: entry.view.capacity }));

const stressDashboard = {
  apiVersion: "repotown.dev/v1alpha1",
  kind: "Dashboard",
  metadata: { name: "random-town-stress" },
  spec: {
    display: { name: "Random town query profile", description: "Exercises GROUP BY, LIKE, CASE, TIME_BUCKET, and ORDER BY on live random-town data." },
    duration: "1h",
    variables: [{ kind: "TextVariable", spec: { name: "state", value: "open" } }],
    panels: {
      "by-kind": {
        kind: "Panel",
        spec: {
          display: { name: "Entities by kind and state" },
          plugin: { kind: "Table", spec: { columns: [
            { name: "kind", label: "Kind" }, { name: "state", label: "State" }, { name: "n", label: "Count" },
          ] } },
          queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: {
            id: "by-kind", query: "SELECT kind, state, COUNT(*) AS n FROM entities GROUP BY kind, state ORDER BY n DESC",
          } } } }],
        },
      },
      "like-search": {
        kind: "Panel",
        spec: {
          display: { name: "Search or billing issues" },
          plugin: { kind: "Stat", spec: { unit: "issues", decimals: 0 } },
          queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: {
            id: "like-search", query: "SELECT COUNT(*) AS value FROM issues WHERE title LIKE '%search%' OR title LIKE '%billing%'",
          } } } }],
        },
      },
      "bucketed": {
        kind: "Panel",
        spec: {
          display: { name: "Bucketed open pull requests" },
          plugin: { kind: "TimeSeriesChart", spec: { unit: "pulls", decimals: 0 } },
          queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: {
            id: "bucketed",
            query: "SELECT TIME_BUCKET(20, time) AS time, AVG(value) AS value FROM observations WHERE metric = 'community:open-pulls' AND time >= :range_start AND time <= :range_end GROUP BY time ORDER BY time",
          } } } }],
        },
      },
      "people-busy": {
        kind: "Panel",
        spec: {
          display: { name: "Busy developers by avatar" },
          plugin: { kind: "Table", spec: { columns: [
            { name: "avatar", label: "Avatar" }, { name: "busy_n", label: "Busy" }, { name: "total", label: "Total" },
          ] } },
          queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: {
            id: "people-busy", query: "SELECT avatar, SUM(CASE WHEN busy THEN 1 ELSE 0 END) AS busy_n, COUNT(*) AS total FROM people GROUP BY avatar ORDER BY total DESC",
          } } } }],
        },
      },
      "pulls-scored": {
        kind: "Panel",
        spec: {
          display: { name: "Top pull request scores" },
          plugin: { kind: "Table", spec: { columns: [
            { name: "title", label: "Pull request" }, { name: "score", label: "Score" },
          ] } },
          queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: {
            id: "pulls-scored",
            query: "SELECT title, CASE WHEN health IS NULL THEN 50 ELSE health * 2 END AS score FROM pulls WHERE state = :state ORDER BY score DESC LIMIT 50",
          } } } }],
        },
      },
    },
    layouts: [{ kind: "Grid", spec: { items: [
      { x: 0, y: 0, width: 6, height: 4, content: { $ref: "#/spec/panels/by-kind" } },
      { x: 6, y: 0, width: 6, height: 4, content: { $ref: "#/spec/panels/like-search" } },
      { x: 0, y: 4, width: 6, height: 4, content: { $ref: "#/spec/panels/bucketed" } },
      { x: 6, y: 4, width: 6, height: 4, content: { $ref: "#/spec/panels/people-busy" } },
      { x: 0, y: 8, width: 12, height: 4, content: { $ref: "#/spec/panels/pulls-scored" } },
    ] } }],
  },
};

function startRandomTown(recipe) {
  const worlds = [];
  while (worlds.length < recipe.repos) {
    const town = randomWorld(recipe, worlds.length + 1);
    for (const repo of [town, ...town.neighbors]) {
      const world = City.createWorld(repo.data, { ...repo.game, step: 1 / 30 }, { playbooks: true });
      enableStarters(world, "profile" in town.config ? town.config.profile : null);
      worlds.push(world);
    }
  }
  return worlds;
}

function captureWorldState(worlds, simulation, revision) {
  const multi = worlds.length > 1;
  const entities = multi
    ? worlds.flatMap((world, index) => world.model.entities.map(entity => ({ ...entity, id: `r${index}:${entity.id}` })))
    : worlds[0].model.entities;
  const people = multi
    ? worlds.flatMap((world, index) => world.model.people.map(person => ({ ...person, id: `r${index}:${person.id}` })))
    : worlds[0].model.people;
  const npcs = multi
    ? worlds.flatMap((world, index) => world.npcs.map(npc => ({
      id: `r${index}:${npc.id}`, carrying: !!npc.carrying, seated: !!npc.seated, error: !!npc.error,
    })))
    : worlds[0].npcs.map(npc => ({
      id: npc.id, carrying: !!npc.carrying, seated: !!npc.seated, error: !!npc.error,
    }));
  return {
    op: /** @type {const} */ ("worldState"),
    simulation,
    revision,
    time: worlds[0].time,
    frame: worlds[0].frame,
    worldVersion: worlds.reduce((sum, world) => sum + world.version, 0),
    entities,
    people,
    npcs,
    sample: true,
  };
}

function stripTimings(snapshot) {
  return {
    dashboard: snapshot.dashboard,
    revision: snapshot.revision,
    time: snapshot.time,
    variables: snapshot.variables,
    timeRange: snapshot.timeRange,
    results: snapshot.results.map(({ durationMs: _durationMs, ...rest }) => rest),
  };
}

function runRandomTownPipeline(recipe, { warmupDays = 2, measuredSeconds = 40 } = {}) {
  const worlds = startRandomTown(recipe);
  const analytics = createAnalytics();
  analytics.dispatch({
    op: "replaceExtension",
    extension: communityExtension.id,
    dashboards: [...communityDashboards, { id: "stress", definition: stressDashboard }],
    metrics: communityMetrics,
  });

  const ticksPerSecond = 30;
  for (let tick = 0; tick < warmupDays * City.economy.dayLength * ticksPerSecond; tick++) {
    for (const world of worlds) world.step();
  }

  let revision = 0, feedMs = 0, overviewSnapMs = 0, stressSnapMs = 0;
  let lastOverview = null, lastStress = null, lastState = null;
  for (let second = 0; second < measuredSeconds; second++) {
    for (let tick = 0; tick < ticksPerSecond; tick++) {
      for (const world of worlds) world.step();
    }
    lastState = captureWorldState(worlds, `random-${recipe.seed}`, ++revision);
    let start = performance.now();
    analytics.dispatch(lastState);
    feedMs += performance.now() - start;

    start = performance.now();
    lastOverview = analytics.dispatch({ op: "dashboardSnapshot", dashboard: "community:overview" });
    overviewSnapMs += performance.now() - start;

    start = performance.now();
    lastStress = analytics.dispatch({ op: "dashboardSnapshot", dashboard: "community:stress" });
    stressSnapMs += performance.now() - start;
  }

  // Re-send the identical worldState with time advanced by 1s (matching view.js's 1s cadence on idle towns).
  const noopStart = performance.now();
  analytics.dispatch({ ...lastState, revision: ++revision, time: lastState.time + 1, frame: lastState.frame + ticksPerSecond });
  const noopFeedMs = performance.now() - noopStart;

  const diag = analytics.dispatch({ op: "diagnostics" });
  return {
    worlds, lastState, lastOverview, lastStress,
    metrics: {
      repos: worlds.length,
      people: lastState.people.length,
      entities: lastState.entities.length,
      pulls: lastState.entities.filter(entity => entity.kind === "pull").length,
      frames: measuredSeconds,
      feedMs: Number(feedMs.toFixed(2)),
      noopFeedMs: Number(noopFeedMs.toFixed(2)),
      overviewSnapMs: Number(overviewSnapMs.toFixed(2)),
      stressSnapMs: Number(stressSnapMs.toFixed(2)),
      totalQueryMs: Number(diag.totalQueryMs.toFixed(2)),
      hits: diag.hits,
      misses: diag.misses,
      invalidations: diag.invalidations,
      historySamples: diag.history.samples,
    },
  };
}

test("seeded multi-repo random town pipes deterministically through community and stress dashboards", t => {
  // 10 repos spans two randomWorld() maps (MAP_SIZE = 8, then remaining 2 repos).
  const recipe = { seed: 42, size: 160, repos: 10, affinity: 50, experience: 50, workload: 2 };
  const first = runRandomTownPipeline(recipe, { warmupDays: 1, measuredSeconds: 20 });
  const second = runRandomTownPipeline(recipe, { warmupDays: 1, measuredSeconds: 20 });
  const residents = recipe.size + recipe.repos * Math.ceil(recipe.size / recipe.repos / 6);

  assert.equal(first.worlds.length, 10);
  assert.equal(first.lastState.people.length, residents);
  assert.ok(first.metrics.pulls > 0, "starter playbooks should open pull requests in the random town");
  assert.ok(first.metrics.historySamples > 0, "metric sampling should record simulation-time observations");

  for (const snapshot of [first.lastOverview, first.lastStress]) {
    assert.deepEqual(snapshot.results.filter(result => result.error), []);
  }

  // Ground-truth verification against the live random-town state.
  const openPulls = first.lastState.entities.filter(entity => entity.kind === "pull" && entity.state === "open").length;
  const matchingIssues = first.lastState.entities.filter(entity =>
    entity.kind === "issue" && /search|billing/i.test(entity.label)).length;
  assert.equal(first.lastOverview.results.find(r => r.panel === "pulls").rows[0].value, openPulls);
  assert.equal(first.lastOverview.results.find(r => r.panel === "people").rows[0].value, residents);
  assert.equal(first.lastStress.results.find(r => r.panel === "like-search").rows[0].value, matchingIssues);

  const groupedTotal = first.lastStress.results.find(r => r.panel === "by-kind").rows
    .reduce((sum, row) => sum + row.n, 0);
  assert.equal(groupedTotal, first.lastState.entities.length);

  const busyTotal = first.lastStress.results.find(r => r.panel === "people-busy").rows
    .reduce((sum, row) => sum + row.total, 0);
  assert.equal(busyTotal, residents);

  // Determinism: identical seed and steps produce identical dashboard snapshots.
  assert.deepEqual(stripTimings(first.lastOverview), stripTimings(second.lastOverview));
  assert.deepEqual(stripTimings(first.lastStress), stripTimings(second.lastStress));

  t.diagnostic(`random-town dashboard pipeline: ${JSON.stringify(first.metrics)}`);
});

test("reproducible query-engine operator breakdown on random-town tables", t => {
  const recipe = { seed: 42, size: 160, repos: 10, affinity: 50, experience: 50, workload: 2 };
  const worlds = startRandomTown(recipe);
  for (let tick = 0; tick < City.economy.dayLength * 30; tick++) {
    for (const world of worlds) world.step();
  }
  const state = captureWorldState(worlds, "operator-profile", 1);
  const model = {
    entities: state.entities,
    people: state.people,
    byId: new Map(state.entities.map(entity => [entity.id, entity])),
  };
  const projected = cityRows(model, state.npcs.map(npc => ({
    id: npc.id, busy: npc.carrying || npc.seated, error: npc.error,
  })));
  const tables = { entities: projected.entities, people: projected.people };
  for (const [name, kind] of Object.entries(KIND_TABLES)) {
    tables[name] = projected.entities.filter(entity => entity.kind === kind);
  }
  const observations = Array.from({ length: 512 }, (_, index) => ({
    id: `obs:${index}`,
    metric: index % 2 === 0 ? "community:open-pulls" : "community:merged-pulls",
    time: index * 5,
    revision: index + 1,
    value: (index * 7) % 100,
    error: null,
  }));
  const root = Object.fromEntries(Object.entries(tables).map(([name, list]) => [name, args => table(list, args)]));
  root.observations = args => table(observations, args);

  const queries = [
    { name: "filter+count", sql: "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'" },
    { name: "group-by-2", sql: "SELECT kind, state, COUNT(*) AS n FROM entities GROUP BY kind, state ORDER BY n DESC" },
    { name: "like-or", sql: "SELECT COUNT(*) AS value FROM issues WHERE title LIKE '%search%' OR title LIKE '%billing%'" },
    { name: "case-sum-group", sql: "SELECT avatar, SUM(CASE WHEN busy THEN 1 ELSE 0 END) AS busy_n, COUNT(*) AS total FROM people GROUP BY avatar ORDER BY total DESC" },
    { name: "computed-proj-sort", sql: "SELECT title, CASE WHEN health IS NULL THEN 50 ELSE health * 2 END AS score FROM pulls WHERE state = 'open' ORDER BY score DESC LIMIT 50" },
    { name: "time-bucket-obs", sql: "SELECT TIME_BUCKET(30, time) AS time, AVG(value) AS value FROM observations WHERE metric = 'community:open-pulls' AND time >= 0 AND time <= 2560 GROUP BY time ORDER BY time" },
    { name: "full-sort-entities", sql: "SELECT title, kind, state, tone FROM entities ORDER BY title ASC LIMIT 100" },
  ];

  const iterations = 25;
  const breakdown = [];
  for (const { name, sql } of queries) {
    const compileStart = performance.now();
    let compiled;
    for (let i = 0; i < iterations; i++) compiled = compile(sql);
    const compileMs = (performance.now() - compileStart) / iterations;

    const execStart = performance.now();
    let output = [];
    for (let i = 0; i < iterations; i++) output = rows(compiled, root);
    const execMs = (performance.now() - execStart) / iterations;

    assert.ok(output.length > 0, `${name} should produce rows on the random town`);
    breakdown.push({
      name,
      rows: output.length,
      compileMs: Number(compileMs.toFixed(3)),
      execMs: Number(execMs.toFixed(3)),
    });
  }

  // Verify cache-key churn: advancing simulationTime by 1s without new observations still misses range-bound queries.
  const analytics = createAnalytics();
  analytics.dispatch({
    op: "replaceExtension",
    extension: communityExtension.id,
    dashboards: communityDashboards,
    metrics: communityMetrics,
  });
  analytics.dispatch(state);
  analytics.dispatch({ op: "dashboardSnapshot", dashboard: "community:overview" });
  const before = analytics.dispatch({ op: "diagnostics" });
  analytics.dispatch({ ...state, revision: 2, time: state.time + 1, frame: state.frame + 30 });
  analytics.dispatch({ op: "dashboardSnapshot", dashboard: "community:overview" });
  const after = analytics.dispatch({ op: "diagnostics" });

  assert.equal(after.history.samples, before.history.samples, "1s step should not sample 5s metrics");
  assert.ok(after.misses > before.misses, "range-bound time-series queries recompile and miss cache on every time advance");

  t.diagnostic(`query-engine operator breakdown (${tables.entities.length} entities, ${tables.issues.length} issues, ${tables.pulls.length} pulls): ${JSON.stringify(breakdown)}`);
});
