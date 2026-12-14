import { randomInt } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ghRunner } from "../src/server/real.mjs";
import { whole } from "../src/engine/playbooks/manifest.js";

const usage = "node scripts/scan-town.mjs [--days 1..30] [--seed N] [--output town.json] OWNER/REPO ...";
const projection = `map({created: .created_at, open: (.state == "open"), pull: (.pull_request != null),
  author: .user.id, bot: (.user.type == "Bot"), copilot: (.user.login // "" | test("^copilot($|\\\\[bot\\\\]$|-swe-agent)"; "i"))})`;

export async function scan(repositories, { days = 30, seed = randomInt(2 ** 32), now = Date.now(), run = ghRunner() } = {}) {
  whole(days, 1, 30, "days");
  whole(seed, 0, 0xffffffff, "seed");
  const names = [...new Set(repositories.map(name => name.toLowerCase()))];
  if (!names.length || names.some(name => !/^[a-z0-9-]+\/[a-z0-9_.-]+$/.test(name) || /\/\.{1,2}$/.test(name))) {
    throw Error(usage);
  }
  const cutoff = now - days * 86400000, since = new Date(cutoff).toISOString();
  let remaining = Infinity, authors = 0, coders = 0, regulars = 0;
  let issues = 0, pulls = 0, submissions = 0, delegated = 0;
  for (const name of names) {
    const people = new Map();
    for (let page = 1; page <= 5; page++) {
      if (remaining <= 50) throw Error("GitHub API quota low (50 requests reserved). Retry after the rate limit resets.");
      // The issues endpoint includes PRs. `since` filters updates, not creation.
      const path = `repos/${name}/issues?state=all&sort=created&direction=desc&since=${since}&per_page=100&page=${page}`;
      const response = await run(["api", path, "--include", "--jq", projection], undefined);
      const [headers, body] = response.split(/\r?\n\r?\n/, 2);
      const quota = headers.match(/^x-ratelimit-remaining:\s*(\d+)/im);
      if (!quota) throw Error("Missing GitHub rate limit headers; stopping scan.");
      remaining = Number(quota[1]);
      const rows = JSON.parse(body);
      let older = false;
      for (const row of rows) {
        const created = Date.parse(row.created);
        if (!Number.isFinite(created)) throw Error("Invalid GitHub creation date");
        if (created < cutoff) { older = true; continue; }
        if (created > now) continue;
        if (row.pull) {
          submissions++;
          if (row.copilot) delegated++;
          if (row.open) pulls++;
        } else if (row.open) issues++;
        if (row.author && !row.bot && !row.copilot) {
          people.set(row.author, (people.get(row.author) ?? 0) + Number(row.pull));
        }
      }
      if (older || rows.length < 100 || !/rel="next"/.test(headers)) break;
      if (page === 5) console.warn("Sampling only the newest 500 items in a busy repository.");
    }
    authors += people.size;
    for (const count of people.values()) {
      if (count) coders++;
      if (count >= 2) regulars++;
    }
  }
  const repos = names.length;
  const average = (total, max, min = Number(total > 0)) => Math.min(max, Math.max(min, Math.round(total / repos)));
  const residents = average(authors, 16, 2);
  const percent = (part, total) => total ? 5 * Math.round(20 * part / total) : 0;
  return { world: {
    seed, repos, size: repos * residents, affinity: percent(delegated, submissions), experience: percent(regulars, coders),
    profile: { issues: average(issues, 32), pulls: average(pulls, 16), reviewers: average(coders, residents, 2) },
  } };
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      days: { type: "string" }, seed: { type: "string" }, output: { type: "string", short: "o" },
      help: { type: "boolean", short: "h" },
    } });
    if (values.help) console.log(usage);
    else {
      const config = await scan(positionals, { days: Number(values.days ?? 30),
        seed: values.seed === undefined ? undefined : Number(values.seed) });
      const json = JSON.stringify(config, null, 2) + "\n";
      if (values.output) await writeFile(values.output, json);
      else process.stdout.write(json);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
