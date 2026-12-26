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
  } });
  const [id] = positionals, file = values.checkpoint;
  if (positionals.length !== 1 || values.resume && !file || !benchmarks.has(id) && !id.endsWith(".json") ||
      values.replay && (!id.endsWith(".json") || file))
    throw new Error("Expected director, rollout or spec.json; --resume requires --checkpoint FILE; --replay takes a proposal.json without a checkpoint");
  const original = values.replay ? read(id) : undefined;
  const spec = values.replay ? original.spec : benchmarks.get(id) ?? read(id);
  const source = revision();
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
