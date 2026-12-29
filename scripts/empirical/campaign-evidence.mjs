import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { isMain } from "../../src/is-main.mjs";
import { mean } from "../../src/engine/experiment-statistics.js";
import { asOf, hour, ingest } from "./receipts.mjs";
import { caoAttempt, uasAttempt } from "./recovery.mjs";
import { calibrate } from "./calibration.mjs";
import { performance } from "./adequacy-metrics.mjs";
import { campaignPrefix, projectBatch } from "./twin-evidence.mjs";
import { abc, globalSensitivity, historyMatch, posterior } from "./inference.mjs";

const identities = ["campaign", "operation", "workflow", "worker", "target", "evidence", "outcome", "opportunity"];
const rates = ["discovered", "selected", "dispatched", "executed", "noop", "accepted", "recurrent", "remediated"];
const measures = ["credits", "reviewHours", "maintenanceHours"];

// Join only explicit attempt keys. Neither session shutdown nor an issue
// number is evidence of engineering adoption. Never copy arbitrary payloads.
export function campaignEvidence(input, secret) {
  if (input.version === 2) {
    if (input.authorized !== true) throw Error("Expected authorized twin export v2");
    return campaignPrefix(input.exports.map(batch => projectBatch(batch, secret)), input.until);
  }
  if (input.version !== 1 || input.authorized !== true) throw Error("Expected authorized offline export v1");
  const until = hour(input.until);
  const store = ingest(input.batches, secret);
  const history = asOf(store, until);
  if (history.conflicts.length) throw Error("Conflicting run receipts");
  const key = (...parts) => createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex").slice(0, 32);
  const execution = r => key("attempt", r.repo.toLowerCase(), r.run, r.number);
  const attempts = new Map(), observations = new Map();
  for (const batch of input.batches) {
    if (!["cao", "uas"].includes(batch.source)) throw Error("Expected Activity or UAS batch");
    for (const record of batch.attempts ?? batch.recordings) {
      const info = batch.source === "uas" ? record.find(e => e.type === "workflow.info") : null;
      const row = info ? uasAttempt(record) : caoAttempt(record);
      if (hour(info?.observedAt ?? record.observedAt ?? batch.observedAt) > until || row.started / 3600000 > until) continue;
      const id = execution(row);
      const sources = attempts.get(id) ?? new Set();
      sources.add(batch.source);
      attempts.set(id, sources);
    }
  }
  for (const row of input.dashboard) {
    if (hour(row.observedAt) > until) continue;
    if (!row.operation || !row.campaign || !row.target || !row.worker) throw Error("Incomplete dashboard identity");
    const entry = {};
    for (const k of identities) {
      if (row[k] != null && (typeof row[k] !== "string" || !row[k])) throw Error(`Invalid ${k} key`);
      entry[k] = row[k] == null ? null : key(k, row[k]);
    }
    if (row.run != null || row.attempt != null) {
      if (typeof row.repository !== "string" || !row.repository || !Number.isSafeInteger(row.attempt) || row.attempt < 1 ||
        !(typeof row.run === "string" && row.run || Number.isSafeInteger(row.run))) throw Error("Incomplete attempt identity");
      entry.execution = execution({ repo: row.repository, run: String(row.run), number: row.attempt });
      entry.sources = [...(attempts.get(entry.execution) ?? [])];
    }
    const id = key("decision", entry.campaign, entry.operation, entry.worker, entry.target, entry.opportunity, entry.execution);
    for (const k of [...rates, ...measures]) {
      if (row[k] != null && (rates.includes(k) ? typeof row[k] !== "boolean" : !Number.isFinite(row[k]) || row[k] < 0))
        throw Error(`Invalid ${k} measurement`);
      entry[k] = row[k] == null ? null : Number(row[k]);
    }
    if (entry.sources?.length) {
      if (entry.executed === 0) throw Error("Contradictory execution receipt");
      entry.executed = 1;
    }
    if (observations.has(id) && JSON.stringify(observations.get(id)) !== JSON.stringify(entry))
      throw Error("Conflicting dashboard records");
    observations.set(id, entry);
  }
  const rows = [...observations.values()];
  const linked = new Set(rows.map(r => r.execution).filter(Boolean));
  const groups = new Map();
  for (const r of rows) if (r.opportunity) {
    const found = groups.get(r.opportunity) ?? new Set();
    found.add(r.campaign);
    groups.set(r.opportunity, found);
  }
  const summaries = Object.fromEntries([...rates, ...measures].map(k => {
    const units = new Map();
    for (const row of rows) {
      const id = k === "credits" || k === "noop" ? row.execution ?? row : row;
      if (units.get(id) != null && row[k] != null && units.get(id) !== row[k])
        throw Error(`Conflicting ${k} for one execution`);
      units.set(id, row[k] ?? units.get(id));
    }
    const values = [...units.values()].filter(v => v != null);
    return [k, { estimate: mean(values), observed: values.length, missing: units.size - values.length }];
  }));
  const overlap = mean([...groups.values()].map(g => Number(g.size > 1)));
  summaries.overlap = { estimate: overlap, observed: groups.size, missing: rows.filter(r => !r.opportunity).length };
  return { rows, summaries, attempts: attempts.size, unlinked: [...attempts.keys()].filter(k => !linked.has(k)).length,
    overlap,
    unidentified: ["never-observed demand", "counterfactual deliveries", "causal attribution", "uncensored lifetime value"] };
}

export function calibrateCampaigns(evidence, design, simulate, validation) {
  if (design.study === "twin") {
    const history = historyMatch(design, evidence, simulate);
    const result = abc(design, evidence, history, simulate);
    const population = result.status === "complete" ? posterior(result.particles, design.parameters) : null;
    return { status: result.status, population, attempts: result.attempts,
      waves: history.waves.map(({ retained, priorVolume }) => ({ retained, priorVolume })),
      convergence: result.populations.map(({ particles, ...summary }) => ({ ...summary,
        discrepancies: particles.toSorted((a, b) => a.distance - b.distance)[0].evidence })),
      sensitivity: globalSensitivity(design, history), decision: "abstain" };
  }
  const observed = Object.entries(evidence.summaries).filter(([, r]) => r.observed > 0);
  const fit = calibrate({ ...design, evaluate(parameters) {
    const prediction = simulate(parameters);
    return Object.fromEntries(observed.map(([k, r]) =>
      [k, Math.abs(prediction[k] - r.estimate) / Math.max(1, r.estimate)]));
  } });
  return { fit, adequacy: validation ? performance(validation.samples, validation.actual) : null,
    decision: "abstain: observational calibration does not identify intervention effects" };
}

if (isMain(import.meta.url)) {
  const result = campaignEvidence(JSON.parse(readFileSync(process.argv[2], "utf8")), process.env.REPOTOWN_STUDY_KEY);
  console.log(JSON.stringify(result));
}
