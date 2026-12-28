import { readFile } from "node:fs/promises";
import { isMain } from "../src/is-main.mjs";
import { mean, quantile } from "./policy/statistics.mjs";
import { bootstrap } from "../src/engine/experiment-statistics.js";
import recipe from "../public/cracktro/studies/friday-release.json" with { type: "json" };

const metrics = ["customerMinutes", "unattended", "authorizationMinutes", "pending", "backlogGrowth",
  "monday", "mondayDrift", "unreleased", "deferredFixes", "humanHours", "overtime", "interruptions",
  "recoveryDebt", "deskMinutes", "operatorHours", "operatorWaitHours", "deployments", "batchSize",
  "uncontained", "unrecovered", "falseHolds", "fatigue", "followExposure", "followPending",
  "triggered", "detected", "acknowledged", "contained", "recovered", "detectionMinutes",
  "acknowledgementMinutes", "containmentMinutes", "recoveryMinutes", "recovery", "cleanPending",
  "cleanHumanHours", "cleanDeskMinutes"];
const labor = ["ordinaryDeployments", "displacedDeployments", "defensiveHours", "defensiveMinutes"];

function tails(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length < 100) return { p95: null, p99: null, cvar95: null };
  const mass = sorted.length * .05;
  const full = Math.floor(mass), fraction = mass - full;
  const upper = sorted.slice(sorted.length - full).reduce((sum, x) => sum + x, 0);
  return { p95: quantile(sorted, .95), p99: sorted.length >= 1000 ? quantile(sorted, .99) : null,
    cvar95: (upper + fraction * (sorted[sorted.length - full - 1] ?? 0)) / mass };
}

function phase(minute) {
  const local = 16 * 60 + minute;
  const day = (4 + Math.floor(local / 1440)) % 7, time = local % 1440;
  if (day >= 5) return "weekend";
  if (day === 4 && time >= 900) return "friday-after-cutoff";
  return time >= 540 && time < 1020 ? "weekday-working" : "weekday-off-hours";
}

function boundaries(minute) {
  const local = 16 * 60 + minute;
  const day = (4 + Math.floor(local / 1440)) % 7, time = local % 1440;
  if (day >= 5) return [];
  /** @type {[string, number][]} */
  const anchors = [["utc-09", 540], ["utc-17", 1020]];
  if (day === 4) anchors.push(["friday-15", 900]);
  return anchors.flatMap(([label, at]) => {
    const delta = time - at;
    return delta >= -60 && delta < 60 ? [`${label}-${delta < 0 ? "before" : "after"}`] : [];
  });
}

function strata(sample) {
  const groups = new Map();
  for (const state of sample) for (const incident of state.incidents) {
    const keys = [`source:${incident.kind}`, `severity:${incident.severity}`, `onset:${phase(incident.onset)}`,
      `discovery:${incident.detection < 0 ? "censored" : phase(incident.detection)}`];
    keys.push(...boundaries(incident.onset).map(boundary => `onset-boundary:${boundary}`));
    if (incident.detection >= 0)
      keys.push(...boundaries(incident.detection).map(boundary => `discovery-boundary:${boundary}`));
    for (const key of keys) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(incident);
    }
  }
  return Object.fromEntries([...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, incidents]) => {
    const complete = incidents.filter(incident => incident.recovery >= 0);
    const contained = incidents.filter(incident => incident.containment >= 0);
    return [key, { cases: incidents.length, censored: incidents.length - complete.length,
      contained: contained.length,
      meanObservedContainmentMinutes: mean(contained.map(incident => incident.containment - incident.onset)),
      meanObservedRecoveryMinutes: mean(complete.map(incident => incident.recovery - incident.onset)) }];
  }));
}

// Calendar policies can move release-triggered cases in or out of the
// measurement window. Never silently pair two different onset cohorts.
function matchedTiming(sample, reference, pilot) {
  const pairs = [], counts = { onlyHere: 0, onlyReference: 0 };
  for (const [i, state] of sample.entries()) {
    const baseline = new Map(reference[i].incidents.map(c => [c.id, c]));
    for (const c of state.incidents) {
      const b = baseline.get(c.id);
      if (!b) { counts.onlyHere++; continue; }
      if (c.scheduled !== b.scheduled || c.kind !== b.kind || c.severity !== b.severity ||
          c.kind === "infrastructure" && c.onset !== b.onset) throw new Error(`Unmatched Friday intake: ${c.id}`);
      baseline.delete(c.id);
      pairs.push([c, b]);
    }
    counts.onlyReference += baseline.size;
  }
  function difference(from, to, cohort = pairs) {
    const observed = cohort.filter(pair => pair.every(c => c[from] >= 0 && c[to] >= 0));
    return { pairs: observed.length,
      minutes: mean(observed.map(([c, b]) => (c[to] - c[from]) - (b[to] - b[from]))) };
  }
  const sentinel = pairs.filter(([c]) => c.id === "case-3-1");
  return { ...counts, common: pairs.length,
    ...(!pilot && { fridaySentinel: Object.fromEntries(["detection", "acknowledgement", "containment", "recovery"]
      .map(stage => [stage, difference("onset", stage, sentinel)])) }),
    releaseDelay: difference("scheduled", "onset", pairs.filter(([c]) => c.kind === "release")),
    discoveryDelay: difference("onset", "detection"), responseDelay: difference("detection", "containment"),
    repairAndVerification: difference("containment", "recovery") };
}

// Keep seed blocks intact; do not treat incidents within an enterprise as independent trials.
/** @param {{ steps: number, seeds: number[], arms: Record<string, { policy: string }> }} design */
export function summarizeFriday(rows, design = recipe, pilot = false) {
  const arms = Object.keys(design.arms), seen = new Map();
  const fields = pilot ? metrics : [...metrics, ...labor];
  for (const row of rows) {
    const key = JSON.stringify([row.arm, row.seed]);
    if (!arms.includes(row.arm) || !design.seeds.includes(row.seed) || row.position?.step !== design.steps ||
        JSON.stringify(row.config) !== JSON.stringify(design.arms[row.arm]) || seen.has(key))
      throw new Error(`Unexpected or duplicate Friday observation: ${key}`);
    if (fields.some(metric => !Number.isFinite(row.state?.[metric])))
      throw new Error(`Missing Friday observation: ${key}`);
    const incidents = row.state.incidents;
    if (!Array.isArray(incidents) || incidents.length !== row.state.triggered ||
        new Set(incidents.map(incident => incident.id)).size !== incidents.length ||
        incidents.some(incident => typeof incident.id !== "string" || !incident.id ||
          !["release", "infrastructure"].includes(incident.kind) || ![1, 2].includes(incident.severity) ||
          !Number.isFinite(incident.onset) || incident.onset < 0 ||
          !["detection", "recovery"].every(field => Number.isFinite(incident[field]) &&
            (incident[field] === -1 || incident[field] >= incident.onset))))
      throw new Error(`Invalid Friday incident cohort: ${key}`);
    seen.set(key, row.state);
  }
  if (seen.size !== arms.length * design.seeds.length) throw new Error("Missing matched Friday observations");
  if (!arms.includes("Continuous")) throw new Error("Missing continuous reference arm");
  const states = arm => design.seeds.map(seed => seen.get(JSON.stringify([arm, seed])));
  return {
    kind: pilot ? "exploratory synthetic comparison" : "matched synthetic comparison",
    units: "One independent seed is one enterprise block; differences are arm minus named reference.",
    tailLimit: "p95 and CVaR95 require at least 100 blocks; p99 requires at least 1000.",
    blocks: design.seeds.length,
    arms: Object.fromEntries(arms.map(arm => {
      const comparator = arm === "Emergency repair exemption" && arms.includes("Friday cutoff") ? "Friday cutoff" : "Continuous";
      const sample = states(arm), reference = states(comparator);
      const outcomes = Object.fromEntries(fields.map(metric => {
        const values = sample.map(state => state[metric]);
        const differences = values.map((value, i) => value - reference[i][metric]);
        const paired95 = differences.length > 1 && differences.every(d => d === differences[0]) ?
          [differences[0], differences[0]] : bootstrap(differences, "friday-registered-v1", 2000);
        return [metric, { mean: mean(values), pairedDifference: mean(differences), paired95, ...tails(values) }];
      }));
      const stageMinutes = Object.fromEntries(Object.entries({
        detection: "detected", acknowledgement: "acknowledged", containment: "contained", recovery: "recovered",
      }).map(([stage, field]) => {
        const count = sample.reduce((n, s) => n + s[field], 0);
        return [stage, { count, censored: sample.reduce((n, s) => n + s.triggered, 0) - count,
          observedMean: count ? sample.reduce((n, s) => n + s[`${stage}Minutes`], 0) / count : null }];
      }));
      return [arm, Object.assign(outcomes, { reference: comparator, stageMinutes, strata: strata(sample),
        matchedTiming: matchedTiming(sample, reference, pilot) })];
    })),
  };
}

if (isMain(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/friday-release.mjs observations.jsonl|archive.json");
  const text = await readFile(process.argv[2], "utf8");
  let rows, pilot = false;
  if (process.argv[2].endsWith(".json")) {
    const archive = JSON.parse(text);
    pilot = archive.kind === "exploratory-prototype-not-registered";
    if (archive.version !== 1 || !pilot && archive.kind !== "friday-registered-v1" ||
        !/^[0-9a-f]{40}$/.test(archive.commit) || !Array.isArray(archive.observations))
      throw new Error("Invalid Friday archive");
    rows = archive.observations;
  } else rows = text.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
  const design = pilot ? { ...recipe, seeds: [7, 19, 31, 42, 59, 71, 83, 97] } : recipe;
  console.log(JSON.stringify(summarizeFriday(rows, design, pilot), null, 2));
}
