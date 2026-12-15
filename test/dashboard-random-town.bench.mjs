// Opt in after building: node test/dashboard-random-town.bench.mjs --repos 32 --days 5 --frames 100
// Or with V8 CPU profiling: node --cpu-prof --cpu-prof-dir=/tmp test/dashboard-random-town.bench.mjs --repos 32
// Keep stdout to one JSON report.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import City from "../public/engine/city.js";
import { enableStarters, randomWorld } from "../public/random-world.js";
import { compile, rows, table } from "../src/engine/query.js";
import { KIND_TABLES, cityRows } from "../src/engine/minimap.js";
import { createAnalytics } from "../src/engine/ui/analytics.js";

const { values } = parseArgs({
  options: {
    seed: { type: "string", default: "42" },
    repos: { type: "string", default: "32" },
    days: { type: "string", default: "3" },
    frames: { type: "string", default: "100" },
  },
});

function integer(key, min, max) {
  const raw = values[key], n = Number(raw);
  assert.ok(/^\d+$/.test(raw) && Number.isSafeInteger(n) && n >= min && n <= max,
    `--${key} must be an integer from ${min} to ${max}`);
  return n;
}

const round3 = value => Number(value.toFixed(3));
function summary(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  const at = p => round3(sorted[Math.ceil(p * sorted.length) - 1]);
  return { p50: at(0.5), p95: at(0.95), max: at(1), total: round3(samples.reduce((a, b) => a + b, 0)) };
}

const seed = integer("seed", 0, 0xffffffff);
const repos = integer("repos", 1, 128);
const days = integer("days", 1, 30);
const frameCount = integer("frames", 1, 1000);
const recipe = { seed, size: repos * 16, repos, affinity: 50, experience: 50, workload: 2 };

const example = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
const ext = example.extensions[0];
const dashboards = ext.contributes.filter(c => c.point === "dashboards").map(c => ({ id: c.id, definition: c.view }));
const metrics = ext.contributes.filter(c => c.point === "metrics").map(c => ({
  id: c.id, sql: c.view.query, interval: c.view.interval, capacity: c.view.capacity,
}));

const stressDashboard = {
  apiVersion: "repotown.dev/v1alpha2",
  title: "Random town query bench",
  duration: "1h",
  variables: [{ name: "state", value: "open" }],
  panels: [
    { id: "by-kind", title: "Entities by kind and state", type: "table",
      options: { columns: [{ name: "kind", label: "Kind" }, { name: "state", label: "State" }, { name: "n", label: "Count" }] },
      targets: [{ refId: "by-kind", rawSql: "SELECT kind, state, COUNT(*) AS n FROM entities GROUP BY kind, state ORDER BY n DESC" }] },
    { id: "like-search", title: "Matching issues", type: "stat",
      targets: [{ refId: "like-search", rawSql: "SELECT COUNT(*) AS value FROM issues WHERE title LIKE '%search%' OR title LIKE '%billing%'" }] },
    { id: "bucketed", title: "Bucketed observations", type: "timeseries",
      targets: [{ refId: "bucketed", rawSql: "SELECT TIME_BUCKET(30, time) AS time, AVG(value) AS value FROM observations WHERE metric = 'community:open-pulls' AND time >= :range_start AND time <= :range_end GROUP BY time ORDER BY time" }] },
    { id: "people-busy", title: "Busy developers", type: "table",
      options: { columns: [{ name: "avatar", label: "Avatar" }, { name: "busy_n", label: "Busy" }, { name: "total", label: "Total" }] },
      targets: [{ refId: "people-busy", rawSql: "SELECT avatar, SUM(CASE WHEN busy THEN 1 ELSE 0 END) AS busy_n, COUNT(*) AS total FROM people GROUP BY avatar ORDER BY total DESC" }] },
    { id: "pulls-scored", title: "Scored pull requests", type: "table",
      options: { columns: [{ name: "title", label: "Pull request" }, { name: "score", label: "Score" }] },
      targets: [{ refId: "pulls-scored", rawSql: "SELECT title, CASE WHEN health IS NULL THEN 50 ELSE health * 2 END AS score FROM pulls WHERE state = :state ORDER BY score DESC LIMIT 50" }] },
  ],
};

const worlds = [];
while (worlds.length < repos) {
  const town = randomWorld(recipe, worlds.length + 1);
  for (const repo of [town, ...town.neighbors]) {
    const world = City.createWorld(repo.data, { ...repo.game, step: 1 / 30 }, { playbooks: true });
    enableStarters(world, "profile" in town.config ? town.config.profile : null);
    worlds.push(world);
  }
}

const ticksPerSecond = 30;
for (let tick = 0; tick < days * City.economy.dayLength * ticksPerSecond; tick++) {
  for (const world of worlds) world.step();
}

const frames = [];
for (let i = 0; i < frameCount; i++) {
  for (let tick = 0; tick < ticksPerSecond; tick++) {
    for (const world of worlds) world.step();
  }
  const multi = worlds.length > 1;
  frames.push({
    time: worlds[0].time,
    frame: worlds[0].frame,
    worldVersion: worlds.reduce((sum, world) => sum + world.version, 0),
    entities: multi ? worlds.flatMap((w, idx) => w.model.entities.map(e => ({ ...e, id: `r${idx}:${e.id}` }))) : worlds[0].model.entities,
    people: multi ? worlds.flatMap((w, idx) => w.model.people.map(p => ({ ...p, id: `r${idx}:${p.id}` }))) : worlds[0].model.people,
    npcs: multi
      ? worlds.flatMap((w, idx) => w.npcs.map(n => ({ id: `r${idx}:${n.id}`, carrying: !!n.carrying, seated: !!n.seated, error: !!n.error })))
      : worlds[0].npcs.map(n => ({ id: n.id, carrying: !!n.carrying, seated: !!n.seated, error: !!n.error })),
  });
}

const analytics = createAnalytics();
analytics.dispatch({
  op: "replaceExtension",
  extension: ext.id,
  dashboards: [...dashboards, { id: "stress", definition: stressDashboard }],
  metrics,
});

const feedSamples = [], overviewSamples = [], stressSamples = [];
let revision = 0;
for (const frame of frames) {
  let start = performance.now();
  analytics.dispatch({ op: "worldState", simulation: "bench", revision: ++revision, ...frame, sample: true });
  feedSamples.push(performance.now() - start);

  start = performance.now();
  const overview = analytics.dispatch({ op: "dashboardSnapshot", dashboard: "community:overview" });
  overviewSamples.push(performance.now() - start);
  assert.deepEqual(overview.results.filter(r => r.error), []);

  start = performance.now();
  const stress = analytics.dispatch({ op: "dashboardSnapshot", dashboard: "community:stress" });
  stressSamples.push(performance.now() - start);
  assert.deepEqual(stress.results.filter(r => r.error), []);
}

const last = frames.at(-1);
const noopStart = performance.now();
analytics.dispatch({ op: "worldState", simulation: "bench", revision: ++revision, ...last, time: last.time + 1, frame: last.frame + 30, sample: true });
const noopFeedMs = round3(performance.now() - noopStart);

const diag = analytics.dispatch({ op: "diagnostics" });

// Pure query-engine operator breakdown on the final frame.
const model = { entities: last.entities, people: last.people, byId: new Map(last.entities.map(e => [e.id, e])) };
const projected = cityRows(model, last.npcs.map(n => ({ id: n.id, busy: n.carrying || n.seated, error: n.error })));
const tables = { entities: projected.entities, people: projected.people };
for (const [name, kind] of Object.entries(KIND_TABLES)) tables[name] = projected.entities.filter(e => e.kind === kind);
const root = Object.fromEntries(Object.entries(tables).map(([name, list]) => [name, args => table(list, args)]));
const operatorQueries = [
  ["filter+count", "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'"],
  ["group-by-2", "SELECT kind, state, COUNT(*) AS n FROM entities GROUP BY kind, state ORDER BY n DESC"],
  ["like-or", "SELECT COUNT(*) AS value FROM issues WHERE title LIKE '%search%' OR title LIKE '%billing%'"],
  ["case-sum-group", "SELECT avatar, SUM(CASE WHEN busy THEN 1 ELSE 0 END) AS busy_n, COUNT(*) AS total FROM people GROUP BY avatar ORDER BY total DESC"],
  ["computed-proj-sort", "SELECT title, CASE WHEN health IS NULL THEN 50 ELSE health * 2 END AS score FROM pulls WHERE state = 'open' ORDER BY score DESC LIMIT 50"],
  ["full-sort-entities", "SELECT title, kind, state, tone FROM entities ORDER BY title ASC LIMIT 100"],
];
const operators = {};
for (const [name, sql] of operatorQueries) {
  const compiled = compile(sql);
  const runs = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    rows(compiled, root);
    runs.push(performance.now() - start);
  }
  operators[name] = summary(runs);
}

console.log(JSON.stringify({
  scenario: "dashboard-random-town",
  commit: City.commit,
  node: process.version,
  recipe,
  warmupDays: days,
  frames: frameCount,
  dataset: {
    people: last.people.length,
    entities: last.entities.length,
    issues: tables.issues.length,
    pulls: tables.pulls.length,
  },
  pipeline: {
    worldState: summary(feedSamples),
    noopWorldStateMs: noopFeedMs,
    overviewSnapshot: summary(overviewSamples),
    stressSnapshot: summary(stressSamples),
    totalQueryMs: round3(diag.totalQueryMs),
    hits: diag.hits,
    misses: diag.misses,
    invalidations: diag.invalidations,
    historySamples: diag.history.samples,
  },
  operators,
}, null, 2));
