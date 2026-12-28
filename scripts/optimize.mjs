import { createHash, randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { PUBLIC_FILES } from "../src/engine-files.mjs";
import { optimize } from "../public/optimization.js";
import { benchmarkGrader, benchmarks, replayCase } from "../public/optimization-benchmarks.js";
import town from "../public/engine/city.js";

export { replayCase };

const read = file => JSON.parse(readFileSync(file, "utf8"));

export function revision() {
  const hash = createHash("sha256");
  const files = [...PUBLIC_FILES.filter(f => !f.startsWith("engine/pages/") && /\.(js|json)$/.test(f)).map(f => `../public/${f}`),
    "study-worker.mjs", "study.mjs", "optimize.mjs", "forecast.mjs"];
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
  const result = await withCheckpoint(values, options => optimize(spec, benchmarkGrader(run), { ...options, source }));
  if (values.replay && !isDeepStrictEqual({ ...original, source }, result))
    throw new Error(`Optimization replay diverged: ${original.source} vs ${source}`);
  console.log(JSON.stringify(result));
}

export async function withCheckpoint(values, execute) {
  const file = values.checkpoint;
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
    return await execute({
      jobs: Number(values.jobs ?? Math.min(4, availableParallelism())), signal: controller.signal,
      checkpoint: file ? checkpoint : undefined, resume: values.resume ? read(file) : undefined,
    });
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
  }
}
