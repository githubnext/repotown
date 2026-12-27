import { fail, isObject, oneOf, random } from "../util.js";
import { packageName, validateRange, validateVersion } from "./resolver.js";

const modes = ["automated", "manual", "conservative", "security", "pinned"];
const kinds = ["runtime", "development", "optional", "build"];
const fidelities = ["full", "reduced", "aggregate"];
const topologies = ["preferential", "random", "modular", "small-world", "core-periphery", "layered",
  "star", "chain", "diamond", "tree", "cycle", "isolated"];
const limit = 10000;
const policyMinutes = ["schedule", "cooldown", "reviewMinutes", "ciMinutes", "budget", "debt", "deployMinutes", "repairMinutes"];

function number(value, key, max, integer = false, min = 0) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
    fail(`Invalid ecosystem ${key}`);
  return value;
}

function list(value, key, max, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`Invalid ecosystem ${key}`);
  return value;
}

function unique(rows, key) {
  if (new Set(rows.map(row => row[key])).size !== rows.length) fail(`Duplicate ecosystem ${key}`);
  return rows;
}

function identifier(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(value)) fail("Invalid ecosystem identifier");
  return value;
}

function repoName(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(value))
    fail("Invalid ecosystem repository name");
  return value;
}

// Each attribute has its own stream: changing a policy must not redraw the graph or other traits.
function sampler(distributions, seed, key, fallback, validate) {
  const spec = distributions[key] ?? fallback;
  const values = Array.from(list(Array.isArray(spec) ? spec : [spec], key, 1024, 1), value => validate(value));
  const draw = random(`${seed}:${key}`);
  return () => values[Math.floor(draw() * values.length)];
}

function targets(topology, i, size, count, urn, draw, clusterSize, rewire) {
  if (topology === "cycle") return size > 1 ? [(i + 1) % size] : [];
  if (topology === "isolated" || !i && topology !== "small-world") return [];
  if (topology === "star") return [0];
  if (topology === "chain") return [i - 1];
  if (topology === "tree") return [Math.floor((i - 1) / 2)];
  if (topology === "diamond") return i % 3 ? [i - i % 3] : [i - 2, i - 1];
  const start = i - i % clusterSize;
  const layered = topology === "layered";
  if (layered && !start) return [];
  const ring = topology === "small-world";
  const choices = ring ? size - 1 : layered || topology === "core-periphery" ? Math.min(clusterSize, i) : i;
  const selected = new Set();
  while (selected.size < Math.min(count, choices)) {
    let target;
    if (ring && draw() >= rewire) target = (i + 1 + selected.size) % size;
    else if (topology === "preferential") target = urn[Math.floor(draw() * urn.length)];
    else if (topology === "modular" && start < i && draw() >= rewire) target = start + Math.floor(draw() * (i - start));
    else target = Math.floor(draw() * choices);
    // Bound work even when a hub or tiny community dominates the distribution.
    if (target === i || selected.has(target)) {
      target = Math.floor(draw() * choices);
      while (selected.has(target) || target === i) target = (target + 1) % (ring ? size : choices);
    }
    selected.add(target);
  }
  return layered ? [...selected].map(j => start - clusterSize + j) : [...selected];
}

function fidelitySelector(fidelity) {
  if (typeof fidelity === "string") {
    oneOf(fidelity, fidelities, "fidelity");
    return () => fidelity;
  }
  if (!isObject(fidelity)) fail("Invalid ecosystem fidelity");
  const full = number(fidelity.full ?? 10, "full", limit, true);
  const reduced = number(fidelity.reduced ?? 90, "reduced", limit, true);
  return i => i < full ? "full" : i < full + reduced ? "reduced" : "aggregate";
}

export function generateEcosystem({
  size = 100, seed = 1, topology = "preferential", distributions = {}, fidelity = {},
  clusterSize = Math.ceil(Math.sqrt(size)), rewire = .15, maintainerPool = size, packagesPerRepo = 1,
} = {}) {
  number(size, "size", limit, true, 1);
  number(seed, "seed", 0xffffffff, true);
  number(clusterSize, "clusterSize", limit, true, 1);
  number(rewire, "rewire", 1);
  number(maintainerPool, "maintainerPool", limit * 32, true, 1);
  number(packagesPerRepo, "packagesPerRepo", Math.min(16, Math.floor(30000 / size)), true, 1);
  oneOf(topology, topologies, "topology");
  if (!isObject(distributions)) fail("Invalid ecosystem distributions");
  const fidelityOf = fidelitySelector(fidelity);
  const sample = (key, fallback, validate) => sampler(distributions, seed, key, fallback, validate);
  const attributes = ["size", "packageAge", "releaseCadence", "contributors"];
  const traits = ["degree", "kind", "range", "criticality", "mode", "capacity", "coverage", "users", "maintainers", ...policyMinutes, ...attributes];
  for (const key of Object.keys(distributions)) oneOf(key, traits, "distribution");
  const timings = policyMinutes.filter(key => Object.hasOwn(distributions, key))
    .map(key => ({ key, minutes: sample(key, 0, x => number(x, key, 1e7, true)) }));
  const profile = attributes.filter(key => Object.hasOwn(distributions, key))
    .map(key => ({ key, draw: sample(key, 0, x => number(x, key, 1e9, true)) }));
  const degree = sample("degree", [1, 2, 2, 3], x => number(x, "degree", 32, true));
  const kind = sample("kind", ["runtime", "runtime", "build", ...kinds], x => oneOf(x, kinds, "kind"));
  const range = sample("range", ["^1.0.0", "^1.0.0", "~1.0.0", "1.0.0"], validateRange);
  const criticality = sample("criticality", [.25, .5, .75, 1], x => number(x, "criticality", 1));
  const mode = sample("mode", modes, x => oneOf(x, modes, "mode"));
  const capacity = sample("capacity", [30, 60, 120, 240], x => number(x, "capacity", 1e7, true));
  const coverage = sample("coverage", [.25, .5, .75, 1], x => number(x, "coverage", 1));
  const users = sample("users", [10, 50, 100, 1000, 10000], x => number(x, "users", 1e10, true));
  const maintainers = sample("maintainers", [1, 1, 2, 3], x => number(x, "maintainers", 32, true));
  const draw = random(`${seed}:graph`), owners = random(`${seed}:owners`);
  const repositories = [], packages = [], urn = [];
  for (let i = 0; i < size; i++) {
    const name = `org/repo-${i}`, first = Math.floor(owners() * maintainerPool);
    const parents = targets(topology, i, size, degree(), urn, draw, clusterSize, rewire);
    if (topology === "preferential") urn.push(i, ...parents);
    const dependencies = parents.map(id => ({
      name: `pkg-${id}`, range: range(), kind: kind(), requires: ["api"], criticality: criticality(),
    }));
    const policy = { mode: mode(), capacity: capacity(), coverage: coverage() };
    for (const { key, minutes } of timings) policy[key] = minutes();
    const traits = Object.fromEntries(profile.map(({ key, draw }) => [key, draw()]));
    repositories.push({
      ...traits,
      name, dependencies, policy, users: users(),
      maintainers: Array.from({ length: Math.min(maintainers(), maintainerPool) }, (_, j) => `m-${(first + j) % maintainerPool}`),
      fidelity: fidelityOf(i),
    });
    for (let j = 1; j < packagesPerRepo; j++) {
      const internal = `pkg-${i}-internal-${j}`;
      packages.push({ name: internal, repo: name, versions: [{ version: "1.0.0", capabilities: ["api"], dependencies: [] }] });
      dependencies.push({ name: internal, kind: "runtime", range: "^1.0.0", requires: ["api"], criticality: 1 });
    }
    const runtime = dependencies.filter(edge => edge.kind === "runtime").map(edge => ({ ...edge, requires: [...edge.requires] }));
    packages.push({ name: `pkg-${i}`, repo: name, versions: [{ version: "1.0.0", capabilities: ["api"], dependencies: runtime,
      ...(traits.packageAge && { at: -traits.packageAge }) }] });
  }
  return { repositories, packages };
}

// Allowlist the local snapshot schema. In particular never carry through repository
// URLs, scripts, arbitrary policy objects or fields from a registry response.
export function importEcosystem(input) {
  const data = typeof input === "string" ? JSON.parse(input) : input;
  if (!isObject(data)) fail("Invalid ecosystem snapshot");
  let remaining = 1e6;
  const references = new Set();
  function declarations(rows = []) {
    remaining -= list(rows, "dependencies", 128).length;
    if (remaining < 0) fail("Ecosystem snapshot too large");
    return Array.from(rows, edge => {
      if (!isObject(edge)) fail("Invalid dependency declaration");
      const name = packageName(edge.name);
      references.add(name);
      return {
        name, range: validateRange(edge.range), kind: oneOf(edge.kind ?? "runtime", kinds, "kind"),
        requires: Array.from(list(edge.requires ?? ["api"], "requires", 64), identifier),
        ...(edge.channel === undefined ? {} : { channel: identifier(edge.channel) }),
        ...(edge.criticality === undefined ? {} : { criticality: number(edge.criticality, "criticality", 1) }),
      };
    });
  }
  const repositories = unique(Array.from(list(data.repositories, "repositories", limit, 1), row => {
    if (!isObject(row)) fail("Invalid ecosystem repository");
    const policy = row.policy ?? {};
    if (!isObject(policy)) fail("Invalid ecosystem policy");
    const timings = {};
    for (const key of policyMinutes) if (Object.hasOwn(policy, key)) timings[key] = number(policy[key], key, 1e7, true);
    return {
      name: repoName(row.name), dependencies: declarations(row.dependencies),
      policy: {
        ...timings,
        mode: oneOf(policy.mode ?? "manual", modes, "mode"),
        coverage: number(policy.coverage ?? .5, "coverage", 1),
        capacity: number(policy.capacity ?? 60, "capacity", 1e7, true),
      },
      users: number(row.users ?? 0, "users", 1e10, true),
      maintainers: Array.from(list(row.maintainers ?? [], "maintainers", 64), identifier),
      fidelity: oneOf(row.fidelity ?? "full", fidelities, "fidelity"),
    };
  }), "name");
  const projects = new Set(repositories.map(row => row.name));
  const packages = unique(Array.from(list(data.packages, "packages", 30000), row => {
    if (!isObject(row)) fail("Invalid ecosystem package");
    if (row.repo !== undefined && !projects.has(row.repo)) fail("Unknown ecosystem repository");
    remaining -= list(row.versions, "versions", 256, 1).length;
    if (remaining < 0) fail("Ecosystem snapshot too large");
    const versions = unique(Array.from(row.versions, release => {
      if (!isObject(release)) fail("Invalid ecosystem release");
      if (release.withdrawn !== undefined && typeof release.withdrawn !== "boolean") fail("Invalid withdrawn flag");
      return {
        version: validateVersion(release.version),
        capabilities: Array.from(list(release.capabilities ?? ["api"], "capabilities", 64), identifier),
        dependencies: declarations(release.dependencies),
        ...(release.at === undefined ? {} : { at: number(release.at, "release time", 0, true, -1e9) }),
        ...(release.channel === undefined ? {} : { channel: identifier(release.channel) }),
        ...(release.withdrawn === undefined ? {} : { withdrawn: release.withdrawn }),
      };
    }), "version");
    return { name: packageName(row.name), ...(row.repo === undefined ? {} : { repo: row.repo }), versions };
  }), "name");
  const registry = new Set(packages.map(row => row.name));
  for (const name of references) if (!registry.has(name)) fail(`Unknown ecosystem package ${name}`);
  return { repositories, packages };
}

// Iterative Kosaraju traversal: a long chain must not consume the JS call stack.
// The second pass visits components in topological order, so each predecessor's
// depth is final by the time it contributes to the next component.
function components(outgoing, incoming) {
  const seen = new Set(), finished = [];
  for (const start of outgoing.keys()) {
    if (seen.has(start)) continue;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (i < 0) finished.push(~i);
      else if (!seen.has(i)) {
        seen.add(i);
        stack.push(~i);
        for (const next of outgoing[i]) if (!seen.has(next)) stack.push(next);
      }
    }
  }
  const group = new Int32Array(outgoing.length).fill(-1), depths = [];
  let depth = 0, cyclicComponents = 0, largestComponent = 0;
  for (const start of finished.reverse()) {
    if (group[start] !== -1) continue;
    const id = depths.length, queue = [start];
    let distance = 0;
    group[start] = id;
    for (const i of queue) {
      for (const next of incoming[i]) {
        if (group[next] === -1) {
          group[next] = id;
          queue.push(next);
        } else if (group[next] !== id) distance = Math.max(distance, depths[group[next]] + 1);
      }
    }
    depths.push(distance);
    depth = Math.max(depth, distance);
    largestComponent = Math.max(largestComponent, queue.length);
    if (queue.length > 1 || outgoing[start].has(start)) cyclicComponents++;
  }
  return { depth, stronglyConnectedComponents: depths.length, cyclicComponents, largestComponent };
}

function clusteringCoefficient(outgoing, incoming) {
  const neighbors = outgoing.map((edges, i) => {
    const adjacent = new Set([...edges, ...incoming[i]]);
    adjacent.delete(i);
    return adjacent;
  });
  // Orient towards higher degree (break ties by index) and count each triangle once.
  const forward = neighbors.map((edges, i) => [...edges].filter(j =>
    edges.size < neighbors[j].size || (edges.size === neighbors[j].size && i < j)));
  const triangles = new Uint32Array(neighbors.length);
  for (const [i, edges] of forward.entries()) {
    for (const j of edges) for (const k of forward[j]) {
      if (!neighbors[i].has(k)) continue;
      triangles[i]++;
      triangles[j]++;
      triangles[k]++;
    }
  }
  let sum = 0;
  for (const [i, { size }] of neighbors.entries()) if (size > 1) sum += 2 * triangles[i] / (size * (size - 1));
  return sum / Math.max(1, neighbors.length);
}

function paths(outgoing) {
  const pathSamples = Math.min(32, outgoing.length);
  let total = 0, pairs = 0;
  const distance = new Int32Array(outgoing.length);
  for (let s = 0; s < pathSamples; s++) {
    const start = Math.floor((s + .5) * outgoing.length / pathSamples);
    distance.fill(-1);
    distance[start] = 0;
    const queue = [start];
    for (const i of queue) for (const next of outgoing[i]) {
      if (distance[next] !== -1) continue;
      distance[next] = distance[i] + 1;
      total += distance[next];
      queue.push(next);
    }
    pairs += queue.length - 1;
  }
  return { pathSamples, meanPathLength: total / Math.max(1, pairs), meanReach: pairs / Math.max(1, pathSamples) };
}

function degrees(adjacency) {
  const histogram = {};
  let max = 0;
  for (const { size } of adjacency) {
    max = Math.max(max, size);
    histogram[size] = (histogram[size] ?? 0) + 1;
  }
  return { histogram, max };
}

export function topologyMetrics(repositories, packages) {
  const nodes = repositories.length;
  const ids = new Map(repositories.map(({ name }, i) => [name, i]));
  const providers = new Map(packages.map(({ name, repo }) => [name, ids.get(repo)]));
  const outgoing = repositories.map(() => new Set()), incoming = repositories.map(() => new Set());
  let edges = 0, external = 0;
  for (const [i, repo] of repositories.entries()) {
    for (const { name } of repo.dependencies) {
      const j = providers.get(name);
      if (j === undefined) external++;
      else if (!outgoing[i].has(j)) {
        outgoing[i].add(j);
        incoming[j].add(i);
        edges++;
      }
    }
  }
  const consumers = degrees(incoming), dependencies = degrees(outgoing);
  const sorted = incoming.map(row => row.size).sort((a, b) => b - a);
  const top = sorted.slice(0, Math.ceil(nodes / 100)).reduce((sum, n) => sum + n, 0);
  return {
    nodes, edges, external, meanDegree: edges / Math.max(1, nodes),
    inDegree: consumers.histogram, outDegree: dependencies.histogram,
    maxInDegree: consumers.max, maxOutDegree: dependencies.max, topOnePercentShare: top / Math.max(1, edges),
    ...components(outgoing, incoming), clustering: clusteringCoefficient(outgoing, incoming), ...paths(outgoing),
  };
}
