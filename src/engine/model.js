// The repository data model: validates a repository state into entities, people, flows and events.
import { fail, text, oneOf, link } from "./util.js";
import { REPO, GITHUB_LOGIN, avatarURL, validReleaseTag, resolveRef, urlOf, refOf } from "./refs.js";
import { defineWorkflow, isFarm, MEMORY_BRANCH_NAME, defineSessionPrompt, defineSessionHistory } from "./workflow.js";
import { checksAllowMerge, defineActions, deploysPages, failedStep, workflowCI } from "./actions.js";
import { observation, projectPull, pullTarget, requiredChecks } from "./checks.js";
import { credits } from "./economy.js";
import { CLOSE_REASONS, issueBody, issueTimeline } from "./issues.js";
import { constructionHeight } from "./architecture.js";
import { KIND_FEATURE } from "./features.js";
import { linkWork } from "./related.js";
import { workOf } from "./playbooks/settings.js";
import { readDebt, readQuote } from "./debt.js";
import { siteUrl, isPages, deploymentState } from "./deployments.js";
import { trackSources } from "./townbyte/history.js";
import { changedLines } from "./townbyte/merge.js";
import { STATES, SEVERITIES, SCAN_SEVERITIES, CVE_STATES, CHECKS, REVIEWS, BRANCH_STATES, ENGINES, ENGINE_NAMES, AVATARS, HALL, BANK, MAX_SECRETS, MAX_VARIABLES, MAX_VARIABLE_VALUE, KINDS, MAX_ENTITIES, MAX_PEOPLE, MAX_FLOWS, MAX_EVENTS, MAX_MEMORY, MEMORY_BRANCH, MAX_MEMORY_FILES, MAX_MEMORY_FILE } from "./catalog.js";

// Floor heights: a feature building has a lobby, then one floor per pull request, slightly taller for bigger changes.
const LOBBY = 0.1;
// GitHub Actions secret and variable names.
const ACTIONS_NAME = /^[A-Z_][A-Z0-9_]{0,199}$/;
// GitHub advisory identifiers: GHSA ids use a restricted alphabet; CVE ids have a year and at least four digits.
const GHSA = /^GHSA(?:-[23456789cfghjmpqrvwx]{4}){3}$/;
const CVE = /^CVE-\d{4}-\d{4,}$/;

export function stackBlockerReason(model, pull) {
  if (pull.sourceMerge?.problem) return pull.sourceMerge.problem;
  const ref = model.byId.get(pull.stack.blockingPR)?.ref;
  return ref ? `Blocked by ${ref}` : "Merge conflict";
}

export function pullStatus(pull, hasBlocker, exempt = false) {
  const { state, review } = pull;
  const conflict = (hasBlocker || !!pull.sourceMerge?.conflicts.length) && (state === "open" || state === "draft");
  const blocked = state === "open" && (review !== "approved" && (!exempt || review === "changes") || conflict || !!pull.sourceMerge?.problem);
  const ciBlocked = state === "open" && !checksAllowMerge(pull);
  const ready = state === "open" && !blocked && !ciBlocked;
  return { blocked, conflict, ciBlocked, ready };
}

const featureState = count => count.blocked ? "blocked" : count.open + count.draft ? "building" : count.merged ? "shipped" : "planned";

export function updatePullStatus(model, pull, status) {
  if (pull.feature && status.blocked !== pull.stack.blocked) {
    const feature = model.byId.get(pull.feature);
    feature.stack = { ...feature.stack, blocked: feature.stack.blocked + (status.blocked ? 1 : -1) };
    feature.state = featureState(feature.stack);
  }
  pull.stack = { ...pull.stack, ...status };
}

/**
 * Stacks every feature's pull requests into floors and marks what blocks each building. Merged pull requests are
 * occupied constructions, open ones are under construction and drafts are bare beams;
 * closed ones broke out of the building and lie beside it. An open pull request without an approving review is
 * blocked: its floor waits for a developer, and no floor above it can merge first. A pull request without a feature
 * is its own building. Source order is dependency order, never sorted by state.
 * Sets pull.stack and feature.stack and each feature's state.
 */
function stack(entities, byId) {
  const floors = new Map();
  for (const e of entities) if (e.kind === "feature") floors.set(e.id, []);
  for (const e of entities) if (e.kind === "pull" && e.feature) floors.get(e.feature).push(e);
  for (const e of entities) {
    if (e.kind !== "pull" || e.feature) continue;
    e.stack = { feature: "", floor: e.state === "closed" ? -1 : 0, base: 0.05, top: e.state === "closed" ? 0.25 : 0.05 + constructionHeight(e),
      ...pullStatus(e, false), last: true };
  }
  for (const [id, pulls] of floors) {
    const feature = byId.get(id);
    let y = LOBBY, floor = 0, blocker = null, broke = 0;
    const count = { merged: 0, open: 0, draft: 0, closed: 0, blocked: 0 };
    for (const p of pulls) {
      count[p.state]++;
      if (p.state === "closed") { p.stack = { feature: id, floor: -1, base: 0, top: 0.2, ...pullStatus(p, false), debris: broke++, last: false }; continue; }
      const h = constructionHeight(p) + 0.08;
      p.stack = { feature: id, floor: floor++, base: y, top: y + h, ...pullStatus(p, blocker !== null), last: false };
      if (p.stack.blocked) count.blocked++;
      if (p.stack.conflict && blocker) p.stack.blockingPR = blocker;
      if (p.state !== "merged") blocker ??= p.id;
      y += h;
    }
    const roof = pulls.filter(p => p.state !== "closed").pop();
    if (roof) roof.stack.last = true;
    // A building's health is the mean health of its occupied (merged) floors that report one.
    const rated = pulls.filter(p => p.state === "merged" && p.health != null);
    const health = rated.length ? Math.round(rated.reduce((n, p) => n + p.health, 0) / rated.length) : null;
    feature.stack = { floors: pulls.filter(p => p.state !== "closed").map(p => p.id), ...count, top: y, health };
    feature.state = featureState(count);
  }
}

/** Keep the previous and next dependency ids within each ecosystem in source order. */
function linkDependencies(entities) {
  const last = new Map();
  for (const e of entities) {
    if (e.kind !== "dependency") continue;
    const prev = last.get(e.ecosystem);
    e.line = { prev: prev ? prev.id : "", next: "" };
    if (prev) prev.line.next = e.id;
    last.set(e.ecosystem, e);
  }
}

function branchFiles(raw, where, source = false) {
  if (!Array.isArray(raw)) fail(`${where}: files must be an array`);
  if (raw.length > MAX_MEMORY_FILES) fail(`${where}: more than ${MAX_MEMORY_FILES} files`);
  let game = false;
  return raw.map((f, j) => {
    if (!f || typeof f !== "object") fail(`${where} files[${j}] must be an object`);
    const path = text(f.path, `${where} files[${j}] path`, 120);
    if (!path) fail(`${where} files[${j}] needs a path`);
    if (f.content != null && typeof f.content !== "string") fail(`${where} files[${j}] content must be text`);
    const content = (f.content ?? "").replace(/\r\n?/g, "\n");
    if (source && path === "main.tb") {
      if (game) fail(`${where}: duplicate main.tb`);
      if (content.length > MAX_MEMORY_FILE) fail(`${where}: main.tb exceeds ${MAX_MEMORY_FILE} characters`);
      game = true;
    }
    return { path, content: content.slice(0, MAX_MEMORY_FILE) };
  });
}

export function planetariumOf(tile) {
  const id = tile?.id;
  if (typeof id !== "string" || !id.trim() || id.length > 64) fail("invalid Planetarium id");
  if (!Array.isArray(tile.contributes) || !tile.contributes.length || tile.contributes.length > 1024)
    fail(`planetarium ${id}: expected a contributes array of 1-1024 entries`);
  return { id, kind: "planetarium", label: text(tile.name, `planetarium ${id} name`) || "Planetarium",
    state: "installed", summary: text(tile.summary, `planetarium ${id} summary`, 4000),
    contributes: structuredClone(tile.contributes) };
}

export function withPlanetariums(model, tiles) {
  if (!tiles.size) return model;
  const entities = [...model.entities], byId = new Map(model.byId);
  for (const [id, tile] of tiles) {
    const old = byId.get(id);
    if ((old && old.kind !== "planetarium") || (!old && entities.length >= MAX_ENTITIES)) continue;
    if (old) entities[entities.indexOf(old)] = tile;
    else entities.push(tile);
    byId.set(id, tile);
  }
  return { ...model, entities, byId };
}

/**
 * Validates a repository state and returns { name, repo, host, stars, url, branch, entities, people, flows, events, byId }.
 * Entities with a number link back to GitHub; closes, for, feature, visits and flow ends accept ids or GitHub
 * references. Features are buildings whose floors are the pull requests that name them (see stack()).
 */
function normalize(input, previous = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("state must be an object");
  const name = text(input.name, "name", 100) || "repository";
  const repositoryId = input.repositoryId;
  if (repositoryId != null && (typeof repositoryId !== "string" || !repositoryId.trim() || repositoryId.length > 256)) {
    fail("Invalid repositoryId");
  }
  const stars = input.stars;
  if (stars != null && (!Number.isSafeInteger(stars) || stars < 0)) fail("stars must be a non-negative integer");
  const repo = REPO.test(name) ? name : "";
  const host = input.host === false ? "" : (link(input.host ?? "https://github.com", "host") || "https://github.com").replace(/\/+$/, "");
  const byId = new Map(), entities = [], people = [], flows = [], events = [];
  const list = key => {
    const value = input[key];
    if (value == null) return [];
    if (!Array.isArray(value)) fail(`${key} must be an array`);
    return value;
  };
  const idOf = (item, where) => {
    if (!item || typeof item !== "object") fail(`${where} must be an object`);
    const id = item.id;
    if ((typeof id !== "string" && typeof id !== "number") || String(id).trim() === "") fail(`${where} needs an id`);
    return String(id).trim().slice(0, 120);
  };
  // GitHub identity: an optional issue, pull request or run number, and the owning repository when it is not this one.
  const github = (o, where) => {
    let number = 0;
    if (o.number != null) {
      number = Number(o.number);
      if (!Number.isSafeInteger(number) || number < 1) fail(`${where}: number must be a positive integer`);
    }
    let owner = "";
    if (o.repo != null) {
      if (typeof o.repo !== "string" || !REPO.test(o.repo)) fail(`${where}: repo must look like owner/name`);
      if (o.repo.toLowerCase() !== repo.toLowerCase()) owner = o.repo;
    }
    return { number, repo: owner };
  };
  // The agentic workflow whose create-issue or create-pull-request safe output opened this item.
  const agentWorkflow = (o, where) => {
    const id = text(o.agentWorkflow, `${where} agentWorkflow`, 120);
    return id ? { agentWorkflow: id } : {};
  };
  const add = item => {
    if (byId.has(item.id)) fail(item.id === HALL ? `id "${HALL}" is reserved for the default branch` : `duplicate id ${item.id}`);
    byId.set(item.id, item);
    if (item.kind !== "person") entities.push(item);
    if (entities.length > MAX_ENTITIES) fail(`more than ${MAX_ENTITIES} buildings; aggregate or filter the state first`);
  };
  const branch = input.branch ?? {};
  const repositoryChecks = input.requiredChecks === undefined ? undefined : requiredChecks(input.requiredChecks);
  const branchChecks = branch.requiredChecks === undefined ? undefined : requiredChecks(branch.requiredChecks);
  if (typeof branch !== "object") fail("branch must be an object");
  if ("requireCI" in branch && typeof branch.requireCI !== "boolean") fail("branch.requireCI must be a boolean");
  if ("head" in branch && (typeof branch.head !== "string" || !/^[0-9a-f]{40}$/.test(branch.head))) fail("branch.head must be a commit SHA");
  add({ id: HALL, kind: "hall", label: text(branch.name, "branch.name", 80) || "main", state: oneOf(branch.status ?? "pending", BRANCH_STATES, "branch.status"),
    ...("requireCI" in branch && { requireCI: branch.requireCI }),
    ...(branchChecks && { requiredChecks: branchChecks }),
    ...("head" in branch && { head: branch.head }),
    ...(branch.files != null ? { files: branchFiles(branch.files, "branch", true) } : {}), url: link(branch.url, "branch.url"), number: 0, repo: "" });
  list("features").forEach((o, i) => {
    const id = idOf(o, `features[${i}]`), where = `feature ${id}`;
    add({ id, kind: "feature", label: text(o.title, `${where} title`) || id, state: "planned",
      ...(o.body && { body: issueBody(o.body, `${where} body`) }), url: link(o.url, `${where} url`), number: 0, repo: "" });
  });
  list("planetariums").forEach(tile => add(planetariumOf(tile)));
  const commentMemory = (o, where) => {
    if (o.commentMemory == null) return {};
    if (typeof o.commentMemory !== "string") fail(`${where} commentMemory must be text`);
    return { commentMemory: o.commentMemory.replace(/\r\n?/g, "\n").slice(-MAX_MEMORY_FILE) };
  };
  list("issues").forEach((o, i) => {
    const id = idOf(o, `issues[${i}]`), where = `issue ${id}`;
    const labels = o.labels == null ? [] : Array.isArray(o.labels) ? o.labels.slice(0, 8).map((l, j) => text(l, `${where} labels[${j}]`, 40)) : fail(`${where}: labels must be an array`);
    add({ id, kind: "issue", label: text(o.title, `${where} title`) || id, state: oneOf(o.state ?? "open", STATES.issue, `${where} state`), labels, ...workOf(o.work, `${where}.work`),
      ...(o.state === "closed" && o.closeReason != null ? { closeReason: oneOf(o.closeReason, CLOSE_REASONS, `${where} closeReason`) } : {}),
      body: issueBody(o.body, `${where} body`), timeline: issueTimeline(o.timeline, `${where} timeline`), ...commentMemory(o, where),
      related: o.related ?? [],
      assignee: o.assignee == null ? "" : oneOf(o.assignee, [...AVATARS, ...ENGINES], `${where} assignee`), url: link(o.url, `${where} url`), ...agentWorkflow(o, where), ...github(o, where) });
  });
  list("pulls").forEach((o, i) => {
    const id = idOf(o, `pulls[${i}]`), where = `pull ${id}`;
    let size = o.size == null ? 0 : Number(o.size);
    if (!Number.isFinite(size) || size < 0) fail(`${where}: size must be a non-negative number of changed lines`);
    const files = o.files != null ? branchFiles(o.files, where, true) : null;
    if (files) {
      // main.tb has its own fork point in trackSources. Other files are snapshots.
      const base = new Map(byId.get(HALL).files?.map(f => [f.path, f.content]));
      base.delete("main.tb");
      size = 0;
      for (const file of files) {
        if (file.path === "main.tb") continue;
        size += changedLines(base.get(file.path), file.content);
        base.delete(file.path);
      }
      for (const deleted of base.values()) size += changedLines(deleted, null);
    }
    const health = o.health == null ? null : Number(o.health);
    if (health != null && !(health >= 0 && health <= 100)) fail(`${where}: health must be a number from 0 to 100`);
    if (o.reviewers != null && !Array.isArray(o.reviewers)) fail(`${where} reviewers must be an array`);
    if (o.mergeSha != null && (typeof o.mergeSha !== "string" || !o.mergeSha.trim() || o.mergeSha.length > 512))
      fail(`${where}: invalid tested merge SHA`);
    if (o.checkObservations != null && (!Array.isArray(o.checkObservations) || o.checkObservations.length > 4096))
      fail(`${where}: invalid check observations`);
    const applies = branchChecks && (!o.base || o.base === byId.get(HALL).label);
    add({ id, kind: "pull", label: text(o.title, `${where} title`) || id, state: oneOf(o.state ?? "open", STATES.pull, `${where} state`), size, health: health == null ? null : Math.round(health), ...commentMemory(o, where),
      ...(o.state === "merged" && o.mergePlaceholder === true && { mergePlaceholder: true }),
      ...(o.debtPlan != null && { debtPlan: structuredClone(readQuote(o.debtPlan)) }),
      related: o.related ?? [], reviewers: (o.reviewers ?? []).map(r => oneOf(r, [...AVATARS, ...ENGINES, "team"], `${where} reviewer`)),
      branch: text(o.branch, `${where} branch`, 255), base: text(o.base, `${where} base`, 255), ...workOf(o.work, `${where}.work`, true),
      ...(files && { files }),
      requireCI: o.work?.requireCI ?? branch.requireCI,
      ...(repositoryChecks || applies ? { requiredChecks: [...repositoryChecks ?? [], ...applies ? branchChecks : []] } : {}),
      ...(o.mergeSha && { mergeSha: o.mergeSha }),
      ...(o.checkObservations && { checkObservations: o.checkObservations.map(observation) }),
      body: issueBody(o.body, `${where} body`), timeline: issueTimeline(o.timeline, `${where} timeline`),
      checks: o.checks == null ? "" : oneOf(o.checks, CHECKS, `${where} checks`), review: o.review == null ? "" : oneOf(o.review, REVIEWS, `${where} review`),
      author: o.author == null ? "" : oneOf(o.author, [...AVATARS, ...ENGINES, "You"], `${where} author`), closes: o.closes == null ? "" : String(o.closes), feature: o.feature == null ? "" : String(o.feature), url: link(o.url, `${where} url`), ...agentWorkflow(o, where), ...github(o, where) });
  });
  list("runs").forEach((o, i) => {
    const id = idOf(o, `runs[${i}]`), where = `run ${id}`;
    add({ id, kind: "run", label: text(o.name, `${where} name`) || id, state: oneOf(o.status ?? "queued", STATES.run, `${where} status`),
      ...(o.jobsUnknown === true && { jobsUnknown: true }),
      for: o.for == null ? "" : String(o.for), url: link(o.url, `${where} url`), workflow: defineActions(o.workflow, `${where} workflow`), ...github(o, where) });
  });
  list("deployments").forEach((o, i) => {
    const id = idOf(o, `deployments[${i}]`), where = `deployment ${id}`;
    const environment = text(o.environment ?? o.name, `${where} environment`, 255) || id;
    const status = deploymentState(o.status);
    const url = link(o.url, `${where} url`);
    if (url && !siteUrl(url)) fail(`${where} url must be an http(s) site without credentials`);
    add({ id, kind: "deployment", environment, label: isPages(environment) ? "GitHub Pages" : environment,
      state: oneOf(status ?? "unknown", STATES.deployment, `${where} status`), url,
      ...(isPages(environment) && (o.run || o.sourceRevision) && { run: text(o.run, `${where} run`, 120),
        sourceRevision: text(o.sourceRevision, `${where} sourceRevision`, 120) }) });
  });
  list("releases").forEach((o, i) => {
    const id = idOf(o, `releases[${i}]`), where = `release ${id}`;
    const tag = o.tag, assets = o.assets ?? 0;
    if (!validReleaseTag(tag)) fail(`${where} needs a valid tag`);
    if (!Number.isSafeInteger(assets) || assets < 0) fail(`${where} assets must be a non-negative integer`);
    add({ id, kind: "release", tag, label: text(o.name, `${where} name`) || tag, assets,
      state: oneOf(o.state ?? "published", STATES.release, `${where} state`), publishedAt: text(o.publishedAt, `${where} publishedAt`, 40),
      notes: issueBody(o.notes, `${where} notes`), url: link(o.url, `${where} url`) });
  });
  const pendingSessions = [];
  list("agents").forEach((o, i) => {
    const id = idOf(o, `agents[${i}]`), where = `agent ${id}`;
    // A workflow's engine: field picks the agent's engine.
    const workflow = defineWorkflow(o.workflow, `${where} workflow`);
    const memory = o.memory == null ? 0 : Number(o.memory);
    if (!Number.isInteger(memory) || memory < 0 || memory > MAX_MEMORY) fail(`${where}: memory must be an integer from 0 to ${MAX_MEMORY}`);
    const sessionPrompt = o.lab === true && o.sessionPrompt != null ? defineSessionPrompt(o.sessionPrompt) : "";
    const pending = sessionPrompt && o.status === "pending";
    if (o.threat != null && typeof o.threat !== "boolean") fail(`${where}: threat must be a boolean`);
    if (pending && o.queuePosition != null && (!Number.isSafeInteger(o.queuePosition) || o.queuePosition < 1))
      fail(`${where}: queuePosition must be a positive integer`);
    add({ id, kind: "agent", label: text(o.name, `${where} name`) || id, engine: workflow.engine ?? oneOf(o.engine, ENGINES, `${where} engine`),
      state: pending ? "pending" : oneOf(o.status ?? "idle", STATES.agent, `${where} status`), for: o.for == null ? "" : String(o.for), url: link(o.url, `${where} url`),
      workflow, memory, farm: isFarm(workflow, o.lab), ...(o.lab === true ? { lab: true } : {}),
      // Threat detection blocked the run's safe outputs, which fails the run.
      ...(o.threat && o.status === "failure" && o.lab !== true ? { threat: true } : {}),
      ...(o.dispatchRole != null ? { dispatchRole: oneOf(o.dispatchRole, ["orchestrator", "worker"], `${where} dispatchRole`) } : {}),
      ...(sessionPrompt ? { sessionPrompt, sessionHistory: defineSessionHistory(o.sessionHistory),
        sessionAic: credits(o.sessionAic ?? 0, `${where} sessionAic`, true) } : {}), ...github(o, where) });
    if (pending) pendingSessions.push({ session: byId.get(id), position: o.queuePosition ?? Infinity });
  });
  pendingSessions.sort((a, b) => a.position - b.position).forEach(({ session }, i) => { session.queuePosition = i + 1; });
  list("dependencies").forEach((o, i) => {
    const id = idOf(o, `dependencies[${i}]`), where = `dependency ${id}`;
    const label = text(o.name, `${where} name`) || id, ecosystem = text(o.ecosystem, `${where} ecosystem`, 40);
    // repo belongs to the consumer's alert. Only Actions package names directly name a GitHub repository.
    const candidate = o.upstream ?? (/^(?:actions|github[-_]actions)$/i.test(ecosystem) ? label : "");
    const upstream = typeof candidate === "string" && REPO.test(candidate) && GITHUB_LOGIN.test(candidate.split("/")[0]) ? candidate : "";
    if (o.upstream != null && !upstream) fail(`${where}: upstream must look like owner/name`);
    const upstreamOwnerId = o.upstreamOwnerId ?? 0;
    if (o.upstreamOwnerId != null && (!Number.isSafeInteger(upstreamOwnerId) || upstreamOwnerId < 1)) fail(`${where}: upstreamOwnerId must be a positive integer`);
    const owner = upstreamOwnerId || upstream.split("/")[0];
    const version = text(o.version, `${where} version`, 40), latest = text(o.latest, `${where} latest`, 40), gh = github(o, where);
    const severity = o.severity == null ? "" : oneOf(o.severity, SEVERITIES, `${where} severity`);
    const state = o.state != null ? oneOf(o.state, STATES.dependency, `${where} state`)
      : severity || gh.number ? "alert" : latest && latest !== version ? "outdated" : "healthy";
    add({ id, kind: "dependency", label, state, ecosystem, upstream, upstreamOwnerId, ownerAvatar: owner ? avatarURL(owner) : "",
      version, latest, severity, url: link(o.url, `${where} url`), ...gh });
  });
  // Code scanning alerts: hazard plots in the Issues district, read only (fixed in code by a pull request).
  list("codeScanning").forEach((o, i) => {
    const id = idOf(o, `codeScanning[${i}]`), where = `code scanning alert ${id}`;
    const rule = text(o.rule, `${where} rule`, 120), tool = text(o.tool, `${where} tool`, 60) || "CodeQL";
    const path = text(o.path, `${where} path`, 240), line = o.line == null ? 0 : Number(o.line);
    if (!Number.isSafeInteger(line) || line < 0) fail(`${where}: line must be a positive integer`);
    add({ id, kind: "scan", label: text(o.title, `${where} title`) || rule || id, state: oneOf(o.state ?? "open", STATES.scan, `${where} state`),
      severity: o.severity == null ? "" : oneOf(o.severity, SCAN_SEVERITIES, `${where} severity`), tool, rule, path, line,
      message: text(o.message, `${where} message`, 500), url: link(o.url, `${where} url`), ...github(o, where) });
  });
  // Repository security advisories: quarantine plots in the Issues district. Maintainers move them through GitHub's
  // states (see world.advisory); a CVE is requested, reserved by GitHub and published with the advisory.
  list("advisories").forEach((o, i) => {
    const id = idOf(o, `advisories[${i}]`), where = `security advisory ${id}`;
    const ghsa = o.ghsa == null ? GHSA.test(id) ? id : "" : text(o.ghsa, `${where} ghsa`, 40);
    if (ghsa && !GHSA.test(ghsa)) fail(`${where}: ghsa must look like GHSA-xxxx-xxxx-xxxx`);
    const cve = o.cve == null ? "" : text(o.cve, `${where} cve`, 40);
    if (cve && !CVE.test(cve)) fail(`${where}: cve must look like CVE-2025-12345`);
    const state = oneOf(o.state ?? "draft", STATES.advisory, `${where} state`);
    const cveState = o.cveState == null ? cve ? state === "published" || state === "withdrawn" ? "published" : "reserved" : "" : oneOf(o.cveState, CVE_STATES, `${where} cveState`);
    if (cveState === "requested" ? cve : cveState && !cve) fail(`${where}: ${cve ? "a requested CVE has no id yet" : `a ${cveState} CVE needs a cve id`}`);
    if (cveState === "published" && state !== "published" && state !== "withdrawn") fail(`${where}: a CVE is published only with its advisory`);
    if (cveState === "reserved" && (state === "published" || state === "withdrawn")) fail(`${where}: a published advisory publishes its reserved CVE`);
    const reporter = text(o.reporter, `${where} reporter`, 39);
    if (reporter && !GITHUB_LOGIN.test(reporter)) fail(`${where}: reporter must be a GitHub login`);
    const cveRequestedAt = o.cveRequestedAt == null ? 0 : Number(o.cveRequestedAt);
    if (!Number.isFinite(cveRequestedAt) || cveRequestedAt < 0) fail(`${where}: cveRequestedAt must be a non-negative number`);
    add({ id, kind: "advisory", label: text(o.title, `${where} title`) || ghsa || id, state, ghsa, cve, cveState,
      ...(cveState === "requested" ? { cveRequestedAt } : {}),
      severity: o.severity == null ? "" : oneOf(o.severity, SEVERITIES, `${where} severity`),
      ecosystem: text(o.ecosystem, `${where} ecosystem`, 40), package: text(o.package, `${where} package`, 120),
      reporter, description: text(o.description, `${where} description`, 2000),
      url: link(o.url, `${where} url`), number: 0, repo: github({ repo: o.repo }, where).repo });
  });
  // Repo memory: one data center per branch, declared in memories[] (with its files) or implied by an agent whose
  // workflow uses repo-memory. Its id is the branch; agents lists the factories that write to it.
  const centers = new Map();
  list("memories").forEach((o, i) => {
    const branch = idOf(o, `memories[${i}]`), where = `memory ${branch}`;
    if (!MEMORY_BRANCH_NAME.test(branch)) fail(`${where}: branch must be a namespaced branch such as memory/default`);
    const files = branchFiles(o.files ?? [], where);
    const center = { id: branch, kind: "memory", label: branch, branch, files, agents: [], declared: true, state: "empty", url: link(o.url, `${where} url`), ...github(o, where) };
    add(center); centers.set(branch, center);
  });
  for (const e of [...entities]) {
    if (e.kind !== "agent" || !e.workflow.tools.includes("repo-memory")) continue;
    const branch = e.workflow.memoryBranch || MEMORY_BRANCH;
    if (!centers.has(branch)) {
      const center = { id: branch, kind: "memory", label: branch, branch, files: [], agents: [], declared: false, state: "empty", url: "", number: 0, repo: "" };
      add(center); centers.set(branch, center);
    }
    centers.get(branch).agents.push(e.id);
  }
  for (const c of centers.values()) c.state = c.agents.some(id => byId.get(id).state === "running") ? "writing" : c.files.length ? "stored" : "empty";
  // Actions secrets and variables: one bank vault in the Actions district, listed under Settings. GitHub stores names
  // in upper case and never returns a secret's value, so a secret is only a name; a variable keeps its value.
  const bankList = (key, max, value) => {
    const seen = new Set();
    if (list(key).length > max) fail(`more than ${max} ${key}`);
    return list(key).map((o, i) => {
      const where = `${key}[${i}]`;
      if (!o || typeof o !== "object") fail(`${where} must be an object`);
      const name = String(o.name ?? "").trim().toUpperCase();
      if (!ACTIONS_NAME.test(name) || name.startsWith("GITHUB_")) fail(`${where}: name must be letters, digits or underscores, not start with a digit or GITHUB_`);
      if (seen.has(name)) fail(`duplicate ${key.slice(0, -1)} ${name}`);
      seen.add(name);
      if (!value && "value" in o) fail(`secret ${name}: GitHub never returns secret values; store only the name`);
      if (value && typeof o.value !== "string") fail(`variable ${name}: value must be text`);
      return { name, ...(value && { value: o.value.replace(/\r\n?/g, "\n").slice(0, MAX_VARIABLE_VALUE) }),
        ...(o.updatedAt != null && { updatedAt: text(o.updatedAt, `${where} updatedAt`, 40) }) };
    });
  };
  const secrets = bankList("secrets", MAX_SECRETS, false), variables = bankList("variables", MAX_VARIABLES, true);
  if (secrets.length || variables.length) add({ id: BANK, kind: "bank", label: "Secrets and variables", state: "stored", secrets, variables, url: "", number: 0, repo: "" });
  list("queues").forEach((o, i) => {
    const id = idOf(o, `queues[${i}]`), where = `queue ${id}`, seen = new Set();
    if (o.items != null && !Array.isArray(o.items)) fail(`${where} items must be an array`);
    const items = (o.items ?? []).map((item, j) => {
      const key = idOf(item, `${where} items[${j}]`);
      if (seen.has(key)) fail(`${where} duplicate item ${key}`);
      seen.add(key);
      return { id: key, title: text(item.title, `${where} item ${key} title`) || key, target: String(item.target ?? "") };
    });
    add({ id, kind: "queue", label: text(o.name, `${where} name`) || id, items, count: items.length,
      state: items.length ? "waiting" : "empty", agent: String(o.agent ?? "") });
  });
  list("houses").forEach((o, i) => {
    const id = idOf(o, `houses[${i}]`);
    if (!id.startsWith("house:") || !o.neighborhood) fail("Expected a neighborhood and house: ID");
    const houseType = text(o.type, `${id} type`, 100);
    add({ id, kind: "meeting", houseType, label: text(o.name, `${id} name`, 100) || houseType || id,
      neighborhood: text(o.neighborhood, `${id} neighborhood`, 60), state: o.active ? "active" : "idle" });
  });
  list("people").forEach((o, i) => {
    const id = idOf(o, `people[${i}]`), where = `person ${id}`;
    if (people.length >= MAX_PEOPLE) fail(`more than ${MAX_PEOPLE} people`);
    const visits = o.visits == null ? [] : Array.isArray(o.visits) ? o.visits.slice(0, 12).map(String) : fail(`${where}: visits must be an array`);
    const person = { id, kind: "person", avatar: oneOf(o.avatar, [...AVATARS, ...ENGINES], `${where} avatar`),
      label: text(o.label, `${where} label`, 60) || (o.avatar === "mona" ? "Maintainer" : ENGINES.includes(o.avatar) ? `${ENGINE_NAMES[o.avatar]} coding agent` : "Contributor"), visits,
      script: o.script == null ? "" : text(o.script, `${where} script`, 40) };
    if (o.home != null) {
      if (!byId.get(o.home)?.neighborhood) fail(`${where}: unknown home house`);
      person.home = o.home;
    }
    add(person); people.push(person);
  });
  const seen = new Map();
  for (const e of entities) {
    e.url = urlOf(e, host, repo); e.ref = refOf(e, repo);
    if (!e.number) continue;
    const key = `${(e.repo || repo).toLowerCase()}${e.kind === "issue" || e.kind === "pull" ? "#" : e.kind === "dependency" ? " alert " : e.kind === "scan" ? " code-scanning " : " run "}${e.number}`;
    if (seen.has(key)) fail(`${e.kind} ${e.id} and ${seen.get(key)} are both ${e.ref}`);
    seen.set(key, `${e.kind} ${e.id}`);
  }
  const scope = { byId, entities, repo };
  const ref = (value, kinds, where) => {
    if (!value) return "";
    const target = resolveRef(scope, value);
    if (!target || !kinds.includes(target.kind)) fail(`${where} references unknown ${kinds.join(" or ")} ${value}`);
    return target.id;
  };
  for (const e of entities) {
    if (e.kind === "pull") { e.closes = ref(e.closes, ["issue"], `pull ${e.id} closes`); e.feature = ref(e.feature, ["feature"], `pull ${e.id} feature`); }
    if (e.kind === "run") e.for = ref(e.for, ["pull", "hall"], `run ${e.id} for`);
    if (e.kind === "agent") e.for = ref(e.for, ["issue", "pull", "feature"], `agent ${e.id} for`);
    if (e.kind === "queue") {
      e.agent = ref(e.agent, ["agent"], `queue ${e.id} agent`);
      for (const item of e.items) item.target = ref(item.target, ["issue", "pull", "feature"], `queue ${e.id} item ${item.id} target`);
    }
  }
  const prior = previous?.name === name && previous.host === host ? previous : null;
  trackSources(byId.get(HALL), entities, branch.townbyte ?? prior?.branch.townbyte, prior);
  for (const pull of entities) if (pull.kind === "pull" && (pull.requiredChecks || pull.checkObservations))
    projectPull(pull, pullTarget(name, pull), pull.checkObservations ?? []);
  const history = byId.get(HALL).townbyte;
  if (history) for (const site of entities) {
    if (site.kind !== "deployment" || !isPages(site.environment)) continue;
    if (!site.sourceRevision && site.state === "success") {
      site.sourceRevision = prior?.byId.get(site.id)?.sourceRevision ?? history.main;
      if (!site.run) {
        const runs = entities.filter(e => e.kind === "run" && e.state === "success" && deploysPages(e.workflow));
        if (runs.length === 1) site.run = runs[0].id;
      }
    }
    if (!site.sourceRevision) continue;
    const revision = history.revisions.find(row => row.id === site.sourceRevision);
    if (!revision) fail(`Unknown TownByte deployment revision: ${site.sourceRevision}`);
    if (revision.source != null) site.files = [{ path: "main.tb", content: revision.source }];
  }
  stack(entities, byId);
  linkWork({ entities, byId, repo, host });
  linkDependencies(entities);
  for (const p of people) p.visits = p.visits.map(v => ref(v, ["hall", ...KINDS, "feature", "release"], `person ${p.id} visits`));
  list("flows").forEach((o, i) => {
    if (!o || typeof o !== "object") fail(`flows[${i}] must be an object`);
    if (flows.length >= MAX_FLOWS) fail(`more than ${MAX_FLOWS} flows`);
    const end = (value, side) => {
      const raw = String(value ?? ""), target = resolveRef(scope, raw);
      if (!target) fail(`flows[${i}] ${side} references unknown id ${raw}`);
      return target.id;
    };
    const from = end(o.from, "from"), to = end(o.to, "to");
    if (from === to) fail(`flows[${i}] loops on ${from}`);
    flows.push({ from, to, label: text(o.label, `flows[${i}] label`, 60), active: o.active !== false });
  });
  list("events").slice(-MAX_EVENTS).forEach((o, i) => {
    if (!o || typeof o !== "object") fail(`events[${i}] must be an object`);
    const value = text(o.text, `events[${i}] text`, 140);
    if (value) events.push({ time: text(o.time, `events[${i}] time`, 40), text: value });
  });
  return { name, repo, host, stars, url: repo && host ? `${host}/${repo}` : "", branch: byId.get(HALL), entities, people, flows, events, byId,
    ...(repositoryId && { repositoryId }),
    ...(repositoryChecks && { requiredChecks: repositoryChecks }),
    ...(input.debt != null && { savedDebt: readDebt(input.debt) }) };
}

// Imported simulated heads may not have a board. Apply the active workflows
// after editor overrides and feature filtering. Pending runs own their timers.
export function withPullCI(model) {
  const updates = new Map();
  for (const e of model.entities) {
    if (e.kind !== "pull" || e.requiredChecks || e.checkObservations?.length ||
        !["open", "draft"].includes(e.state) || !e.work?.files || e.checks && e.checks !== "success") continue;
    const ci = workflowCI(model, "pull_request", e.base || model.branch.label, { changedFiles: e.work.files.map(f => f.path) });
    if (!ci) continue;
    const checks = failedStep(ci, e.work.files) ? "failure" : "success";
    if (checks === e.checks) continue;
    const pull = { ...e, checks };
    pull.stack = { ...e.stack, ...pullStatus(pull, e.stack.conflict) };
    updates.set(e.id, pull);
  }
  if (!updates.size) return model;
  return { ...model, entities: model.entities.map(e => updates.get(e.id) ?? e), byId: new Map([...model.byId, ...updates]) };
}

/** Project a validated model without disabled kinds or dangling relationships. */
function withFeatures(model, features) {
  if (!features || Object.values(KIND_FEATURE).every(key => features[key] !== false)) return model;
  return filterModel(model, e => features[KIND_FEATURE[e.kind]] !== false);
}

export function filterModel(model, enabled) {
  const entities = model.entities.filter(enabled).map(e => ({ ...e }));
  const people = model.people.filter(enabled).map(p => ({ ...p }));
  const byId = new Map([...entities, ...people].map(e => [e.id, e]));
  const ref = id => byId.has(id) ? id : "";
  for (const e of entities) {
    if (e.related) e.related = e.related.filter(link => !link.id || byId.has(link.id));
    if (e.explicitRelated) e.explicitRelated = e.explicitRelated.filter(link => !model.byId.has(link.ref) || byId.has(link.ref));
    if (e.kind === "pull") { e.closes = ref(e.closes); e.feature = ref(e.feature); }
    if (e.kind === "agent" || e.kind === "run") e.for = ref(e.for);
    if (e.kind === "queue") {
      e.agent = ref(e.agent);
      e.items = e.items.map(item => ({ ...item, target: ref(item.target) }));
    }
    if (e.kind === "memory") e.agents = e.agents.filter(id => byId.has(id));
  }
  for (const p of people) p.visits = p.visits.filter(id => byId.has(id));
  stack(entities, byId);
  linkDependencies(entities);
  return { ...model, entities, people, byId, branch: byId.get(HALL),
    flows: model.flows.filter(f => byId.has(f.from) && byId.has(f.to)) };
}

/** Counts for the HUD and the screen-reader summary. */
function summarize(model) {
  const s = { openIssues: 0, closedIssues: 0, openPulls: 0, drafts: 0, merged: 0, blocked: 0, features: 0, running: 0, failing: 0, queued: 0, deployments: 0, releases: 0, activeAgents: 0, agents: 0, dependencies: 0, outdated: 0, alerts: 0, scans: 0, openScans: 0, advisories: 0, openAdvisories: 0, memories: 0, secrets: 0, variables: 0, people: model.people.length };
  for (const e of model.entities) {
    if (e.kind === "issue") s[e.state === "open" ? "openIssues" : "closedIssues"]++;
    else if (e.kind === "pull") { if (e.state === "open") s.openPulls++; else if (e.state === "draft") s.drafts++; else if (e.state === "merged") s.merged++; if (e.stack?.blocked) s.blocked++; }
    else if (e.kind === "feature") s.features++;
    else if (e.kind === "deployment") s.deployments++;
    else if (e.kind === "release") s.releases++;
    else if (e.kind === "run") { if (e.state === "running") s.running++; else if (e.state === "failure") s.failing++; else if (e.state === "queued") s.queued++; }
    else if (e.kind === "agent") { s.agents++; if (e.state === "running") s.activeAgents++; }
    else if (e.kind === "memory") s.memories++;
    else if (e.kind === "bank") { s.secrets = e.secrets.length; s.variables = e.variables.length; }
    else if (e.kind === "scan") { s.scans++; if (e.state === "open") s.openScans++; }
    else if (e.kind === "advisory") { s.advisories++; if (e.state === "triage" || e.state === "draft") s.openAdvisories++; }
    else if (e.kind === "dependency") { s.dependencies++; if (e.state === "outdated") s.outdated++; else if (e.state === "alert") s.alerts++; }
  }
  return model.debt ? { ...s, debt: model.debt.principal, debtBorrowed: model.debt.borrowed,
    debtRepaid: model.debt.repaid, debtInterest: model.debt.interest } : s;
}


export { normalize, summarize, withFeatures, LOBBY };
