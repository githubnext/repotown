import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import RepoTown from "../src/engine/index.js";
import { parseRepo } from "../src/engine/github.js";
import { issueRef } from "../src/engine/related.js";
import { whole } from "../src/engine/playbooks/manifest.js";
import { classifyImport } from "../src/server/import-work.mjs";
import { checksOf, ghRunner } from "../src/server/real.mjs";

const usage = "node scripts/import-town.mjs [--limit N] [--decisions] [--output town.json] OWNER/REPO";
const text = (value, limit) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
const workField = work => Object.keys(work).length ? { work } : {};

/** Read a bounded GitHub snapshot into local simulation data; never write to GitHub. */
export async function importTown(repository, { limit = 50, run = ghRunner(), decisions = null } = {}) {
  const name = parseRepo(repository);
  whole(limit, 1, 200, "import limit");
  const target = `github.com/${name}`;
  const read = async args => JSON.parse(await run(args, undefined));
  const info = await read(["repo", "view", target, "--json", "id,nameWithOwner,visibility,defaultBranchRef"]);
  if (decisions && info.visibility !== "PUBLIC") throw new Error("--decisions is only available for public repositories");
  const fields = "number,title,labels";
  const [issues, pulls] = await Promise.all([
    read(["issue", "list", "-R", target, "--state", "open", "--limit", String(limit), "--json", fields]),
    read(["pr", "list", "-R", target, "--state", "open", "--limit", String(limit), "--json",
      `${fields},files,isDraft,additions,deletions,closingIssuesReferences,statusCheckRollup`]),
  ]);
  const work = await classifyImport([...issues, ...pulls], decisions);
  const issueNumbers = new Set(issues.map(row => row.number));
  const data = {
    name: info.nameWithOwner,
    ...(info.id && { repositoryId: info.id }),
    host: false,
    branch: { name: info.defaultBranchRef?.name ?? "main" },
    people: [{ id: "mona", avatar: "mona", script: "idle" }, { id: "ducky", avatar: "ducky", script: "idle" }],
    issues: issues.map((row, i) => ({
      id: `issue-${row.number}`, number: row.number, title: text(row.title, 160),
      labels: (row.labels ?? []).map(label => text(label.name, 40)).filter(Boolean).slice(0, 8),
      ...workField(work[i]),
    })),
    pulls: pulls.map((row, i) => {
      const closes = row.closingIssuesReferences?.find(ref => ref.repository && issueNumbers.has(ref.number) &&
        issueRef(ref, name) === `#${ref.number}`);
      const checks = checksOf(row.statusCheckRollup);
      return {
        id: `pull-${row.number}`, number: row.number, title: text(row.title, 160),
        state: row.isDraft ? "draft" : "open", size: row.additions + row.deletions,
        ...(checks && { checks }), ...(closes && { closes: `issue-${closes.number}` }),
        ...workField(work[issues.length + i]),
      };
    }),
  };
  RepoTown.normalize(data);
  return data;
}

async function importWithDecisions(repository, limit) {
  const { CopilotClient, decisionErrorKind } = await import("@github/copilot-sdk");
  const { copilotDecisions } = await import("../src/server/copilot-decisions.mjs");
  const client = new CopilotClient();
  const provider = copilotDecisions(client);
  async function call(operation) {
    try {
      return await operation();
    } catch (error) {
      const reason = decisionErrorKind(error);
      const detail = reason === "unauthenticated" ? "Copilot sign-in is required" :
        reason ? `Copilot Decisions returned ${reason}` : "Copilot classification failed";
      throw new Error(`${detail}; rerun without --decisions to use local metadata only`);
    }
  }
  try {
    return await importTown(repository, { limit, decisions: {
      listModels: () => call(async () => {
        await client.start();
        return provider.listModels({});
      }),
      ask: request => call(() => provider.ask(request)),
    } });
  } finally {
    await client.stop();
  }
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      limit: { type: "string" }, decisions: { type: "boolean" }, output: { type: "string", short: "o" },
      help: { type: "boolean", short: "h" },
    } });
    if (values.help) console.log(`${usage}\n--decisions: enrich public metadata via Copilot Decisions, falling back to paid GPT-6 Luna chat if disabled.`);
    else {
      if (positionals.length !== 1) throw new Error(usage);
      const limit = Number(values.limit ?? 50);
      const data = values.decisions ? await importWithDecisions(positionals[0], limit) :
        await importTown(positionals[0], { limit });
      const json = JSON.stringify(data, null, 2) + "\n";
      if (values.output) await writeFile(values.output, json);
      else process.stdout.write(json);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
