import { actions } from "../../src/engine/playbooks/decision.js";
import { digest } from "./data.mjs";
import { inCohort } from "./metrics.mjs";
import { scenario, simulate } from "./simulator.mjs";
import { mean, shuffled } from "./statistics.mjs";

// Pool indices are stable genome IDs. Only evaluated genomes consume the fit budget.
export function evolutionSpace(networks, design) {
  const { evolution, configurations } = design.training;
  const genes = evolution.preferences;
  if (!genes || !Object.keys(genes).length || networks.some(c => c.omit?.includes("action")) ||
      Object.keys(evolution).some(key => !["population", "preferences"].includes(key)))
    throw new Error("Evolution requires action preferences and action features");
  let pool = networks.map(config => ({ ...config, preferences: {} }));
  for (const action of Object.keys(genes).sort()) {
    const levels = genes[action];
    if (!actions.includes(action) || !Array.isArray(levels) || levels.length < 2 || !levels.includes(0) ||
        new Set(levels).size !== levels.length || pool.length * levels.length > 10000)
      throw new Error(`Invalid or excessive preference grid for ${action}`);
    pool = pool.flatMap(c => levels.map(level => ({ ...c, preferences: { ...c.preferences, [action]: level } })));
  }
  if (pool.length < configurations || new Set(networks.map(digest)).size !== networks.length)
    throw new Error("Insufficient distinct evolutionary configurations");
  const neutral = pool.find(c => Object.values(c.preferences).every(v => v === 0));
  return [neutral, ...shuffled(pool.filter(c => c !== neutral), design.seeds.search)];
}

export function offspring(space, parents, visited, size) {
  const children = [];
  for (const parent of parents) {
    const { preferences, ...network } = parent.config, key = digest(network);
    for (const [i, config] of space.entries()) {
      if (visited.has(i)) continue;
      const { preferences: next, ...other } = config;
      const changes = Object.keys(preferences).filter(action => preferences[action] !== next[action]);
      if (changes.length + Number(key !== digest(other)) !== 1) continue;
      children.push({ i, config, parent: parent.i, mutation: changes[0] ?? "network" });
      visited.add(i);
      if (children.length === size) return children;
    }
  }
  return children;
}

export function developmentTowns(design, policy = "utility") {
  const rows = [], { horizons, warmup } = design.simulation;
  const measures = [...design.primary, ...design.guardrails];
  for (const family of design.workloads) for (const population of design.populations) {
    for (const [i, seed] of design.seeds.evolution.entries()) {
      const input = scenario(seed, family, population, i, design.conditions?.[family]);
      const result = simulate(input, { policy, horizons, warmup, cohort: design.cohort, authority: design.authority.at(-1) });
      rows.push({ seed, family, population, violations: result.violations,
        exposed: result.run.decisions.some(d => d.offers.length > 1 && inCohort(d, design.cohort)),
        metrics: Object.fromEntries(measures.map(({ metric }) => [metric, result.metrics[metric] ?? null])) });
    }
  }
  return rows;
}

// Development means guide search; the independent bootstrap and qualification gates still run separately.
export function attainment(design, reference, runs) {
  if (!runs.length || runs.length !== reference.length || !runs.some(row => row.exposed) ||
      runs.some((r, i) => r.violations.length || reference[i].violations.length || r.seed !== reference[i].seed ||
        r.family !== reference[i].family || r.population !== reference[i].population)) return null;
  function improvement({ metric, family, direction }) {
    const deltas = [];
    for (const [i, row] of runs.entries()) {
      if (family && family !== row.family) continue;
      const a = row.metrics[metric], b = reference[i].metrics[metric];
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      deltas.push(direction === "min" ? b - a : a - b);
    }
    return mean(deltas);
  }
  const primary = design.primary.map(improvement), guardrails = design.guardrails.map(improvement);
  if (![...primary, ...guardrails].every(Number.isFinite)) return null;
  const ratios = primary.map((v, i) => v / design.primary[i].minimum);
  return { primary, guardrails, missed: guardrails.filter((v, i) => v < -design.guardrails[i].margin).length,
    met: ratios.filter(r => r >= 1).length, worst: Math.min(...ratios), average: mean(ratios) };
}

export function byAttainment(a, b) {
  return a.missed - b.missed || b.met - a.met || b.worst - a.worst || b.average - a.average;
}
