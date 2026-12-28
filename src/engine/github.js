// A public GitHub repository read anonymously from the REST API (no token, no cookies): the "public repository"
// choice of the city's repo picker (see city.md, Repo picker). publicRepo() returns a read-only client with the same
// shape as a for-real client (see real.js), so the viewer follows it like --city-read. Anonymous REST calls share a
// limit of 60 requests an hour per address, so it polls rarely and keeps the last snapshot in
// the repository's saved state (see saved.js) to reopen without asking GitHub again. ?debug=repotown:city:github logs it.
import { readDeployments, cityDeployments } from "./deployments.js";
import { validReleaseTag } from "./refs.js";
import { bodyLinks, pullLinks } from "./related.js";
import { MAX_BODY, githubCloseReason, issueActivity } from "./issues.js";
import { MAX_FLOWS, SCAN_SEVERITIES } from "./catalog.js";
import { readDispatch } from "./source.js";

const HOST = "https://github.com", API = "https://api.github.com";
const REPO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const LIMITS = Object.freeze({ issues: 50, pulls: 40, runs: 12, agents: 24, events: 12, visits: 4 });
const CACHE = "github";
const RELEASES_PATH = "/releases?per_page=6";
const root = globalThis;

// Only request paths within the configured repository. Never follow URLs from directory entries.
async function browseContents(call, branch, path) {
  const parts = path ? path.split("/") : [];
  if (path.length > 4096 || parts.some(p => !p || p === "." || p === ".." || /[\\\0]/.test(p))) {
    throw Object.assign(new Error("Invalid source path"), { status: 400 });
  }
  const suffix = parts.length ? `/${parts.map(encodeURIComponent).join("/")}` : "";
  const data = await call(`/contents${suffix}?ref=${encodeURIComponent(branch)}`);
  if (Array.isArray(data)) {
    const entries = data.map(({ name, type }) => ({ name, type }));
    return { entries, limited: entries.length === 1000 };
  }
  if (data?.type !== "file" || data.submodule_git_url) return { message: "No preview available for this item." };
  const limit = 64 * 1024, tooLarge = { message: "Preview unavailable for files larger than 64 KB." };
  if (data.size > limit || data.encoding === "none") return tooLarge;
  if (typeof data.content !== "string") throw new Error("GitHub returned no file content");
  const bytes = Uint8Array.from(atob(data.content), c => c.charCodeAt(0));
  if (bytes.length > limit) return tooLarge;
  try {
    if (!bytes.includes(0)) return { content: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  return { message: "Only UTF-8 text files can be previewed." };
}
let logger = null;
const log = (...args) => {
  if (!logger) { const make = root.RepoTownDebug; if (typeof make !== "function") return; logger = make("repotown:city:github"); }
  logger(...args);
};

const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
const pad = n => String(n).padStart(2, "0");
const stamp = iso => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const byTime = (a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0);

/** @param {{ host?: string, api?: string }} [options] */
function endpoints({ host = /** @type {HTMLMetaElement} */ (root.document?.querySelector?.('meta[name="repotown-city-host"]'))?.content || HOST, api } = {}) {
  const url = new URL(host);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    throw new Error("GitHub host must be an HTTP(S) origin");
  const web = url.origin;
  const rest = web === HOST ? API : url.hostname.endsWith(".ghe.com") ? `${url.protocol}//api.${url.host}` : `${web}/api/v3`;
  return { host: web, api: (api ?? rest).replace(/\/+$/, "") };
}

/** Only the configured deployment can be named by a repository URL. */
function parseRepo(text, options) {
  let s = String(text ?? "").trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const m = /^(?:https?:\/\/)?([^/?#]+)\/([^/?#]+)\/([^/?#]+)/i.exec(s);
  if (m) {
    const { host } = endpoints(options);
    if (m[1].toLowerCase() === new URL(host).host || (host === HOST && /^www\.github\.com$/i.test(m[1])))
      s = `${m[2]}/${m[3].replace(/\.git$/i, "")}`;
  }
  if (!REPO.test(s) || /\/\.{1,2}$/.test(s)) throw new Error(`"${clip(text, 60)}" is not a GitHub repository: use owner/name`);
  return s;
}

const COPILOT = /copilot/i, BOT = /\[bot\]$|^(dependabot|renovate|github-actions)\b/i;
const MAINTAINER = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
/** A login as a mascot: copilot for Copilot, "" for other bots, mona for maintainers (by author association), else ducky. */
const mascot = (login, association = "") => {
  const l = String(login || "");
  if (!l) return "";
  if (COPILOT.test(l)) return "copilot";
  if (BOT.test(l)) return "";
  return MAINTAINER.has(String(association).toUpperCase()) ? "mona" : "ducky";
};

// Keep descriptions local to the inspector, outside saved and shared town snapshots.
export function workDescription(item, author = mascot(item.user?.login, item.author_association)) {
  const body = String(item.body ?? "").replace(/\r\n?/g, "\n");
  return {
    body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY - 1)}\u2026` : body,
    author, base: clip(item.base?.ref, 255),
    created: Number.isFinite(Date.parse(item.created_at)) ? item.created_at : "",
  };
}
const runState = r => {
  const status = String(r?.status || "").toLowerCase(), conclusion = String(r?.conclusion || "").toLowerCase();
  if (status === "in_progress") return "running";
  if (status !== "completed") return "queued";
  if (["success", "neutral", "skipped"].includes(conclusion)) return "success";
  return conclusion === "cancelled" ? "cancelled" : "failure";
};
// REST and gh both list newest first. A newer PR run can own the factory without replacing the branch's CI result.
function branchStatus(runs, branch, agentIds) {
  const latest = new Map();
  for (const r of runs || []) {
    const id = r.workflow_id ?? r.workflowDatabaseId;
    if ((r.head_branch ?? r.headBranch) !== branch || agentIds.has(id) || latest.has(id)) continue;
    latest.set(id, runState(r));
  }
  const states = [...latest.values()];
  if (states.includes("running") || states.includes("queued")) return "running";
  if (states.includes("failure")) return "failure";
  return states.includes("success") ? "success" : "pending";
}
const isAgentic = path => /\.lock\.ya?ml$/i.test(String(path || ""));

// Resolve only local workflow file ids, never display names or paths supplied by a safe output.
export function dispatchReader(read, now, ttl, log) {
  const cache = new Map();
  return async (data, workflows) => {
    const paths = new Map(workflows.map(w => [`agent-${w.id}`, w.path]));
    const ids = new Map(), metadata = new Map();
    for (const agent of data.agents) {
      const stem = /^\.github\/workflows\/(\w[\w.-]*)\.lock\.ya?ml$/i.exec(paths.get(agent.id))?.[1];
      if (stem) ids.set(stem, agent);
    }
    const entries = [...ids];
    for (let i = 0; i < entries.length; i += 4) {
      await Promise.all(entries.slice(i, i + 4).map(async ([stem, agent]) => {
        const path = `.github/workflows/${stem}.md`, key = `${data.branch.name}:${path}`;
        let hit = cache.get(key);
        if (!hit || now() - hit.at >= ttl) {
          let value = null;
          try {
            const file = await browseContents(read, data.branch.name, path);
            if (file.content) value = readDispatch(file.content);
          } catch (e) { log("dispatch metadata unavailable for %s: %s", path, e.message); }
          cache.set(key, hit = { at: now(), value });
        }
        if (hit.value) metadata.set(agent.id, hit.value);
      }));
    }
    const flows = [];
    for (const agent of data.agents) {
      const info = metadata.get(agent.id);
      if (!info?.dispatchRole) continue;
      agent.dispatchRole = info.dispatchRole;
      agent.workflow = info.workflow;
      if (info.dispatchRole !== "orchestrator") continue;
      const targets = new Set(info.targets.map(name => name.replace(/^\.github\/workflows\//, "").replace(/\.(?:md|(?:lock\.)?ya?ml)$/i, "")));
      for (const stem of targets) {
        const target = ids.get(stem);
        if (!target || target === agent) continue;
        if (flows.length >= MAX_FLOWS) { log("dispatch graph limited to %d flows", MAX_FLOWS); break; }
        flows.push({ from: agent.id, to: target.id, label: "dispatch-workflow", active: false });
        target.dispatchRole ??= "worker";
        if (metadata.has(target.id)) target.workflow = metadata.get(target.id).workflow;
      }
    }
    if (flows.length) data.flows = flows;
  };
}
// Closing keywords in a pull request body: GitHub's list, for this repository's issues only.

// Both readers use the same REST list. Never forward unpublished drafts, asset URLs or author data.
function cityReleases(releases) {
  return (releases ?? []).filter(r => r && !r.draft && Number.isSafeInteger(r.id) && r.id > 0 && validReleaseTag(r.tag_name)).map(r => {
    const body = String(r.body ?? "").replace(/\r\n?/g, "\n");
    return { id: `release-${r.id}`, tag: r.tag_name, name: clip(r.name, 160) || r.tag_name,
      state: r.prerelease ? "prerelease" : "published", publishedAt: r.published_at || "", assets: r.assets?.length ?? 0,
      notes: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY - 1)}\u2026` : body };
  });
}

// Signed-in reads only: anonymous requests are always refused, so publicRepo never asks.
const CODE_SCANNING_PATH = "/code-scanning/alerts?state=open&per_page=30";
/** Maps REST code scanning alerts to hazard plots (see city.md, Data: codeScanning). */
function cityCodeScanning(alerts) {
  return (alerts ?? []).filter(a => a && Number.isSafeInteger(a.number) && a.number > 0).map(a => {
    const rule = a.rule || {}, at = a.most_recent_instance || {}, where = at.location || {};
    const level = [rule.security_severity_level, rule.severity].find(s => SCAN_SEVERITIES.includes(s));
    const line = Number(where.start_line);
    return { id: `scan-${a.number}`, number: a.number, title: clip(rule.description || rule.name || rule.id, 120) || `Alert ${a.number}`,
      state: a.state === "dismissed" ? "dismissed" : a.state === "fixed" || a.state === "closed" ? "fixed" : "open",
      ...(level ? { severity: level } : {}), ...(rule.id ? { rule: clip(rule.id, 120) } : {}), ...(a.tool?.name ? { tool: clip(a.tool.name, 40) } : {}),
      ...(where.path ? { path: clip(where.path, 240) } : {}), ...(Number.isSafeInteger(line) && line > 0 ? { line } : {}),
      ...(at.message?.text ? { message: clip(at.message.text, 400) } : {}), ...(a.html_url ? { url: a.html_url } : {}) };
  });
}

/**
 * Turns one anonymous REST poll ({ repo, issues, pulls, runs, workflows, deployments, pages, releases }) into city
 * data (see city.md, Data). Logins never reach the data: Copilot is the copilot engine, maintainers (owner, member or
 * collaborator) are Mona and everyone else is Ducky. The REST lists carry no pull request sizes, checks or reviews, so
 * open pull requests show pending reviews and no checks; merged ones show green checks and an approval.
 */
function fromRest(raw, { limits = LIMITS, host: web = HOST } = {}) {
  const repo = raw?.repo?.full_name || "";
  if (!repo) throw new Error("GitHub sent no repository");
  const base = raw.repo.html_url || `${web}/${repo}`, host = new URL(base).origin, branch = raw.repo.default_branch || "main";
  const issues = (raw.issues || []).filter(i => !i.pull_request).slice(0, limits.issues), pulls = (raw.pulls || []).slice(0, limits.pulls);
  const issueIds = new Set(issues.map(i => `issue-${i.number}`));
  const pullOfBranch = new Map(pulls.filter(p => p.state === "open").map(p => [p.head?.ref, `pull-${p.number}`]));
  const timeline = [], seen = { mona: [], ducky: [], copilot: [] };
  const visit = (id, person, time) => seen[person]?.push({ id, time });

  const cityIssues = issues.map(i => {
    const id = `issue-${i.number}`, state = i.state === "closed" ? "closed" : "open";
    const closeReason = state === "closed" && githubCloseReason(i.state_reason);
    const who = (i.assignees || []).map(a => mascot(a.login, a.login === raw.repo.owner?.login ? "OWNER" : "")).filter(Boolean);
    const assignee = ["copilot", "mona", "ducky"].find(m => who.includes(m)) || "";
    const labels = (i.labels || []).map(l => clip(l?.name ?? l, 40)).filter(Boolean).slice(0, 8);
    timeline.push({ time: i.updated_at || i.created_at, text: `Issue #${i.number} ${issueActivity(state, closeReason, i.created_at, i.updated_at)}: ${clip(i.title, 100)}` });
    if (state === "open") visit(id, assignee || mascot(i.user?.login, i.author_association) || "ducky", i.updated_at);
    const related = bodyLinks(i.body, host);
    return { id, number: i.number, title: clip(i.title, 120) || `Issue #${i.number}`, state, labels, ...(related.length && { related }), ...(closeReason ? { closeReason } : {}), ...(assignee ? { assignee } : {}), url: i.html_url };
  });
  const cityPulls = pulls.map(p => {
    const id = `pull-${p.number}`;
    const state = p.merged_at ? "merged" : p.state === "closed" ? "closed" : p.draft ? "draft" : "open";
    const author = mascot(p.user?.login, p.author_association);
    const related = bodyLinks(p.body, host, !p.base?.ref || p.base.ref === branch);
    const reviewers = (p.requested_reviewers || []).map(r => mascot(r.login, r.login === raw.repo.owner?.login ? "OWNER" : "")).filter(Boolean);
    if (p.requested_teams?.length) reviewers.push("team");
    timeline.push({ time: p.merged_at || p.updated_at, text: `#${p.number} ${state === "open" ? "updated" : state}: ${clip(p.title, 100)}` });
    if (state === "open" || state === "draft") visit(id, author || "ducky", p.updated_at);
    return { id, number: p.number, title: clip(p.title, 120) || `#${p.number}`, state,
      ...(p.head?.ref ? { branch: clip(p.head.ref, 255) } : {}),
      ...(state === "merged" ? { checks: "success", review: "approved" } : state === "open" ? { review: "pending" } : {}),
      ...(author ? { author } : {}), ...pullLinks(related, issueIds, repo, reviewers), url: p.html_url };
  });

  // Each workflow's newest run (the API lists newest first): active gh-aw workflows (.lock.yml) are agent factories
  // and the others Actions runs; the default branch's newest runs set the town hall's status.
  const latest = new Map();
  for (const r of raw.runs || []) if (!latest.has(r.workflow_id)) latest.set(r.workflow_id, r);
  const agentic = (raw.workflows || []).filter(w => isAgentic(w.path) && w.state === "active").slice(0, limits.agents);
  const agentIds = new Set(agentic.map(w => w.id));
  const cityAgents = agentic.map(w => {
    const r = latest.get(w.id), s = r ? runState(r) : "";
    return { id: `agent-${w.id}`, name: clip(w.name, 80) || `agent-${w.id}`, engine: "copilot",
      status: s === "running" || s === "queued" ? "running" : s === "success" ? "success" : s === "failure" ? "failure" : "idle",
      url: r?.html_url || w.html_url || `${base}/actions` };
  });
  const cityRuns = [...latest.values()].filter(r => !agentIds.has(r.workflow_id)).slice(0, limits.runs).map(r => {
    const status = runState(r), target = r.head_branch === branch ? "branch" : pullOfBranch.get(r.head_branch) || "";
    timeline.push({ time: r.updated_at || r.created_at, text: `${clip(r.name, 60)}${r.head_branch && r.head_branch !== branch ? ` on ${clip(r.head_branch, 40)}` : ""}: ${status}` });
    return { id: `run-${r.id}`, number: r.id, name: clip(r.name, 80) || `run-${r.id}`, status, jobsUnknown: true, ...(target ? { for: target } : {}), url: r.html_url };
  });
  const hall = branchStatus(raw.runs, branch, agentIds);

  const recent = list => list.sort(byTime).slice(-limits.visits).reverse().map(v => v.id);
  const people = [
    { id: "mona", avatar: "mona", label: "Maintainers", visits: recent(seen.mona) },
    { id: "ducky", avatar: "ducky", label: "Contributors", visits: recent(seen.ducky) },
    ...(seen.copilot.length ? [{ id: "copilot", avatar: "copilot", label: "Copilot coding agent", visits: recent(seen.copilot) }] : []),
  ];
  const events = timeline.filter(e => e.time).sort(byTime).slice(-limits.events).map(e => ({ time: stamp(e.time), text: clip(e.text, 140) }));
  return { name: repo, host, stars: raw.repo.stargazers_count, branch: { name: branch, status: hall, url: `${base}/tree/${encodeURIComponent(branch)}` },
    issues: cityIssues, pulls: cityPulls, runs: cityRuns, deployments: cityDeployments(raw), releases: cityReleases(raw.releases), agents: cityAgents, people, events };
}

/**
 * Follows a public repository read only, anonymously. options: { fetch, store (a saved.js store: the last snapshot is
 * read from and written to its "github" key), interval (ms between polls, at least 60000, default 720000), timer,
 * now, host (web origin), api (REST base override) }. The client has the for-real client's shape (see real.js) in read mode:
 * { mode: "read", anonymous: true, repo, url, data, updated, error, version, ready, labels, on, start, stop, refresh,
 * act (always rejects), confirmed, confirm }. A cached snapshot younger than interval opens without a request.
 */
function publicRepo(name, options = {}) {
  const { host, api } = endpoints(options), repo = parseRepo(name, { host });
  const get = options.fetch ?? (typeof root.fetch === "function" ? root.fetch.bind(root) : null);
  if (!get) throw new Error("publicRepo needs fetch");
  const timer = options.timer ?? root, now = options.now ?? Date.now, store = options.store ?? null;
  let interval = Math.max(60000, Number(options.interval) || 720000);
  const listeners = new Set();
  const descriptions = new Map();
  let state = { version: -1, updated: "", fetched: 0, error: "", data: null }, attempted = 0, handle = 0, running = false, pending = null, cached = null;

  const emit = () => { for (const fn of [...listeners]) { try { fn(client); } catch (e) { root.console?.error?.(e); } } };
  const call = async (path, optional = false) => {
    log("GET %s", path);
    const res = await get(`${api}/repos/${repo}${path}`, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } });
    if (res.ok) return res.json();
    const left = res.headers?.get?.("x-ratelimit-remaining"), reset = Number(res.headers?.get?.("x-ratelimit-reset"));
    if ((res.status === 403 || res.status === 429) && left === "0") {
      const at = reset ? new Date(reset * 1000) : null;
      throw new Error(`GitHub's anonymous rate limit is used up${at ? `; it resets at ${pad(at.getHours())}:${pad(at.getMinutes())}` : ""}`);
    }
    if (res.status === 404 && !path) throw new Error(`${repo} was not found: only public repositories open without signing in`);
    if (optional && (res.status === 404 || res.status === 403)) return null;
    let message = "";
    try { message = (await res.json())?.message || ""; } catch {}
    throw new Error(`GitHub said ${res.status}${message ? `: ${clip(message, 120)}` : ""}`);
  };
  const dispatches = dispatchReader(path => call(path, true), now, 3600000, log);
  const apply = (data, fetched, error = "") => {
    state = { version: state.version + 1, updated: new Date(fetched).toISOString(), fetched, error, data };
    emit();
  };
  const load = async () => {
    if (!store) return null;
    cached ||= store.get(CACHE).then(v => (v && v.repo === repo && (v.host ?? HOST) === host && (v.api ?? API) === api &&
      v.data && Number.isFinite(v.fetched) ? v : null), () => null);
    return cached;
  };
  async function poll() {
    const meta = await call("");
    const [issues, pulls, workflows, runs, sites, releases] = await Promise.all([
      call("/issues?state=all&sort=updated&direction=desc&per_page=100"),
      call("/pulls?state=all&sort=updated&direction=desc&per_page=40"),
      call("/actions/workflows?per_page=100", true),
      call("/actions/runs?per_page=50", true),
      readDeployments(path => call(path, true), !!meta.has_pages),
      call(RELEASES_PATH, true),
    ]);
    const data = fromRest({ repo: meta, issues, pulls, workflows: workflows?.workflows || [], runs: runs?.workflow_runs || [], ...sites, releases }, { host });
    // Leave room for up to 24 hourly source reads alongside the usual 7-11 requests per poll.
    if (!options.interval) interval = data.agents.length > 5 ? 1200000 : 720000;
    await dispatches(data, workflows?.workflows || []);
    descriptions.clear();
    for (const item of issues) if (!item.pull_request) descriptions.set(`issue-${item.number}`, workDescription(item));
    for (const item of pulls) descriptions.set(`pull-${item.number}`, workDescription(item));
    return data;
  }
  function refresh(force = true) {
    return (pending ||= (async () => {
      const saved = state.data ? null : await load();
      if (saved && !state.data) {
        log("opened the saved snapshot of %s from %s", repo, new Date(saved.fetched).toISOString());
        apply(saved.data, saved.fetched);
      }
      if (!force && state.data && now() - state.fetched < interval) return;
      attempted = now();
      try {
        const data = await poll(), fetched = now();
        log("polled %s: %d issues, %d pull requests", repo, data.issues.length, data.pulls.length);
        apply(data, fetched);
        await store?.put(CACHE, { repo, host, api, fetched, data }).catch(e => log("could not save the snapshot: %s", e?.message));
      } catch (e) {
        log("poll failed: %s", e?.message);
        state = { ...state, error: e?.message || String(e) }; emit();
      }
    })().then(() => client).finally(() => { pending = null; }));
  }
  const schedule = () => {
    timer.clearTimeout(handle);
    if (!running) return;
    const wait = Math.max(1000, Math.max(state.fetched, attempted) + interval - now());
    handle = timer.setTimeout(() => refresh().finally(schedule), wait);
  };
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const on = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const off = on(() => { off(); resolveReady(client); });

  const client = {
    get mode() { return "read"; },
    anonymous: true,
    room: false,
    get repo() { return repo; },
    get url() { return `${state.data?.host || host}/${repo}`; },
    get data() { return state.data; },
    get updated() { return state.updated; },
    get error() { return state.error; },
    labels: [],
    get version() { return state.version; },
    get interval() { return interval; },
    ready, on,
    start() { if (running) return client; running = true; refresh(false).finally(schedule); return client; },
    stop() { running = false; timer.clearTimeout(handle); handle = 0; return client; },
    refresh: () => refresh(true),
    browse: path => browseContents(call, state.data.branch.name, path),
    async description(id) {
      if (descriptions.has(id)) return descriptions.get(id);
      const match = /^(issue|pull)-([1-9]\d*)$/.exec(id);
      if (!match || !state.data?.[`${match[1]}s`].some(item => item.id === id)) throw new Error("Item not in this town");
      const result = workDescription(await call(`/${match[1]}s/${match[2]}`));
      descriptions.set(id, result);
      return result;
    },
    confirmed: false,
    confirm() { return client; },
    async act() { throw new Error(`${repo} is read only: the city opened it anonymously.`); },
  };
  return client;
}

export { publicRepo, fromRest, parseRepo, endpoints, HOST, API, LIMITS, cityReleases, RELEASES_PATH, cityCodeScanning, CODE_SCANNING_PATH, runState, branchStatus, browseContents };
