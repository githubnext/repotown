import assert from "node:assert/strict";
import { createPortfolio } from "../src/engine/portfolio.js";
import { portfolioManager } from "../src/engine/portfolio-decisions.js";
import { portfolioMetrics } from "../src/engine/portfolio-metrics.js";
import { random } from "../src/engine/util.js";
import { isMain } from "../src/is-main.mjs";
import { bootstrap, mean, quantile } from "./policy/statistics.mjs";
import { assign, observe, population } from "../public/cracktro/studies/coordination-tax-model.js";
import recipe from "../public/cracktro/studies/coordination-tax.json" with { type: "json" };

const reference = "Dedicated teams";
const arms = Object.keys(recipe.arms);
const panels = {
  development: {},
  ...recipe.sensitivity,
  ...Object.fromEntries(recipe.holdout.structures.map(structure => [structure, { structure }])),
};

function seedsFor(panel) {
  if (!Object.hasOwn(panels, panel)) throw new Error(`Unknown panel: ${panel}`);
  return panels[panel].structure ? recipe.holdout.seeds : recipe.seeds;
}

export function simulate(panel) {
  const options = panels[panel];
  return seedsFor(panel).flatMap(seed => {
    const initial = population(seed, random, options.structure);
    return arms.map(arm => {
      const config = assign(initial, { ...recipe.arms[arm], ...options });
      const world = createPortfolio(config);
      world.run(recipe.steps);
      return { panel, seed, arm, step: world.time, state: observe(world.snapshot(), config.objectives) };
    });
  });
}

export function summarize(panel, rows) {
  const seeds = seedsFor(panel);
  const keyed = new Map();
  for (const row of rows) {
    const key = `${row.arm}:${row.seed}`;
    assert(row.panel === panel && row.step === recipe.steps && seeds.includes(row.seed) && arms.includes(row.arm),
      `Unexpected observation: ${key}`);
    assert(!keyed.has(key), `Duplicate observation: ${key}`);
    keyed.set(key, row.state);
  }
  assert.equal(keyed.size, arms.length * seeds.length, "Missing matched observations");
  const states = arm => seeds.map(seed => keyed.get(`${arm}:${seed}`));
  const baseline = states(reference);
  const metrics = Object.keys(baseline[0]).filter(k => k !== "repositories");
  const { seed, draws } = recipe.bootstrap;
  return Object.fromEntries(arms.map(arm => {
    const values = states(arm);
    const effects = Object.fromEntries(metrics.map(k => {
      const series = values.map(s => s[k]);
      assert(series.every(Number.isFinite), `Invalid ${k} in ${arm}`);
      const paired = series.map((v, i) => v - baseline[i][k]);
      return [k, { mean: mean(series), delta: mean(paired), ci95: bootstrap(paired, seed, draws) }];
    }));
    const repos = values.flatMap(s => s.repositories);
    const distribution = Object.fromEntries(["completed", "unfinished", "blocked", "reviewWait", "queue"].map(k => {
      const xs = repos.map(r => r[k]);
      return [k, { p10: quantile(xs, .1), median: quantile(xs, .5), p90: quantile(xs, .9), max: Math.max(...xs) }];
    }));
    return [arm, { organizations: seeds.length, effects, distribution }];
  }));
}

// Additional matched interventions that require topology changes or a mid-run
// event. Keep the catalog recipe below the worker host's 128-trial limit.
const contrasts = {
  staffing: ["local", "pool"],
  allocation: ["fixed", "pool"],
  reviewers: ["board", "local"],
  organization: ["functional", "local"],
  runners: ["reserved", "local"],
  services: ["duplicated", "shared-service"],
  focus: ["rotating", "protected"],
  specialists: ["specialist", "local"],
  automation: ["templates", "central"],
  governance: ["local", "mandatory"],
  growth: ["growth", "restructure"],
  incident: ["local", "incident"],
  ai: ["local", "central"],
  topology: ["pool", "monorepo"],
  lateHire: ["growth", "hire"],
  onboarding: ["hire", "train"],
  deployment: ["unattended", "operated"],
  operatorCoverage: ["operated", "backups"],
};

function treatment(initial, mode) {
  const pooled = ["pool", "fixed", "rotating", "protected", "monorepo"].includes(mode);
  const config = assign(initial, {
    staff: pooled ? "pool" : mode === "incident" ? "incident" : "local",
    review: mode === "board" ? "board" : "roster",
    strategy: mode === "fixed" ? "fixed" : ["rotating", "protected"].includes(mode) ? "round-robin" : "priority",
    focus: mode === "protected" ? 4 : 0, automate: ["central", "templates"].includes(mode),
  });
  const [org] = config.organizations;
  const repos = config.repositories;
  if (["unattended", "operated", "backups"].includes(mode)) {
    for (const w of config.work) if (w.incident || w.id.includes("-migration-")) w.deploy = 1;
    if (mode !== "unattended") config.repositories = repos.map((repo, i) => {
      const members = config.teams[i].members;
      return { ...repo, deploymentOperators: mode === "operated" ? members.slice(0, 1) : members };
    });
  }
  if (mode === "reserved") for (const r of repos) r.reserved = 1;
  if (mode === "mandatory") org.approvals = 2;
  if (mode === "templates") {
    config.workflows = repos.map(r => ({ ...config.workflows[0], id: `routine-${r.id}`, repositories: [r.id] }));
    for (const w of config.work) if (w.workflow) w.workflow = `routine-${w.repo}`;
  }
  if (mode === "monorepo") {
    config.repositories = [{ id: "mono", org: org.id, approvals: 1, reserved: 0, owners: config.teams.map(t => t.id) }];
    for (const team of config.teams) team.grants = { mono: "write" };
    for (const w of config.work) w.repo = "mono";
  }
  if (["functional", "specialist", "shared-service", "duplicated"].includes(mode)) {
    for (const team of config.teams) team.members = org.members;
    for (const w of config.work) {
      const leads = org.members.filter(id => id.endsWith("-0"));
      if (mode === "functional") {
        w.candidates = org.members.filter(id => !leads.includes(id));
        w.actor = w.candidates.find(id => id.startsWith(w.repo));
        w.reviewers = leads;
      } else if (mode === "specialist" && w.id.includes("migration")) w.reviewers = leads.slice(0, 2);
      else if (mode === "shared-service" && w.id.includes("-task-")) {
        w.actor = "platform-0";
        w.candidates = config.teams[0].members.filter(id => id.startsWith("platform-"));
      }
    }
  }
  if (["growth", "restructure", "hire", "train"].includes(mode)) {
    for (const w of config.work) if (w.id.includes("-task-")) w.at = 8 + w.at % 3;
  }
  const sim = createPortfolio(config);
  sim.run(8);
  if (["restructure", "hire", "train"].includes(mode)) {
    const by = org.owners[0], team = config.teams[0];
    const hiring = mode !== "restructure";
    if (hiring) sim.command({ org: org.id, by, kind: "actor", id: "newcomer", patch: { skills: ["platform"] } });
    const members = hiring ? [...team.members, "newcomer"] : org.members;
    sim.command({ org: org.id, by, kind: "team", id: team.id, patch: { members }, transition: mode === "train" ? 2 : 0 });
    for (const w of config.work.filter(w => w.repo === "platform" && w.at >= 8))
      sim.command({ org: org.id, by, kind: "work", id: w.id, patch: { candidates: members } });
  }
  sim.run(recipe.steps - 8);
  const snapshot = sim.snapshot();
  // Compare the same logical components, even in the single physical repository.
  if (mode === "monorepo") for (const w of snapshot.work) w.repo = w.skill;
  return observe(snapshot, config.objectives);
}

export function pairedContrasts(panel) {
  const structure = panels[panel]?.structure;
  if (panel !== "development" && !structure) throw new Error("Select development or a holdout structure");
  const pairs = seedsFor(panel).map(seed => {
    const initial = population(seed, random, structure);
    const modes = new Set(Object.values(contrasts).flat());
    return { seed, states: Object.fromEntries([...modes].map(mode => [mode, treatment(initial, mode)])) };
  });
  const effects = Object.fromEntries(Object.entries(contrasts).map(([key, [left, right]]) => {
    const metrics = ["value", "completed", "lost", "outage", "wait", "reviewWait", "credits", "spent"];
    return [key, Object.fromEntries(metrics.map(k => {
      const delta = pairs.map(({ states }) => states[right][k] - states[left][k]);
      return [k, { delta: mean(delta), ci95: bootstrap(delta, recipe.bootstrap.seed, recipe.bootstrap.draws) }];
    }))];
  }));
  return { contrasts, pairs, effects };
}

// The logical graph and staffing stay fixed while the manager chooses
// physical locations for unstarted work. Measure the resulting boundaries.
export async function architecture(panel) {
  const pairs = [];
  for (const seed of seedsFor(panel)) {
    const initial = population(seed, random, panels[panel].structure);
    const config = assign(initial, { staff: "local" });
    const [org] = config.organizations;
    org.baseRole = "write";
    const repos = config.repositories.map(r => r.id);
    config.repositories = config.repositories.map(repo => ({ ...repo, primaryTeam: repo.owners[0], owners: [] }));
    for (const w of config.work) if (w.needs?.length) {
      w.component = w.id;
      w.moveCost = 1;
      w.placements = repos;
      w.repo = repos[(repos.indexOf(w.repo) + 1) % repos.length];
    }
    const states = {};
    for (const placement of ["fixed", "team", "dependencies"]) {
      const sim = createPortfolio(config);
      const manager = portfolioManager({ by: org.owners[0], org: org.id, threshold: recipe.steps + 1, placement });
      for (let slot = 0; slot < recipe.steps; slot++) {
        sim.step();
        if (slot + 1 < recipe.steps) await manager.decide(sim);
      }
      const state = sim.snapshot(), tasks = new Map(state.work.map(w => [w.id, w]));
      const edges = state.work.flatMap(w => (w.needs ?? []).map(id => [w, tasks.get(id)]));
      states[placement] = {
        moved: state.events.filter(e => e.type === "place").length,
        crossings: edges.filter(([w, parent]) => w.repo !== parent.repo).length,
        home: state.work.filter(w => w.component && w.repo === w.skill).length,
        value: sim.report().value, spent: state.actors.reduce((n, a) => n + a.spent, 0),
        repositories: portfolioMetrics(state).repositories,
      };
    }
    pairs.push({ seed, states });
  }
  const effects = {};
  for (const mode of ["team", "dependencies"]) {
    effects[mode] = {};
    for (const key of ["moved", "crossings", "home", "value", "spent"]) {
      const delta = pairs.map(({ states }) => states[mode][key] - states.fixed[key]);
      effects[mode][key] = { delta: mean(delta), ci95: bootstrap(delta, recipe.bootstrap.seed, recipe.bootstrap.draws) };
    }
  }
  return { pairs, effects };
}

if (isMain(import.meta.url)) {
  const panel = process.argv[2];
  const results = {};
  for (const name of panel ? [panel] : Object.keys(panels)) {
    const rows = simulate(name);
    results[name] = { summary: summarize(name, rows), rows };
    if (name === "development" || panels[name].structure) {
      results[name].paired = pairedContrasts(name);
      results[name].architecture = await architecture(name);
    }
  }
  console.log(JSON.stringify({ recipe, reference, results }));
}
