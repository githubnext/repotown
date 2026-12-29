// Version 1 stores one column per metric, with the same seed order in every arm.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { contrast, run, scorecard } from "./playbook-study.mjs";
import { runFlow } from "./flow-study.mjs";
import { enterpriseComparisons, enterprisePairs } from "./enterprise-aw-study.mjs";
import { deliveryScreen, extensions, extensionSeeds, horizon, sameInputs } from "./extension-design.mjs";
import { bootstrap, counts, describe, mean } from "./policy/statistics.mjs";
import { pareto, rolloutRecipe, runRollout, selector as rollout } from "./rollout-policy.mjs";
import { checkEcosystem, ecosystem, ecosystemReport, replayEcosystem } from "./fragile-ecosystem.mjs";
import { endless, endlessReport, replayEndless } from "./endless-pull-request.mjs";
import { dependencyTrial } from "../src/engine/ecosystem/silent-dependency.js";
import { maintainerPair } from "../src/engine/ecosystem/trusted-maintainer.js";
import { epidemicPair } from "../src/engine/ecosystem/phishing-epidemic.js";
import { blindPair } from "../src/engine/ecosystem/blind-investigator.js";
import { sharedBuild } from "../src/engine/ecosystem/shared-build.js";
import { frontier } from "../src/engine/experiment-statistics.js";
import { automationReport } from "../src/engine/automation-analysis.js";
import { summarizeOwnership } from "../src/engine/ownership-analysis.js";
import { campaignReport } from "../src/engine/campaign-analysis.js";

const directory = new URL("../spec/experiments/", import.meta.url);
const read = path => JSON.parse(readFileSync(path, "utf8"));
const object = value => value && typeof value === "object" && !Array.isArray(value);
const map = (entries, fn) => Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, fn(value, key)]));
const pairedIncidents = { "trusted-maintainer": maintainerPair, "phishing-epidemic": epidemicPair,
  "blind-investigator": blindPair, "shared-build": sharedBuild };

function pathFor(id) {
  assert(typeof id === "string" && /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), "Expected YYYY-MM-DD-slug");
  return new URL(`${id}.json`, directory);
}

function validateRecipe({ id, question, seeds, policies, reference, references }) {
  pathFor(id);
  assert(typeof question === "string" && question.trim(), "Missing experiment question");
  assert(Array.isArray(seeds) && seeds.length && seeds.every(s => typeof s === "string" && s.trim()) &&
    new Set(seeds).size === seeds.length, "Expected distinct seed names");
  assert(object(policies) && Object.keys(policies).length >= 2 && Object.values(policies).every(object) &&
    typeof reference === "string" && Object.hasOwn(policies, reference), "Expected policies and a reference policy");
  const incident = Object.values(policies).find(p => Object.hasOwn(pairedIncidents, p.experiment) || p.experiment === "silent-dependency");
  if (incident) {
    assert(Object.values(policies).every(p => p.experiment === incident.experiment) && !references,
      "Expected matched incident policies and one reference");
    if (Object.hasOwn(pairedIncidents, incident.experiment))
      assert(seeds.every(s => String(Number(s) >>> 0) === s), "Expected uint32 study seeds");
    return;
  }
  if (Object.values(policies).some(p => p.experiment === rollout)) {
    for (const [arm, p] of Object.entries(policies)) {
      const base = policies[references?.[arm] ?? arm];
      assert(p.experiment === rollout && base?.service === p.service && object(p.inputs) && object(p.policy) &&
        object(base.policy) && !Object.keys(base.policy).length && object(references),
        `Invalid rollout pairing for ${arm}`);
      assert.deepEqual(p.inputs, base.inputs, `Unmatched rollout inputs for ${arm}`);
    }
    return;
  }
  const selector = Object.values(policies).find(p => extensions.includes(p.experiment))?.experiment;
  if (!selector) return;
  assert(Object.values(policies).every(p => p.experiment === selector), "Incompatible experiment selectors");
  for (const [arm, base] of Object.entries(references ?? {})) {
    assert(Object.hasOwn(policies, arm) && Object.hasOwn(policies, base) && arm !== base &&
      sameInputs(policies[arm], policies[base]), `Invalid paired reference for ${arm}`);
  }
  return selector;
}

export function unpack(record) {
  const experiment = validateRecipe(record);
  const { version, commit, node, seeds, policies, measurements } = record;
  assert.equal(version, 1, "Unsupported experiment version");
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.match(node, /^v\d+\.\d+\.\d+/);
  assert.deepEqual(Object.keys(measurements).sort(), Object.keys(policies).sort(), "Missing or unexpected policy");
  const metrics = Object.keys(measurements[record.reference]).sort();
  const selector = policies[record.reference].experiment;
  if (selector === ecosystem) checkEcosystem(record);
  const counts = selector === "security-campaigns" ? ["securityDebt", "verified", "customerExposure", "findings", "credits"] :
    selector === "campaign-portfolio" ? ["adoptions", "credits", "incidents", "alerts", "escaped"] :
    selector === "centralization-dividend" ? ["demand", "attempts", "useful", "incidents"] :
    selector === "trusted-maintainer" ? ["opportunities", "verified", "attributed", "merged", "cleanMerged", "customerMinutes"] :
    selector === "shared-build" ? ["repositories", "organizations", "customerMinutes", "backlog", "unresolved"] :
    selector === "blind-investigator" ? ["receipts", "passiveMinutes", "customerMinutes", "unnecessary", "unresolved"] :
    selector === "phishing-epidemic" ? ["reports", "recognized", "contained", "affected", "customerMinutes", "falseSuspicion"] :
    selector === "silent-dependency" ? ["breadth", "observedBreadth", "residual", "merged"] :
    selector === ecosystem ? ["opened", "merged", "incidents"] :
    selector === rollout ? ["exposed", "affected"] : ["merges", "escaped"];
  assert(counts.every(key => metrics.includes(key)), "Missing exposure or defect counts");
  if (experiment) {
    assert(metrics.includes("managedMerges"), "Missing managedMerges exposure");
    assert.deepEqual(record.horizon, horizon, "Mismatched study horizon");
  }
  return map(measurements, (columns, arm) => {
    assert.deepEqual(Object.keys(columns).sort(), metrics, `Inconsistent metrics for ${arm}`);
    for (const [key, values] of Object.entries(columns)) {
      assert(Array.isArray(values) && values.length === seeds.length && values.every(v => v === null || Number.isFinite(v)),
        `Invalid ${arm}.${key} column`);
    }
    return seeds.map((seed, i) => {
      const metrics = map(columns, column => column[i]);
      for (const key of counts) assert(Number.isSafeInteger(metrics[key]) && metrics[key] >= 0, `Invalid ${arm}.${key}`);
      if (Object.hasOwn(pairedIncidents, selector) || [rollout, "silent-dependency"].includes(selector)) return { seed, metrics, experiment: selector };
      if (experiment) {
        assert(Number.isSafeInteger(metrics.managedMerges) && metrics.managedMerges >= 0 &&
          metrics.managedMerges <= metrics.merges, `Invalid ${arm}.managedMerges`);
        return { seed, metrics, experiment };
      }
      return { seed, metrics };
    });
  });
}

export function pack(metadata, runs) {
  const { seeds } = metadata;
  const measurements = map(runs, (rows, arm) => {
    assert.deepEqual(rows.map(row => row.seed), seeds, `Mismatched seed order for ${arm}`);
    const keys = Object.keys(rows[0].metrics).sort();
    for (const row of rows) assert.deepEqual(Object.keys(row.metrics).sort(), keys, `Inconsistent metrics for ${arm}`);
    return map(rows[0].metrics, (_, key) => rows.map(row => row.metrics[key]));
  });
  const record = { version: 1, ...(validateRecipe(metadata) && { horizon: { ...horizon } }), ...metadata, measurements };
  unpack(record);
  return record;
}

export function saveExperiment(record) {
  unpack(record);
  const selector = record.policies[record.reference].experiment;
  if (extensions.includes(selector)) assert.deepEqual(record.seeds, extensionSeeds(selector), "Expected the fixed exploratory seed panel");
  // Keep each numeric series on a single line for review in Git.
  const text = JSON.stringify(record, null, 2).replace(/\[\n(?: +(?:null|[-+\d.e]+),?\n)+ +\]/g,
    series => series.replace(/\s/g, ""));
  assert.deepEqual(JSON.parse(text), record);
  writeFileSync(pathFor(record.id), `${text}\n`, { flag: "wx" });
}

export function simulate({ policies, seeds }) {
  const controls = new Map();
  return map(policies, options => seeds.map(seed => {
    const { experiment, ...policy } = options;
    if (Object.hasOwn(pairedIncidents, experiment)) {
      const pair = pairedIncidents[experiment](Number(seed), policy);
      for (let day = 0; day < 14; day++) pair.advance();
      return { seed, experiment, metrics: map(pair.measures(), n => n === -1 ? null : n) };
    }
    if (experiment === "silent-dependency") return { seed, experiment, metrics: dependencyTrial(seed, options) };
    if (experiment === rollout) return { seed, metrics: runRollout(seed, options), experiment };
    const trace = experiment === "explanation" ? [] : null;
    const { metrics } = experiment === "flow" ? runFlow(seed, options) : run(seed, options, trace);
    if (extensions.includes(experiment)) {
      assert(Number.isSafeInteger(metrics.managedMerges) && metrics.managedMerges >= 0 && metrics.managedMerges <= metrics.merges);
      if (trace) {
        const key = JSON.stringify([seed, !!options.burst]);
        if (controls.has(key)) assert.deepEqual(trace, controls.get(key), `Authoritative drift: ${seed}`);
        else controls.set(key, trace);
      }
      return { seed, metrics, experiment };
    }
    // Burst experiments also emit a per-run rate; derive pooled rates from counts instead.
    if ("managedMerges" in metrics) {
      assert.equal(metrics.managedMerges, metrics.merges);
      delete metrics.escapesPer100;
    }
    return { seed, metrics };
  }));
}

export function load(id) {
  const record = read(pathFor(id));
  assert.equal(record.id, id);
  return record;
}

export function* archive() {
  for (const name of readdirSync(directory).filter(name => name.endsWith(".json")).sort()) {
    const record = load(name.slice(0, -5));
    unpack(record);
    yield record;
  }
}

export function measure({ id, question, policies, reference, references = undefined, seeds }) {
  const recipe = { id, question, policies, reference, ...(references && { references }), seeds };
  const selector = validateRecipe(recipe);
  if (selector) assert.deepEqual(seeds, extensionSeeds(selector), "Expected the fixed exploratory seed panel");
  assert(!existsSync(pathFor(id)), `Experiment ${id} already exists`);
  const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  assert(!git("status", "--porcelain", "--", ".", "../src/engine"), "Commit the study and engine before recording");
  const commit = git("rev-parse", "HEAD");
  return pack({ ...recipe, commit, node: process.version }, simulate(recipe));
}

export function replay(record) {
  if (record.policies[record.reference].experiment === "security-campaigns")
    return import("./security-campaigns.mjs").then(async ({ securityRuns, securityReport, supplemental }) => {
      const runs = await securityRuns(record);
      assert.deepEqual(runs, unpack(record), `${record.id}: security outcomes changed`);
      assert.deepEqual(securityReport(runs), record.report, `${record.id}: security comparisons changed`);
      assert.deepEqual(supplemental(), record.supplementary, `${record.id}: stress or evidence gates changed`);
    });
  if (record.policies[record.reference].experiment === "campaign-portfolio")
    return import("./campaign-portfolio.mjs").then(async ({ portfolioRuns, portfolioAnalysis }) => {
      const runs = await portfolioRuns(record);
      assert.deepEqual(runs, unpack(record), `${record.id}: portfolio outcomes changed`);
      for (const [key, value] of Object.entries(portfolioAnalysis(runs)))
        assert.deepEqual(value, record[key], `${record.id}: ${key} changed`);
    });
  if (record.policies[record.reference].experiment === "centralization-dividend")
    return import("./centralization.mjs").then(async ({ ownershipRuns }) =>
      assert.deepEqual(await ownershipRuns(record), unpack(record), `${record.id}: ownership outcomes changed`));
  if (record.policies[record.reference].experiment === "npc-skills")
    return import("./npc-skills.mjs").then(async ({ studySkills }) => {
      const { runs, address, traces } = await studySkills(record.seeds);
      assert.equal(address, record.address, "Skill library changed");
      assert.deepEqual(traces, record.traces, "Skill trace changed");
      assert.deepEqual(runs, unpack(record), `${record.id}: skill outcomes changed`);
    });
  if (record.policies[record.reference].experiment === "cost-of-automation")
    return import("./cost-of-automation.mjs").then(async ({ automationRuns }) =>
      assert.deepEqual(await automationRuns(record), unpack(record), `${record.id}: enterprise outcomes changed`));
  if (record.policies[record.reference].experiment === "monday-morning")
    return import("./monday-morning.mjs").then(async ({ mondayRuns }) =>
      assert.deepEqual(await mondayRuns(record), unpack(record), `${record.id}: calendar outcomes changed`));
  if (record.policies[record.reference].experiment === endless) return replayEndless(record, unpack(record));
  if (record.policies[record.reference].experiment === ecosystem) return replayEcosystem(record, unpack(record));
  if (record.policies[record.reference].experiment === "npc-cognition") {
    return import("./study.mjs").then(async ({ study }) => {
      const trials = await study("npc-cognition", 2);
      const actual = map(record.policies, (_, arm) => trials.filter(row => row.arm === arm)
        .map(({ seed, state }) => ({ seed: String(seed), metrics: state })));
      assert.deepEqual(actual, unpack(record), `${record.id}: cognition outcomes changed`);
    });
  }
  if (record.policies[record.reference].experiment === "aiTrust")
    return import("./ai-trust-study.mjs").then(({ replayAI }) => replayAI(record, unpack(record)));
  if (record.policies[record.reference].experiment === "enterprise-aw") {
    const rows = unpack(record), pair = enterprisePairs(record);
    for (const [i, seed] of record.seeds.entries()) {
      const actual = pair(i);
      for (const arm of Object.keys(rows)) assert.deepEqual(actual[arm], rows[arm][i], `${record.id}: ${arm} / ${seed} changed`);
    }
    return;
  }
  const rows = unpack(record), actual = simulate(record);
  for (const [arm, runs] of Object.entries(rows)) {
    runs.forEach((row, i) => assert.deepEqual(actual[arm][i], row, `${record.id}: ${arm} / ${row.seed} changed`));
  }
}

function recoveryReport(rows, policies, comparisons) {
  const distributions = map(rows, group => map(group[0].metrics, (_, key) => {
    const { count, q1, median, q3, p95 } = describe(group.map(row => row.metrics[key]));
    return { count, q1, median, q3, p95 };
  }));
  const interactions = {}, crossings = {};
  for (const [arm, { profile, runnerSlots, recovery }] of Object.entries(policies)) {
    const policy = recovery.policy;
    if (!comparisons[arm] || policy === "fail-fast") continue;
    const matched = (name, rule) => Object.keys(policies).find(key => policies[key].profile === name &&
      policies[key].runnerSlots === runnerSlots && policies[key].recovery.policy === rule);
    if (profile === "storm") {
      const group = [matched("storm", "fail-fast"), arm, matched("normal", "fail-fast"), matched("normal", policy)];
      if (group.every(Boolean)) interactions[arm] = contrast(...group.map(key => rows[key]));
    }
    const key = `${profile}-${policy}`;
    (crossings[key] ??= []).push({ runnerSlots, delta: comparisons[arm].merges.delta });
  }
  const thresholds = map(crossings, points => {
    points.sort((a, b) => a.runnerSlots - b.runnerSlots);
    const index = points.findIndex((p, i) => i > 0 && points[i - 1].delta * p.delta < 0);
    return index < 0 ? null : points.slice(index - 1, index + 1);
  });
  return { distributions, interactions, thresholds };
}

export function decompositionReport(rows) {
  const report = {};
  for (const design of ["deadline", "compute"]) {
    const arm = name => rows[`${design}-${name}`]?.map(r => r.metrics);
    if (!arm("module") || !arm("tiny") || !arm("sequential") || !arm("dynamic") || !arm("monolith")) continue;
    const n = arm("module").length, training = Math.floor(n * .75);
    const fixed = ["monolith", "g2", "g3", "g4", "g5", "tiny"].filter(name => arm(name));
    const loss = name => mean(arm(name).slice(0, training).map(m => m.cappedLead));
    const winner = fixed.sort((a, b) => loss(a) - loss(b))[0];
    const effect = xs => ({ n: xs.length, delta: mean(xs), ci95: bootstrap(xs, "swarm-paired") });
    const transfer = effect(arm("dynamic").slice(training).map((m, i) => m.cappedLead - arm(winner)[training + i].cappedLead));
    const interactions = {};
    for (const factor of ["reviewers", "runners", "credits", "density", "observable", "handoff", "parallel", "variance", "heterogeneity", "size"]) {
      const values = arm("module").map(m => m[factor]);
      const delta = arm("module").map((m, i) => m.cappedLead - arm("sequential")[i].cappedLead);
      interactions[factor] = Object.fromEntries([...new Set(values)].map(v => [v, effect(delta.filter((_, i) => values[i] === v))]));
    }
    const summary = Object.fromEntries(["monolith", "module", "tiny", "dynamic"].map(name => {
      const a = arm(name);
      const bottleneck = m => {
        const costs = { ciQueue: m.runnerWait, reviewQueue: m.reviewWait, rework: m.rework,
          integration: m.integrationSeconds, planning: m.planning + m.handoffs };
        return Object.keys(costs).sort((x, y) => costs[y] - costs[x])[0];
      };
      return [name, { median: describe(a.map(m => m.cappedLead)).median, joinP95: describe(a.map(m => m.joinWait)).p95,
        bottlenecks: counts(a.map(bottleneck)) }];
    }));
    report[design] = { summary, interactions, training, winner, transfer,
      withinFivePercent: fixed.filter(name => loss(name) <= loss(winner) * 1.05) };
  }
  return report;
}

export function show(record) {
  const rows = unpack(record), { measurements: _measurements, ...metadata } = record;
  if (record.policies[record.reference].experiment === "security-campaigns") return metadata;
  if (record.policies[record.reference].experiment === "campaign-portfolio")
    return { ...metadata, comparisons: campaignReport(rows, record.reference) };
  if (record.policies[record.reference].experiment === "centralization-dividend")
    return { ...metadata, comparisons: summarizeOwnership(rows) };
  if (record.policies[record.reference].experiment === "cost-of-automation")
    return { ...metadata, ...automationReport(rows, record.reference) };
  if (record.policies[record.reference].experiment === endless) return { ...metadata, ...endlessReport(rows, record) };
  if (record.policies[record.reference].experiment === ecosystem) return { ...metadata, ...ecosystemReport(rows) };
  if (record.policies[record.reference].experiment === rollout) {
    const means = map(rows, scorecard);
    const comparisons = map(record.references, (base, arm) => contrast(rows[base], rows[arm]));
    const fixed = {};
    for (const [arm, { service }] of Object.entries(record.policies)) {
      const baseline = `${service}-fixed`;
      if (rows[baseline] && arm !== baseline && arm !== `${service}-immediate`)
        fixed[arm] = contrast(rows[baseline], rows[arm]);
    }
    return { ...metadata, means, comparisons, fixed, pareto: pareto(means, record.policies) };
  }
  if (record.policies[record.reference].experiment === "enterprise-aw")
    return { ...metadata, means: map(rows, scorecard), comparisons: enterpriseComparisons(rows, record.design) };
  const comparisons = map(rows, (runs, arm) => {
    const base = record.references?.[arm] ?? record.reference;
    if (arm === base || (extensions.includes(runs[0].experiment) && !sameInputs(record.policies[arm], record.policies[base]))) return null;
    return contrast(rows[base], runs);
  });
  const selector = record.policies[record.reference].experiment;
  if (selector === "monday-morning") {
    const means = map(rows, scorecard);
    const candidates = Object.keys(means).filter(arm => !["incident", "rest", "holiday"].includes(record.policies[arm].policy));
    const efficient = frontier(candidates, arm => {
      const m = means[arm];
      return [-m.merges, m.escaped, m.pending, m.monday, m.credits, m.humanHours];
    });
    return { ...metadata, means, comparisons, efficient };
  }
  return { ...metadata, means: map(rows, scorecard), comparisons,
    ...(selector === "recovery-policy" && recoveryReport(rows, record.policies, comparisons)),
    ...(selector === "decomposition" && { decomposition: decompositionReport(rows) }),
    ...(extensions.includes(selector) && { screening: map(comparisons, comparison => deliveryScreen(selector, comparison)) }) };
}

if (import.meta.main) {
  const [command = "list", arg, ...extra] = process.argv.slice(2);
  assert(!extra.length, "Unexpected arguments");
  if (command === "list") {
    assert(!arg, "list takes no arguments");
    for (const record of archive()) {
      console.log(`${record.id}\t${record.question}\t${record.finding ?? ""}`);
    }
  } else if (command === "record") {
    assert(arg, "record requires a recipe file");
    const recipe = read(arg);
    const incident = Object.keys(pairedIncidents).find(id => recipe.model === `./${id}.js`);
    if (incident) {
      assert.equal(recipe.steps, 14, "Expected the full study horizon");
      recipe.seeds = recipe.seeds.map(String);
      recipe.policies = map(recipe.arms, policy => ({ ...policy, experiment: incident }));
    }
    const record = measure(recipe.experiment === rollout ? rolloutRecipe(recipe) : recipe);
    saveExperiment(record);
    console.log(`Recorded ${record.id}`);
  } else if (command === "show" || command === "replay") {
    const record = load(arg);
    if (command === "replay") {
      await replay(record);
      console.log(`Reproduced ${arg}`);
    } else console.log(JSON.stringify(show(record), null, 2));
  } else assert.fail("Usage: experiments.mjs list | show ID | replay ID | record RECIPE.json");
}
