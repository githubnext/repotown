import { readFileSync } from "node:fs";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { revision, withCheckpoint } from "./optimize.mjs";
import { forecast, scenarios } from "../public/forecast/engine.js";
import { forecastDesign } from "../public/forecast/design.js";
import { observe } from "../public/forecast/statistics.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { optimizeForecast } from "../public/forecast/decision.js";
import examples from "../public/forecast/examples.json" with { type: "json" };

const read = file => JSON.parse(readFileSync(file, "utf8"));

export async function forecastCLI(args, run) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    jobs: { type: "string" }, checkpoint: { type: "string" }, resume: { type: "boolean" },
    reuse: { type: "string", multiple: true }, shard: { type: "string" }, optimize: { type: "boolean" },
    replay: { type: "boolean" }, case: { type: "string" }, evidence: { type: "boolean" },
  } });
  const [id] = positionals;
  if (positionals.length !== 1 || values.resume && !values.checkpoint || values.case !== undefined && !values.replay ||
      values.replay && (values.checkpoint || values.reuse || values.shard || values.optimize || values.evidence) ||
      values.shard && (values.optimize || values.evidence || !/^\d+\/\d+$/.test(values.shard)))
    throw new Error(`Expected forecast ${Object.keys(examples).join("|")}|spec.json [--shard I/N] [--reuse FILE] [--checkpoint FILE --resume] [--optimize] [--evidence] or --replay result.json [--case INDEX]`);
  const original = values.replay ? read(id) : undefined;
  const spec = original ? original.identity.spec : Object.hasOwn(examples, id) ? examples[id] : read(id);
  const source = revision(), evaluate = await studyEvaluator(spec, run);
  if (values.case !== undefined) {
    const design = forecastDesign(spec);
    const index = Number(values.case), size = (spec.sampling.points ?? 1) * (spec.sampling.inner ?? 1);
    const block = original.blocks[Math.floor(index / size)], row = block?.rows[index % size];
    if (!row || !Number.isSafeInteger(index) || index < 0) throw new Error("Unknown forecast case");
    const expected = scenarios(design, block.index)[index % size];
    const states = [];
    for (const arm of expected.arms) {
      const path = await evaluate({ seeds: expected.seeds, config: arm.config, steps: design.steps });
      states.push(path);
      arm.path = observe(path, spec.outcomes);
    }
    if (!isDeepStrictEqual(row, JSON.parse(JSON.stringify(expected)))) throw new Error(`Forecast case ${index} diverged`);
    console.log(JSON.stringify({ source, archived: original.identity.source, row, states }));
    return;
  }
  const [index, count] = values.shard?.split("/").map(Number) ?? [];
  const shard = values.shard ? { index, count } : undefined;
  const result = await withCheckpoint(values, async options => {
    const resume = (values.reuse ?? []).map(read);
    if (options.resume) resume.push(options.resume);
    const report = await forecast(spec, evaluate, { ...options, source, resume, shard,
      evidence: !!(values.evidence || original?.evidence) });
    if (values.optimize || original?.optimization) {
      const optimization = await optimizeForecast(report, evaluate, { source, jobs: options.jobs, signal: options.signal });
      return { ...report, optimization };
    }
    return report;
  });
  const output = JSON.stringify(result, (key, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`Nonfinite forecast result: ${key}`);
    return value;
  });
  const previousInterval = "Block-normal interval; descriptive after adaptive stopping";
  if (original && !isDeepStrictEqual({ ...original, identity: { ...original.identity, source },
    ...(original.evidence && { evidence: { ...original.evidence,
      provenance: { ...original.evidence.provenance, source },
      ...(original.identity.spec.sampling.precision && original.evidence.interpretation?.meanInterval === previousInterval &&
        { interpretation: { ...original.evidence.interpretation, meanInterval: result.evidence.interpretation.meanInterval } }) } }),
    ...(original.optimization && { optimization: { ...original.optimization, source } }) }, JSON.parse(output)))
    throw new Error(`Forecast replay diverged: ${original.identity.source} vs ${source}`);
  console.log(output);
}
