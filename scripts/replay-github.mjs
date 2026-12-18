// Read GitHub into dated, deliberately lossy City operations. Never serialize a REST object.
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { ghResponse } from "../src/server/real.mjs";
import { parseRepo, runState, branchStatus } from "../src/engine/github.js";
import { githubCloseReason } from "../src/engine/issues.js";
import { bodyLinks, pullLinks } from "../src/engine/related.js";
import { deploymentState } from "../src/engine/deployments.js";
import { MEMORY_BRANCH_NAME } from "../src/engine/workflow.js";
import { validReleaseTag } from "../src/engine/refs.js";
import { SCAN_SEVERITIES, SEVERITIES } from "../src/engine/catalog.js";

const digest = value => createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
const short = (s, n = 48) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const title = s => short(s, 160);
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
function excerpt(body) {
  const text = String(body ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "").trim();
  const first = sentences.segment(text).containing(0)?.segment ?? "";
  return short(first, 240);
}
const placeholder = (kind, s) => s ? `${kind} ${digest(s)}` : "";
const put = (key, value) => ({ op: "put", key, value });
const merge = (key, value) => ({ op: "merge", key, value });
const mascot = (user, association = "") => /^(copilot\b|copilot-swe-agent)/i.test(user?.login) ? "copilot"
  : ["OWNER", "MEMBER", "COLLABORATOR"].includes(association) ? "mona" : "ducky";
const actorId = user => user?.id || user?.login ? `${mascot(user)}-${digest(user.id ?? user.login.toLowerCase())}` : "";

export function instant(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw Error(`Invalid replay timestamp: ${short(value)}`);
  return time;
}

class RateLimitError extends Error {
  status = 429;
}

// All reads are serial. Share the reserve across pages, endpoints and repositories,
// and only wait if there is another request to make.
export function replayReads(run, warn, wait = sleep) {
  let resume = 0;
  async function pause(ms, reason) {
    if (ms > 2147483647) throw new RateLimitError("GitHub rate limit wait exceeds the timer range");
    const seconds = Math.ceil(ms / 1000);
    if (!wait) {
      resume = Date.now() + ms;
      throw new RateLimitError(`GitHub rate limit. Try again in ${seconds}s.`);
    }
    warn(`GitHub rate limit: ${reason}; waiting ${seconds}s`);
    await wait(ms);
  }
  return async args => {
    const api = args[0] === "api";
    if (api) args = [...args, "--include"];
    const pending = resume - Date.now();
    if (pending > 0) await pause(pending, "preserving API quota");
    resume = 0;
    for (let attempt = 0; ; attempt++) {
      try {
        const output = await run(args, undefined);
        if (!api) return output;
        const { body, quota } = ghResponse(output);
        if (quota?.status >= 400) throw Object.assign(Error(`GitHub HTTP ${quota.status}`), { quota });
        if (quota?.remaining <= 50 && quota.reset > Date.now()) resume = quota.reset + 1000;
        return body;
      } catch (error) {
        const { quota, message } = error;
        const limited = quota?.status === 429 || /HTTP 429\b|rate limit|too many requests|abuse detection/i.test(message) ||
          (quota?.status === 403 && (quota.remaining === 0 || quota.retryAfter));
        if (!limited) throw error;
        if (attempt === 3) throw new RateLimitError("GitHub rate limit persisted after 3 retries; retry mining later", { cause: error });
        const after = quota?.retryAfter;
        const retry = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
        const reset = quota?.remaining === 0 ? quota.reset + 1000 - Date.now() : 0;
        const ms = Math.max(retry || 0, reset || 0);
        await pause(ms > 0 ? ms : 60000 * 2 ** attempt, `retry ${attempt + 1}/3`);
      }
    }
  };
}

// Resolve only a visible City row. Nothing supplied by a viewer becomes a repository or API path.
export function itemReader(run) {
  const read = replayReads(run, console.warn, null);
  const pending = new Map();
  let idle = Promise.resolve();
  return async (repo, item) => {
    const resource = { issue: "issues", pull: "pulls", release: "releases", feature: "milestones" }[item.kind];
    const number = Number(item.id.slice(item.kind.length + 1));
    if (!resource || item.id !== `${item.kind}-${number}` || !Number.isSafeInteger(number) || number < 1 ||
        (item.number && item.number !== number) || parseRepo(repo) !== repo) throw Error("Not a recorded GitHub item");
    const path = `repos/${repo}/${resource}/${number}`;
    // Dialog navigation can overlap a previous lookup. Serialize across towns
    // so each new read observes the preceding response's quota.
    if (pending.has(path)) return pending.get(path);
    if (pending.size >= 8) throw Error("Too many GitHub items loading. Try again shortly.");
    const result = idle.then(() => read(["api", path])).then(json => {
      const data = JSON.parse(json);
      if ((item.kind === "release" ? data.id : data.number) !== number) throw Error("GitHub returned a different item");
      return { title: data.title ?? data.name ?? data.tag_name, body: data.body ?? data.description ?? "" };
    });
    pending.set(path, result);
    const done = () => { pending.delete(path); };
    idle = result.then(done, done);
    return result;
  };
}

export async function readTasks(run, warn) {
  let json;
  try {
    json = await run(["agent-task", "list", "--limit", "1000", "--json", "id,repository,createdAt,completedAt,state,pullRequestNumber"]);
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    warn("Copilot task list unavailable; omitting private task sessions");
    return [];
  }
  const tasks = JSON.parse(json);
  if (tasks.length === 1000) warn("Copilot task history limited to your latest 1000 tasks");
  return tasks;
}

export async function mineRepository(name, since, until, { run, warn, tasks, empirical = false }) {
  name = parseRepo(name).toLowerCase();
  const sample = empirical ? { start: new Date(since).toISOString(), end: new Date(until).toISOString(),
    issues: [], pulls: [], runs: [] } : null;
  const read = async (path, ...args) => JSON.parse(await run(["api", `repos/${name}${path}`, ...args]));
  async function* pages(path, field = "", optional = false, ...args) {
    for (let page = 1; ; page++) {
      let data;
      try {
        data = await read(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`, ...args);
      } catch (error) {
        if (!optional || page !== 1 || !/HTTP (403|404|410|409)\b/.test(error.message) || error instanceof RateLimitError) throw error;
        warn(`${name}: ${path.split("?")[0]} unavailable; omitted from replay`);
        if (sample && field === "workflow_runs") sample.runs = null;
        return;
      }
      const rows = field ? data[field] : data;
      if (!Array.isArray(rows)) throw Error(`Expected a GitHub list for ${path}`);
      if (sample && field === "workflow_runs") {
        for (const { created_at, run_started_at, updated_at, status, conclusion, run_attempt } of rows) {
          if (instant(created_at) >= since && instant(created_at) < until)
            sample.runs.push({ created_at, run_started_at, updated_at, status, conclusion, run_attempt });
        }
      }
      yield* rows;
      if (rows.length < 100) return;
    }
  }
  const repo = await read(""), branch = short(repo.default_branch, 80);
  if (!branch) throw Error(`${name}: missing default branch`);
  const events = [];
  function add(date, target, text, user, action, ...ops) {
    const at = instant(date);
    if (at <= until) events.push({ at, target, text: short(text, 72), actor: actorId(user), action, ops: ops.filter(Boolean) });
  }
  const start = new Date(since).toISOString(), end = new Date(until).toISOString();
  const updatedAfter = new Date(since - 1000).toISOString();
  const issues = new Set(), work = new Map(), milestones = new Map();
  for await (const m of pages("/milestones?state=all", "", true)) {
    const id = `feature-${m.number}`;
    milestones.set(m.number, { id, at: instant(m.created_at) });
    add(m.created_at, id, "Milestone created", m.creator, "", put(`features/${id}`, { title: title(m.title), body: excerpt(m.description) }));
  }
  // `since` is an update filter. Also include quiet open work, but never import today's
  // closed state as the starting state of an item touched during or after the window.
  for (const path of [`/issues?state=all&since=${updatedAfter}`, "/issues?state=open"]) {
    for await (const item of pages(path)) {
      if (instant(item.created_at) > until || work.has(item.number)) continue;
      const id = `${item.pull_request ? "pull" : "issue"}-${item.number}`;
      if (!item.pull_request) issues.add(id);
      const { number, user, assignee, closed_by, author_association, created_at, updated_at, closed_at, state_reason } = item;
      work.set(number, { id, created: instant(created_at), item: {
        number, title: title(item.title), user, assignee, closed_by, author_association, created_at, updated_at, closed_at, state_reason,
        pull_request: !!item.pull_request, milestone: item.milestone?.number, labels: (item.labels ?? []).map(l => short(l.name, 32)),
        body: excerpt(item.body), related: bodyLinks(item.body, "https://github.com", !!item.pull_request)
          .filter(link => /^#\d+$/.test(link.ref)).slice(0, 8),
      } });
    }
  }
  const queue = [];
  for (const [number, entry] of work) {
    const { id, item: i } = entry, isPull = !!i.pull_request, key = `${isPull ? "pulls" : "issues"}/${id}`;
    const pr = isPull ? await read(`/pulls/${number}`) : null;
    const timeline = [];
    if (instant(i.updated_at) >= since || isPull) {
      for await (const event of pages(`/issues/${number}/timeline`)) {
        const date = event.submitted_at || event.created_at || event.committer?.date;
        if (date) timeline.push({ date, event });
      }
    }
    timeline.sort((a, b) => instant(a.date) - instant(b.date));
    if (sample && entry.created >= since && entry.created < until) {
      const row = { created_at: i.created_at, user: i.user };
      if (!isPull) sample.issues.push(row);
      else {
        const { updated_at, closed_at, merged_at, state, additions, deletions, commits } = pr;
        const reviews = timeline.filter(({ event }) => event.event === "reviewed")
          .map(({ event, date }) => ({ user: event.user ?? event.actor, state: event.state, submitted_at: date }));
        sample.pulls.push({ ...row, updated_at, closed_at, merged_at, state, additions, deletions, commits, reviews });
      }
    }
    const first = (...types) => timeline.find(({ event }) => types.includes(event.event))?.event;
    const draft = first("ready_for_review", "convert_to_draft");
    const author = mascot(i.user, i.author_association);
    const related = isPull && pr.base?.ref !== repo.default_branch ? i.related.map(l => ({ ...l, relation: "mentions" })) : i.related;
    const links = pullLinks(related, issues, name, []);
    const issue = links.closes && work.get(Number(links.closes.slice(6)));
    const milestone = milestones.get(i.milestone);
    const labels = new Set(i.labels);
    for (const { event: e } of timeline.slice().reverse()) {
      if (e.event === "labeled") labels.delete(short(e.label?.name, 32));
      if (e.event === "unlabeled") labels.add(short(e.label?.name, 32));
    }
    const size = isPull ? pr.additions + pr.deletions : 0;
    const opened = {
      number, title: title(first("renamed")?.rename?.from ?? i.title), body: i.body,
      ...isPull ? { author, state: (draft ? draft.event === "ready_for_review" : pr.draft) ? "draft" : "open",
        branch: placeholder("head", pr.head?.ref), base: pr.base?.ref === repo.default_branch ? branch : placeholder("base", pr.base?.ref),
        ...(issue && issue.created <= entry.created && { closes: issue.id }),
        ...(Number.isSafeInteger(size) && instant(pr.updated_at) <= entry.created && { size }),
        ...(milestone && milestone.at <= entry.created && !first("milestoned", "demilestoned") && { feature: milestone.id }),
      } : { state: "open", labels: [...labels].slice(0, 8),
        ...(i.assignee && !first("assigned", "unassigned") && { assignee: mascot(i.assignee) }) },
      ...(related.length && { related }),
    };
    add(i.created_at, id, `${isPull ? "PR" : "Issue"} #${number} opened`, i.user, isPull ? "code" : "createIssue", put(key, opened));
    if (isPull && Number.isSafeInteger(size) && instant(pr.updated_at) > entry.created) {
      add(pr.updated_at, id, `PR #${number} size recorded`, null, "", merge(key, { size }));
    }
    if (isPull && issue) {
      add(new Date(Math.max(entry.created, issue.created)).toISOString(), id, `PR #${number} linked`, null, "",
        merge(key, { closes: issue.id }), put(`flows/${id}>${issue.id}`, { label: "closes" }));
    }
    const merged = pr?.merged_at, closed = merged || i.closed_at;
    for (const { date, event: e } of timeline) {
      if (instant(date) < entry.created) continue;
      let patch, action = "", text = short(e.event, 32).replaceAll("_", " ");
      const finalClose = e.event === "closed" && closed && instant(date) === instant(closed);
      const actor = e.actor ?? e.user ?? e.author ?? (finalClose ? i.closed_by : null);
      switch (e.event) {
        case "closed":
          if (merged && instant(date) === instant(merged)) continue;
          patch = { state: "closed", ...(!isPull && finalClose && { closeReason: githubCloseReason(i.state_reason) }) };
          break;
        case "merged": continue; // Use merged_at and merged_by, even if the timeline also reports a close.
        case "reopened": patch = { state: "open", closeReason: null }; break;
        case "ready_for_review": patch = { state: "open" }; break;
        case "convert_to_draft": patch = { state: "draft" }; break;
        case "renamed": patch = { title: title(e.rename.to) }; break;
        case "assigned": case "unassigned":
          if (!isPull) action = e.event === "assigned" && mascot(e.assignee) === "copilot" ? "delegate" : "assign";
          if (!isPull) patch = { assignee: e.event === "assigned" ? mascot(e.assignee) : null };
          break;
        case "labeled": case "unlabeled":
          if (e.event === "labeled") labels.add(short(e.label.name, 32));
          else labels.delete(short(e.label.name, 32));
          if (!isPull) patch = { labels: [...labels].slice(0, 8) };
          break;
        case "reviewed": case "review_dismissed": {
          const state = e.state?.toLowerCase();
          if (e.event === "review_dismissed") patch = { review: "pending" };
          else if (state === "approved" || state === "changes_requested") {
            action = "review";
            patch = { review: state === "approved" ? "approved" : "changes" };
            text = patch.review;
          } else if (state === "commented") action = "chat";
          break;
        }
        case "review_requested": case "review_request_removed":
          patch = { reviewers: e.event === "review_requested" ? [e.requested_team ? "team" : mascot(e.requested_reviewer)] : [] };
          break;
        case "committed": action = "repair"; text = placeholder("Commit", e.sha); break;
        case "commented": text = placeholder("Comment", e.body || e.id); action = "chat"; break;
        case "milestoned": case "demilestoned": {
          const feature = milestones.get(e.milestone?.number ?? i.milestone);
          if (isPull && e.event === "demilestoned") patch = { feature: null };
          else if (isPull && feature?.at <= instant(date)) patch = { feature: feature.id };
          break;
        }
        case "added_to_merge_queue": case "removed_from_merge_queue":
          queue.push({ date, id, actor, added: e.event === "added_to_merge_queue" });
          continue;
      }
      if (text) add(date, id, `#${number} ${text}`, actor, action, patch && merge(key, patch));
    }
    if (closed && (merged || !timeline.some(t => t.event.event === "closed" && instant(t.date) === instant(closed)))) {
      add(closed, id, `#${number} ${merged ? "merged" : "closed"}`, pr?.merged_by ?? i.closed_by, "",
        merge(key, { state: merged ? "merged" : "closed", ...(!isPull && { closeReason: githubCloseReason(i.state_reason) }) }));
    }
    delete entry.item;
  }
  for await (const c of pages(`/pulls/comments?since=${updatedAfter}`, "", true)) {
    const pull = work.get(Number(c.pull_request_url?.split("/").at(-1)));
    if (pull && instant(c.created_at) >= pull.created) add(c.created_at, pull.id, placeholder("Review comment", c.body || c.id), c.user, "chat");
  }
  for (const task of tasks) {
    if (task.repository?.toLowerCase() !== name || !task.createdAt) continue;
    const id = `lab-${digest(task.id)}`, key = `agents/${id}`, pull = work.get(task.pullRequestNumber);
    add(task.createdAt, id, "Copilot session started", null, "", put(key, { name: "Copilot session", lab: true, engine: "copilot", status: "running" }));
    if (pull) add(new Date(Math.max(pull.created, instant(task.createdAt))).toISOString(), id, "Session linked", null, "", merge(key, { for: pull.id }));
    if (task.completedAt) add(task.completedAt, id, "Copilot session finished", null, "", merge(key, { status: task.state === "completed" ? "success" : "failure" }));
  }
  const waiting = new Map();
  for (const { date, actor, id, added } of queue.sort((a, b) => instant(a.date) - instant(b.date))) {
    if (added) waiting.set(id, { id, target: id });
    else waiting.delete(id);
    add(date, id, added ? "Enqueued" : "Dequeued", actor, "", put("queues/merge", { name: "Merge queue", items: [...waiting.values()] }));
  }
  for await (const c of pages(`/commits?since=${start}&until=${end}`, "", true)) {
    add(c.commit.committer.date, "branch", placeholder("Commit", c.sha), c.author ?? c.committer, "");
  }
  for await (const b of pages("/branches", "", true)) {
    if (!b.name.startsWith("memory/") || !MEMORY_BRANCH_NAME.test(b.name)) continue;
    const id = `memory/${digest(b.name)}`;
    for await (const c of pages(`/commits?sha=${encodeURIComponent(b.name)}&until=${end}`)) {
      add(c.commit.committer.date, id, "Memory updated", c.author, "", put(`memories/${id}`, { files: [{ path: "snapshot", content: digest(c.sha) }] }));
      if (instant(c.commit.committer.date) < since) break;
    }
  }
  await mineRuns({ pages, read, add, work, branch: repo.default_branch, since, until });
  await mineArtifacts({ pages, add, since, until });
  events.sort((a, b) => a.at - b.at);
  const observations = sample && (await import("./empirical/observations.mjs")).observe(sample);
  return { data: { name, host: false, branch: { name: branch } }, events, ...(sample && { observations }) };
}

async function mineRuns({ pages, read, add, work, branch, since, until }) {
  const agents = new Set(), updates = [], prior = new Set();
  for await (const w of pages("/actions/workflows", "workflows", true)) {
    if (!/\.lock\.ya?ml$/i.test(w.path)) continue;
    agents.add(w.id);
    add(w.created_at, `agent-${w.id}`, "Agent installed", null, "", put(`agents/agent-${w.id}`, { name: short(w.name), engine: "copilot" }));
  }
  for await (const r of pages("/actions/runs", "workflow_runs", true)) {
    if (instant(r.created_at) > until) continue;
    const pull = work.get(r.pull_requests?.[0]?.number);
    const target = pull?.created <= instant(r.created_at) ? pull.id : r.head_branch === branch ? "branch" : "";
    const agent = agents.has(r.workflow_id) || /\.lock\.ya?ml(?:@.*)?$/i.test(r.path);
    // Runs are listed by creation, not completion. An older slow run may
    // still finish in the window after a newer one has already completed.
    if (r.status === "completed" && instant(r.updated_at) < since) {
      const slot = `${r.workflow_id}:${target}`;
      if (prior.has(slot)) continue;
      prior.add(slot);
    }
    const id = agent ? `agent-${r.workflow_id}` : `run-${r.id}`;
    const attempts = r.run_attempt ?? 1;
    const first = r.status === "completed" && instant(r.updated_at) < since ? attempts : 1;
    for (let attempt = first; attempt <= attempts; attempt++) {
      const run = attempt === attempts ? r : await read(`/actions/runs/${r.id}/attempts/${attempt}`);
      const update = (date, status) => updates.push({ date, status, id, agent, target, name: short(r.name),
        actor: run.triggering_actor ?? r.actor, workflow: r.workflow_id, number: r.id });
      if (attempt === first) update(r.created_at, "queued");
      if (run.run_started_at && instant(run.run_started_at) >= instant(r.created_at)) update(run.run_started_at, "running");
      if (run.status === "completed") update(run.updated_at, runState(run));
    }
  }
  const latest = new Map(), agentRun = new Map();
  for (const u of updates.sort((a, b) => instant(a.date) - instant(b.date) || a.number - b.number)) {
    const { date, status, id, agent, target, name, actor, workflow, number } = u;
    const key = agent ? `agents/${id}` : `runs/${id}`;
    const ops = [];
    if (agent) {
      const state = status === "queued" ? "running" : status === "cancelled" ? "idle" : status;
      if ((agentRun.get(id) ?? 0) <= number) {
        agentRun.set(id, number);
        ops.push(put(key, { name, engine: "copilot", status: state, ...(target && target !== "branch" && { for: target }) }));
      }
    } else {
      ops.push(status === "queued" ? put(key, { number, name, status, ...(target && { for: target }) }) : merge(key, { status }));
      if (target) {
        if (!latest.has(target)) latest.set(target, new Map());
        const checks = latest.get(target);
        if ((checks.get(workflow)?.number ?? 0) <= number) {
          checks.set(workflow, { number, workflow_id: workflow, head_branch: branch,
            status: status === "running" ? "in_progress" : status === "queued" ? "queued" : "completed", conclusion: status });
          const result = branchStatus(checks.values(), branch, new Set());
          ops.push(target === "branch" ? merge("branch", { status: result }) : merge(`pulls/${target}`, { checks: result }));
        }
      }
    }
    add(date, id, `${name} ${status}`, status === "queued" ? actor : null, "", ...ops);
  }
}

async function mineArtifacts({ pages, add, since, until }) {
  const deployments = [], prior = new Set();
  for await (const d of pages("/deployments", "", true)) {
    if (instant(d.created_at) > until) continue;
    const environment = short(d.environment), id = `deploy-${digest(d.environment)}`;
    if (instant(d.updated_at) < since) {
      if (prior.has(id)) continue;
      prior.add(id);
    }
    deployments.push({ date: d.created_at, id, environment, actor: d.creator, number: d.id, status: "pending" });
    for await (const s of pages(`/deployments/${d.id}/statuses`)) {
      deployments.push({ date: s.created_at, id, environment, actor: s.creator, number: d.id, status: deploymentState(s.state) });
    }
  }
  const latest = new Map();
  for (const d of deployments.sort((a, b) => instant(a.date) - instant(b.date) || a.number - b.number)) {
    const current = (latest.get(d.id) ?? 0) <= d.number;
    if (current) latest.set(d.id, d.number);
    add(d.date, d.id, `${d.environment} ${d.status}`, d.actor, "",
      current && put(`deployments/${d.id}`, { environment: d.environment, status: d.status }));
  }
  for await (const r of pages("/releases", "", true)) {
    if (r.draft || !r.published_at) continue;
    const id = `release-${r.id}`, tag = validReleaseTag(r.tag_name) && r.tag_name.length <= 32 ? r.tag_name : `v-${digest(r.tag_name)}`;
    add(r.published_at, id, `Released ${tag}`, r.author, "", put(`releases/${id}`, { tag, name: title(r.name),
      notes: excerpt(r.body), publishedAt: r.published_at, state: r.prerelease ? "prerelease" : "published", assets: r.assets?.length ?? 0 }));
  }
  for await (const a of pages("/dependabot/alerts", "", true)) {
    const id = `dep-${a.number}`, key = `dependencies/${id}`, severity = a.security_advisory?.severity;
    add(a.created_at, id, "Dependency alert", null, "", put(key, { number: a.number, name: placeholder("Package", a.dependency?.package?.name),
      ecosystem: short(a.dependency?.package?.ecosystem, 20), state: "alert", ...(SEVERITIES.includes(severity) && { severity }) }));
    const resolved = a.fixed_at ?? a.dismissed_at ?? a.auto_dismissed_at;
    if (resolved) add(resolved, id, "Dependency alert resolved", a.dismissed_by, "", { op: "delete", key });
  }
  for await (const a of pages("/code-scanning/alerts", "", true)) {
    const id = `scan-${a.number}`, key = `codeScanning/${id}`, severity = a.rule?.severity;
    add(a.created_at, id, "Scanning alert", null, "", put(key, { number: a.number, ...(SCAN_SEVERITIES.includes(severity) && { severity }) }));
    const resolved = a.fixed_at ?? a.dismissed_at;
    if (resolved) add(resolved, id, "Scanning alert resolved", a.dismissed_by, "", merge(key, { state: a.fixed_at ? "fixed" : "dismissed" }));
  }
  for await (const a of pages("/security-advisories", "", true)) {
    const id = `advisory-${digest(a.ghsa_id)}`, key = `advisories/${id}`;
    add(a.created_at, id, "Advisory opened", null, "", put(key, { state: a.state === "triage" ? "triage" : "draft" }));
    if (a.published_at) add(a.published_at, id, "Advisory published", null, "", merge(key, { state: "published" }));
    if (a.withdrawn_at) add(a.withdrawn_at, id, "Advisory withdrawn", null, "", merge(key, { state: "withdrawn" }));
    if (a.closed_at) add(a.closed_at, id, "Advisory closed", null, "", merge(key, { state: "closed" }));
  }
  const stars = [];
  for await (const s of pages("/stargazers", "", true, "-H", "Accept: application/vnd.github.star+json")) {
    if (instant(s.starred_at) <= until) stars.push(s.starred_at);
  }
  stars.sort();
  for (const [i, at] of stars.entries()) {
    if (i + 1 < stars.length && instant(stars[i + 1]) < since) continue;
    add(at, "branch", "Starred", null, "", merge("repo", { stars: i + 1 }));
  }
}
