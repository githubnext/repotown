import { randomInt } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ghResponse, ghRunner } from "../src/server/real.mjs";
import { compare, draw, whole } from "../src/engine/playbooks/manifest.js";
import { sizeOf } from "../src/engine/playbooks/settings.js";
import { BANDS, CLASSES, METRICS, checkRecipeSize, mapProfile, recipe } from "../src/engine/random-recipe.js";

const usage = "node scripts/scan-town.mjs [--days 1..30] [--seed N] [--output town.json] OWNER/REPO ...";
const user = "user: (.user | {id,type,login})";
const listing = `map({number,created_at,state,pull: (.pull_request != null),${user}})`;
const details = "{additions,deletions,merged_at,closed_at}";
const comments = `map({id,created_at,${user}})`;
const reviews = `map({id,state,submitted_at,${user}})`;
const reviewStates = ["PENDING", "COMMENTED", "APPROVED", "CHANGES_REQUESTED", "DISMISSED"];
const sizeBand = { 1: "small", 2: "medium", 4: "large" };
const uint = n => Number.isSafeInteger(n) && n >= 0;

function requireData(ok) {
  if (!ok) throw Error("Malformed GitHub response; stopping scan.");
}

async function api(run) {
  async function request(args) {
    try {
      return await run(["api", ...args], undefined);
    } catch {
      // gh diagnostics can contain private repository names or response text.
      throw Error("GitHub API request failed; check access and quota.");
    }
  }
  function parse(body) {
    try { return JSON.parse(body); }
    catch { throw Error("Invalid GitHub JSON; stopping scan."); }
  }
  let remaining = parse(await request(["rate_limit", "--jq", ".resources.core.remaining"]));
  async function get(path, projection) {
    if (!uint(remaining)) throw Error("Missing GitHub core quota; stopping scan.");
    if (remaining <= 50) throw Error("GitHub API quota low (50 requests reserved). Retry after the rate limit resets.");
    const response = await request([path, "--include", "--jq", projection]);
    const { body, quota } = ghResponse(response);
    const headers = response.slice(0, response.length - body.length);
    if (!uint(quota?.remaining) || !/^x-ratelimit-remaining:[ \t]*\d+[ \t]*\r?$/im.test(headers)) {
      throw Error("Missing GitHub rate limit headers; stopping scan.");
    }
    requireData(quota.status === 200);
    remaining = quota.remaining;
    return { data: parse(body), next: /^link:.*rel="next"/im.test(headers) };
  }
  async function list(path, projection, visit) {
    const separator = path.includes("?") ? "&" : "?";
    for (let page = 1; page <= 5; page++) {
      const { data, next } = await get(`${path}${separator}per_page=100&page=${page}`, projection);
      requireData(Array.isArray(data) && data.length <= 100);
      if (visit(data) || !next) return false;
    }
    return true;
  }
  return { get, list };
}

function timestamp(value) {
  const ms = Date.parse(value);
  requireData(typeof value === "string" && Number.isFinite(ms) &&
    new Date(ms).toISOString() === value.replace(/(?:\.(\d{1,3}))?Z$/, (_, fraction = "") => `.${fraction.padEnd(3, "0")}Z`));
  return ms;
}

export function classify(user) {
  if (user == null) return "unknown";
  const { id, type, login } = user;
  requireData(typeof user === "object" && !Array.isArray(user) &&
    (login == null || typeof login === "string") && (type == null || typeof type === "string"));
  if (/^copilot($|\[bot\]$|-swe-agent)/i.test(login)) return "copilot";
  if (type === "Bot" || /\[bot\]$/i.test(login)) return "bot";
  return type === "User" && uint(id) && id > 0 ? "human" : "unknown";
}

async function observe(client, repo, { number, created, author }, now) {
  const pull = `repos/${repo}/pulls/${number}`;
  const { data } = await client.get(pull, details);
  requireData(data && typeof data === "object");
  const { additions, deletions, merged_at, closed_at } = data;
  requireData((additions === null || uint(additions)) && (deletions === null || uint(deletions)));
  const lines = additions === null || deletions === null ? null : additions + deletions;
  requireData(lines === null || uint(lines));
  const merged = merged_at === null ? Infinity : timestamp(merged_at);
  const closed = closed_at === null ? Infinity : timestamp(closed_at);
  const end = Math.min(now, merged, closed);
  requireData(end >= created);
  const elapsed = time => Math.floor((time - created) / 1000);
  const result = { lines, open: merged > now && closed > now, closedUnmerged: closed <= now && closed < merged,
    merge: merged === end ? elapsed(merged) : null, incomplete: false };
  const events = [];
  for (const [source, path] of [["issueComment", `repos/${repo}/issues/${number}/comments`],
    ["review", `${pull}/reviews`], ["reviewComment", `${pull}/comments`]]) {
    const review = source === "review", seen = new Set();
    const capped = await client.list(path, review ? reviews : comments, rows => {
      for (const row of rows) {
        requireData(uint(row?.id) && row.id > 0 && (!review || reviewStates.includes(row.state)));
        if (review && row.state === "PENDING") continue;
        const time = timestamp(review ? row.submitted_at : row.created_at);
        const kind = classify(row.user), id = row.user?.id;
        if (time < created || time > end || kind === "unknown" || !uint(id) || !id || id === author || seen.has(row.id)) continue;
        seen.add(row.id);
        events.push({ time, source, id: row.id, human: kind === "human" });
      }
    });
    if (capped) result.incomplete = true;
  }
  if (result.incomplete) return result;
  events.sort((a, b) => a.time - b.time || compare(a.source, b.source) || a.id - b.id);
  const first = events[0], human = events.find(e => e.human), review = events.find(e => e.human && e.source === "review");
  if (!first) return { ...result, noResponseOpen: result.open, noResponseEnded: !result.open };
  return { ...result, [first.human ? "humanFirst" : "botFirst"]: elapsed(first.time),
    firstHuman: human && elapsed(human.time), firstReview: review && elapsed(review.time) };
}

export function series(values) {
  const sorted = [...values].sort((a, b) => a - b), n = sorted.length;
  const quantile = q => n ? sorted[Math.ceil(q * n / 100) - 1] : null;
  return { n, p50: quantile(50), p75: quantile(75), p90: quantile(90) };
}

function summarize(rows) {
  const band = { n: rows.length };
  for (const key of ["incomplete", "noResponseOpen", "noResponseEnded", "open", "closedUnmerged"]) {
    band[key] = rows.filter(row => row[key]).length;
  }
  for (const key of METRICS) band[key] = series(rows.map(row => row[key]).filter(value => value != null));
  return band;
}

export async function scan(repositories, { days = 30, seed = randomInt(2 ** 32), now = Date.now(), run = ghRunner() } = {}) {
  whole(days, 1, 30, "days");
  whole(seed, 0, 0xffffffff, "seed");
  const names = [...new Set(repositories.map(name => name.toLowerCase()))].sort();
  if (!names.length || names.some(name => !/^[a-z0-9-]+\/[a-z0-9_.-]+$/.test(name) || /\/\.{1,2}$/.test(name))) {
    throw Error(usage);
  }
  const asOf = new Date(now).toISOString(), cutoff = now - days * 86400000;
  // `since` is exclusive and filters updates. Include creations exactly on the lower bound.
  const since = new Date(cutoff - 1000).toISOString();
  const client = await api(run);
  const activity = Object.fromEntries(CLASSES.map(key => [key, { issues: 0, pulls: 0, openIssues: 0, openPulls: 0 }]));
  const samples = [];
  let truncatedRepos = 0, authors = 0, coders = 0, regulars = 0;
  for (const name of names) {
    const people = new Map(), seen = new Set(), candidates = [];
    const path = `repos/${name}/issues?state=all&sort=created&direction=desc&since=${since}`;
    const capped = await client.list(path, listing, rows => {
      let older = false;
      for (const row of rows) {
        requireData(uint(row?.number) && row.number > 0 && typeof row.pull === "boolean" && ["open", "closed"].includes(row.state));
        const created = timestamp(row.created_at);
        if (created < cutoff) { older = true; continue; }
        const { number, pull } = row;
        if (created > now || seen.has(number)) continue;
        seen.add(number);
        const kind = classify(row.user), counts = activity[kind];
        counts[pull ? "pulls" : "issues"]++;
        if (row.state === "open") counts[pull ? "openPulls" : "openIssues"]++;
        if (kind !== "human") continue;
        const author = row.user.id;
        people.set(author, (people.get(author) ?? 0) + Number(pull));
        if (pull) candidates.push({ number, author, created, rank: draw(2 ** 32, seed, "scan-v2", name, number) });
      }
      return older;
    });
    if (capped) truncatedRepos++;
    authors += people.size;
    for (const count of people.values()) {
      if (count) coders++;
      if (count >= 2) regulars++;
    }
    candidates.sort((a, b) => a.rank - b.rank || a.number - b.number);
    for (const candidate of candidates.slice(0, 20)) samples.push(await observe(client, name, candidate, now));
  }
  const repos = names.length;
  const rate = n => truncatedRepos ? null : n / (repos * days);
  const bands = Object.fromEntries(BANDS.map(name => [name, summarize(name === "all" ? samples :
    samples.filter(({ lines }) => lines !== null && sizeBand[sizeOf({ size: lines })] === name))]));
  const observed = { truncatedRepos, activity, people: authors, coders, regulars, issueRate: rate(activity.human.issues),
    pullRate: rate(activity.human.pulls), sampled: samples.length, unknownSize: samples.length - bands.all.lines.n, bands };
  const { clamped, ...settings } = mapProfile(observed, repos);
  const gameplay = { mapping: "profile-v2", timing: "reference", tailCap: 2 };
  const world = recipe({ seed, repos, ...settings, scan: { version: 2, asOf, days, observed, gameplay } });
  checkRecipeSize(JSON.stringify({ world }, null, 2) + "\n");
  if (truncatedRepos) console.warn(`Truncated at 500 items in ${truncatedRepos} repositories; pooled rates unavailable.`);
  if (!authors) console.warn("Empty human sample: no human creations in the window.");
  if (clamped) console.warn("Profile clamped to playable staffing or workload limits.");
  return { world };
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
