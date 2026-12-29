import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import pilotProtocol from "../../spec/empirical/intervention-protocol.json" with { type: "json" };
import evidence from "../../public/research/evidence.json" with { type: "json" };
import { research, syntheticGrader } from "../../public/research/campaign.js";
import { defaults, protocol } from "../../public/research/design.js";
import { checkOutcome, designs, forecastManifest, panel, policies } from "../../public/research/enterprise.js";
import { simultaneous } from "../../public/research/information.js";
import { campaignMeasurements } from "../../public/optimization.js";
import { revision, withCheckpoint } from "../optimize.mjs";
import { digest } from "./enterprise-validation.mjs";
import { prepare, workerRevision } from "./research-evidence.mjs";
import { benchmark } from "./research-benchmark.mjs";
import { audit } from "./pilot-design.mjs";

const read = file => JSON.parse(readFileSync(file, "utf8"));
const write = (file, data) => writeFileSync(file, JSON.stringify(data) + "\n", { flag: "wx", mode: 0o600 });
const source = () => digest([revision().split(" · ").slice(1), ...["research", "research-evidence", "research-benchmark"]
  .map(name => readFileSync(new URL(`./${name}.mjs`, import.meta.url), "utf8"))]);

function provenance(registry) {
  const previous = [], cohorts = new Set();
  for (const { fingerprint, body } of registry) {
    if (!body || body.version !== 1 || body.protocol !== pilotProtocol.protocol ||
        digest(body) !== fingerprint || digest(body.previous) !== digest(previous) ||
        !body.cohort?.length || body.cohort.some(key => cohorts.has(key))) throw Error("Invalid or overlapping pilot registry");
    previous.push(fingerprint);
    for (const key of body.cohort) cohorts.add(key);
  }
  // Never pass a pilot outcome, confirmation assessment or identity to the planner.
  return { pilotLineage: previous, reservedUnits: cohorts.size };
}

export async function confirm(report, grade, directory, options) {
  const { seed, confirmation: n, threshold } = report.spec;
  if (!report.stop || !n || report.confirmation !== "not queried") throw Error("No frozen confirmation allocation");
  const splits = ["confirmation", "replication"];
  const cells = Object.fromEntries(splits.map(split => [split, panel(split, seed, n)]));
  const seeds = [...report.history.flatMap(b => b.completed.map(r => r.seed)),
    ...report.history.flatMap(b => b.manifest.refinement ? [b.manifest.refinement.environmentSeed] : []),
    ...evidence.body.seeds.map(c => c.environmentSeed), ...Object.values(cells).flat().map(c => c.environmentSeed)];
  if (new Set(seeds).size !== seeds.length) throw Error("Overlapping confirmation streams");
  const design = designs.find(d => d.id === "target");
  const registration = { version: 1, campaign: digest(report), policy: report.state.recommendation, cells, threshold, design };
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  // Reserve the whole cohort before the first observation, even on interruption.
  const file = join(directory, `${digest(["research-v1", seed])}.json`);
  write(file, registration);
  const identity = { version: 1, source: report.source, spec: { maxTrials: 2 * n } };
  const { measure } = campaignMeasurements(identity, cells, grade, checkOutcome, { signal: options.signal, jobs: options.jobs });
  const results = [];
  for (const split of splits) {
    const rows = await measure(split, { design }, design.id);
    const interval = simultaneous(rows.map(r => r.win), splits.length);
    const supports = registration.policy === "expand" ? interval.lower > threshold : interval.upper < threshold;
    results.push({ split, rows, interval, supports });
  }
  const result = { registration, results, cost: n * 2 * design.cost, status: results.every(r => r.supports) ?
    "synthetic replication only" : "inconclusive or contradicted", deployment: "abstain" };
  write(`${file}.result`, result);
  return result;
}

export async function researchCLI(args, run) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    jobs: { type: "string" }, checkpoint: { type: "string" }, resume: { type: "boolean" },
    out: { type: "string" }, registry: { type: "string" },
  } });
  const [command, file] = positionals;
  if (positionals.length > 2 || !["example", "prepare", "run", "replay", "confirm", "benchmark"].includes(command) ||
      values.resume && !values.checkpoint || values.checkpoint && !["run", "prepare"].includes(command) ||
      values.registry && command !== "run" || ["confirm", "replay"].includes(command) && !file ||
      file && !["run", "confirm", "replay"].includes(command))
    throw Error("Expected research example | prepare | run [spec.json] [--checkpoint FILE --resume] [--registry FILE] | replay report.json | confirm report.json | benchmark");
  const emit = data => values.out ? write(values.out, data) : console.log(JSON.stringify(data));
  if (command === "example") return emit(defaults);
  const version = source();
  return withCheckpoint(values, async options => {
    if (options.resume && digest(options.resume.body) !== options.resume.fingerprint)
      throw Error("Changed research checkpoint");
    const context = { ...options, source: version, resume: options.resume?.body,
      checkpoint: options.checkpoint && (body => options.checkpoint({ fingerprint: digest(body), body })) };
    if (command === "prepare") return emit(await prepare(run, context));
    if (digest(evidence.body) !== evidence.fingerprint || evidence.body.implementation !== workerRevision() ||
        digest([designs, forecastManifest, policies]) !== evidence.body.manifest ||
        audit().fingerprint !== evidence.body.gate.fingerprint) throw Error("Stale research evidence; regenerate with research prepare");
    if (command === "benchmark") return emit(await benchmark(evidence, run, context));
    const original = command === "run" ? null : read(file);
    const config = original ? original.protocol : file ? read(file) : defaults;
    const spec = protocol(config);
    const lineage = original ? original.lineage : provenance(values.registry ? read(values.registry) : []);
    const grade = await syntheticGrader(evidence, spec.seed, run);
    const report = await research(evidence, spec, grade, { ...context, source: digest([version, lineage]) });
    const archive = { protocol: spec, lineage, report, fingerprint: digest(report) };
    if (original && digest(original) !== digest(archive)) throw Error("Research replay diverged");
    if (command === "confirm") return emit(await confirm(report, grade, ".repotown/research", context));
    return emit(archive);
  });
}
