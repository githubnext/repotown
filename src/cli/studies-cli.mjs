// Studies CLI command hierarchy — initial foundation wired to the catalog and study runner;
// expanded to the full persistent Study API as canonical modules land.
import { glob, readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { catalog, resolveStudy } from "../../public/studies.js";
import { emitOutput, notFoundError } from "./registry.mjs";

async function listStudies(cwd) {
  const items = [...catalog.values()].map(entry => ({
    id: entry.id,
    title: entry.title,
    question: entry.question,
    odd: entry.odd,
    metrics: entry.metrics,
    template: entry.id,
    source: "builtin",
  }));
  const localDir = resolve(cwd, ".repotown/studies");
  try {
    const names = [];
    for await (const file of glob("*.json", { cwd: localDir })) names.push(file.slice(0, -5));
    for (const name of names.sort()) {
      const spec = JSON.parse(await readFile(join(localDir, `${name}.json`), "utf8"));
      const template = catalog.get(spec.template ?? spec.id);
      items.push({
        id: name,
        title: template ? `${template.title} (local)` : name,
        question: template?.question ?? "",
        odd: template?.odd ?? "",
        metrics: template?.metrics ?? [],
        template: spec.template ?? spec.id,
        source: "local",
      });
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return items;
}

async function resolveTarget(id, cwd) {
  if (id.endsWith(".json")) return resolveStudy(JSON.parse(await readFile(resolve(cwd, id), "utf8")));
  if (catalog.has(id)) return resolveStudy(id);
  const localPath = resolve(cwd, ".repotown/studies", `${id}.json`);
  try {
    return await resolveStudy(JSON.parse(await readFile(localPath, "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") throw notFoundError(`Unknown study: ${id}`, "Run 'repotown studies list' to view available studies.");
    throw error;
  }
}

/** @type {import("./registry.mjs").CommandSpec} */
export const studiesCommand = {
  name: "studies",
  category: "Research",
  aliases: ["study"],
  summary: "Discover, author, run, inspect, and verify RepoTown simulation studies",
  examples: [
    "repotown studies list",
    "repotown studies search security",
    "repotown studies describe campaign-portfolio",
    "repotown studies run campaign-portfolio --jobs 4",
  ],
  subcommands: [
    {
      name: "list",
      category: "Discovery",
      summary: "List built-in and locally registered studies",
      examples: ["repotown studies list", "repotown studies list --json"],
      async run({ values, cwd, stdout }) {
        const items = await listStudies(cwd);
        await emitOutput(items, {
          values,
          stdout,
          formatText: rows => rows.map(r => `${r.id}\t${r.title}`).join("\n"),
        });
      },
    },
    {
      name: "search",
      category: "Discovery",
      summary: "Search studies by keyword across ID, title, question, ODD, and metrics",
      positionals: [{ name: "query", required: true, description: "Search keyword or phrase" }],
      examples: ["repotown studies search maintenance", "repotown studies search security --json"],
      async run({ positionals: [query], values, cwd, stdout }) {
        const needle = query.toLowerCase();
        const items = (await listStudies(cwd)).filter(item =>
          [item.id, item.title, item.question, item.odd, ...item.metrics]
            .some(field => String(field).toLowerCase().includes(needle)),
        );
        await emitOutput(items, {
          values,
          stdout,
          formatText: rows => rows.length
            ? rows.map(r => `${r.id}\t${r.title} — ${r.question}`).join("\n")
            : `No studies matching "${query}".`,
        });
      },
    },
    {
      name: "describe",
      category: "Discovery",
      aliases: ["show"],
      summary: "Describe a study's question, ODD protocol, arms, seeds, and metrics",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      examples: ["repotown studies describe campaign-portfolio", "repotown studies describe campaign-portfolio --json"],
      async run({ positionals: [id], values, cwd, stdout }) {
        const { entry, spec, design, runs } = await resolveTarget(id, cwd);
        const detail = {
          id: spec.id,
          template: spec.template ?? entry.id,
          title: entry.title,
          question: entry.question,
          odd: entry.odd,
          interpretation: entry.interpretation ?? null,
          metrics: entry.metrics,
          steps: design.steps,
          seeds: design.seeds,
          arms: design.arms,
          totalTrials: runs.length,
        };
        await emitOutput(detail, {
          values,
          stdout,
          formatText: d => [
            `${d.id} — ${d.title}`,
            `Question: ${d.question}`,
            `ODD:      spec/empirical/${d.odd}`,
            `Design:   ${Object.keys(d.arms).length} arm(s) × ${d.seeds.length} seed(s) = ${d.totalTrials} trial(s), horizon ${d.steps} step(s)`,
            `Arms:     ${Object.keys(d.arms).join(", ")}`,
            `Metrics:  ${d.metrics.join(", ")}`,
          ].join("\n"),
        });
      },
    },
    {
      name: "run",
      category: "Execution",
      summary: "Execute a study across matched arms and seeds",
      positionals: [{ name: "study", required: true, description: "Study ID or path to a study JSON file" }],
      options: {
        jobs: { type: "string", valueName: "N", description: "Maximum parallel worker threads" },
      },
      examples: ["repotown studies run campaign-portfolio", "repotown studies run dummy --jobs 2"],
      async run({ positionals: [id], values, cwd, stdout }) {
        const jobs = values.jobs === undefined ? availableParallelism() : Number(values.jobs);
        const { design, url } = await resolveTarget(id, cwd);
        const { runTrials } = await import("../../scripts/study.mjs");
        const rows = await runTrials(design, url, jobs);
        await emitOutput(rows, {
          values: { ...values, jsonl: !values.json && !values.out ? true : values.jsonl },
          stdout,
        });
      },
    },
  ],
};
