import { createHash } from "node:crypto";
import { attemptIdentity, selectWorkload, validateWorkloadRecord, workloadTime } from "../../public/cracktro/studies/offline-workload.js";
import { validationStudyError } from "./definitions.mjs";

/** Create a portable, opt-in variant; never load a runtime or contact gh-cao. */
export function createWorkloadStudy(input) {
  try {
    return importWorkload(input);
  } catch (error) {
    throw validationStudyError(`Offline workload: ${error.message}`);
  }
}

function importWorkload(input) {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  check(input && typeof input.id === "string" && /^[a-z][a-z0-9-]{0,47}$/.test(input.id),
    "Expected a distinct study id");
  check(Array.isArray(input.sources) && input.sources.length > 0 && input.sources.length <= 64,
    "Expected 1..64 offline JSONL sources (one per paired seed)");
  const filters = { multiJobOnly: true, ...input.filters };
  check(input.filters === undefined || input.filters && typeof input.filters === "object" && !Array.isArray(input.filters),
    "Invalid filters");
  check(Object.keys(filters).every(key => ["from", "until", "multiJobOnly"].includes(key)) &&
    typeof filters.multiJobOnly === "boolean", "Invalid filters");
  if (filters.from !== undefined) workloadTime(filters.from);
  if (filters.until !== undefined) workloadTime(filters.until);
  if (filters.from && filters.until) check(workloadTime(filters.from) < workloadTime(filters.until), "Empty arrival window");
  const horizonSeconds = input.horizonSeconds ?? 14400;
  check(Number.isFinite(horizonSeconds) && horizonSeconds > 0 && horizonSeconds <= 604800, "Invalid horizonSeconds (0..604800]");
  const capacities = input.capacities ?? [1, 2, 3, 4, 6, 8];
  check(Array.isArray(capacities) && capacities.length > 0 && capacities.length <= 16 &&
    capacities.every(n => Number.isSafeInteger(n) && n > 0 && n <= 10000) &&
    new Set(capacities).size === capacities.length, "Invalid distinct runner capacities");
  check(input.includeBaseline === undefined || typeof input.includeBaseline === "boolean", "Invalid includeBaseline");
  let bytes = 0, attempts = 0, jobs = 0;
  const seeds = new Set();
  const sources = input.sources.map(source => {
    check(source && typeof source.jsonl === "string" && /^[0-9a-f]{40}$/.test(source.sourceRevision),
      "Each source needs JSONL and a full sourceRevision");
    bytes += Buffer.byteLength(source.jsonl);
    check(bytes <= 32 * 1024 * 1024, "Workload inputs exceed 32 MiB");
    const lines = source.jsonl.trimEnd().split("\n");
    check(lines.length > 0 && (attempts += lines.length) <= 20000, "Workload inputs exceed 20000 attempts");
    const identities = new Set();
    const records = lines.map((line, index) => {
      let record;
      try { record = validateWorkloadRecord(JSON.parse(line)); }
      catch (error) { throw new Error(`line ${index + 1}: ${error.message}`); }
      jobs += record.jobs.length;
      check(jobs <= 100000, "Workload inputs exceed 100000 jobs");
      const identity = JSON.stringify(attemptIdentity(record));
      check(!identities.has(identity), `Duplicate attempt ${identity}`);
      identities.add(identity);
      return record;
    });
    const first = records[0];
    check(records.every(r => r.scenario === first.scenario && r.scenario_seed === first.scenario_seed && r.as_of === first.as_of),
      "A source must contain one scenario, seed and as_of");
    check(!seeds.has(first.scenario_seed), "Supply one source per distinct paired seed");
    seeds.add(first.scenario_seed);
    if (source.scenario !== undefined) {
      check(source.scenario && source.scenario.name === first.scenario &&
        source.scenario.seed === first.scenario_seed && source.scenario.history?.as_of === first.as_of,
      "Supplied scenario does not match the export");
    }
    const { selected, exclusions, counts } = selectWorkload(records, filters);
    check(selected.length > 0,
      `No supported attempts selected for seed ${first.scenario_seed}: ${JSON.stringify(counts)}`);
    const provenance = {
      schema: first.schema, schemaVersion: first.schema_version,
      generator: first.generator, generatorVersion: first.generator_version,
      sourceRevision: source.sourceRevision,
      sourceVerification: "caller-supplied revision; digest identifies input bytes, not exporter authenticity",
      scenario: source.scenario ?? { name: first.scenario, seed: first.scenario_seed, history: { as_of: first.as_of } },
      scenarioCompleteness: source.scenario ? "supplied" : "exported-identity-only",
      seed: first.scenario_seed, digest: createHash("sha256").update(source.jsonl).digest("hex"),
      filters, inputAttempts: records.length, selectedAttempts: selected.length,
      excludedAttempts: exclusions.length, exclusionCounts: counts, exclusions,
    };
    return { records: selected, provenance };
  });
  const workload = JSON.stringify({ version: 1, horizonSeconds, sources });
  const arms = Object.fromEntries(capacities.flatMap(capacity => ["github", "fifo"].flatMap(policy =>
    [false, ...(input.includeBaseline ? [true] : [])].map(agentOnly =>
      [`${agentOnly ? "Agent only" : "Chains"} / ${policy} / ${capacity}`, {
        capacity, policy, fidelity: "job", repos: 1, demand: 1, amplification: 0, workload, agentOnly,
      }]))));
  check(Object.keys(arms).length * sources.length <= 4096, "Workload design exceeds 4096 trials");
  check(Buffer.byteLength(workload) * Object.keys(arms).length * sources.length <= 128 * 1024 * 1024,
    "Planned replay payloads exceed 128 MiB; use fewer capacities or a narrower arrival window");
  return {
    id: input.id, template: "actions-capacity", steps: 1,
    seeds: [...seeds], arms,
    question: "How do matched offline GitHub history workloads compete for shared Actions runners?",
    hypothesis: "Scheduling policies may trade ready-job wait against workflow elapsed time; synthetic replay alone cannot establish real-world accuracy.",
    budget: { maxTrials: Math.max(128, Object.keys(arms).length * sources.length) },
  };
}
