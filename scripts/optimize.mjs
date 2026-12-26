import { createHash, randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { PUBLIC_FILES } from "../src/engine-files.mjs";
import { optimize } from "../public/optimization.js";
import { benchmarkGrader, benchmarks } from "../public/optimization-benchmarks.js";
import town from "../public/engine/city.js";

const read = file => JSON.parse(readFileSync(file, "utf8"));

function revision() {
  const hash = createHash("sha256");
  const files = [...PUBLIC_FILES.filter(f => /\.(js|json)$/.test(f)).map(f => `../public/${f}`),
    "study-worker.mjs", "study.mjs", "optimize.mjs"];
  for (const file of files.sort()) hash.update(file).update("\0").update(readFileSync(new URL(file, import.meta.url))).update("\0");
  return `RepoTown ${town.commit} · ${process.version} · sha256:${hash.digest("hex")}`;
}

export async function optimizeCLI(args, run) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    jobs: { type: "string" }, checkpoint: { type: "string" }, resume: { type: "boolean" }, replay: { type: "boolean" },
    case: { type: "string" },
  } });
  const [id] = positionals, file = values.checkpoint;
  if (positionals.length !== 1 || values.resume && !file || values.case !== undefined && !values.replay ||
      !benchmarks.has(id) && !id.endsWith(".json") ||
      values.replay && (!id.endsWith(".json") || file))
    throw new Error("Expected a benchmark or spec.json; --resume requires --checkpoint FILE; --replay takes a proposal.json and optional --case INDEX");
  const original = values.replay ? read(id) : undefined;
  const spec = values.replay ? original.spec : benchmarks.get(id) ?? read(id);
  const source = revision();
  if (values.case !== undefined) {
    const pair = await replayCase(original, Number(values.case), benchmarkGrader(run));
    console.log(JSON.stringify({ source, archived: original.source, pair }));
    return;
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  let first = !values.resume;
  function checkpoint(state) {
    if (first) {
      writeFileSync(file, JSON.stringify(state), { flag: "wx" });
      first = false;
    } else {
      const temp = `${file}.${randomUUID()}.tmp`;
      writeFileSync(temp, JSON.stringify(state), { flag: "wx" });
      renameSync(temp, file);
    }
  }
  try {
    const result = await optimize(spec, benchmarkGrader(run), {
      jobs: Number(values.jobs ?? Math.min(4, availableParallelism())), source, signal: controller.signal,
      checkpoint: file ? checkpoint : undefined, resume: values.resume ? read(file) : undefined,
    });
    if (values.replay && !isDeepStrictEqual({ ...original, source }, result))
      throw new Error(`Optimization replay diverged: ${original.source} vs ${source}`);
    console.log(JSON.stringify(result));
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
  }
}

export async function replayCase({ spec, trials, vectors = undefined, history = undefined }, index, grade) {
  const row = trials[index];
  if (!row || !Number.isSafeInteger(index) || !row.id) throw new Error("Expected a non-default trial index");
  const baseline = trials.find(t => !t.id && t.split === row.split && t.replicate === row.replicate &&
    t.population === row.population && t.scenario === row.scenario);
  if (!baseline || baseline.populationSeed !== row.populationSeed || baseline.environmentSeed !== row.environmentSeed)
    throw new Error("Missing matched default");
  for (const { id, metrics, ...cell } of [baseline, row]) {
    const actual = await grade((vectors ?? history)[id].parameters, cell, spec);
    for (const { metric } of spec.objectives)
      if (actual[metric] !== metrics[metric]) throw new Error(`Trial ${index} diverged on ${metric} for vector ${id}`);
  }
  return [baseline, row];
}
