#!/usr/bin/env node
// Mines a repository's history into a city playlist (src/engine/playlist.js): a start state and timed frames of row
// ops that replay issues opening and closing and pull requests opening, merging and closing in the repository city.
//
// Run from the root of a full clone of the repository (read-only; git, and gh for --source github):
//   node src/server/history.mjs --out history.json
//   node src/server/history.mjs --source github --since 2026-01-01 --bucket week --out history.json
//
// Sources: `git` (default; no token or network) reads first-parent merges, so it knows when pull requests merged and
// which issues they closed. `github` reads issues and pull requests with gh, so it also knows when they opened and closed.
// Logins never reach the playlist: maintainers become Mona, other people Ducky, and Copilot the copilot engine.
// With github, Copilot cloud agent tasks (`gh agent-task list`, the signed-in user's own; optional) add Copilot coding
// agents who sit on the issue their pull request closes, or stand by the pull request, while the task is active.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isMain } from "../is-main.mjs";
import { resolveRepo } from "./repo.mjs";
import { issueRef } from "../engine/related.js";
import { rowsOf, diffOps } from "../engine/net/store.js";
import { definePlaylist, FORMAT, VERSION, MAX_FRAMES } from "../engine/playlist.js";

export const BUCKETS = ["auto", "event", "day", "week", "month"];
const TICKER = 8, VISITS = 4, TITLE = 120;
const BOT = /\[bot\]$|^(dependabot|renovate|github-actions)\b/i;

const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** Maps a login, name or email to a mascot: "copilot" for Copilot, "" for other bots, "mona" for maintainers, else "ducky". */
export function mascot(who, maintainers = new Set()) {
  const ids = [who].flat().filter(Boolean).map(v => String(v).toLowerCase());
  const login = ids.map(v => /^\d+\+([^@]+)@users\.noreply\.github\.com$/.exec(v)?.[1]).find(Boolean);
  if (login) ids.push(login);
  if (ids.some(v => v.includes("copilot"))) return "copilot";
  if (ids.some(v => BOT.test(v))) return "";
  return ids.some(v => maintainers.has(v)) ? "mona" : "ducky";
}

// --- Git --------------------------------------------------------------------------------------------------------

const RS = "\x1e", US = "\x1f";
export const GIT_FORMAT = `${RS}%H${US}%cI${US}%an${US}%ae${US}%s${US}%b${US}`;
const CLOSES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi;

/**
 * Parses `git log --first-parent --reverse --shortstat --format=GIT_FORMAT` output into history events. Merges of
 * pull requests ("Merge pull request #12 from …" or a squash subject ending in "(#12)") become pull:merged events and
 * the issues their messages close become issue:closed events. Other commits become commit events when `commits` is
 * "all", or "auto" and no pull request merged.
 */
export function gitEvents(log, { maintainers = new Set(), commits = "auto" } = {}) {
  const records = String(log).split(RS).slice(1).map(r => {
    const [sha, time, name, email, subject, body = "", stat = ""] = r.split(US);
    const lines = /(\d+) insertions?\(\+\)/.exec(stat)?.[1] ?? 0, gone = /(\d+) deletions?\(-\)/.exec(stat)?.[1] ?? 0;
    return { sha, time, name, email, subject: subject.trim(), body: body.trim(), size: Number(lines) + Number(gone) };
  });
  const events = [];
  let merged = 0;
  for (const c of records) {
    const merge = /^Merge pull request #(\d+) from \S+/.exec(c.subject), squash = /\s*\(#(\d+)\)$/.exec(c.subject);
    const by = mascot([c.name, c.email], maintainers);
    if (merge || squash) {
      merged++;
      const number = Number((merge || squash)[1]);
      const title = merge ? (c.body.split("\n").find(l => l.trim()) || c.subject) : c.subject.slice(0, squash.index);
      const closes = [...`${c.subject}\n${c.body}`.matchAll(CLOSES)].map(m => Number(m[1])).filter(n => n !== number);
      events.push({ time: c.time, kind: "pull", action: "merged", number, title: clip(title, TITLE), by, size: c.size, closes });
      for (const n of closes) events.push({ time: c.time, kind: "issue", action: "closed", number: n, title: "" });
    } else events.push({ time: c.time, kind: "commit", action: "merged", sha: c.sha, title: clip(c.subject, TITLE), by, size: c.size });
  }
  const keep = commits === "all" || (commits === "auto" && !merged);
  return keep ? events : events.filter(e => e.kind !== "commit");
}

/** Runs git in `dir` and returns gitEvents for up to `limit` first-parent commits of `rev`, plus the resolved sha.
 * @param {{ dir?: string, rev?: string, limit?: number, maintainers?: Set<string>, commits?: string }} [options]
 */
export function readGit({ dir = process.cwd(), rev = "HEAD", limit = 500, maintainers, commits } = {}) {
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  if (git("rev-parse", "--is-shallow-repository").trim() !== "false") throw new Error("repotown: use a full clone; a shallow history misses merges");
  const sha = git("rev-parse", "--verify", "--end-of-options", `${rev}^{commit}`).trim();
  const log = git("-c", "log.showSignature=false", "log", "--first-parent", "--diff-merges=first-parent", "--reverse", "--shortstat",
    "--no-color", `--max-count=${limit}`, `--format=${GIT_FORMAT}`, sha);
  let branch = "";
  try { branch = git("symbolic-ref", "--short", "refs/remotes/origin/HEAD").trim().replace(/^origin\//, ""); } catch {}
  if (!branch) try { branch = git("rev-parse", "--abbrev-ref", "HEAD").trim(); } catch {}
  return { events: gitEvents(log, { maintainers, commits }), sha, branch: branch === "HEAD" ? "" : branch };
}

// --- GitHub -----------------------------------------------------------------------------------------------------

export const PULL_FIELDS = "number,title,createdAt,closedAt,mergedAt,isDraft,additions,deletions,author,mergedBy,closingIssuesReferences";
export const ISSUE_FIELDS = "number,title,createdAt,closedAt,labels";
export const TASK_FIELDS = "id,state,repository,createdAt,completedAt,pullRequestNumber,pullRequestTitle";
const ACTIVE = new Set(["queued", "in_progress", "idle", "waiting_for_user"]);

/**
 * Turns `gh agent-task list --json TASK_FIELDS` results into agent:started and agent:finished history events, one
 * Copilot coding agent per pull request of `repo`. Tasks without a pull request in `repo` are skipped. The agent starts
 * with the pull request's first session and finishes with its last, once no session is still active.
 */
export function agentEvents(tasks = [], { repo = "" } = {}) {
  const byPull = new Map();
  for (const t of tasks) {
    const number = Number(t.pullRequestNumber);
    if (!Number.isInteger(number) || number < 1 || !t.createdAt || !t.repository) continue;
    if (repo && String(t.repository).toLowerCase() !== repo.toLowerCase()) continue;
    if (!byPull.has(number)) byPull.set(number, []);
    byPull.get(number).push(t);
  }
  const events = [];
  for (const [number, list] of byPull) {
    const title = clip(list.find(t => t.pullRequestTitle)?.pullRequestTitle, TITLE);
    const start = list.map(t => t.createdAt).sort()[0];
    events.push({ time: start, kind: "agent", action: "started", number, title, by: "copilot" });
    if (list.some(t => ACTIVE.has(t.state))) continue;
    const end = list.map(t => t.completedAt).filter(Boolean).sort().at(-1);
    events.push({ time: end && end > start ? end : start, kind: "agent", action: "finished", number, title, by: "copilot" });
  }
  return events;
}

/**
 * Turns `gh pr list --json PULL_FIELDS` and `gh issue list --json ISSUE_FIELDS` results into history events.
 * Without explicit maintainers, the people who merged pull requests count as maintainers.
 */
export function githubEvents({ pulls = [], issues = [], tasks = [] }, { repo = "", maintainers = new Set() } = {}) {
  const team = maintainers?.size ? maintainers : new Set(pulls.map(p => p.mergedBy?.login?.toLowerCase()).filter(Boolean));
  const events = [];
  for (const p of pulls) {
    const title = clip(p.title, TITLE), number = p.number, by = mascot(p.author?.login, team);
    const related = (p.closingIssuesReferences || []).map(i => ({ relation: "closes", ref: issueRef(i, repo) }));
    const closes = related.filter(link => link.ref.startsWith("#")).map(link => Number(link.ref.slice(1)));
    const finished = p.mergedAt || p.closedAt;
    events.push({ time: p.createdAt, kind: "pull", action: "opened", number, title, by, draft: !!p.isDraft && !finished, size: (p.additions || 0) + (p.deletions || 0), closes, related });
    if (p.mergedAt) events.push({ time: p.mergedAt, kind: "pull", action: "merged", number, title, by });
    else if (p.closedAt) events.push({ time: p.closedAt, kind: "pull", action: "closed", number, title, by });
  }
  for (const i of issues) {
    const title = clip(i.title, TITLE), labels = (i.labels || []).map(l => clip(l.name ?? l, 40)).filter(Boolean).slice(0, 8);
    events.push({ time: i.createdAt, kind: "issue", action: "opened", number: i.number, title, labels });
    if (i.closedAt) events.push({ time: i.closedAt, kind: "issue", action: "closed", number: i.number, title });
  }
  events.push(...agentEvents(tasks, { repo }));
  return events;
}

/**
 * Reads the newest `limit` pull requests and issues of `repo` with gh, its default branch, and (when gh is signed in
 * with OAuth; otherwise none) the signed-in user's newest `limit` Copilot cloud agent tasks.
 * @param {{repo?: string, limit?: number, maintainers?: Set<string>}} [options]
 */
export function readGitHub({ repo, limit = 500, maintainers } = {}) {
  const gh = (...args) => JSON.parse(execFileSync("gh", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }));
  const pulls = gh("pr", "list", "-R", repo, "--state", "all", "--limit", String(limit), "--json", PULL_FIELDS);
  const issues = gh("issue", "list", "-R", repo, "--state", "all", "--limit", String(limit), "--json", ISSUE_FIELDS);
  let branch = "", tasks = [];
  try { branch = gh("repo", "view", repo, "--json", "defaultBranchRef").defaultBranchRef?.name || ""; } catch {}
  try { tasks = gh("agent-task", "list", "--limit", String(limit), "--json", TASK_FIELDS); } catch {}
  return { events: githubEvents({ pulls, issues, tasks }, { repo, maintainers }), branch };
}

// --- Compile ----------------------------------------------------------------------------------------------------

const day = time => String(time).slice(0, 10);
const monday = time => {
  const d = new Date(`${day(time)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const BUCKET = { event: (_, i) => `#${i}`, day, week: monday, month: time => String(time).slice(0, 7) };
const LABEL = { event: day, day, week: t => `Week of ${monday(t)}`, month: t => String(t).slice(0, 7) };

/**
 * Groups time-sorted events into frames: events sharing a day, week or month, one event each (event), or (auto) runs
 * of consecutive events split evenly so there are at most `frames` groups.
 */
export function groupEvents(events, bucket, frames = Infinity) {
  if (bucket === "auto") {
    const size = Math.max(1, Math.ceil(events.length / frames));
    return Array.from({ length: Math.ceil(events.length / size) }, (_, i) => events.slice(i * size, (i + 1) * size));
  }
  const groups = [];
  let key;
  events.forEach((e, i) => {
    const k = BUCKET[bucket](e.time, i);
    if (k !== key || !groups.length) groups.push([]);
    key = k;
    groups.at(-1).push(e);
  });
  return groups;
}
const labelOf = (bucket, group) => {
  if (bucket !== "auto") return LABEL[bucket](group[0].time);
  const from = day(group[0].time), to = day(group.at(-1).time);
  return from === to ? from : `${from} to ${to}`;
};

const ref = e => (e.kind === "commit" ? e.sha.slice(0, 7) : e.kind === "issue" ? `Issue #${e.number}` : `#${e.number}`);
const textOf = e => clip(e.kind === "agent"
  ? `Copilot ${e.action === "started" ? "started on" : "finished"} ${ref(e)}${e.title ? `: ${e.title}` : ""}`
  : `${ref(e)} ${e.action === "opened" ? "opened" : e.action}${e.title ? `: ${e.title}` : ""}`, 140);
const NOUN = { issue: "issue", pull: "pull request", commit: "commit", agent: "Copilot task" };
const summaryOf = group => {
  if (group.length === 1) return textOf(group[0]);
  const counts = new Map();
  for (const e of group) {
    const what = `${e.kind} ${e.kind === "commit" ? "landed" : e.action}`;
    counts.set(what, (counts.get(what) || 0) + 1);
  }
  return clip([...counts].map(([what, n]) => {
    const [kind, verb] = what.split(" ");
    return `${n} ${NOUN[kind]}${n === 1 ? "" : "s"} ${verb}`;
  }).join(", "), 140);
};

/**
 * Compiles history events into a playlist. Events before `since` fold into the start state, as do the oldest buckets
 * beyond `frames`. At most `keep` buildings stand at once: finished ones leave first, oldest first.
 */
export function compile(events, options = {}) {
  const { repo = "", host, branch = "main", since = "", until = "", keep = 60, source = {} } = options;
  let { bucket = "auto", frames: maxFrames = 120 } = options;
  if (!BUCKETS.includes(bucket)) throw new Error(`repotown: bucket must be one of ${BUCKETS.join(", ")}`);
  if (!(Number.isInteger(maxFrames) && maxFrames >= 1 && maxFrames <= MAX_FRAMES)) throw new Error(`repotown: frames must be an integer from 1 to ${MAX_FRAMES}`);
  if (!(Number.isInteger(keep) && keep >= 1 && keep <= 1000)) throw new Error("repotown: keep must be an integer from 1 to 1000");
  const sorted = events.filter(e => e.time && (!until || e.time <= until))
    .map((e, i) => [e, i]).sort((a, b) => (a[0].time < b[0].time ? -1 : a[0].time > b[0].time ? 1 : a[1] - b[1])).map(([e]) => e);
  const early = since ? sorted.filter(e => e.time < since) : [];
  const later = sorted.slice(early.length);
  let groups = groupEvents(later, bucket, maxFrames);
  if (groups.length > maxFrames) { early.push(...groups.slice(0, -maxFrames).flat()); groups = groups.slice(-maxFrames); }

  const issues = new Map(), pulls = new Map(), finished = new Map(), opened = new Map(), agents = new Map(), ticker = [], mona = [], ducky = [];
  let tick = 0;
  const visit = (list, id) => { const at = list.indexOf(id); if (at >= 0) list.splice(at, 1); list.push(id); if (list.length > VISITS * 4) list.shift(); };
  const apply = e => {
    tick++;
    if (e.kind === "agent") {
      if (e.action === "started") agents.set(e.number, tick); else agents.delete(e.number);
    } else if (e.kind === "issue") {
      const id = `issue-${e.number}`, was = issues.get(id);
      const item = { id, number: e.number, title: e.title || was?.title || `Issue #${e.number}`, state: e.action === "closed" ? "closed" : "open" };
      const labels = e.labels ?? was?.labels;
      if (labels?.length) item.labels = labels;
      issues.set(id, item);
      if (e.action === "closed") { finished.set(id, tick); visit(mona, id); } else { finished.delete(id); opened.set(id, tick); visit(ducky, id); }
    } else {
      const id = e.kind === "commit" ? `commit-${e.sha.slice(0, 7)}` : `pull-${e.number}`, was = pulls.get(id) || {};
      const state = e.action === "opened" ? (e.draft ? "draft" : "open") : e.action;
      const item = { ...was, id, title: e.title || was.title || id, state };
      if (e.kind === "pull") item.number = e.number;
      else if (repo && host !== false) item.url = `${host || "https://github.com"}/${repo}/commit/${e.sha}`;
      if (e.size != null) item.size = e.size;
      if (e.by) item.author = e.by; else if (e.by === "") delete item.author;
      if (e.closes?.length) item.closes = e.closes;
      if (e.related?.length) item.related = e.related;
      Object.assign(item, state === "merged" ? { checks: "success", review: "approved" } : state === "open" ? { checks: "pending", review: "pending" } : {});
      if (state === "draft" || state === "closed") { delete item.checks; delete item.review; }
      pulls.set(id, item);
      if (state === "merged" || state === "closed") { finished.set(id, tick); visit(mona, id); }
      else { finished.delete(id); if (!opened.has(id)) opened.set(id, tick); visit(ducky, id); }
    }
    const line = { time: day(e.time), text: textOf(e) };
    ticker.push(line);
    if (ticker.length > TICKER) ticker.shift();
  };
  const drop = id => { issues.delete(id); pulls.delete(id); finished.delete(id); opened.delete(id); };
  const prune = () => {
    let over = issues.size + pulls.size - keep;
    for (const [id] of [...finished].sort((a, b) => a[1] - b[1])) { if (over <= 0) break; drop(id); over--; }
    for (const [id] of [...opened].sort((a, b) => a[1] - b[1])) { if (over <= 0) break; if (issues.has(id) || pulls.has(id)) { drop(id); over--; } }
  };
  const state = () => {
    const pullList = [...pulls.values()].map(p => {
      const { closes, ...rest } = p, target = (closes || []).find(n => issues.has(`issue-${n}`));
      if (closes?.length && !rest.related) rest.related = closes.map(number => ({ relation: "closes", ref: `#${number}` }));
      return target ? { ...rest, closes: `issue-${target}` } : rest;
    });
    const present = id => issues.has(id) || pulls.has(id);
    const recent = list => list.filter(present).slice(-VISITS).reverse();
    const data = {
      name: repo || options.name || "repository",
      branch: { name: branch || "main", status: "success" },
      issues: [...issues.values()], pulls: pullList,
      people: [{ id: "mona", avatar: "mona", label: "Maintainers", visits: recent(mona) }, { id: "ducky", avatar: "ducky", label: "Contributors", visits: recent(ducky) }],
      events: ticker.map(t => ({ ...t })),
    };
    // Each active Copilot task is a coding agent sitting on the issue its pull request closes, else by the pull request.
    for (const [number] of [...agents].sort((a, b) => a[1] - b[1])) {
      const pull = pulls.get(`pull-${number}`), issue = (pull?.closes || []).find(n => issues.has(`issue-${n}`));
      const visits = issue ? [`issue-${issue}`] : pull ? [pull.id] : [];
      data.people.push({ id: `copilot-${number}`, avatar: "copilot", label: "Copilot coding agent", visits, script: "agent" });
    }
    if (host !== undefined) data.host = host;
    return data;
  };

  for (const e of early) apply(e);
  prune();
  const start = state();
  let rows = rowsOf(start);
  const frames = groups.map(group => {
    for (const e of group) apply(e);
    prune();
    const data = state(), ops = diffOps(rows, data);
    rows = rowsOf(data);
    return { time: labelOf(bucket, group), text: summaryOf(group), ops };
  });
  return {
    format: FORMAT, version: VERSION, name: repo || options.name || "repository",
    source: { ...source, bucket, events: sorted.length, from: groups[0]?.[0]?.time || "", to: groups.at(-1)?.at(-1)?.time || "" },
    start, frames,
  };
}

// --- CLI --------------------------------------------------------------------------------------------------------

const USAGE = `Usage: node src/server/history.mjs [options]

Mines the repository history into a city playlist (JSON) for RepoTown.play
or RepoTown.mount(container, { playlist }). Run it from the root of a full clone.

  --source git|github   git: first-parent merges (default, offline); github: issues and pull requests via gh
                        (github also adds your Copilot agent tasks on the repository, from gh agent-task list, when signed in)
  --repo owner/name     GitHub repository for links and --source github (default: resolved from the checkout)
  --host URL            GitHub host for links (default https://$GH_HOST or https://github.com); --no-links turns links off
  --dir PATH            Git checkout to read (default: the current directory)
  --rev REF             Git revision for --source git (default HEAD)
  --limit N             Commits, or pull requests and issues each, to read (default 500)
  --since DATE          Fold earlier history into the start state (ISO date)
  --until DATE          Ignore later history (ISO date or time)
  --bucket B            auto|event|day|week|month: events per frame (default auto: even runs of events, at most --frames)
  --frames N            Most frames to keep; older ones fold into the start state (default 120)
  --keep N              Most buildings standing at once; finished ones leave first (default 60)
  --maintainers LIST    Comma-separated logins, names or emails drawn as Mona (default: whoever merged, for github)
  --commits MODE        git only: auto|all|none, include commits that are not pull request merges (default auto)
  --out FILE            Write the playlist here (default stdout)
`;

/**
 * @param {string[]} [argv]
 * @param {{log?: (text: string) => void, write?: (text: string) => void}} [output]
 */
export function main(argv = process.argv.slice(2), { log = s => process.stderr.write(s), write = s => process.stdout.write(s) } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      source: { type: "string", default: "git" }, repo: { type: "string" }, host: { type: "string" }, "no-links": { type: "boolean" },
      rev: { type: "string", default: "HEAD" }, limit: { type: "string", default: "500" }, since: { type: "string" }, until: { type: "string" },
      bucket: { type: "string", default: "auto" }, frames: { type: "string", default: "120" }, keep: { type: "string", default: "60" },
      maintainers: { type: "string" }, commits: { type: "string", default: "auto" }, out: { type: "string" }, dir: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) { write(USAGE); return null; }
  const int = (name, lo, hi) => {
    const n = Number(values[name]);
    if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`repotown: --${name} must be an integer from ${lo} to ${hi}`);
    return n;
  };
  if (!["git", "github"].includes(values.source)) throw new Error("repotown: --source must be git or github");
  if (!["auto", "all", "none"].includes(values.commits)) throw new Error("repotown: --commits must be auto, all or none");
  const dir = resolve(values.dir || process.cwd());
  const maintainers = new Set((values.maintainers || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean));
  let repo = values.repo || "";
  const inDir = (cmd, args) => {
    try { return execFileSync(cmd, args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; }
  };
  if (!repo) try { repo = resolveRepo(process.env, [inDir]); } catch (e) { if (values.source === "github") throw e; }
  const limit = int("limit", 1, 10000);
  const read = values.source === "github"
    ? readGitHub({ repo, limit, maintainers })
    : readGit({ dir, rev: values.rev, limit, maintainers, commits: values.commits });
  const host = values.host ?? (process.env.GH_HOST ? `https://${process.env.GH_HOST}` : undefined);
  const playlist = compile(read.events, {
    repo, name: repo || basename(dir), host: values["no-links"] ? false : host, branch: read.branch,
    since: values.since, until: values.until, bucket: values.bucket, frames: int("frames", 1, MAX_FRAMES), keep: int("keep", 1, 1000),
    source: { kind: values.source, ...(read.sha ? { rev: read.sha } : {}), limit, ...(values.since ? { since: values.since } : {}), ...(values.until ? { until: values.until } : {}) },
  });
  definePlaylist(playlist);
  const json = `${JSON.stringify(playlist)}\n`;
  if (values.out) { mkdirSync(dirname(resolve(values.out)), { recursive: true }); writeFileSync(values.out, json); }
  else write(json);
  log(`repotown: ${playlist.frames.length} frames from ${playlist.source.events} events (${playlist.source.bucket}), ${json.length} bytes${values.out ? ` -> ${values.out}` : ""}\n`);
  return playlist;
}

if (isMain(import.meta.url)) {
  try { main(); } catch (e) { process.stderr.write(`${e.message}\n`); process.exitCode = 1; }
}
