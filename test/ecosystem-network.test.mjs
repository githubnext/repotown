import assert from "node:assert/strict";
import test from "node:test";
import { generateEcosystem, importEcosystem, topologyMetrics } from "../src/engine/ecosystem/network.js";
import { resolveDependencies } from "../src/engine/ecosystem/resolver.js";

const measure = ({ repositories, packages }) => topologyMetrics(repositories, packages);

test("monorepo profiles retain internal releases and age without changing external draws", () => {
  const input = { size: 5, seed: 7, topology: "chain" };
  const mono = generateEcosystem({ ...input, packagesPerRepo: 3,
    distributions: { size: 42, packageAge: 720, releaseCadence: 1440, contributors: 5 } });
  const poly = generateEcosystem(input);
  assert.equal(mono.packages.length, 15);
  assert.partialDeepStrictEqual(mono.packages.find(p => p.name === "pkg-2").versions[0], { at: -720 });
  const r = mono.repositories[2];
  assert.deepEqual(r.dependencies.slice(0, 1), poly.repositories[2].dependencies);
  assert.partialDeepStrictEqual(r, { size: 42, releaseCadence: 1440, contributors: 5 });
  const local = mono.packages.filter(p => p.repo === r.name).map(p => p.name);
  assert.equal(r.dependencies.filter(d => local.includes(d.name)).length, 2);
  assert.throws(() => generateEcosystem({ size: 10000, packagesPerRepo: 4 }), /packagesPerRepo/);
});

test("a matched policy change preserves the seeded graph, population and independent release contracts", () => {
  const options = { size: 100, seed: 17, fidelity: { full: 2, reduced: 8 }, maintainerPool: 1 };
  const graph = generateEcosystem(options);
  assert.deepEqual(graph, generateEcosystem(options));
  assert.notDeepEqual(graph.packages, generateEcosystem({ ...options, seed: 18 }).packages);
  const alternate = generateEcosystem({ ...options, distributions: { coverage: .3, mode: "manual", capacity: [0, 60] } });
  assert.deepEqual(alternate.packages, graph.packages);
  for (const [i, { policy, ...rest }] of alternate.repositories.entries()) {
    assert.equal(policy.mode, "manual");
    assert.equal(policy.coverage, .3);
    assert.ok([0, 60].includes(policy.capacity));
    assert.deepEqual({ ...rest, policy: graph.repositories[i].policy }, graph.repositories[i]);
    assert.deepEqual(rest.maintainers, ["m-0"]);
    assert.equal(rest.fidelity, i < 2 ? "full" : i < 10 ? "reduced" : "aggregate");
  }
  const diamond = generateEcosystem({ topology: "diamond", size: 4, distributions: { kind: "runtime", range: "1.0.0" } });
  const registry = new Map(diamond.packages.map(p => [p.name, p]));
  diamond.repositories[1].dependencies[0].requires.push("later");
  const { edges, conflicts } = resolveDependencies(registry, diamond.repositories[3].dependencies);
  assert.deepEqual(conflicts, []);
  assert.equal(edges.filter(e => e.depth === 2 && e.name === "pkg-0").length, 2);
  assert.ok(edges.every(e => e.version === "1.0.0" && e.requires.join() === "api"));
});

test("sparse generators preserve structural constraints, including dense tiny clusters", () => {
  for (const topology of ["preferential", "random", "modular", "small-world", "core-periphery", "layered"]) {
    const options = { topology, size: 10, clusterSize: 3, rewire: 0, distributions: { degree: 12 } };
    const graph = generateEcosystem(options);
    for (const [i, repo] of graph.repositories.entries()) {
      const targets = repo.dependencies.map(e => graph.packages.findIndex(p => p.name === e.name));
      assert.equal(new Set(targets).size, targets.length);
      assert.ok(targets.every(j => j >= 0 && j !== i && (topology === "small-world" || j < i)));
      if (topology === "core-periphery") assert.ok(targets.every(j => j < 3));
      if (topology === "layered") assert.ok(targets.every(j => Math.floor(j / 3) === Math.floor(i / 3) - 1));
    }
  }
  assert.equal(measure(generateEcosystem({ topology: "tree", size: 15 })).depth, 3);
  assert.equal(measure(generateEcosystem({ topology: "isolated" })).edges, 0);
  for (const options of [{ size: 10001 }, { topology: "unknown" }, { distributions: { coverage: 2 } },
    { distributions: { kind: [] } }, { distributions: { range: "latest" } }, { fidelity: "unknown" }])
    assert.throws(() => generateEcosystem(options), /RepoTown/);
});

test("snapshot import copies only validated graph data and rejects broken identities and releases", () => {
  const clean = generateEcosystem({ size: 10 });
  const input = JSON.parse(JSON.stringify(clean));
  input.repositories[1].url = "https://example.invalid";
  input.repositories[1].policy.script = "ignore";
  input.repositories[1].dependencies[0].token = "ignore";
  input.packages[0].versions[0].scripts = ["ignore"];
  assert.deepEqual(importEcosystem(JSON.stringify(input)), clean);
  const imported = importEcosystem(input);
  input.packages[0].versions[0].capabilities.push("later");
  assert.deepEqual(imported, clean);
  for (const mutate of [
    g => g.repositories.push(g.repositories[0]),
    g => g.repositories[1].dependencies[0].name = "missing",
    g => g.repositories[0].name = "../outside",
    g => g.packages[0].repo = "outside/repo",
    g => g.packages[0].versions[0].at = 1,
    g => g.packages[0].versions[0].version = "not-a-version",
    g => g.repositories[0].policy.capacity = -1,
  ]) {
    const changed = structuredClone(clean);
    mutate(changed);
    assert.throws(() => importEcosystem(changed), /RepoTown/);
  }
});

test("metrics count distinct repository arcs, external declarations, cycles and reachable pairs", () => {
  const graph = generateEcosystem({ topology: "diamond", size: 4 });
  const edge = graph.repositories[1].dependencies[0];
  graph.repositories[1].dependencies.push(edge, { ...edge, name: "external" });
  graph.packages.push({ name: "external", repo: undefined, versions: graph.packages[0].versions });
  const diamond = measure(graph);
  assert.equal(diamond.edges, 4);
  assert.equal(diamond.external, 1);
  assert.equal(diamond.meanReach, 5 / 4);
  assert.equal(diamond.meanPathLength, 6 / 5);
  assert.deepEqual(diamond.inDegree, { 0: 1, 1: 2, 2: 1 });
  const cycle = generateEcosystem({ topology: "cycle", size: 3 });
  assert.equal(measure(cycle).clustering, 1);
  cycle.repositories.push({ ...cycle.repositories[2], name: "org/tail" });
  const metrics = measure(cycle);
  assert.equal(metrics.cyclicComponents, 1);
  assert.equal(metrics.largestComponent, 3);
  assert.equal(metrics.depth, 1);
});

test("10,000-node extremes use bounded path sampling without recursion or hub pair enumeration", () => {
  const chain = measure(generateEcosystem({ size: 10000, topology: "chain" }));
  assert.equal(chain.depth, 9999);
  assert.ok(chain.pathSamples < 100);
  const star = measure(generateEcosystem({ size: 10000, topology: "star" }));
  assert.equal(star.maxInDegree, 9999);
  assert.equal(star.topOnePercentShare, 1);
  assert.equal(star.clustering, 0);
});
