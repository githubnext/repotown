// Historical Format v1 (spec/experiments/*.json) compatibility reader, packer, analyzer, and deterministic replay.
// Keep generated-engine and study-worker imports lazy inside execution paths so offline planning never requires a build.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ecosystemRecipe from "../../public/cracktro/studies/fragile-ecosystem.json" with { type: "json" };
import endlessRecipe from "../../public/cracktro/studies/endless-pull-request.json" with { type: "json" };
import { catalog } from "../../public/studies.js";
import { deliveryScreen, extensions, extensionSeeds, horizon, sameInputs } from "../../scripts/extension-design.mjs";
import { contrast, run, scorecard } from "../../scripts/playbook-study.mjs";
import { bootstrap, counts, describe, holm, mean, permutation, sum } from "../../scripts/policy/statistics.mjs";
import { automationReport } from "../engine/automation-analysis.js";
import { campaignReport } from "../engine/campaign-analysis.js";
import { blindPair } from "../engine/ecosystem/blind-investigator.js";
import { epidemicPair } from "../engine/ecosystem/phishing-epidemic.js";
import { sharedBuild } from "../engine/ecosystem/shared-build.js";
import { dependencyTrial } from "../engine/ecosystem/silent-dependency.js";
import { maintainerPair } from "../engine/ecosystem/trusted-maintainer.js";
import { frontier, group } from "../engine/experiment-statistics.js";
import { summarizeOwnership } from "../engine/ownership-analysis.js";
import { runRollout } from "../engine/rollout-trial.js";
import { runFlow } from "../engine/studies/flow-study.js";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const directory = new URL("../../spec/experiments/", import.meta.url);
const rollout = "rollout-policy";
const ecosystem = "fragile-ecosystem";
const endless = "endless-pull-request";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const object = value => value && typeof value === "object" && !Array.isArray(value);
const map = (entries, fn) => Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, fn(value, key)]));
const mapKeys = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));

const pairedIncidents = {
  "trusted-maintainer": maintainerPair,
  "phishing-epidemic": epidemicPair,
  "blind-investigator": blindPair,
  "shared-build": sharedBuild,
};

const ecosystemMetrics = catalog.get(ecosystem).metrics;
const ecosystemDesign = { ...ecosystemRecipe, arms: { ...ecosystemRecipe.arms, ...ecosystemRecipe.sensitivityArms } };
const ecosystemPolicies = mapKeys(Object.keys(ecosystemDesign.arms), arm => ({ experiment: ecosystem, ...ecosystemDesign.arms[arm] }));

const endlessMetrics = catalog.get(endless).metrics;
const endlessLosses = ["totalCost", "effort", "maintenance", "escaped", "failed", "decisionMinutes", "leadMinutes", "beliefError"];

export function archivePath(id) {
  assert(typeof id === "string" && /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), "Expected YYYY-MM-DD-slug");
  return new URL(`${id}.json`, directory);
}

export function ecosystemMetadata(id, commit, workloads) {
  return {
    id, commit, node: process.version, question: ecosystemRecipe.question, seeds: ecosystemRecipe.seeds.map(String),
    policies: ecosystemPolicies, reference: ecosystemRecipe.reference, steps: ecosystemRecipe.steps,
    analysis: ecosystemRecipe.analysis, workloads,
  };
}

export function checkEcosystem(record) {
  const { id, commit, workloads } = record;
  const { node: _node, ...expected } = ecosystemMetadata(id, commit, workloads);
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(record[key], value, `Wrong ecosystem ${key}`);
  assert(Array.isArray(workloads) && workloads.length === ecosystemRecipe.seeds.length && workloads.every(Number.isInteger),
    "Invalid workload fingerprints");
  for (const columns of Object.values(record.measurements)) {
    assert.deepEqual(Object.keys(columns).sort(), [...ecosystemMetrics].sort(), "Wrong ecosystem endpoints");
    assert(ecosystemMetrics.every(k => Array.isArray(columns[k]) && columns[k].every(Number.isFinite)), "Invalid ecosystem observation");
  }
}

export function ecosystemReport(runs) {
  const { seed, draws } = ecosystemRecipe.analysis;
  const arms = Object.keys(runs);
  const means = mapKeys(arms, arm => mapKeys(ecosystemMetrics, k => mean(runs[arm].map(r => r.metrics[k]))));
  const comparisons = mapKeys(arms.filter(arm => arm !== "Manual"), arm => {
    const control = arm === ecosystemRecipe.reference ? "Manual" :
      arm === "Compatible declarations" ? "Exact declarations" : ecosystemRecipe.reference;
    const differences = mapKeys(ecosystemMetrics, k => {
      const values = runs[arm].map((row, i) => row.metrics[k] - runs[control][i].metrics[k]);
      const { count, mean: avg, median, q1, q3, p95 } = describe(values);
      return { n: count, delta: avg, median, q1, q3, p95, ci95: bootstrap(values, seed, draws), p: permutation(values, seed) };
    });
    return { control, differences };
  });
  return { means, comparisons };
}

function pairedEstimate(values, { seed, draws }) {
  const { count, mean: avg, median, q1, q3, p95 } = describe(values);
  return { n: count, delta: avg, median, q1, q3, p95, ci95: bootstrap(values, seed, draws), p: permutation(values, seed) };
}

export function endlessReport(runs, { reference, analysis } = endlessRecipe) {
  const arms = Object.keys(runs), alternatives = arms.filter(arm => arm !== reference);
  const means = mapKeys(arms, arm => mapKeys(endlessMetrics, k => mean(runs[arm].map(r => r.metrics[k]))));
  const comparisons = mapKeys(alternatives, arm => {
    assert.deepEqual(runs[arm].map(r => r.seed), runs[reference].map(r => r.seed), `Unmatched seeds ${arm}`);
    return mapKeys(endlessMetrics, k => pairedEstimate(runs[arm].map((r, i) => r.metrics[k] - runs[reference][i].metrics[k]), analysis));
  });
  const adjusted = holm(alternatives.map(arm => comparisons[arm].totalCost.p));
  alternatives.forEach((arm, i) => { comparisons[arm].totalCost.holm = adjusted[i]; });
  const completed = arms.filter(arm => runs[arm].every(({ metrics: m }) => m.open === 0 && !m.unresolved));
  const pareto = frontier(completed, arm => endlessLosses.map(k => means[arm][k]));
  // Compare only observed, matched policies. Never use a cheaper stalled run
  // or one with more failures as the counterfactual for a delivered decision.
  const tradeoffs = mapKeys(completed, arm => {
    const m = means[arm], discussion = m.effort / 60;
    const regret = runs[arm].map(({ metrics: row }, i) => {
      const peers = completed.map(key => runs[key][i].metrics).filter(p =>
        p.escaped <= row.escaped && p.failed <= row.failed && p.delivered >= row.delivered);
      return row.totalCost - Math.min(...peers.map(p => p.totalCost));
    });
    return {
      initialDiscussionShare: discussion / (discussion + m.firstCost),
      lifetimeDiscussionShare: discussion / m.totalCost,
      servedRequests: m.requests - m.failed,
      costRegret: mean(regret),
      engineeringAvoided: means[reference].cost - m.cost,
      maintenanceAvoided: means[reference].maintenance - m.maintenance,
      netMinutesSaved: means[reference].totalCost - m.totalCost,
    };
  });
  return { reference, analysis, means, comparisons, losses: endlessLosses, completed, pareto, tradeoffs };
}

export function rolloutPareto(means, policies) {
  const groups = group(Object.keys(means), name => policies[name].service, names => frontier(names, name => {
    const m = means[name];
    return [-m.value, m.queueHours, m.failed, m.operationalHours];
  }));
  return Object.values(groups).flat();
}

export function enterpriseComparisons(rows, { seeds, gates }) {
  const keys = ["cappedHours", "initialReviewHours", "merges", "escaped", "aic"];
  for (const arm of ["manual", "aw", "ranked", "combined"]) {
    assert(rows[arm]?.length === rows.manual.length && rows[arm].length > 1, `Incomplete ${arm} panel`);
    for (const [i, { seed, metrics }] of rows[arm].entries()) {
      assert.equal(seed, rows.manual[i].seed, `Unmatched ${arm} sprint`);
      assert(keys.every(k => Number.isFinite(metrics[k])) && metrics.merges > 0, `Missing ${arm} outcome: ${seed}`);
    }
  }
  const comparisons = {};
  for (const [base, arm] of [["manual", "aw"], ["manual", "ranked"], ["manual", "combined"], ["aw", "combined"]]) {
    const seed = `${seeds.statistics}:${base}:${arm}`;
    const pairs = rows[base].map(({ metrics }, i) => [metrics, rows[arm][i].metrics]);
    const effect = statistic => ({ delta: statistic(pairs), ci95: bootstrap(pairs, seed, 1000, .05, statistic) });
    const difference = (key, scale = 1) => effect(block => scale * mean(block.map(([a, b]) => b[key] - a[key])));
    const rate = (block, side) => 100 * sum(block.map(pair => pair[side].escaped)) / sum(block.map(pair => pair[side].merges));
    const changes = pairs.map(([a, b]) => b.cappedHours - a.cappedHours);
    comparisons[base === "aw" ? "combinedVsAW" : arm] = {
      base, arm, n: pairs.length, cappedHours: difference("cappedHours"), extraMerges: difference("merges", pairs.length),
      initialReviewHours: difference("initialReviewHours"), escapesPer100: effect(block => rate(block, 1) - rate(block, 0)),
      creditsPerPair: effect(block => mean(block.map(([, b]) => b.aic))),
      fasterPairs: changes.filter(x => x < 0).length, p: permutation(changes, seed, 4096),
    };
  }
  const effects = Object.values(comparisons);
  holm(effects.map(e => e.p)).forEach((adjustedP, i) => {
    const e = effects[i];
    e.adjustedP = adjustedP;
    e.failures = [];
    if (e.cappedHours.ci95[1] > -gates.minimumHoursSaved) e.failures.push("capped time");
    if (e.extraMerges.ci95[0] < gates.minimumExtraMerges) e.failures.push("deliveries");
    if (e.escapesPer100.ci95[1] > gates.maxExtraEscapesPer100) e.failures.push("escapes per 100");
    if (e.initialReviewHours.ci95[1] > gates.maxExtraInitialReviewHours) e.failures.push("initial review wait");
    if (e.creditsPerPair.ci95[1] > gates.maxMeanAicPerGroup) e.failures.push("AI credits");
    if (adjustedP > .05) e.failures.push("Holm-adjusted significance");
    e.passed = !e.failures.length;
  });
  return comparisons;
}

export function validateArchiveRecipe({ id, question, seeds, policies, reference, references = undefined }) {
  archivePath(id);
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

export function unpackArchiveRecord(record) {
  const experiment = validateArchiveRecipe(record);
  const { version, commit, node, seeds, policies, measurements } = record;
  assert.equal(version, 1, "Unsupported experiment version");
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.match(node, /^v\d+\.\d+\.\d+/);
  assert.deepEqual(Object.keys(measurements).sort(), Object.keys(policies).sort(), "Missing or unexpected policy");
  const metrics = Object.keys(measurements[record.reference]).sort();
  const selector = policies[record.reference].experiment;
  if (selector === ecosystem) checkEcosystem(record);
  const requiredCounts = selector === "security-campaigns" ? ["securityDebt", "verified", "customerExposure", "findings", "credits"] :
    selector === "campaign-portfolio" ? ["adoptions", "credits", "incidents", "alerts", "escaped"] :
    selector === "centralization-dividend" ? ["demand", "attempts", "useful", "incidents"] :
    selector === "trusted-maintainer" ? ["opportunities", "verified", "attributed", "merged", "cleanMerged", "customerMinutes"] :
    selector === "shared-build" ? ["repositories", "organizations", "customerMinutes", "backlog", "unresolved"] :
    selector === "blind-investigator" ? ["receipts", "passiveMinutes", "customerMinutes", "unnecessary", "unresolved"] :
    selector === "phishing-epidemic" ? ["reports", "recognized", "contained", "affected", "customerMinutes", "falseSuspicion"] :
    selector === "silent-dependency" ? ["breadth", "observedBreadth", "residual", "merged"] :
    selector === ecosystem ? ["opened", "merged", "incidents"] :
    selector === rollout ? ["exposed", "affected"] : ["merges", "escaped"];
  assert(requiredCounts.every(key => metrics.includes(key)), "Missing exposure or defect counts");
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
      const rowMetrics = map(columns, column => column[i]);
      for (const key of requiredCounts) assert(Number.isSafeInteger(rowMetrics[key]) && rowMetrics[key] >= 0, `Invalid ${arm}.${key}`);
      if (Object.hasOwn(pairedIncidents, selector) || [rollout, "silent-dependency"].includes(selector))
        return { seed, metrics: rowMetrics, experiment: selector };
      if (experiment) {
        assert(Number.isSafeInteger(rowMetrics.managedMerges) && rowMetrics.managedMerges >= 0 &&
          rowMetrics.managedMerges <= rowMetrics.merges, `Invalid ${arm}.managedMerges`);
        return { seed, metrics: rowMetrics, experiment };
      }
      return { seed, metrics: rowMetrics };
    });
  });
}

export function packArchiveRecord(metadata, runs) {
  const { seeds } = metadata;
  const measurements = map(runs, (rows, arm) => {
    assert.deepEqual(rows.map(row => row.seed), seeds, `Mismatched seed order for ${arm}`);
    const keys = Object.keys(rows[0].metrics).sort();
    for (const row of rows) assert.deepEqual(Object.keys(row.metrics).sort(), keys, `Inconsistent metrics for ${arm}`);
    return map(rows[0].metrics, (_value, key) => rows.map(row => row.metrics[key]));
  });
  const record = { version: 1, ...(validateArchiveRecipe(metadata) && { horizon: { ...horizon } }), ...metadata, measurements };
  unpackArchiveRecord(record);
  return record;
}

export function saveArchiveRecord(record) {
  unpackArchiveRecord(record);
  const selector = record.policies[record.reference].experiment;
  if (extensions.includes(selector)) assert.deepEqual(record.seeds, extensionSeeds(selector), "Expected the fixed exploratory seed panel");
  // Keep each numeric series on a single line for review in Git.
  const text = JSON.stringify(record, null, 2).replace(/\[\n(?: +(?:null|[-+\d.e]+),?\n)+ +\]/g,
    series => series.replace(/\s/g, ""));
  assert.deepEqual(JSON.parse(text), record);
  writeFileSync(archivePath(record.id), `${text}\n`, { flag: "wx" });
}

export function simulateArchiveRecipe({ policies, seeds }) {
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

export function loadArchiveRecord(id) {
  const record = read(archivePath(id));
  assert.equal(record.id, id);
  return record;
}

export function* listArchiveRecords() {
  for (const name of readdirSync(directory).filter(name => name.endsWith(".json")).sort()) {
    const record = loadArchiveRecord(name.slice(0, -5));
    unpackArchiveRecord(record);
    yield record;
  }
}

export function measureArchiveRecipe({ id, question, policies, reference, references = undefined, seeds }) {
  const recipe = { id, question, policies, reference, ...(references && { references }), seeds };
  const selector = validateArchiveRecipe(recipe);
  if (selector) assert.deepEqual(seeds, extensionSeeds(selector), "Expected the fixed exploratory seed panel");
  assert(!existsSync(archivePath(id)), `Experiment ${id} already exists`);
  const git = (...args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
  assert(!git("status", "--porcelain", "--", "scripts", "src/studies", "src/engine"), "Commit the study and engine before recording");
  const commit = git("rev-parse", "HEAD");
  return packArchiveRecord({ ...recipe, commit, node: process.version }, simulateArchiveRecipe(recipe));
}

export function replayArchiveRecord(record) {
  const selector = record.policies[record.reference].experiment;
  if (selector === "security-campaigns")
    return import("../../scripts/security-campaigns.mjs").then(async ({ securityRuns, securityReport, supplemental }) => {
      const runs = await securityRuns(record);
      assert.deepEqual(runs, unpackArchiveRecord(record), `${record.id}: security outcomes changed`);
      assert.deepEqual(securityReport(runs), record.report, `${record.id}: security comparisons changed`);
      assert.deepEqual(supplemental(), record.supplementary, `${record.id}: stress or evidence gates changed`);
    });
  if (selector === "campaign-portfolio")
    return import("../../scripts/campaign-portfolio.mjs").then(async ({ portfolioRuns, portfolioAnalysis }) => {
      const runs = await portfolioRuns(record);
      assert.deepEqual(runs, unpackArchiveRecord(record), `${record.id}: portfolio outcomes changed`);
      for (const [key, value] of Object.entries(portfolioAnalysis(runs)))
        assert.deepEqual(value, record[key], `${record.id}: ${key} changed`);
    });
  if (selector === "centralization-dividend")
    return import("../../scripts/centralization.mjs").then(async ({ ownershipRuns }) =>
      assert.deepEqual(await ownershipRuns(record), unpackArchiveRecord(record), `${record.id}: ownership outcomes changed`));
  if (selector === "npc-skills")
    return import("../../scripts/npc-skills.mjs").then(async ({ studySkills }) => {
      const { runs, address, traces } = await studySkills(record.seeds);
      assert.equal(address, record.address, "Skill library changed");
      assert.deepEqual(traces, record.traces, "Skill trace changed");
      assert.deepEqual(runs, unpackArchiveRecord(record), `${record.id}: skill outcomes changed`);
    });
  if (selector === "cost-of-automation")
    return import("../../scripts/cost-of-automation.mjs").then(async ({ automationRuns }) =>
      assert.deepEqual(await automationRuns(record), unpackArchiveRecord(record), `${record.id}: enterprise outcomes changed`));
  if (selector === "monday-morning")
    return import("../../scripts/monday-morning.mjs").then(async ({ mondayRuns }) =>
      assert.deepEqual(await mondayRuns(record), unpackArchiveRecord(record), `${record.id}: calendar outcomes changed`));
  if (selector === endless)
    return import("../../scripts/endless-pull-request.mjs").then(({ replayEndless }) =>
      replayEndless(record, unpackArchiveRecord(record)));
  if (selector === ecosystem)
    return import("../../scripts/fragile-ecosystem.mjs").then(({ replayEcosystem }) =>
      replayEcosystem(record, unpackArchiveRecord(record)));
  if (selector === "npc-cognition") {
    return import("../../scripts/study.mjs").then(async ({ study }) => {
      const trials = await study("npc-cognition", 2);
      const actual = map(record.policies, (_policy, arm) => trials.filter(row => row.arm === arm)
        .map(({ seed, state }) => ({ seed: String(seed), metrics: state })));
      assert.deepEqual(actual, unpackArchiveRecord(record), `${record.id}: cognition outcomes changed`);
    });
  }
  if (selector === "aiTrust")
    return import("../../scripts/ai-trust-study.mjs").then(({ replayAI }) => replayAI(record, unpackArchiveRecord(record)));
  if (selector === "enterprise-aw") {
    return import("../../scripts/enterprise-aw-study.mjs").then(({ enterprisePairs }) => {
      const rows = unpackArchiveRecord(record), pair = enterprisePairs(record);
      for (const [i, seed] of record.seeds.entries()) {
        const actual = pair(i);
        for (const arm of Object.keys(rows)) assert.deepEqual(actual[arm], rows[arm][i], `${record.id}: ${arm} / ${seed} changed`);
      }
    });
  }
  const rows = unpackArchiveRecord(record), actual = simulateArchiveRecipe(record);
  for (const [arm, runs] of Object.entries(rows)) {
    runs.forEach((row, i) => assert.deepEqual(actual[arm][i], row, `${record.id}: ${arm} / ${row.seed} changed`));
  }
}

export function recoveryReport(rows, policies, comparisons) {
  const distributions = map(rows, groupRows => map(groupRows[0].metrics, (_value, key) => {
    const { count, q1, median, q3, p95 } = describe(groupRows.map(row => row.metrics[key]));
    return { count, q1, median, q3, p95 };
  }));
  const interactions = {}, crossings = {};
  for (const [arm, { profile, runnerSlots, recovery }] of Object.entries(policies)) {
    const policy = recovery.policy;
    if (!comparisons[arm] || policy === "fail-fast") continue;
    const matched = (name, rule) => Object.keys(policies).find(key => policies[key].profile === name &&
      policies[key].runnerSlots === runnerSlots && policies[key].recovery.policy === rule);
    if (profile === "storm") {
      const matchedGroup = [matched("storm", "fail-fast"), arm, matched("normal", "fail-fast"), matched("normal", policy)];
      if (matchedGroup.every(Boolean)) interactions[arm] = contrast(...matchedGroup.map(key => rows[key]));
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
      interactions[factor] = Object.fromEntries([...new Set(values)].map(v => [v, effect(delta.filter((_d, i) => values[i] === v))]));
    }
    const summary = Object.fromEntries(["monolith", "module", "tiny", "dynamic"].map(name => {
      const a = arm(name);
      const bottleneck = m => {
        const costs = {
          ciQueue: m.runnerWait, reviewQueue: m.reviewWait, rework: m.rework,
          integration: m.integrationSeconds, planning: m.planning + m.handoffs,
        };
        return Object.keys(costs).sort((x, y) => costs[y] - costs[x])[0];
      };
      return [name, {
        median: describe(a.map(m => m.cappedLead)).median,
        joinP95: describe(a.map(m => m.joinWait)).p95,
        bottlenecks: counts(a.map(bottleneck)),
      }];
    }));
    report[design] = {
      summary, interactions, training, winner, transfer,
      withinFivePercent: fixed.filter(name => loss(name) <= loss(winner) * 1.05),
    };
  }
  return report;
}

export function showArchiveRecord(record) {
  const rows = unpackArchiveRecord(record), { measurements: _measurements, ...metadata } = record;
  const selector = record.policies[record.reference].experiment;
  if (selector === "security-campaigns") return metadata;
  if (selector === "campaign-portfolio")
    return { ...metadata, comparisons: campaignReport(rows, record.reference) };
  if (selector === "centralization-dividend")
    return { ...metadata, comparisons: summarizeOwnership(rows) };
  if (selector === "cost-of-automation")
    return { ...metadata, ...automationReport(rows, record.reference) };
  if (selector === endless) return { ...metadata, ...endlessReport(rows, record) };
  if (selector === ecosystem) return { ...metadata, ...ecosystemReport(rows) };
  if (selector === rollout) {
    const means = map(rows, scorecard);
    const comparisons = map(record.references, (base, arm) => contrast(rows[base], rows[arm]));
    const fixed = {};
    for (const [arm, { service }] of Object.entries(record.policies)) {
      const baseline = `${service}-fixed`;
      if (rows[baseline] && arm !== baseline && arm !== `${service}-immediate`)
        fixed[arm] = contrast(rows[baseline], rows[arm]);
    }
    return { ...metadata, means, comparisons, fixed, pareto: rolloutPareto(means, record.policies) };
  }
  if (selector === "enterprise-aw")
    return { ...metadata, means: map(rows, scorecard), comparisons: enterpriseComparisons(rows, record.design) };
  const comparisons = map(rows, (runs, arm) => {
    const base = record.references?.[arm] ?? record.reference;
    if (arm === base || (extensions.includes(runs[0].experiment) && !sameInputs(record.policies[arm], record.policies[base]))) return null;
    return contrast(rows[base], runs);
  });
  if (selector === "monday-morning") {
    const means = map(rows, scorecard);
    const candidates = Object.keys(means).filter(arm => !["incident", "rest", "holiday"].includes(record.policies[arm].policy));
    const efficient = frontier(candidates, arm => {
      const m = means[arm];
      return [-m.merges, m.escaped, m.pending, m.monday, m.credits, m.humanHours];
    });
    return { ...metadata, means, comparisons, efficient };
  }
  return {
    ...metadata,
    means: map(rows, scorecard),
    comparisons,
    ...(selector === "recovery-policy" && recoveryReport(rows, record.policies, comparisons)),
    ...(selector === "decomposition" && { decomposition: decompositionReport(rows) }),
    ...(extensions.includes(selector) && { screening: map(comparisons, comparison => deliveryScreen(selector, comparison)) }),
  };
}

// Compatibility named exports for historical scripts, workflows, and tests.
export {
  unpackArchiveRecord as unpack,
  packArchiveRecord as pack,
  saveArchiveRecord as saveExperiment,
  simulateArchiveRecipe as simulate,
  loadArchiveRecord as load,
  listArchiveRecords as archive,
  measureArchiveRecipe as measure,
  replayArchiveRecord as replay,
  showArchiveRecord as show,
};
