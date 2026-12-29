import phase4 from "../../public/calibration-predictive.json" with { type: "json" };
import protocol from "../../spec/empirical/intervention-protocol.json" with { type: "json" };
import { seedFor } from "../../public/forecast/sampling.js";
import { group, mean, shuffled } from "../policy/statistics.mjs";
import { extensionDesign } from "../extension-design.mjs";
import { applicability } from "./predictive-report.mjs";

export const designs = ["cluster", "pairs", "staggered", "wedge", "switchback", "did", "synthetic"];
export const observational = design => ["did", "synthetic"].includes(design);
export const hazards = ["sharedInfrastructure", "spillovers", "anticipation", "concurrentChanges", "confounders"];
export const channels = ["reviewers", "runners", "dependencies", "communication"];
export const metrics = s => [s.primary, ...s.secondary];
export const arms = s => [s.control, ...s.alternatives];
export const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
export const byBlock = rows => Object.values(group(rows, r => r.block, xs => xs));
const named = v => typeof v === "string" && v.trim().length;
const integer = (v, low, high) => Number.isSafeInteger(v) && v >= low && v <= high;
const unique = xs => new Set(xs).size === xs.length;
const rate = v => Number.isFinite(v) && v >= 0 && v <= 1;

export function audit() {
  const cells = phase4.summaries.flatMap(s => [s, ...s.regimes].flatMap(row =>
    Object.values(row.metrics).map(m => m.assessment)));
  return { fingerprint: phase4.fingerprint, evidence: phase4.evidence, cells,
    supported: cells.filter(c => c.status === "Supported"), limitations: phase4.limitations };
}

export function readiness(s, populations) {
  const { cells } = audit();
  return populations.flatMap(({ archetype, scope, coverage, regime, stratum }) =>
    [s.primary, ...s.safety.map(r => r.metric)].map(target => {
      const h = s.period * s.post;
      const match = cells.find(c => c.target === target && c.h === h && c.scope === scope &&
        c.mode === "generated" && c.archetype === archetype && c.coverage === coverage && c.regime === regime);
      return { stratum, ...match ?? applicability({ target, h, archetype, scope, coverage, regime,
        category: "forecast", mode: "generated" }, null) };
    }));
}

// These are study controls, never workflow frontmatter or a grant of permissions.
export const catalog = {
  portfolio: { policy: ["current", "local", "shared", "capacity", "delegate", "consolidate", "retire"],
    routing: "fraction", approvals: [1, 2, 3] },
  cao: { policy: ["human", "local", "random", "round-robin", "evidence", "capacity"],
    every: "hours", concurrency: "workers", dispatches: "workers", outstanding: "workers", reviewers: "people" },
  decomposition: { policy: Object.keys(extensionDesign("decomposition").policies) },
  "recovery-policy": { policy: Object.keys(extensionDesign("recovery-policy").policies) },
};

function validatePolicy(s, arm) {
  const schema = catalog[s.model];
  if (!schema || !named(arm.id) || !named(arm.mechanism) || !Object.hasOwn(schema, "policy") ||
      Object.keys(arm).some(k => !["id", "mechanism"].includes(k) && !Object.hasOwn(schema, k)) ||
      Object.entries(schema).some(([k, v]) => Array.isArray(v) ? !v.includes(arm[k]) :
        v === "fraction" ? !rate(arm[k]) : !integer(arm[k], 1, v === "people" ? 5 : 100)))
    throw Error("Invalid intervention or unsupported control");
  const needed = ["workflow-write"];
  if (arm.approvals !== s.control.approvals) needed.push("rules-admin");
  if (s.model === "cao" || arm.policy === "shared" || s.control.policy === "shared") needed.push("organization-install");
  if (s.model === "portfolio" && arm.policy === "capacity" || arm.reviewers !== s.control.reviewers) needed.push("staff-allocation");
  if (arm.policy.endsWith("-routed")) needed.push("approved-model");
  const { authority, constraints } = s;
  if (needed.some(k => !authority.includes(k)) || arm.approvals < constraints.minimumApprovals ||
      arm.concurrency > constraints.maxConcurrency || !constraints.allowedPolicies.includes(arm.policy))
    throw Error("Missing administrative authority or policy outside implementation constraints");
}

export function designPilot(s) {
  const { units, design, baseline, post, risks, constraints, power } = s;
  if (s.version !== 2 || ![s.id, s.population, s.unit, s.rollback, s.hypothesis].every(named) ||
      !["simulated", "retrospective", "prospective"].includes(s.evidence) ||
      s.evidence !== "simulated" && (s.authorized !== true || observational(design) !== (s.evidence === "retrospective")) ||
      !designs.includes(design) || !Number.isSafeInteger(s.seed) || !Number.isFinite(s.origin) ||
      !integer(baseline, 3, 365) || !integer(post, 1, 84) || !integer(s.period, 24, 2016) || s.period % 24 ||
      !rate(s.adoption) || !Array.isArray(s.adoptionStress) || !s.adoptionStress.every(rate) ||
      !["ITT", "ATT"].includes(s.estimand) || observational(design) !== (s.estimand === "ATT") ||
      !["max", "min"].includes(s.direction) || !Number.isFinite(s.minimumEffect) || s.minimumEffect <= 0 ||
      ["outcomes", "observations", "results", "truth", "predictions", "rows"].some(k => Object.hasOwn(s, k)) ||
      !Number.isFinite(s.preFitLimit) || s.preFitLimit < 0 || ![.8, .9].includes(power?.target) ||
      !Number.isFinite(power.blockSD) || power.blockSD <= 0 || s.stop !== "fixed-or-safety" ||
      !Array.isArray(s.authority) || !integer(constraints?.minimumApprovals, 1, 3) ||
      !integer(constraints.maxConcurrency, 1, 100) || !Array.isArray(constraints.allowedPolicies) ||
      !hazards.every(k => Array.isArray(risks?.[k]) && risks[k].every(named)) ||
      !Array.isArray(s.assumptions) || !s.assumptions.length || !s.assumptions.every(named) ||
      !Array.isArray(s.secondary) || !unique(metrics(s)) || !metrics(s).every(named) ||
      !s.safety?.length || s.safety.some(r => !metrics(s).includes(r.metric) || !Number.isFinite(r.maximum)) ||
      !s.alternatives?.length || !unique(arms(s).map(a => a.id)) ||
      !units?.length || !unique(units.map(u => u.id)) || units.some(u =>
        ![u.id, u.block, u.stratum].every(named) || !channels.every(k => Array.isArray(u[k]) && u[k].every(named)) ||
        Object.keys(u).some(k => !["id", "block", "stratum", "before", "start", "weight", "receipts", "repositories", ...channels].includes(k)) ||
        metrics(s).some(k => u.before?.[k]?.length !== baseline || !u.before[k].every(Number.isFinite))))
    throw Error("Invalid pilot specification, authorization or baseline");
  for (const arm of arms(s)) validatePolicy(s, arm);
  if (s.model === "recovery-policy" && arms(s).some(a => a.policy.split("-").slice(0, 2).join() !==
      s.control.policy.split("-").slice(0, 2).join())) throw Error("Do not change recovery workload or runner pool");
  if (s.model === "decomposition" && arms(s).some(a => a.policy.split("-")[0] !== s.control.policy.split("-")[0]))
    throw Error("Do not change task budget or deadline");
  const multi = design === "cluster";
  if (!multi && s.alternatives.length !== 1 || ["staggered", "wedge", "switchback"].includes(design) && post < 2 ||
      design === "switchback" && (!integer(s.washout, 0, post) || !integer(s.carryover, 0, post) || post < 2 * (s.washout + 1)))
    throw Error("Invalid number of arms, waves or washout periods");
  const threats = hazards.filter(k => risks[k].length);
  if (s.evidence !== "simulated" && (units.some(u => !u.repositories?.length || !named(u.receipts)) ||
      !unique(units.flatMap(u => u.repositories))))
    throw Error("Expected authorized baseline receipt identities");
  if (design === "switchback" && s.carryover > s.washout) threats.push("carryover");
  const links = [];
  for (const channel of channels) {
    const seen = new Map();
    for (const u of units) for (const key of u[channel]) {
      if (seen.has(key) && seen.get(key) !== u.id) links.push({ channel, from: seen.get(key), to: u.id });
      seen.set(key, u.id);
    }
  }
  if (links.length) threats.push("interference: cluster connected units before randomization");
  const components = new Map(units.map(u => [u.id, new Set([u.id])]));
  for (const { from, to } of links) {
    const target = components.get(to);
    for (const id of components.get(from)) {
      target.add(id);
      components.set(id, target);
    }
  }
  const isolationGroups = [...new Set(components.values())].map(ids => [...ids]);
  const blocks = byBlock(units);
  if (new Set(Object.values(group(blocks, b => b[0].stratum, xs => xs.length))).size !== 1)
    throw Error("Balance independent blocks across forecast strata");
  const assignment = blocks.flatMap(rows => {
    const order = shuffled(rows, seedFor(s.seed, rows[0].block));
    if (rows.length < arms(s).length || multi && rows.length % arms(s).length ||
        design === "switchback" && rows.length % 2 ||
        design === "pairs" && rows.length !== 2 || ["staggered", "wedge"].includes(design) && rows.length < 3 ||
        !rows.every(u => u.stratum === rows[0].stratum)) throw Error("Incomplete or mixed-stratum block");
    if (observational(design) && (!rows.some(u => u.start === null) ||
        !rows.some(u => integer(u.start, 0, post - 1)) ||
        rows.some(u => u.start !== null && !integer(u.start, 0, post - 1))))
      throw Error("Expected untreated donors and prespecified onset");
    if (design === "synthetic") {
      const weights = rows.filter(u => u.start === null).map(u => u.weight);
      if (!weights.every(rate) || Math.abs(weights.reduce((a, b) => a + b) - 1) > 1e-8)
        throw Error("Expected frozen convex donor weights");
    }
    return order.map((u, i) => {
      let start = i % arms(s).length ? 0 : null;
      if (observational(design)) start = u.start;
      if (design === "staggered") start = i === 0 ? null : Math.floor((i - 1) * post / (rows.length - 1));
      if (design === "wedge") start = Math.round(i * (post - 1) / (rows.length - 1));
      const sequence = series(post, t => design === "switchback" ?
        (i + Number(t >= Math.floor(post / 2))) % 2 : Number(start !== null && t >= start) * (multi ? i % arms(s).length : 1));
      return { id: u.id, block: u.block, stratum: u.stratum, sequence };
    });
  });
  // Normal planning approximation for the SD of an independent block contrast.
  const z = 1.96 + (power.target === .8 ? .842 : 1.282);
  const mde = z * power.blockSD / Math.sqrt(blocks.length);
  const required = Math.max(protocol.minimumBlocks, Math.ceil((z * power.blockSD / s.minimumEffect) ** 2));
  return { assignment, links, isolationGroups, threats,
    power: { ...power, mde, required, blocks: blocks.length, adequate: blocks.length >= required },
    start: s.origin, baselineStart: s.origin - baseline * s.period, end: s.origin + post * s.period };
}

export function eligiblePeriod(s, t) {
  if (s.design !== "switchback") return true;
  const split = Math.floor(s.post / 2);
  return t >= s.washout && (t < split || t >= split + s.washout);
}

export function controlsAt(design, block, t, units) {
  const synthetic = design === "synthetic";
  const donors = block.filter(a => synthetic ? !a.sequence.some(Boolean) : !a.sequence[t]);
  return donors.map(a => ({ ...a, weight: synthetic ? units.get(a.id).weight : 1 / donors.length }));
}

export function monitor(s, plan, rows, final = false) {
  const n = rows[0]?.adoption?.length;
  if (!integer(n, 1, s.post) || final && n !== s.post || rows.length !== plan.assignment.length ||
      !unique(rows.map(r => r.id))) throw Error("Missing or duplicate pilot periods or units");
  const violations = [], assigned = [], controls = [];
  for (const { id, sequence } of plan.assignment) {
    const row = rows.find(r => r.id === id);
    if (!row || row.adoption.length !== n || !row.adoption.every(rate) ||
        metrics(s).some(k => row.values[k]?.length !== n || !row.values[k].every(Number.isFinite)))
      throw Error("Missing or invalid outcome or compliance series");
    row.adoption.forEach((v, t) => {
      (sequence[t] ? assigned : controls).push(v);
      for (const { metric, maximum } of s.safety) if (row.values[metric][t] > maximum)
        violations.push({ id, t, metric, value: row.values[metric][t], maximum });
    });
  }
  return { periods: n, assigned: mean(assigned), controls: mean(controls), violations,
    action: violations.length ? `Stop for human review: ${s.rollback}` : n === s.post ? "Fixed endpoint" : "Continue monitoring" };
}
