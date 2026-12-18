// "For real" city mode: src/runtime/serve.mjs --city-read or --city-write refreshes GitHub with gh on authenticated requests
// and serves its live state as city data to the game on loopback (see city.md, For real mode). With --city-write, the
// city's permit, Star, Run workflow, Merge and Propose buttons call the API below, which runs the matching gh command for real.
//
// The API lives under CITY_PREFIX on the loopback preview server. Every request carries the token printed in the
// preview URL's #city= fragment as a bearer token and must pass the local connection and origin checks.
//   GET  state[?since=revision&version=version] -> live snapshot or watched row changes
//   POST polling -> update the preview's automatic refresh settings (no GitHub write)
//   GET  contents?path=<repository path> -> default-branch directory entries or a text preview
//   GET  workflow?id=<agent or run id> -> { id, kind, path, sha, head, branch, content }: the workflow file behind an
//        agent factory (its gh-aw .md source) or an Actions run, on the default branch, for the crafting tables
//   GET  issue?id=<issue id> -> { body, timeline }: description and recent activity for the single-player issue editor
//   GET  description?id=<issue or pull id> -> bounded, read-only inspector content
//   POST action  -> { ok, id, url, state } (write mode only): repo.star, issue.create, issue.edit, issue.comment, workflow.dispatch, pull.merge,
//        workflow.edit and workflow.create (commit an edited or new workflow file to a new city/ branch, with its gh aw
//        compiled lock file for an agentic workflow, and open a pull request)
// Each Actions run carries its real workflow's triggers (on:, read with gh workflow view --yaml and cached), so the city
// offers Run workflow only for workflows GitHub can run by hand.
//   POST task -> presenter-only cloud tasks in an explicitly enabled room (tasks.mjs).
// Only gh runs, with fixed subcommands and validated --flag=value arguments, never a shell. Ordinary writes are single player:
// every write re-checks its invariants (write mode, no room, a loaded snapshot, a known gh command on this repository)
// right before gh runs. DEBUG=repotown:city:* logs every gh command, poll, write and API request (never the token).
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import createDebug from "../debug.mjs";
import { mascot } from "./history.mjs";
import { cloudTasks } from "./tasks.mjs";
import { localAccessError } from "./local-access.mjs";
import { ACTION_TRIGGERS } from "../engine/actions.js";
import { diffOps, splitRows } from "../engine/net/store.js";
import { pullTriggers } from "../engine/source.js";
import { bodyLinks, EMPTY_EPISODES, EPISODE_RUN_LIMIT, groupEpisodes, issueRef, pullLinks } from "../engine/related.js";
import { readDeployments, cityDeployments } from "../engine/deployments.js";
import { branchStatus, browseContents, cityCodeScanning, cityReleases, CODE_SCANNING_PATH, dispatchReader, RELEASES_PATH, runState, workDescription } from "../engine/github.js";
import { CLOSE_REASONS, MAX_BODY, MAX_TIMELINE, githubCloseReason, issueActivity } from "../engine/issues.js";

const debug = { gh: createDebug("repotown:city:gh"), poll: createDebug("repotown:city:poll"), act: createDebug("repotown:city:act"), http: createDebug("repotown:city:http") };

export const CITY_PREFIX = "/.repotown/city/api/";
export const MODES = Object.freeze(["read", "write"]);
export const LIMITS = Object.freeze({ issues: 50, pulls: 40, runs: 12, agents: 24, events: 12, visits: 4, title: 256, body: MAX_BODY, labels: 8, label: 50, source: 64 * 1024, lock: 1024 * 1024, bytes: 160 * 1024 });
export const ISSUE_FIELDS = "id,number,title,body,state,stateReason,assignees,labels,url,updatedAt,createdAt";
export const PULL_FIELDS = "number,title,body,state,isDraft,additions,deletions,statusCheckRollup,reviewDecision,reviewRequests,author,url,closingIssuesReferences,headRefName,updatedAt,mergedAt";
export const RUN_FIELDS = "databaseId,workflowName,workflowDatabaseId,status,conclusion,headBranch,event,url,createdAt,updatedAt";
export const WORKFLOW_FIELDS = "id,name,path,state";
/** How long a workflow's triggers stay cached before gh workflow view reads them again. */
export const TRIGGER_TTL = 10 * 60 * 1000;
export const EPISODE_INTERVAL = 5 * 60 * 1000;
const MERGE_METHODS = ["squash", "merge", "rebase"];
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
// The workflow files the crafting tables may read and edit, and the branches their pull requests come from.
export const SOURCE = /^\.github\/workflows\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.(md|ya?ml)$/;
const SHA = /^[0-9a-f]{40}$/;
const EDIT_BRANCH = /^city\/[a-z0-9][a-z0-9-]{0,60}$/;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/;
/** Where ghAwCompiler compiles: a fresh folder per edit, and the only files a city write may upload with @path. */
export const COMPILE_PREFIX = join(tmpdir(), "repotown-city-compile-");
const COMPILED = /^[A-Za-z0-9_-]+\/lock\.b64$/;

const fail = (status, message) => Object.assign(new Error(message), { status });
export async function readBody(req, limit = LIMITS.bytes) {
  if (!/^application\/json(\s*;|$)/i.test(req.headers["content-type"] || "")) throw fail(415, "Content-Type must be application/json");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw fail(413, "Request body is too large"); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw fail(400, "Body must be JSON"); }
}

/** Throws (and reports on stderr) when a condition every write relies on does not hold; the write never reaches gh. */
export function invariant(condition, message) {
  if (condition) return;
  const error = Object.assign(new Error(`invariant failed: ${message}`), { status: 500, invariant: true });
  console.error(`city: ${error.message}`);
  throw error;
}
const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
const pad = n => String(n).padStart(2, "0");
/** Real clock time for the ticker: local "YYYY-MM-DD HH:MM". */
export const stamp = iso => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const byTime = (a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0);

/** Keep only rate-limit metadata from `gh api --include`, including on nonzero exits. */
export function ghResponse(output) {
  const status = /^HTTP\/[\d.]+ (\d{3})\b/.exec(output);
  if (!status) return { body: output, quota: null };
  const boundary = /\r?\n\r?\n/.exec(output);
  const headers = output.slice(0, boundary?.index);
  const body = boundary ? output.slice(boundary.index + boundary[0].length) : "";
  return { body, quota: {
    status: Number(status[1]),
    remaining: Number(headers.match(/^x-ratelimit-remaining:[ \t]*(\d+)/im)?.[1]),
    reset: Number(headers.match(/^x-ratelimit-reset:[ \t]*(\d+)/im)?.[1]) * 1000,
    retryAfter: headers.match(/^retry-after:[ \t]*(.+)$/im)?.[1]?.trim(),
  } };
}

/** Runs gh with fixed arguments (no shell) and resolves its stdout; rejects with gh's own error message. */
export function ghRunner({ gh = "gh", timeout = 30000, env = process.env } = {}) {
  debug.gh("runner: %s, timeout %d ms", gh, timeout);
  return (args, input, cwd = undefined) => new Promise((resolve, reject) => {
    const child = execFile(gh, args, { cwd, timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true, env: { ...env, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } }, (error, stdout, stderr) => {
      if (String(stderr || "").trim()) debug.gh("pid %s stderr: %s", child.pid, clip(stderr, 500));
      if (!error) return resolve(String(stdout));
      debug.gh("pid %s failed: code %s signal %s killed %s: %s", child.pid, error.code, error.signal, error.killed, clip(error.message, 300));
      const message = clip(String(stderr || error.message).split("\n").filter(Boolean).slice(-3).join(" "), 300);
      const failure = fail(502, `gh ${args[0]} ${args[1] || ""}: ${message || "failed"}`.replace(/\s+:/, ":"));
      if (args[0] === "api" && args.includes("--include")) Object.assign(failure, { quota: ghResponse(stdout).quota });
      reject(failure);
    });
    if (input !== undefined) {
      child.stdin.on("error", e => reject(fail(502, `gh input failed: ${e.message}`)));
      child.stdin.end(input);
    }
    debug.gh("pid %s spawned: gh %s %s", child.pid, args[0], args[1] || "");
  });
}
let ghSeq = 0;
/** One gh argument list as a log line: issue and pull request bodies are summarized, titles clipped. */
export const showArgs = args => args.map(a => (a.startsWith("--body=") ? `--body=<${a.length - 7} chars>` : clip(a, 80))).join(" ");
/**
 * Wraps a gh runner so every command logs its arguments, duration, output size or error, numbered in order.
 * @param {(format: string, ...args: unknown[]) => void} [log]
 */
export function traced(run, log = debug.gh) {
  return async (args, input, cwd = undefined) => {
    const n = ++ghSeq, t0 = Date.now();
    log("#%d gh %s", n, showArgs(args));
    try {
      const out = await run(args, input, cwd);
      log("#%d ok in %d ms, %d bytes", n, Date.now() - t0, String(out ?? "").length);
      return out;
    } catch (e) {
      log("#%d failed in %d ms (status %s): %s", n, Date.now() - t0, e?.status ?? "-", e?.message);
      throw e;
    }
  };
}

// What `gh aw compile` may write in a checkout besides the lock file (its actions lock, and .gitattributes marking lock
// files as generated); each is put back as it was after an in-place compile.
const AW_STATE = [".github/aw/actions-lock.json", ".gitattributes"];
const readOr = (path, fallback) => readFile(path).catch(e => { if (e.code === "ENOENT") return fallback; throw e; });
/**
 * Compiles an edited gh-aw workflow the way its author would: `gh aw compile <id>` (no shell). root: the repository's
 * checkout, when the server runs in one. There the compile runs in place, because a workflow may import or reference
 * any file of the repository: the edited file is written over the checkout's, and afterwards the workflow, its lock
 * file and what gh aw writes besides (see AW_STATE) are put back byte for byte (or removed if they were not there), so the checkout ends as
 * it was. Without a checkout the compile runs in a fresh folder holding only the edited file, where a workflow that
 * references others does not compile. Resolves { lock: the .lock.yml text, file: its base64 in a private folder for
 * `gh api --field=content=@file` (a lock file is too large for one command-line argument), dispose() }.
 */
export function ghAwCompiler({ gh = "gh", root = null, timeout = 120000, env = process.env } = {}) {
  return async (path, content) => {
    const dir = await mkdtemp(COMPILE_PREFIX), dispose = () => rm(dir, { recursive: true, force: true });
    const base = root || dir, md = join(base, path), lockPath = md.replace(/\.md$/, ".lock.yml");
    const touched = root ? [md, lockPath, ...AW_STATE.map(p => join(root, p))] : [];
    const saved = await Promise.all(touched.map(p => readOr(p, null)));
    const awDir = root && join(root, ".github", "aw"), hadAw = !!root && existsSync(awDir);
    try {
      await mkdir(join(md, ".."), { recursive: true });
      await writeFile(md, content);
      const t0 = Date.now();
      await new Promise((resolve, reject) => execFile(gh, ["aw", "compile", path.split("/").pop().replace(/\.md$/, "")], { cwd: base, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
        env: { ...env, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } }, (error, stdout, stderr) => {
        if (!error) return resolve();
        const lines = String(stderr || stdout || error.message).split("\n").map(l => l.trim()).filter(l => /error/i.test(l));
        reject(fail(502, clip(lines.slice(0, 3).join(" ") || error.message, 300)));
      }));
      const lock = await readFile(lockPath, "utf8");
      if (Buffer.byteLength(lock) > LIMITS.lock) throw fail(413, `the compiled lock file is larger than ${LIMITS.lock / 1024} KB`);
      const file = join(dir, "lock.b64");
      await writeFile(file, Buffer.from(lock, "utf8").toString("base64"));
      debug.act("compiled %s in %d ms %s: %d bytes", path, Date.now() - t0, root ? `in place in ${root}` : "alone", lock.length);
      return { lock, file, dispose };
    } catch (e) {
      await dispose();
      throw e;
    } finally {
      await Promise.all(touched.map((p, i) => (saved[i] === null ? rm(p, { force: true }) : writeFile(p, saved[i]))));
      if (root && !hadAw) await rm(awDir, { recursive: true, force: true });
    }
  };
}

// ----- GitHub to city data -----------------------------------------------------------------------------------------

const isAgentic = path => /\.lock\.ya?ml$/i.test(String(path || ""));
/** A pull request's statusCheckRollup as city checks: failure, running, pending, success, or "" with no checks. */
export function checksOf(rollup) {
  const items = Array.isArray(rollup) ? rollup : [];
  if (!items.length) return "";
  const states = items.map(c => {
    if (c.__typename === "StatusContext") return { SUCCESS: "success", PENDING: "pending", EXPECTED: "pending" }[c.state] || "failure";
    if (c.status && c.status !== "COMPLETED") return c.status === "IN_PROGRESS" ? "running" : "pending";
    return ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(c.conclusion) ? "success" : "failure";
  });
  return ["failure", "running", "pending"].find(s => states.includes(s)) || "success";
}
const REVIEW = { APPROVED: "approved", CHANGES_REQUESTED: "changes" };
const who = (logins, me) => {
  const team = new Set(me ? [me.toLowerCase()] : []);
  const all = logins.map(l => mascot(l, team));
  return ["copilot", "mona", "ducky"].find(m => all.includes(m)) || "";
};
/** The repository's labels for the permit: [{ name, color: "#rrggbb" }], at most 100. */
export const labelsIn = list => (Array.isArray(list) ? list : []).slice(0, 100).map(l => ({ name: clip(l?.name, LIMITS.label), color: /^[0-9a-f]{6}$/i.test(l?.color || "") ? `#${l.color.toLowerCase()}` : "" })).filter(l => l.name);

/**
 * The trigger names of a GitHub Actions workflow file's top-level on: key, lowercased, or null without one. Reads the
 * forms GitHub accepts: on: push, on: [push, pull_request], a block list of - names, and a block or flow mapping
 * whose keys are the events. Only pull_request readiness affects the city's trigger names.
 * "on" and YAML 1.1's true key both count.
 */
export function triggersOf(yaml) {
  const lines = String(yaml ?? "").split(/\r?\n/).map(l => l.replace(/(^|\s)#.*$/, "").replace(/\s+$/, ""));
  const KEY = /^(?:on|"on"|'on'|true)\s*:(?:\s+(.*))?$/;
  const at = lines.findIndex(l => KEY.test(l));
  if (at < 0) return null;
  const unquote = t => t.trim().replace(/^(["'])(.*)\1$/, "$2");
  // Splits a flow collection's inside at its top-level commas, taking each mapping entry's key.
  const flow = text => {
    const out = [];
    let depth = 0, part = "";
    for (const c of `${text},`) {
      if (c === "," && !depth) { out.push(part); part = ""; continue; }
      if (c === "[" || c === "{") depth++;
      if (c === "]" || c === "}") depth--;
      part += c;
    }
    return out.flatMap(p => {
      const name = unquote(p.split(":")[0]);
      return name === "pull_request" && p.includes(":") ? pullTriggers({ lines: [p.trim().replace(/:\s*/, ": ")] }) : [name];
    });
  };
  const rest = (KEY.exec(lines[at])[1] || "").trim();
  let names;
  if (/^\[.*\]$|^\{.*\}$/.test(rest)) names = flow(rest.slice(1, -1));
  else if (rest) names = [unquote(rest)];
  else {
    names = [];
    let indent = -1;
    for (let i = at + 1; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      const n = l.length - l.trimStart().length;
      if (!n) break;
      if (indent < 0) indent = n;
      if (n !== indent) continue;
      const t = l.trim();
      if (/^(?:pull_request|"pull_request"|'pull_request')\s*:(?:\s|$)/.test(t)) {
        let end = i + 1;
        while (end < lines.length && (!lines[end].trim() || lines[end].search(/\S/) > n)) end++;
        names.push(...pullTriggers({ lines: lines.slice(i, end) }));
        continue;
      }
      names.push(unquote(t.startsWith("-") ? t.slice(1) : t.split(":")[0]));
    }
  }
  return [...new Set(names.map(n => n.toLowerCase()).filter(n => /^[a-z_]+$/.test(n)))];
}
// GitHub events the city's Actions catalog has no name for, as the nearest catalog trigger; any other event is shown
// as workflow_call, "something else runs it".
const TRIGGER_ALIASES = { pull_request_target: "pull_request", pull_request_review: "pull_request", pull_request_review_comment: "pull_request",
  issue_comment: "issues", discussion: "issues", discussion_comment: "issues", label: "issues", milestone: "issues",
  check_run: "workflow_run", check_suite: "workflow_run", status: "workflow_run", deployment_status: "workflow_run",
  create: "push", delete: "push", deployment: "push", registry_package: "release" };
/** Real trigger names as the city's Actions triggers (see actions.js), workflow_dispatch kept exactly; null when unknown or none. */
export function cityTriggers(names) {
  if (!Array.isArray(names) || !names.length) return null;
  return [...new Set(names.map(n => (Object.hasOwn(ACTION_TRIGGERS, n) ? n : TRIGGER_ALIASES[n] || "workflow_call")))];
}
/**
 * Splits one poll's workflows into agent factories (active gh-aw .lock.yml workflows) and the Actions runs the city
 * shows: each other workflow's newest run (gh lists newest first), at most limits.runs.
 */
export function shownRuns(raw, limits = LIMITS) {
  const latest = new Map();
  for (const r of raw.runs || []) if (!latest.has(r.workflowDatabaseId)) latest.set(r.workflowDatabaseId, r);
  const agentic = (raw.workflows || []).filter(w => isAgentic(w.path) && w.state === "active").slice(0, limits.agents);
  const agentIds = new Set(agentic.map(w => w.id));
  const runs = [...latest.values()].filter(r => !agentIds.has(r.workflowDatabaseId)).slice(0, limits.runs);
  return { latest, agentic, agentIds, runs };
}
const workflowUrl = (base, path) => `${base}/actions/workflows/${encodeURIComponent(String(path).split("/").pop())}`;

// Keep older runs of each visible factory: the parent need not be its latest run.
function episodeRuns(runs, agents) {
  const factories = new Set(agents.map(a => a.id)), selected = new Map();
  for (const { databaseId, workflowDatabaseId, status } of runs) {
    if (status !== "completed") continue;
    const id = `agent-${workflowDatabaseId}`;
    if (factories.has(id) && Number.isSafeInteger(databaseId) && databaseId > 0) selected.set(databaseId, id);
    if (selected.size === EPISODE_RUN_LIMIT) break;
  }
  return selected;
}

// Only project recorded edges, never infer calls from shared membership or workflow names.
function episodeGraph(report, selected, repo) {
  if (!Array.isArray(report?.runs) || !Array.isArray(report.episodes) || !Array.isArray(report.edges))
    throw new Error("Expected a gh-aw logs report with episode data");
  const local = name => !name || (typeof name === "string" && name.toLowerCase() === repo.toLowerCase());
  const runs = new Set(report.runs.filter(r => selected.has(r?.run_id) && local(r.repository)).map(r => r.run_id));
  // gh-aw can return an empty report with exit code zero when every artifact read fails.
  if (selected.size && !runs.size) throw new Error("gh-aw returned none of the requested runs");
  const members = new Map();
  for (const episode of report.episodes) {
    if (typeof episode?.episode_id !== "string" || !episode.episode_id.trim() || !Array.isArray(episode.run_ids)) continue;
    members.set(episode.episode_id, new Set(episode.run_ids.filter(id => runs.has(id))));
  }
  const edges = [];
  for (const edge of report.edges) {
    const ids = members.get(edge?.episode_id);
    if (!ids || !local(edge.source_repo)) continue;
    const { source_run_id: source, target_run_id: target } = edge;
    if (!ids.has(source) || !ids.has(target)) continue;
    const trait = edge.edge_type;
    if (trait !== "workflow_call" && trait !== "dispatch_workflow") continue;
    edges.push({ episode: edge.episode_id, source, target, from: selected.get(source), to: selected.get(target), trait });
  }
  return groupEpisodes(runs.size, edges);
}

/**
 * Turns one poll of gh results ({ repo: { nameWithOwner, url, defaultBranchRef, stargazerCount }, login, issues, pulls, runs, workflows,
 * triggers: { [workflow id]: trigger names or null } }) into city data (see city.md, Data). Every building links to its GitHub page. Logins never reach the data: you
 * (the gh user) are Mona, Copilot is the copilot engine and everyone else is Ducky. Also returns the lookup tables
 * writes need: issue and pull request numbers, and which workflow each run or agent factory dispatches.
 */
export function toCityData(raw, { limits = LIMITS, host: web = "https://github.com" } = {}) {
  const repo = raw.repo?.nameWithOwner || "", base = raw.repo?.url || `${web}/${repo}`;
  const host = new URL(base).origin, branch = raw.repo?.defaultBranchRef?.name || "main", me = raw.login || "";
  const issues = (raw.issues || []).slice(0, limits.issues), pulls = (raw.pulls || []).slice(0, limits.pulls);
  const issueIds = new Set(issues.map(i => `issue-${i.number}`));
  const pullOfBranch = new Map(pulls.filter(p => p.state === "OPEN").map(p => [p.headRefName, `pull-${p.number}`]));
  const dispatch = new Map(), timeline = [], mine = [], theirs = [], copilot = [];
  const visit = (id, person, time) => (person === "mona" ? mine : person === "copilot" ? copilot : theirs).push({ id, time });

  const cityIssues = issues.map(i => {
    const id = `issue-${i.number}`, state = i.state === "CLOSED" ? "closed" : "open";
    const closeReason = state === "closed" && githubCloseReason(i.stateReason);
    const assignee = who((i.assignees || []).map(a => a.login), me);
    const labels = (i.labels || []).map(l => clip(l.name ?? l, 40)).filter(Boolean).slice(0, 8);
    timeline.push({ time: i.updatedAt || i.createdAt, text: `Issue #${i.number} ${issueActivity(state, closeReason, i.createdAt, i.updatedAt)}: ${clip(i.title, 100)}` });
    if (state === "open") visit(id, assignee || "ducky", i.updatedAt);
    const related = bodyLinks(i.body, host);
    if (i.parent) related.push({ relation: "parent", ref: issueRef(i.parent, repo) });
    for (const [field, relation] of [["subIssues", "subIssue"], ["blockedBy", "blockedBy"], ["blocking", "blocks"], ["closedByPullRequestsReferences", "closedBy"]]) {
      for (const node of i[field]?.nodes ?? []) if (node) related.push({ relation, ref: issueRef(node, repo) });
    }
    return { id, number: i.number, title: clip(i.title, 120) || `Issue #${i.number}`, state, labels, ...(related.length && { related }), ...(closeReason ? { closeReason } : {}), ...(assignee ? { assignee } : {}), url: i.url };
  });
  const cityPulls = pulls.map(p => {
    const id = `pull-${p.number}`;
    const state = p.state === "MERGED" ? "merged" : p.state === "CLOSED" ? "closed" : p.isDraft ? "draft" : "open";
    const author = who([p.author?.login].filter(Boolean), me);
    const related = (p.closingIssuesReferences || []).map(r => ({ relation: "closes", ref: issueRef(r, repo) }));
    related.push(...bodyLinks(p.body, host));
    const reviewers = (p.reviewRequests ?? []).map(r => r.login ? who([r.login], me) : "team").filter(Boolean);
    const checks = state === "merged" ? "success" : checksOf(p.statusCheckRollup);
    const review = state === "merged" ? "approved" : REVIEW[p.reviewDecision] || "pending";
    timeline.push({ time: p.mergedAt || p.updatedAt, text: `#${p.number} ${state === "open" ? "updated" : state}: ${clip(p.title, 100)}` });
    if (state === "open" || state === "draft") visit(id, author || "ducky", p.updatedAt);
    return { id, number: p.number, title: clip(p.title, 120) || `#${p.number}`, state, size: (p.additions || 0) + (p.deletions || 0),
      ...(p.headRefName ? { branch: clip(p.headRefName, 255) } : {}),
      ...(checks ? { checks } : {}), ...(state === "draft" || state === "closed" ? {} : { review }), ...(author ? { author } : {}), ...pullLinks(related, issueIds, repo, reviewers), url: p.url };
  });

  // Each workflow's newest run (gh lists newest first): agentic workflows (gh-aw .lock.yml) are agent factories and
  // the others Actions runs; the default branch's newest runs set the town hall's status.
  const { latest, agentic, agentIds, runs: shown } = shownRuns(raw, limits);
  const cityAgents = agentic.map(w => {
    const id = `agent-${w.id}`, r = latest.get(w.id), s = r ? runState(r) : "";
    const source = String(w.path || "").replace(/\.lock\.ya?ml$/i, ".md");
    const file = SOURCE.test(source) ? { source } : {};
    dispatch.set(id, { workflow: w.id, name: w.name, ...file });
    return { id, name: clip(w.name, 80) || id, ...file, engine: "copilot", status: s === "running" || s === "queued" ? "running" : s === "success" ? "success" : s === "failure" ? "failure" : "idle",
      url: r?.url || workflowUrl(base, w.path) };
  });
  // A run whose workflow's triggers are known carries them, so the city knows whether Run workflow can dispatch it.
  const cityRuns = shown.map(r => {
    const id = `run-${r.databaseId}`, status = runState(r);
    const target = r.headBranch === branch ? "branch" : pullOfBranch.get(r.headBranch) || "";
    const on = cityTriggers(raw.triggers?.[r.workflowDatabaseId]);
    const path = (raw.workflows || []).find(w => w.id === r.workflowDatabaseId)?.path;
    dispatch.set(id, { workflow: r.workflowDatabaseId, name: r.workflowName, ...(on ? { dispatchable: on.includes("workflow_dispatch") } : {}), ...(SOURCE.test(path || "") ? { source: path } : {}) });
    timeline.push({ time: r.updatedAt || r.createdAt, text: `${clip(r.workflowName, 60)} on ${clip(r.headBranch, 40)}: ${status}` });
    return { id, number: r.databaseId, name: clip(r.workflowName, 80) || id, status, ...(target ? { for: target } : {}), ...(on ? { workflow: { on } } : {}), url: r.url };
  });
  const hall = branchStatus(raw.runs, branch, agentIds);

  const recent = list => list.sort(byTime).slice(-limits.visits).reverse().map(v => v.id);
  const people = [
    { id: "mona", avatar: "mona", label: "You", visits: recent(mine) },
    { id: "ducky", avatar: "ducky", label: "Contributors", visits: recent(theirs) },
    ...(copilot.length ? [{ id: "copilot", avatar: "copilot", label: "Copilot coding agent", visits: recent(copilot) }] : []),
  ];
  const events = timeline.filter(e => e.time).sort(byTime).slice(-limits.events).map(e => ({ time: stamp(e.time), text: clip(e.text, 140) }));
  const data = { name: repo, host, stars: raw.repo?.stargazerCount, branch: { name: branch, status: hall, url: `${base}/tree/${encodeURIComponent(branch)}`,
    ...(raw.head && { head: raw.head }) },
    issues: cityIssues, pulls: cityPulls, runs: cityRuns, deployments: cityDeployments(raw), releases: cityReleases(raw.releases),
    ...(raw.codeScanning ? { codeScanning: cityCodeScanning(raw.codeScanning) } : {}), ...citySecrets(raw), agents: cityAgents, people, events };
  return { data, dispatch, branch };
}

const SECRETS_PATH = "/actions/secrets?per_page=100", VARIABLES_PATH = "/actions/variables?per_page=100";
// Actions secrets and variables need admin access; GitHub never returns secret values.
const ACTIONS_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,199}$/;
const actionsNames = list => (Array.isArray(list) ? list : []).filter(x => ACTIONS_NAME.test(x?.name ?? "") && !/^GITHUB_/i.test(x.name));
const updatedOf = x => typeof x.updated_at === "string" ? { updatedAt: x.updated_at.slice(0, 40) } : {};
function citySecrets(raw) {
  return {
    ...(raw.secrets ? { secrets: actionsNames(raw.secrets.secrets).map(x => ({ name: x.name, ...updatedOf(x) })) } : {}),
    ...(raw.variables ? { variables: actionsNames(raw.variables.variables).map(x => ({ name: x.name, value: String(x.value ?? ""), ...updatedOf(x) })) } : {}),
  };
}

// ----- writes ------------------------------------------------------------------------------------------------------

const line = (value, where, max) => {
  if (typeof value !== "string") throw fail(400, `${where} must be a string`);
  const v = value.trim();
  if (!v) throw fail(400, `${where} is required`);
  if (v.length > max || CONTROL.test(v) || /[\r\n]/.test(v)) throw fail(400, `${where} must be one line of at most ${max} characters`);
  return v;
};
const issueBodyArg = value => {
  const body = typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value;
  if (typeof body !== "string" || body.length > LIMITS.body || CONTROL.test(body)) throw fail(400, `body must be text of at most ${LIMITS.body} characters`);
  return `--body=${body}`;
};
const labelsOf = value => {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > LIMITS.labels) throw fail(400, `labels must be an array of at most ${LIMITS.labels} labels`);
  const out = value.map((l, i) => line(l, `labels[${i}]`, LIMITS.label));
  if (out.some(l => l.includes(","))) throw fail(400, "labels must not contain commas");
  return [...new Set(out)];
};
// gh fails on labels the repository does not have, so the city only offers and accepts the repository's own.
const known = (labels, snapshot) => {
  const names = snapshot.labels?.map(l => l.name);
  const missing = names ? labels.find(l => !names.includes(l)) : undefined;
  if (missing !== undefined) throw fail(400, `label "${missing}" does not exist in this repository`);
  return labels;
};
const numberOf = (action, prefix) => {
  const n = action.number ?? (typeof action.id === "string" && action.id.startsWith(`${prefix}-`) ? Number(action.id.slice(prefix.length + 1)) : NaN);
  if (!Number.isSafeInteger(n) || n < 1) throw fail(400, `${prefix === "issue" ? "issue" : "pull request"} number must be a positive integer`);
  return n;
};
/** A new workflow file's path: a gh-aw source (.md) or an Actions workflow (.yml) directly in .github/workflows, never a lock file. */
export function newWorkflowPath(path) {
  if (typeof path !== "string" || !SOURCE.test(path) || /\.lock\.ya?ml$/i.test(path))
    throw fail(400, "path must name a new .md or .yml file directly in .github/workflows, not a .lock.yml");
  return path;
}
// City assignees to gh: you are Mona (@me) and Copilot is @copilot; Ducky stands for everyone else, so it cannot be assigned.
const ASSIGN = { mona: "@me", copilot: "@copilot" };
const assigneeOf = value => {
  if (value == null || value === "") return "";
  if (!(value in ASSIGN)) throw fail(400, value === "ducky" ? "Ducky stands for other contributors: assign Mona (you), Copilot or nobody" : "assignee must be mona, copilot or empty");
  return value;
};

/** Validates a write action and returns the gh argument lists that carry it out, in order. */
export function planAction(action, { repo, snapshot, now = Date.now, lock = null }) {
  if (!action || typeof action !== "object") throw fail(400, "action must be an object");
  const R = `--repo=${repo}`;
  switch (action.type) {
    case "repo.star": {
      if (typeof action.starred !== "boolean") throw fail(400, "starred must be a boolean");
      return [["api", action.starred ? "--method=PUT" : "--method=DELETE", `user/starred/${repo}`]];
    }
    case "issue.create": {
      const title = line(action.title, "title", LIMITS.title), labels = known(labelsOf(action.labels), snapshot), assignee = assigneeOf(action.assignee);
      return [["issue", "create", R, `--title=${title}`, issueBodyArg(String(action.body ?? "")), ...labels.map(l => `--label=${l}`), ...(assignee ? [`--assignee=${ASSIGN[assignee]}`] : [])]];
    }
    case "issue.comment":
    case "issue.edit": {
      const n = numberOf(action, "issue"), was = snapshot.issues.get(n);
      if (!was) throw fail(404, `issue #${n} is not in the city; wait for the next poll`);
      if (action.type === "issue.comment") {
        const body = issueBodyArg(action.body);
        if (!action.body.trim()) throw fail(400, "comment is required");
        return [["issue", "comment", String(n), R, body]];
      }
      const args = [];
      if (action.title != null) { const title = line(action.title, "title", LIMITS.title); if (title !== was.title) args.push(`--title=${title}`); }
      if (action.body !== undefined) args.push(issueBodyArg(action.body));
      if (action.labels != null) {
        const next = labelsOf(action.labels), old = was.labels;
        known(next.filter(l => !old.includes(l)), snapshot);
        args.push(...next.filter(l => !old.includes(l)).map(l => `--add-label=${l}`), ...old.filter(l => !next.includes(l)).map(l => `--remove-label=${l}`));
      }
      if (action.assignee !== undefined && (action.assignee || "") !== was.assignee) {
        const next = assigneeOf(action.assignee);
        args.push(...was.logins.map(l => `--remove-assignee=${/copilot/i.test(l) ? "@copilot" : l}`), ...(next ? [`--add-assignee=${ASSIGN[next]}`] : []));
      }
      const steps = args.length ? [["issue", "edit", String(n), R, ...args]] : [];
      if (action.closeReason != null && (action.state !== "closed" || !CLOSE_REASONS.includes(action.closeReason)))
        throw fail(400, "closeReason must be completed or not planned when closing an issue");
      if (action.state != null) {
        if (!["open", "closed"].includes(action.state)) throw fail(400, "state must be open or closed");
        if (action.state !== was.state) steps.push(["issue", action.state === "closed" ? "close" : "reopen", String(n), R,
          ...(action.closeReason ? [`--reason=${action.closeReason}`] : [])]);
      }
      return steps;
    }
    case "workflow.dispatch": {
      const target = typeof action.id === "string" && snapshot.dispatch.get(action.id);
      if (!target) throw fail(404, "only the city's agent factories and Actions runs can dispatch their workflow");
      if (target.dispatchable === false) throw fail(409, `${clip(target.name, 60) || "this workflow"} has no workflow_dispatch trigger, so GitHub cannot run it by hand`);
      return [["workflow", "run", String(target.workflow), R, `--ref=${snapshot.branch}`]];
    }
    case "pull.merge": {
      const n = numberOf(action, "pull"), was = snapshot.pulls.get(n);
      if (!was) throw fail(404, `pull request #${n} is not in the city; wait for the next poll`);
      if (was.state !== "OPEN" || was.isDraft) throw fail(409, `pull request #${n} is not open and ready for review`);
      const method = action.method ?? "squash";
      if (!MERGE_METHODS.includes(method)) throw fail(400, `method must be one of ${MERGE_METHODS.join(", ")}`);
      return [["pr", "merge", String(n), R, `--${method}`]];
    }
    case "workflow.create":
    case "workflow.edit": {
      const creating = action.type === "workflow.create";
      const target = creating ? null : typeof action.id === "string" && snapshot.dispatch.get(action.id);
      if (!creating && !target?.source) throw fail(404, "only the city's agent factories and Actions runs with a file in .github/workflows can be edited");
      const source = creating ? newWorkflowPath(action.path) : target.source;
      for (const key of creating ? ["head"] : ["sha", "head"]) if (typeof action[key] !== "string" || !SHA.test(action[key])) throw fail(400, `${key} must be a 40-character commit or blob SHA`);
      const content = action.content;
      if (typeof content !== "string" || !content.trim() || Buffer.byteLength(content) > LIMITS.source || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(content))
        throw fail(400, `content must be the workflow file's text, at most ${LIMITS.source / 1024} KB`);
      const file = source.split("/").pop(), agentic = source.endsWith(".md");
      const stem = file.replace(/\.(md|ya?ml)$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "workflow";
      const branch = `city/${stem}-${now().toString(36)}`, name = creating ? file : clip(target.name, 80) || file;
      const lockPath = source.replace(/\.md$/, ".lock.yml"), lockFile = lockPath.split("/").pop(), compiled = agentic && lock?.file;
      const verb = creating ? "Add" : "Edit";
      const body = [`${creating ? "Added" : "Edited"} \`${source}\` in the RepoTown city's crafting table.`,
        ...(compiled ? ["", `The city server ran \`gh aw compile\` and committed the ${creating ? "new" : "updated"} \`${lockFile}\`.`]
          : agentic ? ["", `This is a gh-aw workflow: run \`gh aw compile\` on this branch to ${creating ? "create" : "update"} \`${lockFile}\` before merging.`,
            ...(lock?.error ? [`The city server could not compile it: ${clip(lock.error, 300)}`] : [])] : [])].join("\n");
      return [
        ["api", "--method=POST", `repos/${repo}/git/refs`, `--raw-field=ref=refs/heads/${branch}`, `--raw-field=sha=${action.head}`],
        ["api", "--method=PUT", `repos/${repo}/contents/${source}`, `--raw-field=message=${verb} ${file} in the city`,
          `--raw-field=content=${Buffer.from(content, "utf8").toString("base64")}`, ...(creating ? [] : [`--raw-field=sha=${action.sha}`]), `--raw-field=branch=${branch}`],
        ...(compiled ? [["api", "--method=PUT", `repos/${repo}/contents/${lockPath}`, `--raw-field=message=Compile ${file} in the city`,
          `--field=content=@${lock.file}`, ...(lock.sha ? [`--raw-field=sha=${lock.sha}`] : []), `--raw-field=branch=${branch}`]] : []),
        ["pr", "create", R, `--base=${snapshot.branch}`, `--head=${branch}`, `--title=${creating ? `Add the ${name} workflow` : `Edit the ${name} workflow`}`, `--body=${body}`],
      ];
    }
    default: throw fail(400, "type must be repo.star, issue.create, issue.edit, issue.comment, workflow.dispatch, workflow.create, workflow.edit or pull.merge");
  }
}

// gh subcommands a write may run, and the arguments each takes besides --repo and --flag=value options.
const WRITES = { "issue create": 0, "issue edit": 1, "issue comment": 1, "issue close": 1, "issue reopen": 1, "workflow run": 1, "pr merge": 1, "pr create": 0 };
// Workflow edit writes: a city/ branch, then workflow files committed to it, with these fields only. A
// PUT without sha creates a file (a lock file the workflow did not have yet); GitHub refuses it for an existing file.
const API_FIELDS = { POST: ["ref", "sha"], PUT: ["message", "content", "sha", "branch"] };
const API_REQUIRED = { POST: ["ref", "sha"], PUT: ["message", "content", "branch"] };
function checkApi(args, repo) {
  const [, method, endpoint, ...fields] = args, verb = /^--method=(POST|PUT)$/.exec(method || "")?.[1];
  if (endpoint === `user/starred/${repo}`) {
    invariant((method === "--method=PUT" || method === "--method=DELETE") && !fields.length, "starring takes only PUT or DELETE without fields");
    return;
  }
  invariant(verb, `gh api must POST or PUT, got ${clip(method, 20)}`);
  const path = verb === "POST" ? (endpoint === `repos/${repo}/git/refs` ? "refs" : null)
    : endpoint?.startsWith(`repos/${repo}/contents/`) && SOURCE.test(endpoint.slice(`repos/${repo}/contents/`.length)) ? "contents" : null;
  invariant(path, `gh api ${verb} ${clip(endpoint, 80)} is not a city write on ${repo}`);
  /** @type {Record<string, string>} */
  const values = {};
  let upload = false;
  for (const f of fields) {
    // --field=content=@file reads a compiled lock file's base64 from a folder ghAwCompiler made; every other value is raw.
    const m = /^--raw-field=([a-z]+)=(.*)$/s.exec(f) || /^--field=(content)=@(.*)$/s.exec(f);
    invariant(m && API_FIELDS[verb].includes(m[1]) && !(m[1] in values), `gh api ${verb} takes only ${API_FIELDS[verb].join(", ")} fields, once each`);
    invariant(!/[\r\n]/.test(m[2]), `gh api ${verb} fields must be one line`);
    if (f.startsWith("--field=")) {
      upload = true;
      invariant(m[2].startsWith(COMPILE_PREFIX) && COMPILED.test(m[2].slice(COMPILE_PREFIX.length)), "gh api PUT may only upload a compiled lock file");
      invariant(/\.lock\.yml$/.test(endpoint), "gh api PUT uploads a compiled file only to a .lock.yml");
    }
    values[m[1]] = m[2];
  }
  invariant(API_REQUIRED[verb].every(k => k in values), `gh api ${verb} needs ${API_REQUIRED[verb].join(", ")}`);
  invariant(!("sha" in values) || SHA.test(values.sha), `gh api ${verb} needs a 40-character sha`);
  invariant(verb === "PUT" || "sha" in values, "gh api POST needs a 40-character sha");
  const branch = verb === "POST" ? values.ref.replace(/^refs\/heads\//, "") : values.branch;
  invariant((verb === "PUT" || values.ref.startsWith("refs/heads/")) && EDIT_BRANCH.test(branch), `gh api ${verb} may only write a new city/ branch, got ${clip(branch, 60)}`);
  invariant(verb === "POST" || upload || /^[A-Za-z0-9+/]+=*$/.test(values.content), "gh api PUT content must be base64");
}
/**
 * Asserts what every write relies on right before gh runs: write mode, no room (the for-real city is single player),
 * a loaded snapshot, and steps that are known gh write commands on this repository with --flag=value options only.
 */
export function checkWrite({ mode, room, repo, snapshot, steps }) {
  invariant(mode === "write", `write attempted in ${mode} mode`);
  invariant(room === false, "write attempted while a room is running; the for-real city is single player");
  invariant(typeof repo === "string" && REPO.test(repo), `bad repository ${repo}`);
  invariant(snapshot && snapshot.data && snapshot.issues instanceof Map && snapshot.pulls instanceof Map, "write attempted before the city loaded GitHub");
  invariant(Array.isArray(steps) && steps.length <= 4, "a write runs at most four gh commands");
  for (const args of steps) {
    invariant(Array.isArray(args) && args.every(a => typeof a === "string"), "gh arguments must be strings");
    if (args[0] === "api") { checkApi(args, repo); continue; }
    const command = `${args[0]} ${args[1]}`, positional = WRITES[command];
    invariant(positional !== undefined, `gh ${command} is not a city write`);
    const rest = args.slice(2 + positional);
    invariant(positional === 0 || /^[1-9]\d*$/.test(args[2]), `gh ${command} needs a number, got ${clip(args[2], 40)}`);
    invariant(rest.filter(a => a === `--repo=${repo}`).length === 1 && !rest.some(a => a.startsWith("--repo=") && a !== `--repo=${repo}`), `gh ${command} must target ${repo} exactly once`);
    invariant(rest.every(a => /^--[a-z][a-z-]*(=|$)/.test(a)), `gh ${command} options must be --flag or --flag=value`);
    invariant(rest.every(a => a.startsWith("--body=") || !/[\r\n]/.test(a)), `gh ${command} options must be one line`);
    invariant(command !== "pr create" || rest.some(a => a.startsWith("--head=") && EDIT_BRANCH.test(a.slice(7))), "gh pr create may only propose a city/ branch");
  }
}

// ----- the poller and the API --------------------------------------------------------------------------------------

/**
 * Creates the for-real city for one repository. options: { mode: "read" | "write", repo: "owner/name", run (gh
 * runner, see ghRunner; every call is traced), interval (ms between polls, default 30 s), room (a function that says
 * whether a room is running; writes refuse while it does), compile (compiles an edited gh-aw workflow, see
 * ghAwCompiler), now }. Returns { mode, repo, token, state(),
 * poll(), source(id), act(action), handle(req, res) }. Only authenticated state requests drive periodic refreshes.
 * @param {{mode?: string, tasks?: boolean, repo?: string, env?: NodeJS.ProcessEnv, host?: string,
 *   run?: ReturnType<typeof ghRunner>, compile?: ReturnType<typeof ghAwCompiler>, interval?: number,
 *   room?: () => boolean, now?: () => number, token?: string}} [options]
 */
export function createRealCity({ mode = "read", tasks = false, repo, env = process.env, host = `https://${env.GH_HOST || "github.com"}`,
  run: runGh = ghRunner({ env }), compile = ghAwCompiler({ env }), interval = 30000, room = () => false, now = Date.now, token = randomBytes(24).toString("base64url") } = {}) {
  if (!MODES.includes(mode)) throw new Error(`city mode must be ${MODES.join(" or ")}`);
  if (typeof repo !== "string" || !REPO.test(repo)) throw new Error("--city-repo must look like owner/name");
  if (!(Number.isFinite(interval) && interval >= 1000)) throw new Error("city poll interval must be at least 1000 ms");
  if (typeof room !== "function") throw new Error("city room must be a function that says whether a room runs");
  if (mode === "write" && room()) throw new Error("--city-write is single player only; drop --room");
  const run = traced(runGh);
  if (tasks && (mode !== "read" || !room())) throw new Error("Cloud tasks require a read-only city in a presenter room");
  const labs = tasks ? cloudTasks(repo, run) : null;
  debug.poll("city %s in %s mode, polling every %d ms", repo, mode, interval);
  const json = async args => JSON.parse(await run(args));
  let snapshot = null, version = 0, body = "", error = "", updated = "", inflight = null, lastPoll = -Infinity, login = null;
  let enabled = true, revision = 0, delta = null, retryAt = 0;
  let reading = 0;
  const waiting = [];
  // Limit fan-out from deployments and workflows as well as the top-level lists.
  async function read(args) {
    if (reading >= 4) await new Promise(resolve => waiting.push(resolve));
    else reading++;
    try {
      if (now() < retryAt) throw new Error("GitHub API throttled; polling paused");
      if (args[0] !== "api") return await run(args);
      const { body, quota } = ghResponse(await run([...args, "--include"]));
      if (quota?.status >= 400) throw Object.assign(new Error(`GitHub HTTP ${quota.status}`), { quota });
      if (quota?.remaining === 0 && quota.reset > now()) retryAt = Math.max(retryAt, quota.reset);
      return body;
    } catch (e) {
      const { quota } = e;
      if (quota?.status === 429 || quota?.retryAfter || quota?.remaining === 0 || /HTTP 429\b|rate limit|too many requests|abuse detection/i.test(e.message)) {
        const after = quota?.retryAfter;
        const retry = /^\d+$/.test(after) ? now() + Number(after) * 1000 : Date.parse(after);
        const reset = quota?.remaining === 0 ? quota.reset : 0;
        const until = Math.max(retry || 0, reset || 0);
        retryAt = Math.max(retryAt, until > now() ? until : now() + 60000);
      }
      throw e;
    } finally {
      if (waiting.length) waiting.shift()();
      else reading--;
    }
  }
  const pollJson = async args => JSON.parse(await read(args));
  const watchers = new Set();
  function publish() {
    revision++;
    for (const wake of watchers) wake();
  }
  // A pending authenticated state read owns the timer. No reader, no background GitHub traffic.
  const due = () => enabled ? Math.max(lastPoll + interval, throttleUntil, retryAt) : Infinity;
  function waitForChange(res) {
    return new Promise(resolve => {
      const wake = () => {
        clearTimeout(timer);
        watchers.delete(wake);
        res.off("close", wake);
        resolve(undefined);
      };
      const timer = setTimeout(wake, Math.min(25000, Math.max(0, due() - now())));
      watchers.add(wake);
      res.once("close", wake);
    });
  }
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  const triggerCache = new Map();
  const dispatches = dispatchReader(path => pollJson(["api", `repos/${repo}${path}`]), now, TRIGGER_TTL, debug.poll);
  let rateLimits = null, throttleUntil = 0;
  let notifications, nextInbox = 0;

  // gh's list commands hide response headers. One uncharged request covers both budgets.
  async function checkLimits() {
    const at = now();
    let resources;
    try {
      ({ resources } = await pollJson(["api", "rate_limit"]));
    } catch (e) { debug.poll("rate limits unavailable: %s", e.message); }
    const limits = {};
    for (const [key, resource] of [["rest", "core"], ["graphql", "graphql"]]) {
      const { limit, remaining, reset } = resources?.[resource] ?? {};
      if (Number.isSafeInteger(limit) && limit > 0 && Number.isSafeInteger(remaining) && remaining >= 0 &&
          Number.isSafeInteger(reset) && reset * 1000 > at) {
        limits[key] = { limit, remaining, reset, low: remaining <= limit * 0.1 };
      } else if (rateLimits?.[key]?.reset * 1000 > at) limits[key] = rateLimits[key];
    }
    const buckets = Object.values(limits);
    rateLimits = buckets.length ? limits : null;
    throttleUntil = 0;
    for (const bucket of buckets) {
      if (!bucket.low) continue;
      const reset = bucket.reset * 1000;
      throttleUntil = Math.max(throttleUntil, bucket.remaining ? Math.min(reset, at + interval * 4) : reset);
    }
    if (buckets.some(b => !b.remaining)) throw new Error("GitHub API budget exhausted; polling paused until reset");
  }

  // The triggers of the workflows behind the city's Actions runs, each read once per TRIGGER_TTL. A workflow gh cannot
  // read keeps unknown triggers (the city's default, which can dispatch) until its next read; GitHub has the last word.
  async function triggersFor(ids) {
    const out = {}, t0 = now();
    let reads = 0;
    await Promise.all(ids.filter(id => Number.isSafeInteger(id) && id > 0).map(async id => {
      const hit = triggerCache.get(id);
      if (hit && now() - hit.at < TRIGGER_TTL) { out[id] = hit.names; return; }
      reads++;
      let names = null;
      try {
        names = triggersOf(await read(["workflow", "view", String(id), `--repo=${repo}`, "--yaml"]));
        debug.poll("workflow %d triggers: %s", id, names?.join(", ") || "none found");
      } catch (e) { debug.poll("workflow %d: triggers unknown: %s", id, e.message); }
      if (now() >= retryAt) triggerCache.set(id, { at: now(), names });
      out[id] = names;
    }));
    debug.poll("triggers of %d workflow(s): %d read in %d ms, %d cached", ids.length, reads, now() - t0, ids.length - reads);
    return out;
  }

  async function fetchAll() {
    await checkLimits();
    const R = `--repo=${repo}`;
    login ??= (await read(["api", "user", "--jq", ".login"])).trim();
    const optionalRead = async path => {
      try {
        const response = await pollJson(["api", `repos/${repo}${path}`]);
        if (!["/pages", SECRETS_PATH, VARIABLES_PATH].includes(path) && !Array.isArray(response)) throw new Error("expected a list");
        return response;
      }
      catch (e) { debug.poll("data unavailable for %s: %s", path, e.message); return null; }
    };
    async function inbox() {
      if (labs || roomRunning() || now() < nextInbox) return;
      nextInbox = now() + 60000;
      const threads = await optionalRead("/notifications?all=false&per_page=50");
      if (!threads) {
        notifications = { items: notifications?.items ?? [], unavailable: true };
        return;
      }
      // Keep personal threads outside city data. Never forward API URLs or comment bodies.
      const items = [];
      for (const thread of threads.slice(0, 50)) {
        const subject = thread?.subject;
        if (!thread?.unread || !/^\d+$/.test(thread.id) || !subject?.title || !Number.isFinite(Date.parse(thread.updated_at))) continue;
        const match = /\/(issues|pulls)\/(\d+)$/.exec(subject.url);
        const target = match && (match[1] === "issues" ? subject.type === "Issue" : subject.type === "PullRequest")
          ? `${match[1] === "issues" ? "issue" : "pull"}-${match[2]}` : null;
        items.push({ id: String(thread.id), updated: thread.updated_at, title: clip(subject.title, 180),
          reason: clip(thread.reason, 50), type: clip(subject.type, 40), target });
      }
      notifications = { items: items.sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated)), unavailable: false };
    }
    // Drain the batch even if a required read fails, so the next poll cannot overlap it.
    const results = await Promise.allSettled([
      pollJson(["repo", "view", repo, "--json", `nameWithOwner,url,defaultBranchRef,stargazerCount${mode === "write" ? ",viewerHasStarred" : ""}`]),
      pollJson(["issue", "list", R, "--state=all", `--limit=${LIMITS.issues}`, `--json=${ISSUE_FIELDS}`]),
      pollJson(["pr", "list", R, "--state=all", `--limit=${LIMITS.pulls}`, `--json=${PULL_FIELDS}${labs ? ",id,fullDatabaseId,isCrossRepository,baseRefName" : ""}`]),
      pollJson(["run", "list", R, "--limit=100", `--json=${RUN_FIELDS}`]),
      pollJson(["workflow", "list", R, "--all", "--limit=100", `--json=${WORKFLOW_FIELDS}`]),
      pollJson(["label", "list", R, "--limit=100", "--json=name,color"]),
      readDeployments(optionalRead, null),
      optionalRead(RELEASES_PATH),
      optionalRead(CODE_SCANNING_PATH),
      optionalRead(SECRETS_PATH),
      optionalRead(VARIABLES_PATH),
      inbox(),
    ]);
    const [info, issues, pulls, runs, workflows, labels, sites, releases, codeScanning, secrets, variables] = results.map(result => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
    async function issueLinks() {
      const ids = issues.map(i => i.id).filter(Boolean);
      if (!ids.length) return;
      const fields = "number repository { nameWithOwner }";
      const query = `query($ids:[ID!]!) { nodes(ids:$ids) { ... on Issue {
        id parent { ${fields} }
        subIssues(first:100) { nodes { ${fields} } }
        blockedBy(first:100) { nodes { ${fields} } }
        blocking(first:100) { nodes { ${fields} } }
        closedByPullRequestsReferences(first:100, includeClosedPrs:true) { nodes { ${fields} } }
      } } } }`;
      try {
        const result = await pollJson(["api", "graphql", "-f", `query=${query}`, ...ids.flatMap(id => ["-f", `ids[]=${id}`])]);
        const nodes = new Map(result.data.nodes.filter(Boolean).map(node => [node.id, node]));
        for (const issue of issues) Object.assign(issue, nodes.get(issue.id));
      } catch (e) { debug.poll("issue relationships unavailable: %s", e.message); }
    }
    async function branchHead() {
      const branch = info.defaultBranchRef?.name;
      if (!branch) return;
      try {
        const ref = await pollJson(["api", `repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`]);
        if (!SHA.test(ref?.object?.sha)) throw new Error("missing commit SHA");
        return ref.object.sha;
      } catch (e) {
        debug.poll("branch head unavailable: %s", e.message);
        return snapshot?.branch === branch ? snapshot.data.branch.head : undefined;
      }
    }
    const [triggers, head] = await Promise.all([triggersFor(shownRuns({ runs, workflows }).runs.map(r => r.workflowDatabaseId)), branchHead(), issueLinks()]);
    if (now() < retryAt) throw new Error("GitHub API throttled; polling paused");
    await labs?.poll(pulls);
    return { repo: info, head, login, issues, pulls, runs, workflows, labels, triggers, ...sites, releases, codeScanning, secrets, variables };
  }
  // Serialize layout changes with presenter actions: a poll must not fill a
  // selected lot while GitHub is starting its task, or race a PR conversion.
  let scheduled;
  function poll() {
    if (!labs) return fetchSnapshot();
    if (!scheduled) {
      scheduled = queue.then(() => fetchSnapshot()).finally(() => { scheduled = null; });
      queue = scheduled;
    }
    return scheduled;
  }
  function fetchSnapshot(afterWrite = false) {
    if (inflight) debug.poll("poll already running; joining it");
    const t0 = now();
    if (!inflight && t0 < retryAt) return Promise.resolve();
    if (!inflight && t0 < throttleUntil && (!afterWrite || Object.values(rateLimits).some(b => !b.remaining))) {
      debug.poll("low API budget; skipping poll until %s", new Date(throttleUntil).toISOString());
      return Promise.resolve();
    }
    return (inflight ||= (debug.poll("poll %s", repo), fetchAll()).then(async raw => {
      const starred = mode === "write" ? raw.repo.viewerHasStarred : undefined;
      const out = toCityData(raw, { host });
      await dispatches(out.data, raw.workflows);
      if (now() < retryAt) throw new Error("GitHub API throttled; polling paused");
      const text = JSON.stringify([out.data, labelsIn(raw.labels), starred]);
      if (text !== body) {
        const rows = splitRows(snapshot?.data ?? {});
        const ops = diffOps(rows, out.data);
        // Row patches keep existing order. A reordered GitHub list needs a fresh snapshot.
        const keys = [...rows.keys()];
        delta = !labs && snapshot && [...splitRows(out.data).keys()].every((key, i) => key === keys[i])
          ? { base: version, ops } : null;
        body = text;
        version++;
      }
      const me = (login || "").toLowerCase();
      snapshot = { data: out.data, starred, dispatch: out.dispatch, branch: out.branch, labels: labelsIn(raw.labels),
        issues: new Map(raw.issues.map(i => [i.number, { title: i.title, state: i.state === "CLOSED" ? "closed" : "open", labels: (i.labels || []).map(l => l.name ?? l),
          logins: (i.assignees || []).map(a => (a.login.toLowerCase() === me ? "@me" : a.login)), assignee: who((i.assignees || []).map(a => a.login), login) }])),
        pulls: new Map(raw.pulls.map(p => [p.number, { state: p.state, isDraft: !!p.isDraft }])) };
      if (labs) projectTasks();
      else if (!roomRunning()) refreshEpisodes(raw.runs, out.data.agents);
      error = ""; updated = new Date(now()).toISOString();
      debug.poll("polled %s in %d ms: %d issues, %d pull requests, %d runs, %d workflows, %d labels, %d dispatch targets, branch %s, version %d",
        repo, now() - t0, raw.issues.length, raw.pulls.length, raw.runs.length, raw.workflows.length, raw.labels.length, out.dispatch.size, out.branch, version);
    }).catch(e => {
      error = e.message;
      debug.poll("poll %s failed in %d ms: %s", repo, now() - t0, error);
    }).finally(() => { lastPoll = now(); inflight = null; publish(); }));
  }
  // The authenticated poll drives this slower clock. Neither state reads nor writes wait for artifacts.
  let graph = EMPTY_EPISODES, nextMine = 0, mining = false, sampledKey = "", candidateKey = "", mineFailed = false;
  function refreshEpisodes(runs, agents) {
    const selected = episodeRuns(runs, agents);
    candidateKey = JSON.stringify(runs.filter(r => selected.has(r.databaseId)).map(r => [r.databaseId, r.workflowDatabaseId, r.updatedAt]));
    if (new Set(selected.values()).size < 2) {
      graph = EMPTY_EPISODES;
      sampledKey = "";
      mineFailed = false;
      return;
    }
    if (candidateKey === sampledKey) { mineFailed = false; return; }
    if (mining || now() < nextMine || rateLimits?.rest?.low || rateLimits?.graphql?.low) return;
    const key = candidateKey;
    nextMine = now() + EPISODE_INTERVAL;
    mining = true;
    mineEpisodes(selected).then(result => {
      if (candidateKey !== key) return;
      graph = result;
      mineFailed = false;
      sampledKey = result.runs === selected.size ? key : "";
    }, e => {
      debug.poll("episode mining failed: %s", e instanceof SyntaxError ? "invalid JSON" : e.message);
      if (candidateKey === key) mineFailed = true;
    }).finally(() => { mining = false; publish(); });
  }
  async function mineEpisodes(selected) {
    // gh-aw also writes cache metadata relative to cwd. Keep it out of the checkout.
    const dir = await mkdtemp(join(tmpdir(), "repotown-episodes-"));
    try {
      const target = env.GH_HOST && env.GH_HOST !== "github.com" ? `${env.GH_HOST}/${repo}` : repo;
      const output = await run(["aw", "logs", "--stdin", `--repo=${target}`, "--artifacts=info,usage",
        "--output=logs", "--max-storage=32", "--json"], [...selected.keys()].join("\n") + "\n", dir);
      return episodeGraph(JSON.parse(output), selected, repo);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  /**
   * The workflow file behind an agent factory or an Actions run on the default branch, for the crafting tables: its
   * text, its blob SHA and the branch's head commit, which a later workflow.edit needs to propose a change.
   */
  async function source(id) {
    if (!snapshot) await poll();
    if (!snapshot) throw fail(503, error || "the city has not loaded GitHub yet");
    const target = typeof id === "string" && snapshot.dispatch.get(id);
    if (!target?.source) throw fail(404, "only the city's agent factories and Actions runs with a file in .github/workflows have a workflow file");
    const branch = snapshot.branch, ref = encodeURIComponent(branch);
    const [file, head] = await Promise.all([
      json(["api", `repos/${repo}/contents/${target.source}?ref=${ref}`]),
      json(["api", `repos/${repo}/git/ref/heads/${ref}`]),
    ]);
    if (file?.type !== "file" || typeof file.content !== "string" || !SHA.test(file.sha || "")) throw fail(502, `GitHub returned no file for ${target.source}`);
    if (!SHA.test(head?.object?.sha || "")) throw fail(502, `GitHub returned no head commit for ${branch}`);
    const content = Buffer.from(file.content, "base64").toString("utf8");
    if (Buffer.byteLength(content) > LIMITS.source) throw fail(413, `${target.source} is larger than ${LIMITS.source / 1024} KB`);
    debug.act("read %s for %s: %d bytes, blob %s, head %s", target.source, id, content.length, file.sha.slice(0, 7), head.object.sha.slice(0, 7));
    return { id, kind: id.startsWith("agent-") ? "agent" : "run", path: target.source, sha: file.sha, head: head.object.sha, branch, content };
  }
  let projected;
  function projectTasks() {
    const next = labs.project(snapshot.data);
    if (JSON.stringify(next.tasks) !== JSON.stringify(projected?.tasks)) version++;
    projected = next;
  }
  const state = () => ({ mode, repo, url: `${snapshot?.data.host || host}/${repo}`, revision, version, updated, interval, error, rateLimits,
    polling: { enabled, interval },
    ...(!labs && !roomRunning() && { episodes: mining ? { ...graph, pending: true } : mineFailed ? { ...graph, error: true } : graph }),
    ...(!labs && !roomRunning() && notifications ? { notifications } : {}),
    labels: snapshot?.labels ?? [], starred: snapshot?.starred, data: snapshot?.data ?? null, ...projected });
  function task(action) {
    const job = queue.then(async () => {
      if (!labs || !roomRunning()) throw fail(403, "Cloud tasks require the room presenter and --city-tasks");
      if (!snapshot) throw fail(503, "Wait for City to load the repository");
      const result = await labs.act(action);
      projectTasks();
      if (result.number) await fetchSnapshot(true);
      else publish();
      return { ...result, state: state() };
    });
    queue = job.catch(e => debug.act("cloud task failed: %s", e.message));
    return job;
  }
  // Writes run one at a time, each followed by a fresh poll so the city shows the result at once.
  const roomRunning = () => { const on = room(); invariant(typeof on === "boolean", "room() must say true or false"); return on; };
  const refuse = () => {
    if (mode !== "write") return fail(403, "the city is read-only; restart serve with --city-write to act on GitHub");
    if (roomRunning()) return fail(403, "write is not allowed in room mode: the for-real city is single player");
    return null;
  };
  // Details are read on demand rather than including GitHub descriptions and comments in every city snapshot.
  async function issueDetails(id) {
    const refused = refuse();
    if (refused) throw refused;
    const n = numberOf({ id }, "issue");
    if (!snapshot) await poll();
    if (!snapshot) throw fail(503, error || "the city has not loaded GitHub yet");
    if (!snapshot.issues.has(n)) throw fail(404, `issue #${n} is not in the city; wait for the next poll`);
    const issue = await json(["issue", "view", String(n), `--repo=${repo}`, "--json=body,createdAt,closedAt,stateReason,updatedAt,comments"]);
    const after = refuse();
    if (after) throw after;
    if (typeof issue?.body !== "string") throw fail(502, `GitHub returned no body for issue #${n}`);
    const closeReason = githubCloseReason(issue.stateReason);
    const events = [
      { time: issue.createdAt, text: "Issue opened" },
      { time: issue.closedAt, text: closeReason ? `Issue closed as ${closeReason}` : "Issue closed" },
      ...(issue.comments || []).map(c => ({ time: c.createdAt, text: c.body ? `Comment: ${clip(c.body, 180)}` : "Comment added" })),
    ];
    if (issue.updatedAt && !events.some(event => event.time === issue.updatedAt)) events.push({ time: issue.updatedAt, text: "Issue last updated" });
    const timeline = events.filter(event => event.time).sort(byTime).slice(-MAX_TIMELINE).map(event => ({ ...event, time: stamp(event.time) }));
    return { body: issue.body, timeline };
  }
  function act(action) {
    const what = `${action?.type ?? "?"} ${action?.id ?? action?.number ?? ""}`.trim();
    let refused;
    try { refused = refuse(); } catch (e) { return Promise.reject(e); }
    if (refused) { debug.act("refused %s: %s", what, refused.message); return Promise.reject(refused); }
    debug.act("queued %s", what);
    const job = queue.then(async () => {
      const t0 = now();
      if (!snapshot) { debug.act("%s: no snapshot yet; polling first", what); await poll(); }
      if (!snapshot) throw fail(503, error || "the city has not loaded GitHub yet");
      if (action?.type === "workflow.create") action = await newWorkflow(action);
      planAction(action, { repo, snapshot, now });
      const lock = await compiled(action);
      let out = "", steps;
      try {
        steps = planAction(action, { repo, snapshot, now, lock });
        debug.act("%s plans %d gh command(s)%s", what, steps.length, steps.length ? "" : "; nothing changed");
        for (const args of steps) {
          // A room could start while the write waited in the queue, so the invariants are checked again before each command.
          checkWrite({ mode, room: roomRunning(), repo, snapshot, steps: [args] });
          out = await run(args);
        }
      } finally { await lock?.dispose?.(); }
      // A poll started before the write may still have the previous star state.
      if (inflight) await inflight;
      await fetchSnapshot(true);
      const url = /https:\/\/\S+/.exec(out)?.[0] || "";
      const created = /\/issues\/(\d+)/.exec(url)?.[1];
      const opened = /\/pull\/(\d+)/.exec(url)?.[1];
      const proposes = action.type === "workflow.edit" || action.type === "workflow.create";
      const id = action.type === "issue.create" ? (created ? `issue-${created}` : "") : proposes ? (opened ? `pull-${opened}` : "") : String(action.id ?? "");
      invariant(action.type !== "issue.create" || !steps.length || id, "gh issue create printed no issue URL");
      invariant(!proposes || id, "gh pr create printed no pull request URL");
      debug.act("%s done in %d ms: id %s url %s", what, now() - t0, id || "-", url || "-");
      return { ok: true, id, url, changed: steps.length > 0, ...(lock?.file ? { compiled: lock.path } : {}), state: state() };
    });
    queue = job.catch(e => { debug.act("%s failed: %s", what, e.message); });
    return job;
  }
  // A new workflow starts from the default branch's head commit and must not replace a file that is already there.
  async function newWorkflow(action) {
    const path = newWorkflowPath(action.path), ref = encodeURIComponent(snapshot.branch);
    const head = await json(["api", `repos/${repo}/git/ref/heads/${ref}`]);
    if (!SHA.test(head?.object?.sha || "")) throw fail(502, `GitHub returned no head commit for ${snapshot.branch}`);
    let exists = false;
    try {
      const found = await json(["api", `repos/${repo}/contents/${path}?ref=${head.object.sha}`]);
      exists = Array.isArray(found) || !!found?.sha;
    } catch (e) {
      if (!/404|not found/i.test(e.message)) throw e;
    }
    if (exists) throw fail(409, `${path} already exists on ${snapshot.branch}; open its building to edit it`);
    return { ...action, head: head.object.sha };
  }
  // An edited gh-aw workflow (.md) is compiled before anything is written, with the lock file's blob SHA at the commit the
  // edit starts from. A compile that fails still lets the .md be proposed: { error } tells the pull request why.
  /** @returns {Promise<{path: string, error?: string, file?: string, sha?: string, lock?: string, dispose?: () => Promise<void>} | null>} */
  async function compiled(action) {
    const source = action?.type === "workflow.create" ? action.path : action?.type === "workflow.edit" ? snapshot.dispatch.get(action.id)?.source : null;
    if (typeof source !== "string" || !source.endsWith(".md")) return null;
    const path = source.replace(/\.md$/, ".lock.yml");
    let out;
    try { out = await compile(source, action.content); } catch (e) {
      debug.act("compile %s failed: %s", source, e.message);
      return { path, error: e.message };
    }
    try {
      const file = await json(["api", `repos/${repo}/contents/${path}?ref=${action.head}`]);
      if (SHA.test(file?.sha || "")) out.sha = file.sha;
    } catch (e) {
      if (!/404|not found/i.test(e.message)) { await out.dispose?.(); throw e; }
    }
    return { ...out, path };
  }
  const send = (res, status, data) => {
    const text = JSON.stringify(data);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(text),
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'" });
    res.end(text);
  };
  /** Serves CITY_PREFIX requests on the loopback preview server (which already checked the Host header). */
  async function handle(req, res) {
    const t0 = now();
    const path = (req.url || "").split("?")[0].slice(CITY_PREFIX.length);
    res.once?.("finish", () => debug.http("%s %s: %d in %d ms", req.method, clip(path, 40), res.statusCode, now() - t0));
    try {
      const denied = localAccessError(req, token);
      if (denied) return send(res, denied.status, { error: denied.error });
      if (path === "polling" && req.method === "POST") {
        const settings = await readBody(req, 1024);
        if (typeof settings?.enabled !== "boolean" || !Number.isFinite(settings.interval) ||
            settings.interval < 5000 || settings.interval > 3600000) throw fail(400, "Expected enabled and an interval of 5000–3600000 ms");
        enabled = settings.enabled;
        interval = settings.interval;
        publish();
        return send(res, 200, state());
      }
      if (path === "state" && req.method === "GET") {
        const query = new URLSearchParams(req.url.split("?")[1]);
        const since = query.get("since");
        if (since === String(revision) && now() < due() && !inflight) await waitForChange(res);
        if (res.destroyed) return;
        if (inflight || now() >= due() || (!snapshot && !error)) await poll();
        if (since === String(revision)) return send(res, 200, null);
        const next = state();
        const base = query.get("version");
        if (since !== null && (base === String(version) || (delta && base === String(delta.base)))) {
          const { data, ...metadata } = next;
          return send(res, 200, base === String(version) ? metadata : { ...metadata, delta });
        }
        return send(res, 200, next);
      }
      if (path === "contents" && req.method === "GET") {
        if (!snapshot) await poll();
        if (!snapshot) throw fail(503, error || "the city has not loaded GitHub yet");
        const file = new URLSearchParams(req.url.split("?")[1]).get("path") ?? "";
        return send(res, 200, await browseContents(endpoint => json(["api", `repos/${repo}${endpoint}`]), snapshot.branch, file));
      }
      if (path === "workflow" && req.method === "GET") {
        return send(res, 200, await source(new URLSearchParams((req.url || "").split("?")[1] || "").get("id")));
      }
      if (path === "description" && req.method === "GET") {
        const id = new URLSearchParams(req.url.split("?")[1]).get("id");
        const kind = id?.startsWith("pull-") ? "pull" : "issue";
        const n = numberOf({ id }, kind);
        if (!snapshot) await poll();
        if (!snapshot) throw fail(503, error || "the city has not loaded GitHub yet");
        if (!snapshot[`${kind}s`].has(n)) throw fail(404, `${kind} #${n} is not in the city`);
        const item = await json(["api", `repos/${repo}/${kind}s/${n}`]);
        return send(res, 200, workDescription(item, who([item.user?.login].filter(Boolean), login)));
      }
      if (path === "issue" && req.method === "GET") {
        return send(res, 200, await issueDetails(new URLSearchParams((req.url || "").split("?")[1] || "").get("id")));
      }
      if ((path === "action" || path === "task") && req.method === "POST") {
        const action = await readBody(req);
        return send(res, 200, await (path === "task" ? task(action) : act(action)));
      }
      const known = ["state", "polling", "action", "workflow", "contents", "issue", "description"].includes(path);
      throw fail(known ? 405 : 404, known ? "Method not allowed" : "Not found");
    } catch (e) {
      const status = e.status || 500;
      if (status === 500 && !e.invariant) console.error(`city: ${e.message}`);
      debug.http("%s %s rejected %d: %s", req.method, clip(path, 40), status, e.message);
      if (!res.headersSent) send(res, status, { error: status === 500 && !e.invariant ? "Internal error" : e.message });
    }
  }
  return { mode, repo, token, get interval() { return interval; }, state, poll, source, act, handle };
}
