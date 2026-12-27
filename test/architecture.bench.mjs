import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { generateArchitecture } from "../src/engine/software/generate.js";
import { architectureMetrics } from "../src/engine/software/metrics.js";

const counts = [100, 1000, 10000, 100000], archetypes = ["modular", "plugin"];
const seed = 7, maxVisits = 1_000_000;
const ms = (from, to) => Number((to - from).toFixed(2));

if (process.argv.length === 2) {
  // Fresh processes keep the peak memory and cache independent per graph.
  for (const count of counts) for (const archetype of archetypes)
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), archetype, String(count)], { stdio: "inherit" });
} else {
  const archetype = process.argv[2], count = Number(process.argv[3]);
  assert.ok(counts.includes(count) && archetypes.includes(archetype));
  const start = performance.now();
  const graph = { ...generateArchitecture({ count, archetype, seed }), revision: 0 };
  const built = performance.now();
  const first = architectureMetrics(graph, { maxVisits });
  const measured = performance.now();
  for (let i = 0; i < 1000; i++) assert.strictEqual(architectureMetrics(graph, { maxVisits }), first);
  const cached = performance.now();
  graph.structural.shift();
  graph.revision++;
  const revised = architectureMetrics(graph, { maxVisits });
  const end = performance.now();
  assert.equal(first.components, count);
  assert.equal(revised.edges, first.edges - 1);
  for (const m of [first, revised]) {
    assert.ok(m.diagnostics.visits <= maxVisits);
    assert.equal(m.propagationCost === null, m.diagnostics.truncated);
    if (archetype === "plugin") assert.equal(m.reachablePairs, count + m.edges);
  }
  console.log(JSON.stringify({ count, archetype, seed, edges: first.edges, depth: first.depth,
    propagationCost: first.propagationCost, ...first.diagnostics, generateMs: ms(start, built),
    analyzeMs: ms(built, measured), cached1000Ms: ms(measured, cached), editMs: ms(cached, end),
    peakKiB: process.resourceUsage().maxRSS }));
}
