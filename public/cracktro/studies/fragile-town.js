import { generateEcosystem } from "../../engine/modules/ecosystem/network.js";
import { createEcosystem } from "../../engine/modules/ecosystem/simulation.js";
import { hash } from "../../engine/modules/util.js";
import entries from "../../studies.json" with { type: "json" };

const dayMinutes = 1440;
const { metrics } = entries.find(entry => entry.id === "fragile-ecosystem");
const policies = {
  manual: { mode: "manual", schedule: 7 * dayMinutes },
  automated: {},
  immediate: { schedule: 1 },
  pinned: { mode: "pinned" },
  security: { mode: "security" },
  conservative: { mode: "conservative" },
  grouped: { group: true },
  cooldown: { cooldown: 2 * dayMinutes },
  autoMerge: { autoMerge: true, manualReview: false, reviewMinutes: 0 },
  coverage: { coverage: 1 },
  preflight: { preflight: true },
  silent: { report: false },
  contribute: { contribute: true },
  ai: { ai: true },
  capacity: { capacity: 120 },
};

function patch(day, pkg, changes = {}) {
  return { day, name: pkg.name, release: { ...pkg.versions[0], version: "1.0.1", ...changes } };
}

function workload(packages, departure) {
  return [
    { day: 2, advisory: { name: packages[1].name, range: "1.0.0", discovery: 0, disclosure: dayMinutes } },
    ...Array.from({ length: 8 }, (_, i) => patch(3, packages[i + 2])),
    patch(4, packages[1], { fix: true }),
    { day: 6, name: packages[2].name, status: "unsupported" },
    { day: 8, name: packages[3].name, status: "abandoned" },
    ...(departure ? [{ day: 2, departure: packages[0].repo }] : []),
  ];
}

export function scenario(seed, { policy, topology, upstreamMinutes, downstreamMinutes }) {
  if (!Object.hasOwn(policies, policy)) throw new Error(`Unknown ecosystem policy: ${policy}`);
  const graph = generateEcosystem({ seed, size: 100, topology: topology || "preferential" });
  for (const repo of graph.repositories) repo.policy = {
    mode: "automated", capacity: 60, coverage: .6, schedule: dayMinutes, reviewMinutes: 15, ciMinutes: 10,
    manualReview: true, autoDeploy: true, report: true, repair: true, ...policies[policy],
  };
  if (upstreamMinutes) graph.repositories[0].policy.capacity = upstreamMinutes;
  if (downstreamMinutes) for (const repo of graph.repositories.slice(1)) repo.policy.capacity = downstreamMinutes;
  return { ...graph, seed };
}

export function bindTrial(simulation, { seed, repositories, packages }, { shock = "", departure = false, abandon = false } = {}) {
  const events = workload(packages, departure);
  const sites = repositories.map(({ policy: _policy, ...site }) => site);
  // Match the common graph and schedule, excluding deliberate experimental interventions.
  const fingerprint = hash(JSON.stringify([seed, sites, packages, events.filter(e => !("departure" in e))])) * 2 ** 32;
  if (!["", "breaking", "behavioral", "none"].includes(shock)) throw new Error(`Unknown ecosystem shock: ${shock}`);
  if (abandon) events.push({ day: 2, name: packages[0].name, status: "abandoned" });
  if (shock !== "none") events.unshift(patch(1, packages[0], shock === "behavioral" ? { regression: true } : { capabilities: [] }));
  return { ...simulation, get now() { return simulation.now; }, events, fingerprint, day: 0 };
}

export function createTrial(seed, config) {
  const graph = scenario(seed, config);
  if (config.seed != null) graph.seed = config.seed;
  const input = config.constraint ? structuredClone(graph) : graph;
  if (config.constraint) for (const repo of input.repositories)
    for (const declaration of repo.dependencies) declaration.range = config.constraint;
  return bindTrial(createEcosystem(input), graph, config);
}

export function advanceDay(trial, day) {
  if (day !== trial.day + 1) throw new Error("Expected the next ecosystem day");
  for (const event of trial.events) {
    if (event.day !== day) continue;
    trial.advanceTo((day - 1) * dayMinutes + 60);
    if (event.release) trial.publish(event.name, event.release, "maintainer");
    else if (event.advisory) trial.advisory(event.advisory);
    else if (event.departure) trial.capacity(event.departure, 0);
    else trial.status(event.name, event.status);
  }
  trial.advanceTo(day * dayMinutes);
  trial.day = day;
}

export function observation(trial, includeView = false) {
  // Keep the catalog's whole panel small; only the interactive replay needs a map.
  const values = trial.metrics();
  const observed = Object.fromEntries(metrics.map(k => [k, values[k]]));
  return Object.assign(observed, { day: trial.day, workload: trial.fingerprint, view: includeView ? JSON.stringify(trial.view()) : "" });
}
