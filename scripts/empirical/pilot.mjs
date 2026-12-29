import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import protocol from "../../spec/empirical/intervention-protocol.json" with { type: "json" };
import template from "../../spec/empirical/pilot-example.json" with { type: "json" };
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { mean } from "../policy/statistics.mjs";
import { digest } from "./enterprise-validation.mjs";
import { implementation } from "./continuation.mjs";
import { arms, audit, byBlock, catalog, designPilot, designs, metrics, monitor, observational, readiness } from "./pilot-design.mjs";
import { collect, forecast } from "./pilot-forecast.mjs";
import { analyze, evaluate, rank } from "./pilot-analysis.mjs";
import { referenceOutcomes, referenceUnits, scenarios } from "./pilot-reference.mjs";

const revision = () => digest([implementation(), protocol, ...["pilot", "pilot-design", "pilot-forecast", "pilot-analysis",
  "pilot-reference", "interventions", "predictive", "predictive-reference", "predictive-fit", "predictive-report",
  "predictive-metrics", "predictive-baselines", "adequacy-panel", "../extension-design", "../playbook-study",
  "../../public/optimization-robust.js", "../../spec/empirical/predictive-protocol.json"].map(name =>
  readFileSync(new URL(name.endsWith(".js") || name.endsWith(".json") ? name : `${name}.mjs`, import.meta.url), "utf8"))]);
const seal = body => freeze({ fingerprint: digest(body), body });
const check = ({ fingerprint, body }) => {
  if (!body || digest(body) !== fingerprint || body.protocol !== protocol.protocol) throw Error("Changed pilot seal");
  return body;
};

export function example(design = "cluster", scenario = "benefit") {
  const s = { ...structuredClone(template), design, units: referenceUnits(10,
    ["pairs", "switchback"].includes(design) ? 2 : 3, scenario, metrics(template), template.baseline) };
  if (design !== "cluster") s.alternatives.pop();
  if (design === "switchback") Object.assign(s, { washout: 1, carryover: 1 });
  if (observational(design)) {
    s.estimand = "ATT";
    s.units.forEach((u, i) => Object.assign(u, { start: i % 3 ? null : 0, weight: i % 3 ? .5 : 0 }));
  }
  return s;
}

export function validation() {
  const results = [];
  for (const design of designs) for (const scenario of scenarios) {
    if (scenario === "pretrend" && !observational(design) || scenario === "carryover" && design !== "switchback") continue;
    const s = { ...example(design, scenario), secondary: ["effort", "reviews"], exclusion: true, monotonicity: true };
    const plan = designPilot(s);
    const invalid = ["pretrend", "carryover", "spillover", "confounded", "concurrent"].includes(scenario) ||
      scenario === "partial" && observational(design);
    for (const generator of ["constant", "queues"]) {
      const { truth, ...data } = referenceOutcomes(s, plan.assignment, scenario, protocol.seed + results.length, generator);
      const outcome = analyze(s, plan, data);
      const target = mean(byBlock(truth.filter(r => r.arm === 1)).map(b => mean(b.map(r => r.delta))));
      const observed = outcome.estimates?.[0].product.effect ?? null;
      const complier = outcome.estimates?.[0].product.complier?.effect ?? null;
      const adoptionCheck = scenario === "partial" && ["pairs", "cluster"].includes(design);
      results.push({ design, generator, scenario, target, observed, complier, status: outcome.status, reasons: outcome.reasons,
        passed: invalid ? observed === null : observed !== null && Math.abs(target - observed) <= .5 &&
          (!adoptionCheck || complier !== null && Math.abs(complier - 2 * target) <= .5) });
    }
  }
  return { protocol: protocol.protocol, criteria: protocol.criteria, results, passed: results.every(r => r.passed) };
}

function cohort(s) {
  return [...new Set(s.units.flatMap(u => [digest(["unit", u.id]), ...(u.repositories ?? []).map(r => digest(["repo", r]))]))];
}

function reserve(s, registry) {
  const used = new Set(registry.flatMap((e, i) => {
    const entry = check(e);
    if (!entry.cohort || digest(entry.previous) !== digest(registry.slice(0, i).map(r => r.fingerprint)))
      throw Error("Broken intervention registry chain");
    return entry.cohort;
  }));
  if (cohort(s).some(id => used.has(id))) throw Error("Cohort already used; reserve new independent units");
}

export function register(spec, history, registry = []) {
  const s = structuredClone(spec);
  const plan = designPilot(s);
  reserve(s, registry);
  if (s.confirmatory && !audit().supported.length) throw Error("Confirmation prohibited: No exact Phase 4 support");
  const { populations, draws } = forecast(s, history, plan);
  const assessments = readiness(s, populations);
  const reasons = [...plan.threats];
  if (draws.some(d => d.residualCarryover)) reasons.push("simulated carryover after washout");
  if (assessments.some(c => c.status !== "Supported")) reasons.push("No exact Phase 4 support");
  if (!plan.power.adequate) reasons.push("Insufficient independent blocks for planned power");
  if (observational(s.design)) reasons.push("Observational identification only");
  if (s.evidence === "simulated") reasons.push("Synthetic evidence only");
  if (s.model !== "portfolio") reasons.push("Native scenario, not a calibrated enterprise forecast");
  if (["wedge", "staggered", "switchback", "did"].includes(s.design))
    reasons.push("Timing transport unvalidated");
  const mode = reasons.length || s.confirmatory !== true ? "exploratory" : "confirmatory";
  if (s.confirmatory && mode !== "confirmatory") throw Error(`Confirmation prohibited: ${reasons.join("; ")}`);
  const ranking = rank(s, draws);
  if (!ranking.stable) reasons.push("No robust practical winner");
  reasons.push("Independent prospective replication required");
  return seal({ version: 1, protocol: protocol.protocol, node: process.version, revision: revision(),
    calibration: audit().fingerprint, registry: registry.map(r => r.fingerprint), s, plan, populations,
    draws, assessments, mode, ranking, reasons, criteria: protocol.criteria });
}

export function reveal(archive, data) {
  const body = check(archive), { s, plan, ranking, assessments, revision: model } = body;
  if (body.node !== process.version || model !== revision() || data.fingerprint !== archive.fingerprint)
    throw Error("Mismatched pilot registration or implementation");
  if (s.evidence === "prospective" && (typeof data.registration?.receipt !== "string" ||
      !data.registration.receipt.trim() || !Number.isFinite(data.registration.at) ||
      data.registration.at >= s.origin || data.registration.fingerprint !== archive.fingerprint))
    throw Error("Missing pre-deployment registration receipt");
  const report = evaluate(s, body, { ...data, rows: outcomeRows(s, data) });
  const links = [...plan.links, ...(data.links ?? [])];
  return { version: 1, kind: "intervention-aggregate", protocol: body.protocol, fingerprint: archive.fingerprint,
    model, calibration: body.calibration, evidence: s.evidence, design: s.design, estimand: s.estimand,
    primary: s.primary, mode: body.mode, power: plan.power, assessments, assumptions: s.assumptions,
    interference: Object.fromEntries([...new Set(links.map(l => l.channel))].map(channel =>
      [channel, links.filter(l => l.channel === channel).length])), ranking, ...report };
}

export function registryEntry(archive, data, previous = []) {
  const body = check(archive), { s } = body;
  reserve(s, previous);
  if (digest(previous.map(r => r.fingerprint)) !== digest(body.registry)) throw Error("Changed registry lineage");
  const report = reveal(archive, data);
  const study = digest([s.model, arms(s), s.design, s.primary, s.population, s.period, s.post, s.estimand,
    s.direction, s.minimumEffect, s.adoption, s.safety, s.unit]);
  const eligible = s.evidence === "prospective" && report.status === "estimated" && report.mode === "confirmatory" &&
    report.reasons.every(r => r === "Independent prospective replication required");
  const prior = previous.filter(r => r.body.study === study && r.body.eligible);
  return seal({ version: 1, protocol: body.protocol, study, cohort: cohort(s), eligible, report,
    previous: body.registry, specification: digest(s), outcomes: digest(data), registration: data.registration ?? null,
    replication: { eligiblePrior: prior.map(r => r.fingerprint), independentReviewRequired: true,
      minimum: protocol.minimumIndependentReplications, status: eligible ? "pending independent review" : "not established" } });
}

function collectRows(s, rows, before) {
  const seen = new Set();
  return rows.map(row => {
    const { values, receipts, repositories } = collect(s, row, before);
    if (repositories.some(repo => seen.has(repo))) throw Error("Overlapping unit receipts");
    for (const repo of repositories) seen.add(repo);
    if (before) return { ...row.unit, before: values, repositories, receipts };
    const u = s.units.find(u => u.id === row.id);
    if (digest(u?.repositories?.toSorted() ?? []) !== digest(repositories.toSorted()))
      throw Error("Changed experimental cohort");
    return { id: row.id, values, adoption: row.adoption, receipts };
  });
}

function outcomeRows(s, data) {
  return s.evidence === "simulated" ? data.rows : collectRows(s, data.rows, false);
}

function simulate(archive, scenario) {
  const { s, plan } = check(archive);
  if (s.evidence !== "simulated" || s.model !== "portfolio" || s.primary !== "product")
    throw Error("Reference outcomes require a synthetic product pilot");
  const { rows, flags, links } = referenceOutcomes(s, plan.assignment, scenario, protocol.seed, "queues");
  return { fingerprint: archive.fingerprint, rows, flags, links };
}

export function laboratory(archive) {
  return ["maintenance", "bottleneck", "heterogeneous", "benefit", "spillover"].map(scenario =>
    ({ scenario, ...reveal(archive, simulate(archive, scenario)) }));
}

export function pilotCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    out: { type: "string" }, history: { type: "string" }, registry: { type: "string" } } });
  const [op, file, second] = positionals;
  const read = path => JSON.parse(readFileSync(path, "utf8"));
  const emit = obj => writeFileSync(values.out, JSON.stringify(obj) + "\n", { flag: "wx", mode: 0o600 });
  if (!values.out) throw Error("Expected --out NEW_FILE");
  if (op === "audit") return emit(audit());
  if (op === "example") return emit(example(file));
  if (op === "catalog") return emit(catalog);
  if (op === "validate") {
    const report = validation();
    emit(report);
    if (!report.passed) throw Error("Independent causal reference failed; see validation report");
    return;
  }
  const input = read(file);
  const registry = values.registry ? read(values.registry) : [];
  if (op === "baseline") {
    if (input.authorized !== true) throw Error("Unauthorized pilot");
    return emit({ ...input, units: collectRows(input, read(second), true) });
  }
  if (op === "plan") {
    if (input.confirmatory && !audit().supported.length) throw Error("Confirmation prohibited: No exact Phase 4 support");
    return emit({ specification: input, ...designPilot(input), authorization: "Review only; no enrollment or deployment" });
  }
  if (op === "freeze") return emit(register(input, values.history && read(values.history), registry));
  const { s, plan } = check(input);
  if (op === "simulate") return emit(simulate(input, second));
  if (op === "lab") return emit(laboratory(input));
  if (op === "replay") {
    const replay = register(s, values.history && read(values.history), registry);
    if (input.fingerprint !== replay.fingerprint) throw Error("Forecast did not reproduce");
    return emit({ fingerprint: input.fingerprint, reproduced: true });
  }
  const data = read(second);
  if (data.fingerprint !== input.fingerprint) throw Error("Changed forecast registration");
  if (op === "monitor") return emit(monitor(s, plan, outcomeRows(s, data)));
  if (op === "reveal") return emit(reveal(input, data));
  if (op === "record") return emit([...registry, registryEntry(input, data, registry)]);
  throw Error("Unknown pilot command");
}
