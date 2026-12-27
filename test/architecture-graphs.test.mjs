import assert from "node:assert/strict";
import test from "node:test";
import { random } from "../src/engine/util.js";
import { generateArchitecture } from "../src/engine/software/generate.js";
import { architectureSettings, createArchitecture } from "../src/engine/software/graph.js";
import { changeImpact } from "../src/engine/software/impact.js";
import { architectureMetrics } from "../src/engine/software/metrics.js";

const arcs = names => names.map(([from, to]) => ({ from, to }));

test("visibility counts structural pairs once across a diamond, SCC, parallel declarations and retirement", () => {
  const graph = { version: 1, components: [
    { id: "a", region: "web", size: 20, cohesion: .25, capabilities: ["list", "get"] },
    { id: "b", region: "data", size: 10, cohesion: .5, capabilities: ["read"] },
    { id: "c", region: "web", size: 10, cohesion: .75 },
    { id: "d", region: "data", size: 40 },
    { id: "x", retired: 3, size: 500, capabilities: ["old"] },
  ], structural: [...arcs(["ab", "ac", "bd", "cd", "db", "dx", "xa"]), { from: "a", to: "b", kind: "call" }],
  behavioral: arcs(["da"]), evolution: arcs(["ba"]) };
  const m = architectureMetrics(graph);
  assert.partialDeepStrictEqual(m, {
    components: 4, edges: 5, depth: 2, stronglyConnectedComponents: 3, cycles: [["b", "d"]], cyclicCore: 2,
    reachablePairs: 11, propagationCost: 11 / 16, coupling: 2 / 5, cohesion: .625, interfaceSurface: 3,
  });
  assert.ok(Math.abs(m.modularity - .16) < 1e-12);
  assert.deepEqual(m.size, { min: 10, max: 40, mean: 20, histogram: { 10: 2, 20: 1, 40: 1 } });
  assert.deepEqual(m.fanIn.histogram, { 0: 1, 1: 1, 2: 2 });
  assert.deepEqual(m.fanOut.histogram, { 1: 3, 2: 1 });
  assert.equal(architectureMetrics({ components: [] }).propagationCost, 0);
  assert.equal(architectureMetrics({ components: [{ id: "a" }, { id: "b" }] }).propagationCost, .5);
});

test("a visibility cap never reports a partial ratio or changes SCC results; cached rows respect later caps", () => {
  const graph = { components: [..."abcd"].map(id => ({ id })), structural: arcs(["ab", "ac", "bd", "cd"]) };
  const capped = architectureMetrics(graph, { maxVisits: 2 });
  assert.deepEqual(capped.diagnostics, { truncated: true, visits: 2, maxVisits: 2 });
  assert.equal(capped.propagationCost, null);
  assert.equal(capped.reachablePairs, null);
  assert.equal(capped.depth, 2);
  const exact = architectureMetrics(graph);
  assert.equal(exact.propagationCost, 9 / 16);
  assert.deepEqual(architectureMetrics(graph, { maxVisits: 2 }), capped);
  assert.equal(architectureMetrics(graph, { maxVisits: exact.diagnostics.visits }).reachablePairs, 9);
  assert.throws(() => architectureMetrics(graph, { maxVisits: -1 }), /maxVisits/);
});

// Independent dense oracle, only for tiny fixtures.
function visibilityMatrix(graph) {
  const ids = graph.components.filter(c => !c.retired).map(c => c.id);
  const matrix = ids.map(a => ids.map(b => a === b || graph.structural.some(e => e.from === a && e.to === b)));
  for (const k of ids.keys()) for (const row of matrix) if (row[k])
    for (const j of ids.keys()) row[j] ||= matrix[k][j];
  const groups = [];
  for (const [i, id] of ids.entries()) {
    if (groups.some(g => g.includes(id))) continue;
    groups.push(ids.filter((_, j) => matrix[i][j] && matrix[j][i]));
  }
  const cycles = groups.filter(g => g.length > 1 || graph.structural.some(e => e.from === g[0] && e.to === g[0]));
  return { pairs: matrix.flat().filter(Boolean).length, groups: groups.length, cycles };
}

test("incremental revisions match fresh analyses and a dense oracle through insertions, removals and SCC splits", () => {
  const draw = random(35), components = [..."abcdefghij"].map(id => ({ id, size: 1, retired: null }));
  const graph = { revision: 0, components, structural: arcs(["aa", "bc", "cb", "de", "ef", "fd", "ag"]) };
  const pick = () => components[Math.floor(draw() * components.length)];
  for (let i = 0; i < 100; i++) {
    const m = architectureMetrics(graph), oracle = visibilityMatrix(graph);
    assert.strictEqual(architectureMetrics(graph), m);
    assert.deepEqual(m, architectureMetrics(structuredClone(graph)));
    assert.equal(m.reachablePairs, oracle.pairs);
    assert.equal(m.stronglyConnectedComponents, oracle.groups);
    assert.deepEqual(m.cycles, oracle.cycles);
    assert.equal(m.cyclicCore, Math.max(0, ...oracle.cycles.map(g => g.length)));
    graph.revision++;
    pick().size++;
    if (i % 17 === 0) pick().retired = graph.revision;
    else if (i % 3) graph.structural.push({ from: pick().id, to: pick().id });
    else graph.structural.splice(Math.floor(draw() * graph.structural.length), 1);
  }
});

const workload = graph => graph.components.map(({ id, capabilities, contract, size, complexity, coverage, stability,
  cohesion, documentation, frequency, owners }) => ({
  id, capabilities, contract, size, complexity, coverage, stability, cohesion, documentation, frequency, owners,
}));

test("archetypes preserve matched contracts and quality draws while changing real boundaries and dependencies", () => {
  const options = { count: 100, seed: 17 }, base = generateArchitecture(options);
  assert.deepEqual(base, generateArchitecture(options));
  assert.notDeepEqual(base, generateArchitecture({ ...options, seed: 18 }));
  for (const archetype of ["modular", "layered", "legacy", "core-periphery", "plugin", "microservices",
    "event-driven", "shared-library", "generated", "mixed"]) {
    const graph = generateArchitecture({ ...options, archetype });
    const g = createArchitecture(architectureSettings(JSON.parse(JSON.stringify(graph))));
    const m = architectureMetrics(g), byId = new Map(g.components.map(c => [c.id, c]));
    assert.deepEqual(architectureMetrics(graph), m);
    assert.deepEqual(workload(graph), workload(base));
    assert.equal(m.edges, graph.structural.length);
    for (const e of graph.structural) {
      assert.notEqual(e.from, e.to);
      assert.deepEqual(e.requires, byId.get(e.to).capabilities);
      if (archetype === "layered") assert.equal(byId.get(e.to).layer, byId.get(e.from).layer - 1);
      if (archetype === "core-periphery") assert.equal(byId.get(e.to).kind, "api");
      if (archetype === "plugin") assert.equal(e.to, "c-0");
      if (archetype === "microservices") assert.equal(e.kind, "call");
      if (archetype === "event-driven") assert.equal(byId.get(e.to).kind, "schema");
    }
    if (archetype === "modular") assert.ok(m.modularity > .5 && g.components.every(c => c.unit === "app"));
    if (archetype === "legacy") assert.ok(m.edges > base.structural.length && m.cycles.length);
    if (archetype === "microservices") assert.equal(new Set(g.components.map(c => c.unit)).size, options.count);
    if (archetype === "shared-library") assert.ok(g.structural.some(e => e.propagate && byId.get(e.to).kind === "library"));
    if (archetype === "event-driven") assert.ok(g.behavioral.length && g.behavioral.every(e =>
      e.kind === "event" && byId.get(e.from).kind === "service" && byId.get(e.to).kind === "service"));
  }
});

test("plugin host exposure is not observed change effort or a requirement to edit", () => {
  const g = createArchitecture(generateArchitecture({ archetype: "plugin", count: 9 }));
  const structural = architectureMetrics(g);
  assert.equal(structural.propagationCost, 17 / 81);
  assert.ok(g.behavioral.every(e => e.from === "c-0"));
  const local = changeImpact(g, [{ type: "implementation", component: "c-0" }]);
  assert.equal(local.potential.length, 8);
  assert.equal(local.required.length, 0);
  assert.equal(changeImpact(g, [{ type: "interface", component: "c-0", output: "new" }]).required.length, 8);
  assert.strictEqual(architectureMetrics(g), structural);
});

test("generated code can inline or share the same work; a staged migration keeps earlier services", () => {
  const generate = (duplication, abstraction) => generateArchitecture({ archetype: "generated", count: 36,
    distributions: { fanOut: 1, duplication, abstraction } });
  const shared = generate(0, 1), copied = generate(1, 1), flat = generate(0, 0);
  assert.deepEqual(workload(copied), workload(shared));
  assert.equal(copied.structural.length, 0);
  assert.equal(copied.components.flatMap(c => c.responsibilities).length, 71);
  assert.equal(shared.structural.length, 35);
  assert.ok(shared.structural.every(e => e.kind === "interface" && e.propagate));
  assert.ok(flat.structural.every(e => e.kind === "import"));
  const services = migration => new Set(generateArchitecture({ archetype: "mixed", distributions: { migration } })
    .components.filter(c => c.kind === "service").map(c => c.id));
  const early = services(.25), late = services(.75);
  assert.equal(services(0).size, 0);
  assert.equal(services(1).size, 100);
  assert.ok(early.size > 0 && early.size < late.size && [...early].every(id => late.has(id)));
});

test("empirical draws respect supplied weights and degree caps, and isolate unrelated interventions", () => {
  const distributions = { count: [4096, 4356], size: [10, 10, 10, 20], fanIn: [1, 2], fanOut: [1, 2], coupling: 0,
    cycles: 1, overlap: 1, concentration: 1, cohesion: .9, stability: .95, frequency: 3.5, coverage: .25, debt: [0, 30] };
  const graph = generateArchitecture({ distributions }), m = architectureMetrics(graph);
  assert.ok(distributions.count.includes(m.components));
  assert.ok(Math.abs(m.size.histogram[10] / m.components - .75) < .03);
  assert.ok(Math.abs(graph.debt.length / m.components - .5) < .03);
  assert.ok(m.fanIn.max <= 2 && m.fanOut.max <= 2 && !m.coupling && m.cycles.length);
  assert.ok(graph.components.some(c => c.responsibilities.length === 16));
  assert.ok(graph.components.every(c => c.owners.length === 2 && c.coverage === .25 && c.cohesion === .9 &&
    c.stability === .95 && c.frequency === 3.5));
  const intervention = generateArchitecture({ distributions: { ...distributions, coverage: 1 } });
  for (const c of graph.components) c.coverage = 1;
  assert.deepEqual(graph, intervention);
});

test("bad profiles and hidden invalid values in empirical distributions fail before sampling", () => {
  for (const options of [{ seed: -1 }, { archetype: "unknown" }, { count: 100001 }, { distributions: { fanIn: [] } },
    { distributions: { count: [5, 0] } }, { distributions: { coverage: [0, 1.1] } }, { distributions: { debt: .1 } },
    { distributions: { fanOut: 33 } }, { distributions: { overlap: NaN } }, { distributions: { multiplier: 1 } }])
    assert.throws(() => generateArchitecture(options), /RepoTown/);
});

test("a 10,000-node chain and its cyclic revision use neither recursion nor quadratic visibility storage", () => {
  const n = 10000, components = Array.from({ length: n }, (_, i) => ({ id: `n${i}` }));
  const graph = { revision: 0, components, structural: components.slice(1).map((c, i) => ({ from: c.id, to: components[i].id })) };
  const chain = architectureMetrics(graph, { maxVisits: n - 1 });
  assert.equal(chain.depth, n - 1);
  assert.equal(chain.reachablePairs, n * (n + 1) / 2);
  graph.revision++;
  graph.structural.push({ from: components[0].id, to: components.at(-1).id });
  const ring = architectureMetrics(graph, { maxVisits: 0 });
  assert.equal(ring.propagationCost, 1);
  assert.equal(ring.cyclicCore, n);
});
