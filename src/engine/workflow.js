// Agentic workflows: an agent factory runs a workflow of one trigger (WHEN), processing tools (DO) and safe outputs
// (THEN). This module validates workflow specs, exports them as gh-aw markdown and simulates them inside a world.
import { fail, isObject, hash, oneOf, text } from "./util.js";
import { planName, safeSlug } from "./safe-names.js";
import { TRIGGERS, TOOLS, OUTPUTS, NETWORK, PERMISSIONS, REACTIONS, ENGINES, ENGINE_NAMES, DECLARATIVE_ENGINES, MODEL_ROUTERS, AVATARS, AVATAR_NAMES, STATES, MAX_ENTITIES, MAX_EVENTS, MAX_FLOWS, MAX_PEOPLE, MEMORY_TOOLS, MAX_MEMORY, MEMORY_BRANCH, MAX_MEMORY_FILES, MAX_MEMORY_FILE } from "./catalog.js";
import { COST, DAY, guardrail, createEconomy } from "./economy.js";
import { transaction, transactionId } from "./economic-accounting.js";
import { automationAsset } from "./automation-lifecycle.js";
import { advisoryStep, assignCve, reviewDelay } from "./advisories.js";
import { QUALITY, SHODDY, sampleHealth } from "./quality.js";
import { quoteDebt } from "./debt.js";
import { regionsOf } from "./playbooks/settings.js";
import { agentLoop, linesForRegions } from "./playbooks/coding.js";
import { freeze } from "./playbooks/manifest.js";
import { mergeFacts } from "./playbooks/review-path.js";
import { CLOSE_REASONS, defineIssue, aboutOf, issueBody, MAX_TIMELINE } from "./issues.js";
import { ACTION_SCALE, createActions, defineActions, DEFAULT_ACTIONS, deploysPages, matchesBranches } from "./actions.js";
import { validReleaseTag } from "./refs.js";
import { isPages } from "./deployments.js";
import { EMPTY_EPISODES, EPISODE_RUN_LIMIT, groupEpisodes } from "./related.js";
import { lotAt } from "./layout.js";
import { gameSource, publishSource, sameRefs } from "./townbyte/history.js";
import { parseTownByte } from "./townbyte/parser.js";

const LISTS = Object.freeze({ feature: "features", issue: "issues", pull: "pulls", run: "runs", deployment: "deployments", release: "releases", agent: "agents", dependency: "dependencies", scan: "codeScanning", advisory: "advisories", memory: "memories", queue: "queues", person: "people", planetarium: "planetariums" });
// The built-in script a coding agent runs when an issue is assigned to its engine (see scripts.js coder).
const CODER = "coder", NEAR = 3;
const copilotTask = npc => npc?.person.avatar === "copilot" &&
  (npc.script === CODER && npc.memory.coding || npc.script === "agent" && npc.person.visits.length > 0);
const SESSION_PROMPT_LIMIT = 4000, SESSION_SECONDS = 4, MAX_SESSION_HISTORY = 100;
function defineSessionPrompt(value) {
  if (typeof value !== "string" || !value.trim() || value.length > SESSION_PROMPT_LIMIT)
    fail(`Enter a prompt of up to ${SESSION_PROMPT_LIMIT} characters`);
  return value.trim();
}
function defineSessionHistory(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail("Session history must be an array");
  return value.slice(-MAX_SESSION_HISTORY).map(turn => ({
    prompt: defineSessionPrompt(turn?.prompt),
    status: oneOf(turn.status, [...STATES.agent, "pending"], "session status"),
  }));
}
const MAX_PROMPT = 2000, MAX_QUEUE = 3, MAX_CREATED = 200, MAX_DEPTH = 3, MAX_IMPORTS = 8, MAX_TIMEOUT = 360, MAX_FLOORS = 12;
const DEFAULT_SCHEDULE = "1d";
const SCHEDULES = Object.freeze({
  "1h": { label: "1 hour", yaml: "hourly", seconds: DAY / 24 },
  "12h": { label: "12 hours", yaml: "every 12 hours", seconds: DAY / 2 },
  "1d": { label: "1 day", yaml: "daily", seconds: DAY },
  "1w": { label: "1 week", yaml: "weekly", seconds: 7 * DAY },
});
const NONE = Object.freeze([]);
const DEFAULT = Object.freeze({ on: "workflow_dispatch", schedule: null, tools: NONE, outputs: Object.freeze(["add-comment"]), prompt: "", maxAic: null, maxDailyAic: null,
  engine: null, model: "", reaction: null, stopAfter: "", timeoutMinutes: null, network: NONE, permissions: NONE, imports: NONE, memoryBranch: "" });
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._/+?=&:-]{0,199}$/;
const validModel = value => typeof value === "string" && (!value || MODEL_ID.test(value) &&
  (!/^router(?:\/|$)/.test(value) || Object.hasOwn(MODEL_ROUTERS, value)));
// gh-aw stop-after deltas such as +30d or +1d12h; imports are workflow paths such as shared/mcp/tavily.md or owner/repo/path.md@v1.
// gh-aw repo-memory branch-name: a namespaced branch such as memory/triage, never under memory/adaptive-routing/.
const MEMORY_BRANCH_NAME = /^(?!memory\/adaptive-routing(\/|$))[A-Za-z0-9_-]{1,32}\/(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,86}$/;
const STOP_AFTER = /^\+(?=\d)(\d{1,4}d)?(\d{1,4}h)?$/, IMPORT = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,199}\.md(@[A-Za-z0-9_.-]{1,64})?$/;

const blocks = (value, catalog, where) => {
  if (value == null) return [];
  if (!Array.isArray(value)) fail(`${where} must be an array`);
  const out = [];
  for (const id of value) {
    if (!Object.hasOwn(catalog, id)) fail(`${where} has ${JSON.stringify(id)}; expected one of ${Object.keys(catalog).join(", ")}`);
    if (!out.includes(id)) out.push(id);
  }
  return out;
};

/**
 * Validates a workflow spec and returns it frozen: { on, schedule, tools, outputs, prompt, maxAic, maxDailyAic, engine,
 * reaction, stopAfter, timeoutMinutes, network, permissions, imports }. on is one trigger; tools, outputs, network
 * (allowed ecosystems) and permissions (read scopes) are lists of catalog ids (duplicates dropped) and prompt is the
 * markdown body. maxAic (gh-aw max-ai-credits) caps one run and maxDailyAic (max-daily-ai-credits) one game day of
 * runs, in AI Credits; null keeps the game's defaults. engine (null keeps the agent's), reaction (on: reaction:),
 * stopAfter (on: stop-after:, such as "+30d"), timeoutMinutes and imports (workflow .md paths) are exported to gh-aw.
 * model is a router selector or model id/alias ("" keeps the engine default); memoryBranch is the repo-memory
 * branch-name ("" for gh-aw's memory/default).
 * A missing spec is the default: a manual run that adds a comment.
 */
function defineWorkflow(input, where = "workflow") {
  if (input == null) return DEFAULT;
  if (!isObject(input)) fail(`${where} must be an object`);
  const on = input.on ?? DEFAULT.on;
  if (!Object.hasOwn(TRIGGERS, on)) fail(`${where}.on is ${JSON.stringify(on)}; expected one of ${Object.keys(TRIGGERS).join(", ")}`);
  const schedule = on === "schedule" ? input.schedule ?? DEFAULT_SCHEDULE : null;
  if (schedule != null && (typeof schedule !== "string" || !Object.hasOwn(SCHEDULES, schedule)))
    fail(`${where}.schedule must be one of ${Object.keys(SCHEDULES).join(", ")}`);
  if (input.prompt != null && typeof input.prompt !== "string") fail(`${where}.prompt must be text`);
  const engine = input.engine ?? null, reaction = input.reaction ?? null, stopAfter = input.stopAfter ?? "", timeout = input.timeoutMinutes ?? null;
  const model = input.model ?? "";
  if (!validModel(model)) fail(`${where}.model must be a model id or router, router/economy, router/balanced, router/robust`);
  if (engine != null && !ENGINES.includes(engine)) fail(`${where}.engine is ${JSON.stringify(engine)}; expected one of ${ENGINES.join(", ")}`);
  if (reaction != null && !Object.hasOwn(REACTIONS, reaction)) fail(`${where}.reaction is ${JSON.stringify(reaction)}; expected one of ${Object.keys(REACTIONS).join(", ")}`);
  if (typeof stopAfter !== "string" || (stopAfter && !STOP_AFTER.test(stopAfter))) fail(`${where}.stopAfter must be a delta such as +30d or +1d12h`);
  if (timeout != null && !(Number.isInteger(timeout) && timeout >= 1 && timeout <= MAX_TIMEOUT)) fail(`${where}.timeoutMinutes must be a whole number of minutes from 1 to ${MAX_TIMEOUT}`);
  const imports = input.imports == null ? [] : input.imports;
  if (!Array.isArray(imports) || imports.length > MAX_IMPORTS) fail(`${where}.imports must be an array of at most ${MAX_IMPORTS} paths`);
  const memoryBranch = input.memoryBranch ?? "";
  if (typeof memoryBranch !== "string" || (memoryBranch && !MEMORY_BRANCH_NAME.test(memoryBranch))) fail(`${where}.memoryBranch must be a namespaced branch such as memory/triage`);
  for (const path of imports) if (typeof path !== "string" || !IMPORT.test(path)) fail(`${where}.imports has ${JSON.stringify(path)}; expected a workflow path such as shared/mcp/tavily.md`);
  return Object.freeze({
    on, schedule,
    tools: Object.freeze(blocks(input.tools, TOOLS, `${where}.tools`)),
    outputs: Object.freeze(blocks(input.outputs ?? DEFAULT.outputs, OUTPUTS, `${where}.outputs`)),
    prompt: (input.prompt ?? "").replace(/\r\n?/g, "\n").trim().slice(0, MAX_PROMPT),
    maxAic: guardrail(input.maxAic, `${where}.maxAic`),
    maxDailyAic: guardrail(input.maxDailyAic, `${where}.maxDailyAic`),
    engine, model, reaction, stopAfter, timeoutMinutes: timeout,
    network: Object.freeze(blocks(input.network, NETWORK, `${where}.network`)),
    permissions: Object.freeze(blocks(input.permissions, PERMISSIONS, `${where}.permissions`)),
    imports: Object.freeze([...new Set(imports)]),
    memoryBranch: memoryBranch === MEMORY_BRANCH ? "" : memoryBranch,
  });
}

const TRIGGER_YAML = {
  issues: ["issues:", "  types: [opened]"], pull_request: ["pull_request:", "  types: [opened]"],
  ready_for_review: ["pull_request:", "  types: [ready_for_review]"],
  issue_comment: ["issue_comment:", "  types: [created]"],
  workflow_dispatch: ["workflow_dispatch:"], push: ["push:", "  branches: [{branch}]"],
  pull_request_review: ["pull_request_review:", "  types: [submitted]"], workflow_run: ["workflow_run:", "  workflows: [CI]", "  types: [completed]"],
  slash_command: ["slash_command:", "  name: {command}"], discussion: ["discussion:", "  types: [created]"],
  discussion_comment: ["discussion_comment:", "  types: [created]"], release: ["release:", "  types: [published]"],
};
function triggerYaml(on, { schedule, branch, name }) {
  if (on === "schedule") return [`schedule: ${SCHEDULES[schedule ?? DEFAULT_SCHEDULE].yaml}`];
  return TRIGGER_YAML[on].map(l => l.replace("{branch}", branch).replace("{command}", command(name)));
}
// The slash command a workflow answers to: its name as a lowercase slug, such as /issue-triage.
const command = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "") || "agent";

// Derive the import at export time so swapping engines never accumulates imports or removes a user's pin.
function engineImports(engine, imports) {
  if (!Object.hasOwn(DECLARATIVE_ENGINES, engine)) return imports;
  const source = engine === "pydantic-ai"
    ? "pydantic/pydantic-ai/src/pydantic_ai_harness/gh-aw/pydantic.md@4f6799896fcb386cc5d0af7e84b4b17c17dd14c3"
    : `github/gh-aw/.github/workflows/shared/${engine}.md@9644792c564d22c35e7d92c6fb802641592d8fca`;
  const local = `shared/${engine}.md`;
  const paths = [source.split("@")[0], local, `.github/workflows/${local}`];
  return imports.some(entry => paths.includes(entry.split("@")[0])) ? imports : [...imports, source];
}

/** Exports an agent { label | name, engine, workflow } as a gh-aw workflow markdown file. */
function toMarkdown(agent, branch = "main") {
  if (!isObject(agent)) fail("toMarkdown: expects an agent");
  const spec = defineWorkflow(agent.workflow);
  const name = String(agent.label ?? agent.name ?? "Agentic workflow").replace(/\s+/g, " ").trim() || "Agentic workflow";
  const engine = spec.engine ?? (ENGINES.includes(agent.engine) ? agent.engine : "copilot");
  const lines = ["---", "on:", ...triggerYaml(spec.on, { schedule: spec.schedule, branch, name }).map(l => `  ${l}`)];
  if (spec.reaction) lines.push(`  reaction: ${JSON.stringify(spec.reaction)}`);
  if (spec.stopAfter) lines.push(`  stop-after: "${spec.stopAfter}"`);
  if (spec.permissions.length) lines.push("permissions:", ...spec.permissions.map(p => `  ${p}: read`));
  lines.push(`engine: ${engine}`);
  if (spec.model) lines.push(`model: ${JSON.stringify(spec.model)}`);
  if (spec.timeoutMinutes != null) lines.push(`timeout-minutes: ${spec.timeoutMinutes}`);
  if (spec.maxAic != null) lines.push(`max-ai-credits: ${spec.maxAic}`);
  if (spec.maxDailyAic != null) lines.push(`max-daily-ai-credits: ${spec.maxDailyAic}`);
  if (spec.network.length) lines.push("network:", "  allowed:", ...spec.network.map(n => `    - ${n}`));
  const imports = engineImports(engine, spec.imports);
  if (imports.length) lines.push("imports:", ...imports.map(p => `  - ${p}`));
  if (spec.tools.length) lines.push("tools:", ...spec.tools.flatMap(t => t === "repo-memory" && spec.memoryBranch ? [`  ${t}:`, `    branch-name: ${spec.memoryBranch}`] : [`  ${t}:`]));
  const outputs = spec.outputs.filter(o => o !== "enqueue");
  if (outputs.length) lines.push("safe-outputs:", ...outputs.map(o => `  ${o}:`));
  if (spec.outputs.includes("enqueue")) lines.push("# City only: enqueue work");
  const task = spec.outputs.map(o => OUTPUTS[o][0].toLowerCase()).join(", ") || "report back";
  const trigger = spec.schedule ? `Every ${SCHEDULES[spec.schedule].label}` : `When ${TRIGGERS[spec.on][0].toLowerCase()}`;
  lines.push("---", "", `# ${name}`, "", spec.prompt || `${trigger}, ${task}.`, "");
  return lines.join("\n");
}

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== "" && o[k] != null && o[k] !== 0).map(k => [k, o[k]]));

/** Turns a normalized model back into a repository state that normalize() accepts: the world edits it this way. */
function toState(model, includeDebt = true) {
  const branch = { name: model.branch.label, status: model.branch.state, ...pick(model.branch, ["url", "requireCI", "requiredChecks"]),
    ...(model.branch.head && { head: model.branch.head }),
    ...(model.branch.files && { files: model.branch.files.map(f => ({ ...f })) }),
    ...(model.branch.townbyte && { townbyte: model.branch.townbyte }) };
  const out = { name: model.name, host: model.host || false, branch,
    features: [], issues: [], pulls: [], runs: [], deployments: [], releases: [], agents: [], dependencies: [], codeScanning: [], advisories: [], memories: [], secrets: [], variables: [], queues: [], planetariums: [], people: [], flows: model.flows.map(f => ({ ...f })), events: model.events.map(e => ({ ...e })) };
  if (model.repositoryId) out.repositoryId = model.repositoryId;
  if (model.stars != null) out.stars = model.stars;
  if (model.requiredChecks) out.requiredChecks = model.requiredChecks;
  if (includeDebt && (model.debt || model.savedDebt)) {
    const { config, seed, entries } = model.debt ?? model.savedDebt;
    out.debt = structuredClone({ config, seed, entries });
  }
  for (const e of model.entities) {
    const base = pick(e, ["number", "repo", "url", "commentMemory", "work"]);
    if (e.explicitRelated?.length) base.related = e.explicitRelated.map(link => ({ ...link }));
    if (e.reviewers?.length) base.reviewers = [...e.reviewers];
    if (e.timeline?.length) base.timeline = e.timeline.map(entry => ({ ...entry }));
    if (e.kind === "feature") out.features.push({ id: e.id, title: e.label, ...pick(e, ["body", "url"]) });
    else if (e.kind === "meeting" && e.neighborhood) (out.houses ??= []).push({
      id: e.id, type: e.houseType, name: e.label, neighborhood: e.neighborhood, active: e.state === "active" });
    else if (e.kind === "planetarium") out.planetariums.push({ id: e.id, name: e.label, summary: e.summary, contributes: structuredClone(e.contributes) });
    else if (e.kind === "issue") out.issues.push({ id: e.id, title: e.label, state: e.state, labels: [...e.labels], ...pick(e, ["assignee", "body", "closeReason", "agentWorkflow"]), ...base });
    else if (e.kind === "pull") out.pulls.push({ id: e.id, title: e.label, state: e.state, size: e.size, ...pick(e, ["checks", "review", "mergePlaceholder", "author", "closes", "feature", "branch", "base", "body", "agentWorkflow"]),
      ...(e.mergeSha && { mergeSha: e.mergeSha }),
      ...(e.checkObservations?.length && { checkObservations: e.checkObservations }),
      ...(e.files && { files: e.files.map(f => ({ ...f })) }), ...(e.health != null ? { health: e.health } : {}), ...base });
    else if (e.kind === "run") out.runs.push({ id: e.id, name: e.label, status: e.state, ...pick(e, ["for", "jobsUnknown"]), ...(e.workflow && e.workflow !== DEFAULT_ACTIONS ? { workflow: e.workflow } : {}), ...base });
    else if (e.kind === "deployment") out.deployments.push({ id: e.id, environment: e.environment, status: e.state, ...pick(e, ["sourceRevision", "run"]), ...base });
    else if (e.kind === "release") out.releases.push({ id: e.id, tag: e.tag, name: e.label, state: e.state, assets: e.assets, ...pick(e, ["publishedAt", "notes"]), ...base });
    else if (e.kind === "agent") out.agents.push({ id: e.id, name: e.label, engine: e.engine, status: e.state, workflow: e.workflow, ...pick(e, ["for", "memory", "lab", "sessionPrompt", "sessionAic", "queuePosition", "dispatchRole", "threat"]),
      ...(e.sessionHistory?.length ? { sessionHistory: e.sessionHistory.map(turn => ({ ...turn })) } : {}), ...base });
    // A data center only agents imply (no files) re-derives from them, so it is not stored.
    else if (e.kind === "memory") { if (e.declared || e.files.length) out.memories.push({ id: e.id, files: e.files.map(f => ({ ...f })), ...base }); }
    else if (e.kind === "bank") { out.secrets = e.secrets.map(x => ({ ...x })); out.variables = e.variables.map(x => ({ ...x })); }
    else if (e.kind === "queue") out.queues.push({ id: e.id, name: e.label, ...pick(e, ["agent"]), items: e.items.map(item => ({ ...item })) });
    else if (e.kind === "dependency") out.dependencies.push({ id: e.id, name: e.label, state: e.state,
      ...pick(e, ["ecosystem", "upstream", "upstreamOwnerId", "version", "latest", "severity"]), ...base });
    else if (e.kind === "advisory") out.advisories.push({ id: e.id, title: e.label, state: e.state, ...pick(e, ["ghsa", "cve", "cveState", "cveRequestedAt", "severity", "ecosystem", "package", "reporter", "description"]), ...base });
    else if (e.kind === "scan") out.codeScanning.push({ id: e.id, title: e.label, state: e.state, ...pick(e, ["severity", "tool", "rule", "path", "line", "message"]), ...base });
  }
  for (const p of model.people) out.people.push({ id: p.id, avatar: p.avatar, label: p.label, visits: [...p.visits],
    ...(p.home && { home: p.home }), ...(p.script ? { script: p.script } : {}) });
  return out;
}

/**
 * The workflow simulation inside a world. Triggers queue runs on agent factories; a run keeps the factory running
 * for a while (longer with more tools), then ships its safe outputs. Couriers apply them on arrival.
 * Each run costs AI Credits from the economy (see economy.js): a factory over its daily cap stalls until the next
 * game day, a run over its per-run cap fails, and an empty monthly budget breaks every factory until the next month.
 * Floors (pull requests) a factory builds draw their health from its engine's quality distribution (see quality.js).
 * An adopted pull request merges only once a developer approved it and every floor below it in its building merged:
 * until then it blocks the building and its Value waits. Developers (the developer script) approve, rework, merge and
 * build floors through review(), repair(), merge(), markReady() and build(). Actions runs run their GitHub Actions
 * workflows (see actions.js) through setActions(), dispatchRun() and runStatus().
 * host: { model, plan, time, npc(id), update(state), emit(type, detail), on(type, fn), want(id, lot), reserved, ship, economy, quality, random, actionsRandom, live, replay }.
 * Live and replay hosts never fire workflows, summon agents, or accept player writes.
 * Replay scripts alone can attempt local operations before the next correction. runStatus() reports the
 * real run: its GitHub state and whether its real workflow has the workflow_dispatch trigger, with no simulated jobs.
 */
function createRunner(host) {
  const enabled = feature => host.features?.[feature] !== false;
  const economy = host.economy || createEconomy(host, null);
  const quality = host.quality || QUALITY, rng = host.random || (() => 0.5);
  const runs = new Map(), overrides = new Map(), createdBy = new Map(), taskAgents = new Map();
  const recent = new Map();
  const commentRun = Symbol("comment run");
  const live = !!(host.live || host.replay);
  const mine = !live && !host.history;
  let sampled = host.model, graph = mine ? groupEpisodes(0, [], sampled) : EMPTY_EPISODES;
  let runId = 0, dirty = false, nextSample = 1;
  function sampleEpisodes(now, model) {
    nextSample = now + 1;
    sampled = model;
    dirty = false;
    const edges = [];
    for (const [target, { agent: to, source, episode, trait }] of recent) {
      const from = recent.get(source)?.agent;
      if (from) edges.push({ episode, source, target, from, to, trait });
    }
    const sample = groupEpisodes(recent.size, edges, model);
    if (graph.runs !== sample.runs || graph.limited !== sample.limited ||
        JSON.stringify(graph.episodes) !== JSON.stringify(sample.episodes)) graph = sample;
  }
  function syncEpisodes(model) {
    if (!mine) return;
    if (model.name !== host.model.name || model.host !== host.model.host) {
      recent.clear();
      createdBy.clear();
      sampleEpisodes(host.time, model);
    } else if (!editing) {
      // External edits can replace a crate between ticks, without changing the queue length.
      for (const run of recent.values()) {
        if (!run.work) continue;
        const { queue, item } = run.work;
        const current = model.byId.get(queue)?.items?.find(i => i.id === item.id);
        if (!current || current.title !== item.title || current.target !== item.target) delete run.work;
      }
    }
  }
  // Buildings the simulation owns (workflow-created issues and pull requests, editor-added agents), kept by id
  // with their latest raw state so a data update that does not mention them carries them over.
  const owned = new Map();
  // Simulation-created items still in play (open issues and pull requests, queued work). The cap stops a runaway
  // workflow, not a long-lived town: merged, closed and consumed items free their slot.
  const active = new Map();
  let serial = 0, editing = false, broken = false;
  const inPlay = ({ id, queue }) => {
    if (host.reserved.has(id)) return true;
    const e = host.model.byId.get(queue || id);
    if (queue) return !!e?.items?.some(i => i.id === id);
    return e?.kind === "issue" ? e.state === "open" : e?.kind === "pull" && (e.state === "open" || e.state === "draft");
  };
  // Pruning only at the cap keeps this cheap and its result a function of the saved set and the current town.
  function full() {
    if (active.size < MAX_CREATED) return false;
    for (const [key, item] of active) if (!inPlay(item)) active.delete(key);
    return active.size >= MAX_CREATED;
  }
  const track = (id, queue = "") => active.set(queue ? `${queue}\n${id}` : id, queue ? { id, queue } : { id });
  // Repository edits replace the model. Reuse its work lists between edits instead of scanning every tick.
  let agentLists;
  function agents() {
    const model = host.model;
    if (model !== agentLists?.model) agentLists = {
      model,
      factories: model.entities.filter(e => e.kind === "agent" && !e.lab),
      sessions: model.entities.filter(e => e.sessionPrompt),
    };
    return agentLists;
  }
  const buildingCount = state => 1 + host.reserved.size + Object.values(LISTS).reduce((n, key) => n + (key === "people" ? 0 : state[key].length), 0);
  const slot = id => { if (!runs.has(id)) runs.set(id, { queue: [], run: null, next: null, schedule: null }); return runs.get(id); };

  function trigger(agent, target, depth = 0, manual = false, source = null, upstream = null) {
    const s = slot(agent.id);
    if (s.queue.length >= MAX_QUEUE || economy.broken) {
      host.emit("workflow:rejected", { id: agent.id, target, reason: economy.broken ? "budget exhausted" : "factory queue full" });
      return false;
    }
    const trigger = manual ? "workflow_dispatch" : agent.workflow.on;
    const execution = Object.freeze({ runId: ++runId, trigger, configured: agent.workflow.outputs });
    const job = { id: execution.runId, execution, agent, target: target || "", depth, manual, source, upstream, queued: host.time,
      trait: manual ? "enqueue" : agent.workflow.on };
    s.queue.push(job);
    host.emit("workflow:triggered", { id: agent.id, ...execution, target: job.target, ...(manual && { by: "You" }) });
    return execution;
  }
  function drop(job) {
    if (job.executionId) actions.runtime.cancel(job.executionId, "factory removed");
    host.emit("workflow:cancelled", { agent: job.agent.id, target: job.target, ...job.execution });
  }
  const fire = (on, target, detail = {}) => {
    if (live) return;
    for (const a of agents().factories) {
      if (a.workflow.on !== on || createdBy.get(target)?.agent === a.id || detail.agent === a.id) continue;
      trigger(a, target, detail.depth ?? 0, false, detail.source, detail.upstream);
    }
  };
  host.on("entity:added", e => {
    const source = createdBy.get(e.id)?.runId;
    if (e.kind === "issue") {
      fire("issues", e.id, { source });
      pendingEvents.push({ type: "issues", activity: "opened", target: e.id, ...(source && { parent: `agent:${source}` }) });
      summon(e.id);
    } else if (e.kind === "pull") {
      fire("pull_request", e.id, { source });
      if (host.board?.()) {
        const pull = host.model.byId.get(e.id);
        pendingEvents.push({ type: "pull_request_target", activity: "opened", pull: e.id, actor: pull.author,
          base: pull.base || host.model.branch.label, sha: pull.work?.head ?? e.id, changedFiles: pull.work?.files?.map(f => f.path) });
      }
    } else if (e.kind === "deployment") pendingEvents.push({ type: "deployment", target: e.id });
  });
  host.on("entity:removed", e => {
    const slot = runs.get(e.id);
    if (slot?.run) drop(slot.run);
    slot?.queue.forEach(drop);
    runs.delete(e.id);
    economy.forget(e.id);
    if (e.kind === "issue" || e.kind === "pull") createdBy.delete(e.id);
    if (e.kind === "agent") for (const [id, run] of recent) if (run.agent === e.id) {
      recent.delete(id);
      dirty = true;
    }
  });
  // A merge into the default branch is a push: drain it on tick, after merge listeners may have installed workflows.
  // Unless playbooks own the branch status, main follows its push checks, and a red check stays red until a later run passes.
  const pushes = [], pendingEvents = [];
  const mainChecks = new Map();
  host.on("actions:completed", ({ id, execution, conclusion, current, trigger }) => {
    if (host.board?.()) return;
    const check = mainChecks.get(id);
    if (trigger === "workflow_dispatch") {
      const run = actions.runtime.get(execution), branch = host.model.branch;
      if (!current || !check?.conclusion || run.event.sha !== check.sha || run.event.ref !== `refs/heads/${branch.label}` ||
          branch.sourceRevision && run.event.sha !== branch.sourceRevision || !run.spec.on.includes("push") ||
          !matchesBranches(run.spec.branches?.push, branch.label)) return;
    } else if (trigger !== "push" || check?.execution !== execution) return;
    mainChecks.set(id, { ...check, execution, conclusion });
    const results = [...mainChecks.values()].map(c => c.conclusion);
    if (results.includes(null)) return;
    edit(state => { state.branch.status = results.every(r => r === "success") ? "success" : "failure"; });
  });
  function pushToMain(model = host.model, detail = {}) {
    const targets = [];
    for (const run of model.entities) {
      if (run.kind !== "run") continue;
      const pages = deploysPages(run.workflow);
      if (!pages || model.branch.townbyte && enabled("deployments")) targets.push(run.id);
    }
    const suite = actions.publish({ type: "push", ...detail }, targets);
    if (!host.board?.()) {
      mainChecks.clear();
      for (const execution of suite) {
        const run = actions.runtime.get(execution);
        mainChecks.set(run.workflow, { execution, sha: run.event.sha, conclusion: null });
      }
      if (suite.length) edit(state => { state.branch.status = "running"; });
    }
  }
  function readyForReview(target) {
    fire("ready_for_review", target, { source: createdBy.get(target)?.runId });
  }
  host.on("entity:changed", e => {
    const now = host.model.byId.get(e.id);
    if (e.kind === "issue" && (e.changed.includes("assignee") || e.changed.includes("state"))) summon(e.id);
    if (e.kind === "pull" && e.changed.includes("state") && now?.state === "merged" && !e.suppressPush) {
      fire("push", e.id);
      const base = now.base || host.model.branch.label;
      if (base === host.model.branch.label) {
        if (!host.board?.()) actions.runtime.merged();
        if (host.pushStatus?.(e.id) === undefined) pushes.push({ sha: host.model.branch.sourceRevision ?? `merge:${e.id}`,
          actor: now.author, changedFiles: now.work?.files?.map(f => f.path) });
      }
    }
    if (e.kind === "pull" && e.changed.includes("review") && now?.review && now.review !== "pending") {
      fire("pull_request_review", e.id);
      pendingEvents.push({ type: "pull_request_review", activity: "submitted", pull: e.id, sha: now.work?.head ?? e.id });
    }
    if (e.kind === "deployment" && e.changed.includes("state"))
      pendingEvents.push({ type: "deployment_status", state: now.state, target: e.id });
    if (e.kind === "run" && e.changed.includes("state") && ["success", "failure", "cancelled"].includes(now?.state) && !actions.completed(e.id))
      fire("workflow_run", now.for && host.model.byId.has(now.for) ? now.for : e.id);
  });
  host.on("comment:added", e => {
    pendingEvents.push({ type: "issue_comment", activity: "created", target: e.target, actor: e.by,
      ...(e.agent && { token: "app", parent: `agent:${e[commentRun]}` }) });
    if ((e.depth ?? 0) < MAX_DEPTH) fire("issue_comment", e.target, { agent: e.agent, depth: (e.depth ?? 0) + 1, source: e[commentRun] });
  });
  // Like GitHub, a coding agent picks up feedback on its own pull request only when someone mentions it.
  host.on("comment:added", e => summonRevision(e.target, e.text, e.by));
  host.on("pull:reviewed", e => summonRevision(e.id, e.text, e.by));

  // Edits a copy of the repository state, then pushes it through the world's update so viewers and events follow.
  function edit(fn, landing = null) {
    const state = toState(host.model, false);
    fn(state);
    state.events = state.events.slice(-MAX_EVENTS);
    for (const [id, o] of owned) {
      const raw = state[LISTS[o.kind]].find(x => x.id === id);
      if (raw) o.raw = JSON.parse(JSON.stringify(raw));
    }
    editing = true;
    try {
      if (landing) host.land(state, landing);
      else host.update(state);
    } finally { editing = false; }
  }
  function own(id, kind, state) {
    // Replicated buildings persist in server rows. Carrying them here would resurrect committed deletions.
    if (host.replicated && kind !== "person") return;
    owned.set(id, { kind, raw: JSON.parse(JSON.stringify(state[LISTS[kind]].find(x => x.id === id))) });
  }
  // A resumed playbook must issue the same next PR id and cannot bypass a factory's pending adoption.
  let timelineOffset = 0;
  function saveWork() {
    return { serial, timeline: timelineOffset + host.frame, active: [...active.values()], pulls: [...owned].filter(([, o]) => o.kind === "pull").map(([id]) => id), adoptions: economy.saveAdoptions(),
      actions: actions.save(), factories: [...runs], runId, recent: [...recent], createdBy: [...createdBy],
      streams: host.streams(), wallet: economy.save(), broken,
      pendingEvents, pushes, mainChecks: [...mainChecks] };
  }
  function resumeWork(saved) {
    if (!Number.isSafeInteger(saved?.serial) || saved.serial < 0 || !Array.isArray(saved.active) || saved.active.length > MAX_CREATED ||
        saved.active.some(o => typeof o?.id !== "string" || (o.queue !== undefined && typeof o.queue !== "string")) ||
        !Array.isArray(saved.pulls) || !Array.isArray(saved.adoptions) ||
        saved.pulls.length > MAX_ENTITIES || saved.adoptions.length > MAX_CREATED) fail("Invalid saved work");
    serial = saved.serial;
    if (saved.timeline != null && (!Number.isSafeInteger(saved.timeline) || saved.timeline < 0)) fail("Invalid saved timeline");
    timelineOffset = (saved.timeline ?? 0) - host.frame;
    if (saved.actions) {
      runId = saved.runId;
      broken = saved.broken;
      for (const [key, value] of saved.factories) runs.set(key, value);
      for (const [key, value] of saved.recent) recent.set(key, value);
      for (const { target, id, until } of host.continuation?.sessions ?? []) {
        const agent = host.resumeSession(id, target);
        if (!agent || taskAgents.has(target) || taskAgents.size >= host.maxTaskAgents ||
            !host.model.byId.get(target)?.sessionPrompt || until !== null && !Number.isFinite(until))
          fail("Invalid saved task agent");
        taskAgents.set(target, { agent, until });
      }
      for (const [key, value] of saved.createdBy) createdBy.set(key, value);
      for (const [key, value] of saved.mainChecks)
        mainChecks.set(key, { sha: actions.runtime.get(value.execution)?.event.sha, ...value });
      pendingEvents.push(...saved.pendingEvents);
      pushes.push(...saved.pushes);
    }
    active.clear();
    for (const o of saved.active) track(o.id, o.queue);
    const continuation = host.continuation;
    if (continuation) {
      if (![continuation.owned, continuation.overrides, continuation.stargazers, continuation.managedDocks].every(Array.isArray) ||
          !isObject(continuation.graph) || !Number.isFinite(continuation.nextSample) ||
          typeof continuation.dirty !== "boolean" || typeof continuation.clockOnly !== "boolean") fail("Invalid runner continuation");
      for (const [id, row] of continuation.owned) {
        if (owned.has(id) || !Object.hasOwn(LISTS, row.kind) || row.raw?.id !== id ||
            host.replicated && row.kind !== "person") fail("Invalid saved workflow ownership");
        owned.set(id, row);
      }
      for (const [id, workflow] of continuation.overrides) overrides.set(id, defineWorkflow(workflow));
      for (const id of continuation.stargazers) stargazers.add(id);
      for (const id of continuation.managedDocks) managedDocks.add(id);
      graph = freeze(continuation.graph);
      nextSample = continuation.nextSample;
      dirty = continuation.dirty;
    } else {
      // Board-only restart imports carried just the simulation's pull IDs.
      const state = toState(host.model, false);
      for (const id of saved.pulls) if (host.model.byId.get(id)?.kind === "pull") own(id, "pull", state);
    }
    economy.restoreAdoptions(saved.adoptions, saved.wallet);
  }
  // Adds the simulation's own buildings back into raw state from a data update that left them out.
  function carry(state) {
    if (editing || !owned.size || !isObject(state)) return state;
    const out = { ...state }, ids = new Set();
    for (const key of Object.values(LISTS)) for (const o of Array.isArray(state[key]) ? state[key] : []) if (isObject(o)) ids.add(String(o.id));
    const missing = [...owned].filter(([id]) => !ids.has(id));
    if (!missing.length) return state;
    for (const [id] of missing) ids.add(id);
    for (const [, o] of missing) {
      const raw = { ...o.raw };
      if (raw.closes && !ids.has(raw.closes)) delete raw.closes;
      if (raw.for && !ids.has(raw.for) && raw.for !== "branch") delete raw.for;
      if (raw.feature && !ids.has(raw.feature)) delete raw.feature;
      out[LISTS[o.kind]] = [...(Array.isArray(out[LISTS[o.kind]]) ? out[LISTS[o.kind]] : []), raw];
    }
    return out;
  }
  const uid = (state, prefix, items = []) => {
    const used = new Set(Object.values(LISTS).flatMap(key => state[key].map(o => o.id)));
    for (const item of items) used.add(item.id);
    let id;
    // Keep the serial inside the model's 120-character id limit so cargo and delivered rows agree.
    do {
      const suffix = `-${++serial}`;
      id = prefix.slice(0, 120 - suffix.length) + suffix;
    } while (used.has(id) || host.reserved.has(id) || id === "branch");
    return id;
  };
  // Capture the note at departure, but append it to the latest branch contents at drop-off.
  function shipMemory(agent, target, results, execution) {
    const about = host.model.byId.get(target || agent.for);
    const did = results.map(r => OUTPUTS[r.output][0].toLowerCase()).join(", ") || "no safe outputs";
    let index = results.length;
    if (enabled("memories") && agent.workflow.tools.includes("repo-memory")) {
      const branch = agent.workflow.memoryBranch || MEMORY_BRANCH;
      const item = { path: `${agent.id}.md`.slice(-120), line: `- ${about ? about.label : "repository"}: ${did}`.slice(0, 160) };
      host.ship(agent, { output: "repo-memory", target: branch, item, execution }, index++);
    }
    if (agent.workflow.tools.includes("comment-memory")) {
      const pull = results.find(r => r.output === "create-pull-request");
      const id = about?.kind === "pull" ? about.id : pull?.target || (about?.kind === "issue" && about.id);
      if (!id) return;
      const item = { line: `- ${agent.label}: ${did}`.slice(0, 160) };
      host.ship(agent, { output: "comment-memory", target: id, item, execution }, index);
    }
  }
  function remember(state, agent, branch, { path, line }) {
    let center = state.memories.find(m => m.id === branch);
    if (!center) state.memories.push(center = { id: branch, files: [] });
    let file = center.files.find(f => f.path === path);
    if (!file) {
      if (center.files.length >= MAX_MEMORY_FILES) center.files.shift();
      center.files.push(file = { path, content: `# ${agent.label}\n` });
    }
    const lines = [...file.content.split("\n").filter(Boolean), line];
    while (lines.length > 2 && lines.join("\n").length + 1 > MAX_MEMORY_FILE) lines.splice(1, 1);
    file.content = `${lines.join("\n")}\n`;
  }
  const say = (state, text) => state.events.push({ time: "", text: text.slice(0, 140) });
  function deployPages(state, status, artifact, snapshot) {
    if (!enabled("deployments")) return;
    if (status === "success" || status === "failure") host.deploy?.(status === "success", artifact);
    const site = state.deployments.find(d => isPages(d.environment));
    if (site) {
      site.status = status;
      if (status === "success") {
        delete site.sourceRevision; delete site.run;
        if (snapshot) Object.assign(site, snapshot);
      }
      return;
    }
    if (buildingCount(state) >= MAX_ENTITIES) { say(state, "No room for the GitHub Pages airport"); return; }
    const id = uid(state, "deployment-github-pages");
    state.deployments.push({ id, environment: "github-pages", status, ...(status === "success" && snapshot) });
    own(id, "deployment", state);
  }
  const actionTime = () => (timelineOffset + host.frame) * host.step;
  const actions = createActions({ get model() { return host.model; }, get frame() { return timelineOffset + host.frame; },
    step: host.step, edit, deployPages, capture: host.capture,
    seed: host.seed, simulation: host.simulation, saved: host.actionState, board: host.board, start: host.actionStart,
    get mainSha() { return host.model.branch.sourceRevision ?? mainChecks.values().next().value?.sha; },
    completed(run) {
      const target = run.event.pull || run.event.target || host.model.byId.get(run.workflow)?.for;
      fire("workflow_run", host.model.byId.has(target) ? target : run.workflow, { upstream: run.id });
    },
    emit: host.emit, random: host.actionsRandom, recordWorkflowRun: host.recordWorkflowRun });

  function issueScope(issue) {
    return issue?.work ? { work: pick(issue.work, ["domain", "regions", "priority", "strategy", "requireCI"]) } : {};
  }
  function prepare(state, agent, { target, guidance, debtPlan, software }) {
    const a = state.agents.find(o => o.id === agent.id);
    const issue = state.issues.find(o => o.id === (target || a.for));
    const pull = state.pulls.find(o => o.id === (target || a.for));
    const any = issue || pull;
    const results = [];
    // A factory's pull request becomes a new floor of the feature it works on: its target's or its own.
    const feature = [target, a.for].map(id => state.features.find(f => f.id === id)?.id || state.pulls.find(o => o.id === id)?.feature).find(Boolean);
    for (const out of agent.workflow.outputs) {
      let to = "", item;
      if (out === "create-issue" && enabled("issues") && !full() && buildingCount(state) < MAX_ENTITIES) {
        to = uid(state, `${agent.id}-issue`);
        item = { id: to, title: `${agent.label}: report`, state: "open", labels: Object.freeze(["agentic-workflow"]), agentWorkflow: agent.id };
        host.reserved.set(to, { id: to, kind: "issue" });
        track(to);
      } else if (out === "create-pull-request" && enabled("pulls") && !full() && buildingCount(state) < MAX_ENTITIES) {
        to = uid(state, `${agent.id}-pr`);
        const scope = issueScope(issue);
        if (debtPlan) scope.work = { ...scope.work, domain: debtPlan.domain, regions: debtPlan.regions };
        if (software?.requiredReviewers) scope.work = { ...scope.work, requiredReviewers: software.requiredReviewers };
        item = { id: to, branch: `work/${safeSlug(state.name, serial)}`, title: `${agent.label}: ${guidance || "changes"}`, state: "open",
          size: linesForRegions(scope.work?.regions?.length ?? 1), author: agent.engine, agentWorkflow: agent.id, health: sampleHealth(quality, agent.engine, rng), debtPlan,
          ...(issue?.state === "open" ? { closes: issue.id } : {}), ...scope, ...(feature ? { feature } : {}) };
        host.reserved.set(to, { id: to, kind: "pull", feature });
        track(to);
      } else if (out === "enqueue" && !full()) {
        const pool = state.queues.find(q => q.id === target) || state.queues.find(q => q.agent === agent.id);
        if (!pool) continue;
        to = pool.id;
        const id = uid(state, `${agent.id}-work`, pool.items);
        item = { id, title: `${agent.label}: work`, target: any?.id || feature || a.for || "" };
        track(id, to);
      } else if (out === "add-comment" && any) to = any.id;
      else if (["add-labels", "close-issue", "remove-labels", "update-issue", "assign-to-agent"].includes(out) && issue) to = issue.id;
      else if (out === "close-pull-request" && pull?.state === "open") to = pull.id;
      else if (["add-reviewer", "create-pull-request-review-comment", "push-to-pull-request-branch"].includes(out) && pull) to = pull.id;
      if (!to) continue;
      results.push({ output: out, target: to, ...(item && { item }) });
    }
    say(state, `${agent.label}: ${results.length ? results.map(r => OUTPUTS[r.output][0].toLowerCase()).join(", ") : "finished with no output"}`);
    return results;
  }

  // Apply only the parcel's change to the latest state, not a copy of the city from departure.
  function deliver(agent, { output, target, item }, run, building) {
    const current = host.model.byId.get(target);
    if (output === "repo-memory") {
      edit(state => remember(state, agent, target, item));
      return true;
    }
    if (output === "comment-memory") {
      if (!current) return false;
      edit(state => {
        const row = state[LISTS[current.kind]].find(o => o.id === target);
        row.commentMemory = `${row.commentMemory || ""}${item.line}\n`.slice(-MAX_MEMORY_FILE);
      });
      return true;
    }
    if (building ? current || host.model.entities.length >= MAX_ENTITIES : !current) return false;
    if (output === "enqueue" && (current.kind !== "queue" || current.items.some(i => i.id === item.id))) return false;
    if (output === "close-pull-request" && (current.kind !== "pull" || current.state !== "open")) return false;
    if (output === "close-issue" && (current.kind !== "issue" || current.state !== "open")) return false;
    if (output === "add-labels" && (current.kind !== "issue" || current.labels.includes("agentic-workflow") || current.labels.length >= 8)) return false;
    if (output === "remove-labels" && (current.kind !== "issue" || !current.labels.includes("agentic-workflow"))) return false;
    edit(state => {
      if (building) {
        const raw = { ...item };
        if (raw.closes && host.model.byId.get(raw.closes)?.kind !== "issue") delete raw.closes;
        if (raw.feature && host.model.byId.get(raw.feature)?.kind !== "feature") delete raw.feature;
        state[LISTS[building.kind]].push(raw);
        createdBy.set(target, { agent: agent.id, runId: run.id });
        own(target, building.kind, state);
      } else if (output === "enqueue") {
        const ref = host.model.byId.get(item.target);
        state.queues.find(q => q.id === target).items.push({ ...item, target: ["issue", "pull", "feature"].includes(ref?.kind) ? ref.id : "" });
      } else if (output === "add-comment") host.emit("comment:added", { agent: agent.id, target, depth: run.depth, runId: run.id, [commentRun]: run.id });
      else if (output === "close-pull-request") state.pulls.find(p => p.id === target).state = "closed";
      else if (current.kind === "issue") {
        const issue = state.issues.find(i => i.id === target);
        if (output === "close-issue") issue.state = "closed";
        if (output === "add-labels") issue.labels.push("agentic-workflow");
        if (output === "remove-labels") issue.labels = issue.labels.filter(l => l !== "agentic-workflow");
      }
    });
    // The private quote stays on the run, never on a public safe-output parcel.
    if (output === "create-pull-request" && run.software) host.factorySubmission(target, run.software.plan);
    if (output === "enqueue") {
      const origin = recent.get(run.id);
      if (origin) origin.work = { queue: target, item: host.model.byId.get(target).items.find(i => i.id === item.id) };
    }
    economy.deliver(agent, output, target);
    return true;
  }

  // The month turned over: the budget is back, so broken factories are idle again.
  function refill() {
    const idle = agents().factories.filter(a => a.state === "failure" && !runs.get(a.id)?.run);
    if (idle.length) edit(state => { for (const a of idle) { const o = state.agents.find(x => x.id === a.id); if (o) o.status = "idle"; } });
  }
  // The budget ran out: every factory not mid-run breaks and its queue is dropped.
  function breakAll() {
    for (const s of runs.values()) s.queue.splice(0).forEach(drop);
    edit(state => {
      for (const o of state.agents) if (!o.lab && !runs.get(o.id)?.run) o.status = "failure";
      say(state, "Out of AI Credits: every agent factory is broken until next month");
    });
  }
  // Adoption decisions that came due: a person merged or closed a workflow's pull request, or closed its issue. An
  // adopted pull request that is not ready to merge (unapproved, checks not green, or a floor below it still open)
  // stays pending, blocking its building, until a developer approves it.
  function adopt() {
    // A merge can resolve a pending issue or add a conflict. Recheck before awarding Value.
    let merged;
    do {
      merged = false;
      const authorized = [];
      const due = economy.due(p => {
        if (merged) return "pending";
        const e = host.model.byId.get(p.target), pull = p.output === "create-pull-request";
        if (e?.kind !== (pull ? "pull" : "issue")) return "unknown";
        if (pull && e.state === "merged") return "acceptedHuman";
        if (e.state === "closed") {
          if (pull || e.closeReason === "not planned") return "rejected";
          return e.closeReason === "completed" ? "acceptedHuman" : "unknown";
        }
        if (e.state !== "open") return "pending";
        if (!p.adopted) return "rejected";
        if (pull && host.protected?.(e)) {
          const pin = host.pin(e.id);
          if (pin) authorized.push({ p, pin });
          return "pending";
        }
        if (pull && (!e.stack?.ready || host.permits?.(e.id, "merge") === false)) return "pending";
        if (pull) merged = true;
        return "acceptedHuman";
      });
      for (const { p, pin } of authorized) {
        p.authorized = pin.H;
        host.enqueue(p.target, pin.H, "Adoption");
      }
      if (due.length) settle(due);
    } while (merged);
  }
  function settle(due) {
    edit(state => {
      for (const p of due) {
        const pull = p.output === "create-pull-request" && state.pulls.find(o => o.id === p.target && o.state === "open");
        if (pull) {
          if (p.adopted) mergePull(state, pull);
          else pull.state = "closed";
          say(state, `${pull.title}: ${p.adopted ? `merged (+${p.value} value)` : "closed unmerged"}`);
        }
        const issue = p.output === "create-issue" && state.issues.find(o => o.id === p.target && o.state === "open");
        if (issue) {
          issue.state = "closed";
          issue.closeReason = p.adopted ? "completed" : "not planned";
          say(state, `${issue.title}: ${p.adopted ? `completed (+${p.value} value)` : "closed as not planned"}`);
        }
      }
    });
  }

  function startSession(value, at) {
    const prompt = defineSessionPrompt(value), lot = lotAt(host.plan, at?.x, at?.z);
    if (!lot) fail("Choose an empty lot");
    const name = text(prompt.split("\n", 1)[0], "session title");
    let id;
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) fail(`more than ${MAX_ENTITIES} buildings`);
      id = uid(state, "session");
      state.agents.push({ id, name, engine: "copilot", status: "pending", lab: true, sessionPrompt: prompt });
      own(id, "agent", state);
      host.want(id, lot);
      say(state, `Queued a simulated session: ${name}`);
    });
    host.emit("session:requested", { id, by: "You" });
    return id;
  }
  function replySession(id, value) {
    const prompt = defineSessionPrompt(value);
    edit(state => {
      const session = state.agents.find(a => a.id === id);
      if (!session?.sessionPrompt) fail("Unknown simulated session");
      const history = session.sessionHistory ??= [];
      history.push({ prompt: session.sessionPrompt, status: session.status });
      // Retain the turn that created the lab along with the most recent follow-ups.
      if (history.length > MAX_SESSION_HISTORY) history.splice(1, 1);
      session.sessionPrompt = prompt;
      if (session.status !== "running") session.status = "pending";
    });
    const worker = taskAgents.get(id);
    if (worker?.until != null) {
      worker.until = host.time + SESSION_SECONDS;
      worker.agent.phase = agentLoop[0];
    }
    host.emit("session:replied", { id, by: "You" });
  }
  function tickSessions(now) {
    const { sessions } = agents();
    if (!sessions.length && !taskAgents.size) return;
    const changes = new Map();
    for (const [id, worker] of taskAgents) {
      const e = host.model.byId.get(id);
      if (!worker.agent.active || !e?.sessionPrompt || e.state !== (worker.until == null ? "pending" : "running")) {
        worker.agent.release();
        taskAgents.delete(id);
      } else if (worker.until != null && now >= worker.until) {
        changes.set(id, "success");
        worker.agent.release();
        taskAgents.delete(id);
      } else if (worker.until == null && worker.agent.arrived) {
        worker.until = now + SESSION_SECONDS;
        changes.set(id, "running");
      }
    }
    // Resume saved work before dispatching new agents. Travel reserves a slot too.
    const waiting = [];
    for (const e of sessions) {
      if (taskAgents.has(e.id) || changes.has(e.id)) continue;
      if (e.state === "pending" && e.queuePosition <= host.maxTaskAgents) waiting.push(e);
      else if (e.state === "running") {
        if (taskAgents.size >= host.maxTaskAgents) changes.set(e.id, "pending");
        else taskAgents.set(e.id, { agent: host.taskAgent(e.id, true), until: now + SESSION_SECONDS });
      }
    }
    for (const e of waiting.sort((a, b) => a.queuePosition - b.queuePosition)) {
      if (taskAgents.size >= host.maxTaskAgents) break;
      taskAgents.set(e.id, { agent: host.taskAgent(e.id, false), until: null });
    }
    for (const worker of taskAgents.values()) if (worker.until != null) {
      const progress = 1 - (worker.until - now) / SESSION_SECONDS;
      worker.agent.phase = agentLoop[Math.max(0, Math.floor(progress * agentLoop.length))];
    }
    if (changes.size) edit(state => {
      for (const session of state.agents) if (changes.has(session.id)) {
        session.status = changes.get(session.id);
        // Fixed-duration lab jobs use the Copilot median, independently of the factory wallet and RNG.
        if (session.status === "success" && economy.on) session.sessionAic = (session.sessionAic ?? 0) + COST.median.copilot;
        if (session.status !== "pending") {
          delete session.queuePosition;
          say(state, `Copilot ${session.status === "running" ? "started" : "finished"} a simulated session: ${session.name}`);
        }
      }
    });
  }

  function started(s, attempt, now) {
    if (attempt?.startedAt == null || s.run.until != null) return;
    const { agent: a, id, target, source, trait, execution, manual } = s.run;
    s.run.until = now + (attempt.jobs[0].due - actions.runtime.now) / ACTION_SCALE;
    recent.set(id, { agent: a.id, source, trait, episode: recent.get(source)?.episode ?? id });
    dirty = true;
    if (recent.size > EPISODE_RUN_LIMIT) recent.delete(recent.keys().next().value);
    host.emit("workflow:started", { id: a.id, ...execution, target });
    edit(state => {
      const o = state.agents.find(x => x.id === a.id);
      if (!o) return;
      o.status = "running";
      delete o.threat;
      if (["issue", "pull"].includes(host.model.byId.get(target)?.kind)) o.for = target;
      say(state, `${a.label}: started (${manual ? "manual run" : TRIGGERS[a.workflow.on][0].toLowerCase()})`);
    });
  }
  let clockOnly = host.continuation?.clockOnly ? host.model : null;
  function tick(now, model) {
    if (live) return;
    // A merge can install the Pages workflow itself. Read it after merge listeners finish.
    for (const detail of pushes.splice(0)) pushToMain(model, detail);
    for (const event of pendingEvents.splice(0)) actions.publish(event);
    if (mine && now >= nextSample && (dirty || sampled !== model)) sampleEpisodes(now, model);
    // Only a new model can add a factory, session or Actions run. Adoptions can outlive their factory.
    if (clockOnly === model && !economy.pending && actions.checks.nextTime() === Infinity) {
      economy.clock(actionTime());
      return;
    }
    clockOnly = null;
    actions.tick();
    tickSessions(now);
    if (economy.clock(actionTime()) && broken) { broken = false; refill(); }
    if (economy.pending) adopt();
    const { factories, sessions } = agents();
    reviewCves(now, model);
    if (!factories.length && !sessions.length && !taskAgents.size && !broken && model === host.model &&
        !model.entities.some(e => e.kind === "run" || e.requiredChecks || e.cveState === "requested")) clockOnly = model;
    for (const factory of factories) {
      const s = slot(factory.id);
      const { schedule } = factory.workflow;
      if (s.schedule !== schedule) { s.schedule = schedule; s.next = null; }
      if (schedule) {
        const every = SCHEDULES[schedule].seconds;
        if (s.next == null) s.next = actionTime() + every * (0.25 + hash(`${host.seed}:schedule:${factory.id}`) * 0.75);
        if (actionTime() >= s.next) { s.next = actionTime() + every; trigger(factory, factory.for); }
      }
      const attempt = s.run && actions.runtime.get(s.run.executionId);
      started(s, attempt, now);
      if (attempt?.conclusion || attempt?.phase === "result") {
        const run = s.run; s.run = null;
        const { agent: a, execution } = run;
        const charged = attempt.startedAt == null ? { aic: 0, failed: true } : economy.charge(a, run.cost,
          transaction({ id: transactionId("agent", attempt.event.repository, attempt.id), source: "workflow",
            category: "inference", clock: "second", time: now, repository: attempt.event.repository,
            actor: a.id, automation: a.id, attempt: attempt.id, work: run.target, quantities: { credits: run.cost.aic } }));
        const cancelled = attempt.conclusion === "cancelled";
        const { aic } = charged, failed = cancelled || charged.failed || attempt.jobs.some(j => j.conclusion !== "success");
        if (!attempt.conclusion) actions.runtime.resolve(attempt.id, failed ? "agent failure" : null);
        run.until = now - (actions.runtime.now - attempt.endedAt) / ACTION_SCALE;
        run.duration = attempt.jobs[0].usage / ACTION_SCALE;
        let results = [];
        edit(state => {
          const o = state.agents.find(x => x.id === a.id);
          if (o) o.status = cancelled ? "idle" : failed ? "failure" : "success";
          if (cancelled) say(state, `${a.label}: cancelled`);
          else if (failed) say(state, `${a.label}: failed${run.cost.capped ? ` at its max-ai-credits (${aic} AIC)` : economy.on ? ` (${aic} AIC)` : ""}`);
          else results = prepare(state, a, run);
          if (o && !failed && a.workflow.tools.some(t => MEMORY_TOOLS.includes(t))) o.memory = Math.min(MAX_MEMORY, (o.memory || 0) + 1);
        });
        results.forEach((r, i) => host.ship(a, { ...r, execution }, i,
          { id: run.id, depth: run.depth, software: run.software }));
        if (!failed && a.workflow.tools.some(t => t === "repo-memory" || t === "comment-memory")) shipMemory(a, run.target, results, execution);
        const outputs = results.map(({ output, target }) => ({ output, target }));
        host.recordWorkflowRun?.({
          workflow: a.id, runId: run.id, kind: "agent", conclusion: attempt.conclusion,
          successRate: failed ? 0 : 100, minutes: run.duration / 60, aic: economy.on ? aic : null,
          runnerCost: attempt.jobs[0].cost, queueSeconds: (attempt.startedAt ?? attempt.endedAt) - attempt.createdAt,
          execution: Object.freeze({ key: `agent:${run.id}`, trigger: execution.trigger, queued: run.queued,
            event: attempt.event.id, sha: attempt.event.sha, revision: attempt.revision, attempt: attempt.attempt,
            runtime: attempt.id, runner: attempt.jobs[0].runner, pool: attempt.jobs[0].pool,
            started: run.until - run.duration, ended: run.until, pull: run.pull,
            upstream: run.source ? `agent:${run.source}` : run.upstream, engine: a.engine, model: a.workflow.model,
            ...(failed && { errorType: cancelled ? "cancelled" : run.cost.capped ? "max_ai_credits" : "agent_failure" }),
            outputs: Object.freeze(outputs.map(o => o.output)) }),
        });
        if (cancelled) host.emit("workflow:cancelled", { agent: a.id, target: run.target, ...execution });
        else host.emit("workflow:completed", { id: a.id, ...execution, target: run.target, outputs, aic, failed });
        if (economy.broken && !broken) { broken = true; breakAll(); }
      } else if (!s.run && s.queue.length) {
        const gate = economy.check(s.queue[0].agent, s.queue[0].manual);
        let next = 0;
        if (gate === "broken") { s.queue.splice(0).forEach(drop); continue; }
        // A stalled factory still takes manual runs: they skip the event runs waiting for tomorrow.
        if (gate === "stalled") { next = s.queue.findIndex(j => j.manual); if (next < 0) continue; }
        const job = s.queue.splice(next, 1)[0], target = host.model.byId.get(job.target);
        const { agent: a } = job;
        const { debt } = host.model, source = target ?? host.model.byId.get(a.for) ?? a;
        const createsPull = a.workflow.outputs.includes("create-pull-request");
        const regions = debt && createsPull ? regionsOf(debt.seed, source, model.name) : undefined;
        const software = createsPull && source.kind === "issue" ? host.factoryQuote?.(source.id, a.id, regions) : null;
        const debtPlan = regions ? quoteDebt(debt, source, regions, 60, { implementation: software?.plan.cost.implementation }) : null;
        const factor = (software?.minutes ?? 60) / 60 + (debtPlan?.extra ?? 0) / 60;
        const duration = (2 + 1.2 * a.workflow.tools.length) * factor;
        const cost = economy.quote(a, job.execution.trigger, factor);
        const profile = host.simulation?.actions;
        const runner = actions.runtime.submit({ type: job.execution.trigger, actor: a.id, repository: host.model.name,
          enterprise: profile?.enterprise,
          organization: host.model.name.split("/")[0], target: job.target, defaultBranch: host.model.branch.label,
          parent: job.source ? `agent:${job.source}` : job.upstream, sha: source.work?.head ?? host.model.branch.sourceRevision ?? source.id },
        a.id, { jobs: [{ id: "agent", steps: ["inference"], timeoutMinutes: a.workflow.timeoutMinutes ?? (profile ? 360 : 7200) }] },
        { owner: "agent", ...(!profile?.service && { durations: { agent: duration * ACTION_SCALE } }),
          inference: cost.aic, deferResult: true });
        s.run = { ...job, debtPlan, software, duration, executionId: runner.id, pull: source.kind === "pull" ? source.id : null, cost };
        actions.runtime.advance(actions.runtime.now);
        started(s, runner, now);
      }
    }
  }

  // Specs set from the editor survive later data updates for the same agent or run id.
  function withOverrides(model) {
    model = actions.withOverrides(model);
    if (!overrides.size) return model;
    let touched = false;
    const entities = model.entities.map(e => {
      if (e.kind !== "agent" || !overrides.has(e.id)) return e;
      touched = true;
      const workflow = overrides.get(e.id);
      return { ...e, workflow, engine: workflow.engine ?? e.engine, farm: isFarm(workflow, e.lab) };
    });
    if (!touched) return model;
    return { ...model, entities, byId: new Map([...model.byId].map(([id, e]) => [id, entities.find(x => x.id === id) || e])) };
  }
  function factory(id, action) {
    const agent = host.model.byId.get(String(id));
    if (agent?.kind !== "agent" || agent.lab) fail(`${action}: unknown agent ${id}`);
    return agent;
  }
  function set(id, spec) {
    const agent = factory(id, "setWorkflow");
    const workflow = defineWorkflow(spec, `agent ${agent.id} workflow`);
    overrides.set(agent.id, workflow);
    edit(() => {});
    host.emit("workflow:changed", { id: agent.id, by: "You", on: workflow.on, outputs: workflow.outputs });
    return workflow;
  }
  function add(spec, options = {}) {
    if (!isObject(options)) fail("addWorkflow: options must be an object");
    const engine = options.engine ?? "copilot";
    if (!ENGINES.includes(engine)) fail(`addWorkflow: engine is ${JSON.stringify(engine)}; expected one of ${ENGINES.join(", ")}`);
    const workflow = defineWorkflow(spec);
    let id = "";
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) fail(`more than ${MAX_ENTITIES} buildings`);
      id = uid(state, "workflow");
      economy.pay(id, economy.settings?.build, "addWorkflow: building an agent factory");
      state.agents.push({ id, name: String(options.name ?? "").trim().slice(0, 160) || `New workflow ${serial}`, engine, status: "idle", workflow });
      overrides.set(id, workflow);
      own(id, "agent", state);
      host.want?.(id, options.lot);
    });
    if (economy.broken && !broken) { broken = true; breakAll(); }
    host.emit("workflow:changed", { id, by: options.by ?? "You", on: workflow.on, outputs: workflow.outputs });
    return id;
  }
  /** Commits a new GitHub Actions workflow file to the default branch; like any push, it starts its push workflows. */
  function addActions(spec, options = {}) {
    if (!isObject(options)) fail("addActions: options must be an object");
    if (!enabled("runs")) fail("addActions: Actions are disabled");
    const workflow = defineActions(spec ?? DEFAULT_ACTIONS, "addActions workflow");
    let id = "";
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) fail(`more than ${MAX_ENTITIES} buildings`);
      id = uid(state, "actions");
      const name = String(options.name ?? "").trim().slice(0, 160) || "CI";
      // No run yet: the push below queues the first one when the workflow listens for push.
      state.runs.push({ id, name, status: "cancelled", workflow });
      own(id, "run", state);
      say(state, `${options.by || "Someone"} added the ${name} workflow`);
      host.want?.(id, options.lot);
    });
    host.emit("workflow:changed", { id, by: options.by ?? "You" });
    pushToMain();
    return id;
  }
  // Like GitHub, each account stars a repository at most once.
  const stargazers = new Set();
  function star(id, by = "") {
    if (stargazers.has(id)) return false;
    stargazers.add(id);
    edit(state => { state.stars = (state.stars ?? 0) + 1; });
    host.emit("repo:starred", { id, by, stars: host.model.stars });
    return true;
  }
  /** Publishes a release of the default branch: a Shipyard dock, then every workflow listening for release: published. */
  function release(input, by = "") {
    if (!isObject(input)) fail("release: expects { tag, name?, notes? }");
    if (!enabled("releases")) fail("release: Releases are disabled");
    const tag = typeof input.tag === "string" ? input.tag.trim() : input.tag;
    if (!validReleaseTag(tag)) fail("release: tag must be a non-empty name without spaces");
    if (!host.model.branch.files?.length && !host.model.branch.sourceRevision) fail("release: the default branch has no commits to tag");
    if (host.model.entities.some(e => e.kind === "release" && e.tag === tag)) fail(`release: tag ${tag} already exists`);
    let id = "";
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) fail(`more than ${MAX_ENTITIES} buildings`);
      id = uid(state, "release");
      state.releases.push({ id, tag, name: String(input.name ?? "").trim().slice(0, 160) || tag, state: "published",
        publishedAt: `Day ${Math.floor(host.time / DAY) + 1}`, notes: String(input.notes ?? "").slice(0, 2000) });
      own(id, "release", state);
      say(state, `${by || "Someone"} published release ${tag}`);
    });
    host.shipRelease?.(tag, by);
    actions.publish({ type: "release", activity: "published", ref: `refs/tags/${tag}`, actor: by });
    host.emit("release:published", { id, tag, by });
    return id;
  }
  function enqueueDispatch(id, target, source = null) {
    const agent = factory(id, "dispatch");
    const t = target == null ? agent.for : host.model.byId.get(String(target))?.id ?? "";
    return trigger(agent, t, 0, true, source);
  }
  function takeWork(id, itemId, agentId, cancel) {
    const pool = host.model.byId.get(String(id));
    if (pool?.kind !== "queue") fail(`unknown work queue ${id}`);
    const index = pool.items.findIndex(item => item.id === String(itemId));
    if (index < 0) return false;
    const item = pool.items[index], agent = cancel ? "" : String(agentId ?? pool.agent);
    const origin = [...recent].find(([, run]) => run.work?.queue === pool.id && run.work.item.id === item.id);
    const execution = !cancel && enqueueDispatch(agent, item.target || null, origin?.[0]);
    if (!cancel && !execution) return false;
    if (origin) delete origin[1].work;
    edit(state => { state.queues.find(q => q.id === pool.id).items.splice(index, 1); });
    host.emit(cancel ? "queue:cancelled" : "queue:dispatched", { id: pool.id, item: item.id, agent, target: item.target,
      ...(execution || { by: "You" }) });
    return true;
  }
  const status = id => {
    const s = runs.get(String(id));
    const e = host.model.byId.get(String(id));
    const f = !live && e?.kind === "agent" && !e.lab ? economy.factoryStatus(e) : null;
    const attempt = s?.run && actions.runtime.get(s.run.executionId);
    return { running: attempt?.startedAt != null, queued: (s?.queue.length ?? 0) + Number(!!attempt && attempt.startedAt == null),
      ...!live && e?.kind === "agent" && !e.lab && { lifecycle: automationAsset({
        id: e.id, repo: host.model.name, kind: "agentic", installed: true, disabled: economy.broken,
        stage: f?.stalled || e.state === "failure" ? "degraded" : "active", runs: f?.runs,
      }) },
      until: s?.run?.until ?? null, target: s?.run?.target ?? "",
      stalled: !!f?.stalled, broken: economy.broken, today: f?.today ?? 0, lastAic: f?.lastAic ?? null, maxDailyAic: f?.maxDailyAic ?? null, maxAic: f?.maxAic ?? null };
  };
  const snapshot = () => economy.snapshot(agents().factories);

  // ----- developers -----
  const pullOf = (id, where) => { const e = host.model.byId.get(String(id)); if (e?.kind !== "pull") fail(`${where}: unknown pull request ${id}`); return e; };
  function proposeTownByte(original, source) {
    if (host.replicated || !enabled("pulls")) fail("Pull requests are unavailable in this town.");
    if (source === original) fail("Change main.tb before opening a pull request.");
    parseTownByte(source);
    const branch = host.model.branch;
    if (gameSource(branch) !== original) fail("main.tb on main changed. Reopen PromptByte to start from the latest version.");
    const files = (branch.files ?? []).filter(file => file.path !== "main.tb");
    if (files.length >= MAX_MEMORY_FILES) fail("No room for main.tb on this branch.");
    files.push({ path: "main.tb", content: source });
    let id;
    edit(state => {
      if (buildingCount(state) + host.reserved.size >= MAX_ENTITIES) fail("Town capacity reached.");
      id = uid(state, "townbyte-pr");
      const title = original == null ? "Add TownByte game" : "Update TownByte game";
      const row = { id, title, branch: `work/${safeSlug(state.name, serial)}`, state: "open", author: "You", work: { authorId: "You" }, files };
      recordActivity(row, "You opened this pull request");
      state.pulls.push(row);
      say(state, `You opened a pull request: ${title}`);
    });
    host.emit("pull:built", { id, feature: "", issue: "", by: "You" });
    return id;
  }
  // Abstract branches track changed lines; source-backed branches measure their actual diff.
  function editPull(id, files, by = "") {
    const pull = pullOf(id, "editPull");
    if (pull.state !== "draft" || files == null && pull.files) return false;
    edit(state => {
      const row = state.pulls.find(p => p.id === pull.id);
      if (files != null) row.files = files;
      else row.size += pull.work?.regions ? linesForRegions(pull.work.regions.length) : 20 + Math.floor(rng() * 180);
    });
    host.emit("pull:edited", { id: pull.id, by, size: host.model.byId.get(pull.id).size });
    return true;
  }
  function revisionPin(pull) {
    const pin = host.pin?.(pull.id);
    if (pin) return pin;
    // Standalone towns have no board opening key. Pin only an explicit
    // revision, never the branch name or a display-only PR placeholder.
    const head = pull.work?.head || pull.sourceMerge?.head;
    return head && !pull.mergePlaceholder ? { H: [JSON.stringify([pull.repo || host.model.name, pull.id]), head] } : null;
  }
  /** A developer reviews an open pull request: "approved" unblocks its floor, "changes" asks for rework. */
  function review(id, verdict = "approved", by = "", body = "") {
    const pull = pullOf(id, "review");
    if (pull.state !== "open" || pull.author === "You" && by === "You" ||
        !["approved", "changes"].includes(verdict) || host.permits?.(pull.id, "review") === false) return false;
    const message = issueBody(body, "review");
    const pin = revisionPin(pull);
    edit(state => {
      const o = state.pulls.find(x => x.id === pull.id);
      o.review = verdict;
      recordActivity(o, `${by || "Someone"} ${verdict === "approved" ? "approved" : "requested changes"}`, message);
      say(state, `${by ? `${by} ` : ""}${verdict === "approved" ? "approved" : "requested changes on"} ${pull.label}`);
    });
    host.emit("pull:reviewed", { id: pull.id, verdict, by, text: message, ...pin });
    return true;
  }
  /** A developer reworks a shoddy floor: its health becomes the better of its own and a fresh draw from producer. */
  function repair(id, producer, by = "") {
    const pull = pullOf(id, "repair");
    if ((pull.state !== "open" && pull.state !== "draft") || host.permits?.(pull.id, "repair") === false) return false;
    const health = Math.max(pull.health ?? 0, sampleHealth(quality, producer, rng));
    edit(state => {
      const o = state.pulls.find(x => x.id === pull.id);
      o.health = health;
      if (o.review === "changes") delete o.review;
      say(state, `${by ? `${by} ` : ""}reworked ${pull.label} (health ${health})`);
    });
    host.emit("pull:repaired", { id: pull.id, health, by });
    return true;
  }
  const managedDocks = new Set();
  function dependencyDocks(rows) {
    if (!rows.length && !managedDocks.size) return;
    edit(state => {
      const names = new Set(rows.map(row => row.name));
      state.dependencies = state.dependencies.filter(d => !managedDocks.has(d.id) || names.has(d.name));
      managedDocks.clear();
      for (const { name, version, latest, upstream, alert } of rows) {
        let row = state.dependencies.find(d => d.name === name);
        if (!row) {
          if (buildingCount(state) >= MAX_ENTITIES) fail("No room for dependency dock");
          row = { id: uid(state, "dependency"), name, ecosystem: "npm" };
          state.dependencies.push(row);
        }
        managedDocks.add(row.id);
        Object.assign(row, { version, latest, upstream, state: alert ? "alert" : latest && latest !== version ? "outdated" : "healthy" });
        if (alert) row.severity = "high";
        else { delete row.severity; delete row.number; }
      }
    });
  }
  function dependencyPull(pr, boardCI, operations = undefined) {
    if (!enabled("pulls") || full() || host.model.entities.length >= MAX_ENTITIES) return "";
    let id;
    const title = `Bump ${pr.changes.map(e => `${e.name} to ${e.version}`).join(", ")}`.slice(0, 160);
    edit(state => {
      id = uid(state, "dependencies");
      const files = [{ path: "release:lockfile", build: !pr.failures.some(f => f.build),
        test: !pr.failures.some(f => f.detected), use: true }];
      state.pulls.push({ id, title, branch: `dependencies/${id}`, state: "open", size: 2 * pr.changes.length,
        body: `${pr.actor} proposed a ${pr.security ? "security" : "version"} update. Review the lockfile and downstream compatibility. Estimated migration: ${pr.effort} minutes.`,
        checks: pr.state === "review" ? "success" : pr.state === "failed" ? "failure" : "pending",
        ...(pr.review && { review: pr.review }),
        work: { domain: "release", regions: ["lockfile"], authorId: pr.actor, requireCI: true,
          priority: pr.security ? "security" : "maintenance", ...(boardCI && { files }), ...(operations && { operations }) } });
      track(id);
      own(id, "pull", state);
      say(state, `${pr.actor} opened ${title}`);
    });
    host.emit("pull:built", { id, feature: "", issue: "", by: pr.actor });
    return id;
  }
  /** A developer updates an outdated or alerting dependency to its latest release. */
  function upgrade(id, by = "") {
    const dep = host.model.byId.get(String(id));
    if (dep?.kind !== "dependency") fail(`upgrade: unknown dependency ${id}`);
    if (dep.state === "healthy") return false;
    edit(state => {
      const o = state.dependencies.find(x => x.id === dep.id);
      if (o.latest) o.version = o.latest;
      o.state = "healthy";
      delete o.severity; delete o.number;
      say(state, `${by ? `${by} ` : ""}updated ${dep.label}${o.version ? ` to ${o.version}` : ""}`);
    });
    host.emit("dependency:upgraded", { id: dep.id, by });
    return true;
  }
  // GitHub is the CVE Numbering Authority for repository advisories. It reviews a request within about 72 hours and
  // reserves an id; the CVE is published to the CVE List when (or as soon as) the advisory is published. A withdrawn
  // advisory was published first, so its CVE is published too.
  function reviewCves(now, model) {
    const due = model.entities.filter(e => e.cveState === "requested" && now >= e.cveRequestedAt + reviewDelay);
    if (!due.length) return;
    edit(state => {
      for (const e of due) {
        const o = state.advisories.find(x => x.id === e.id);
        if (!o || o.cveState !== "requested") continue;
        assignCve(o, host.model.repo);
        say(state, `GitHub ${o.cveState} ${o.cve} for ${o.ghsa || o.title}`);
      }
    });
    for (const e of due) host.emit("advisory:changed", { id: e.id, action: "assignCve", by: "GitHub" });
  }
  /** A maintainer moves a repository security advisory: accept, close, reopen, publish or request a CVE. */
  function advisory(id, action, by = "") {
    if (host.replicated) fail("advisory: security advisories are private and unavailable in multiplayer");
    const item = host.model.byId.get(String(id));
    if (item?.kind !== "advisory") fail(`advisory: unknown security advisory ${id}`);
    const step = advisoryStep(item, action);
    if (!step) return false;
    edit(state => {
      const o = state.advisories.find(x => x.id === item.id);
      step.apply(o, host.time);
      say(state, `${by ? `${by} ` : ""}${step.verb} ${o.ghsa || o.title}`);
    });
    host.emit("advisory:changed", { id: item.id, action, by });
    return true;
  }
  function mergePull(state, pull, validated = false) {
    if (!validated && host.protected?.(host.model.byId.get(pull.id))) fail("Merge queue required");
    const review = host.model.byId.get(pull.id).sourceMerge;
    if (review) publishSource(state, pull.id, review);
    pull.state = "merged";
    state.branch.status = host.pushStatus(pull.id) ?? state.branch.status;
    const links = host.model.byId.get(pull.id).related;
    const closes = new Set(links.filter(link => link.relation === "closes" && link.id).map(link => link.id));
    for (const issue of state.issues) {
      if (issue.state !== "open" || !closes.has(issue.id)) continue;
      issue.state = "closed";
      issue.closeReason = "completed";
      recordActivity(issue, `Closed as completed by merging ${pull.number ? `#${pull.number}` : pull.id}`);
    }
  }
  function mergeGate(pull, group = null) {
    actions.checks.promotion(pull, group);
    return mergeFacts(host.model, pull, actions.jobChecks(pull));
  }
  function land(batch, groups) {
    const events = batch.map((pin, i) => ({ ...pin, by: "Merge queue", gate: mergeGate(pullOf(pin.id, "land"), groups[i]) }));
    edit(state => {
      for (const { id } of batch) {
        const row = state.pulls.find(x => x.id === id);
        mergePull(state, row, true);
        recordActivity(row, "Merged by merge queue");
        say(state, `Merge queue merged ${row.title}`);
      }
    }, batch.map(p => p.id));
    for (const event of events) host.emit("pull:merged", event);
  }
  /** Merges an approved pull with all required checks passing and every floor below it merged. */
  function merge(id, by = "", expected = null) {
    actions.checks.flush();
    const pull = pullOf(id, "merge");
    if (expected && !sameRefs(pull.sourceMerge, expected)) return false;
    if (host.protected?.(pull) || !pull.stack?.ready || host.permits?.(pull.id, "merge") === false ||
        host.manages?.(pull.id) && economy.awaitsAdoption(pull.id)) return false;
    const pin = revisionPin(pull), gate = mergeGate(pull);
    edit(state => {
      const row = state.pulls.find(x => x.id === pull.id);
      mergePull(state, row);
      recordActivity(row, `${by || "Someone"} merged this pull request`);
      say(state, `${by ? `${by} ` : ""}merged ${pull.label}`);
    });
    host.emit("pull:merged", { id: pull.id, by, ...pin, gate });
    return true;
  }
  function resolveTownByte(id, expected, choices) {
    const review = pullOf(id, "resolveTownByte").sourceMerge;
    if (!sameRefs(review, expected) || !review.conflicts.length) return false;
    if (!Array.isArray(choices) || choices.length !== review.conflicts.length ||
        !Array.from(choices).every(side => side === "main" || side === "head")) fail("Choose main or head for every conflict");
    edit(state => publishSource(state, id, review, choices));
    host.emit("pull:revised", { id, by: "You" });
    return true;
  }
  // The playbook board validates claims before publishing their aggregate changes.
  function publish(changes, event) {
    edit(state => {
      if (changes.has("branch")) state.branch.status = changes.get("branch").status;
      for (const row of [...state.pulls, ...state.issues]) if (changes.has(row.id)) {
        const change = changes.get(row.id);
        if (state.issues.includes(row) && Object.hasOwn(change, "assignee") && row.assignee !== change.assignee)
          recordAssignment(row, row.assignee, change.assignee, event?.by);
        Object.assign(row, change);
      }
    });
    if (event) host.emit(event.type, event);
  }
  /** Marks a draft ready for review: the wireframe floor gets walls and waits for approval. A body replaces the description. */
  function markReady(id, by = "", body = "") {
    const pull = pullOf(id, "markReady");
    if (pull.state !== "draft") return false;
    body = issueBody(body, "markReady: body");
    edit(state => {
      const row = state.pulls.find(x => x.id === pull.id);
      row.state = "open";
      if (body) row.body = body;
      say(state, `${by ? `${by} ` : ""}marked ${pull.label} ready for review`);
    });
    host.emit("pull:ready", { id: pull.id, by });
    return true;
  }
  /** Closes an open or draft pull request without merging it. */
  function closePull(id, by = "", superseded = false) {
    const pull = pullOf(id, "closePull");
    if (pull.state !== "open" && pull.state !== "draft" || !superseded && host.permits?.(pull.id, "close") === false) return false;
    edit(state => {
      const row = state.pulls.find(x => x.id === pull.id);
      row.state = "closed";
      recordActivity(row, `${by || "Someone"} closed this pull request`);
      say(state, `${by ? `${by} ` : ""}closed ${pull.label}`);
    });
    host.emit("pull:closed", { id: pull.id, by });
    return true;
  }
  function comment(id, body, by = "", bot = false) {
    const target = host.model.byId.get(id), issue = target?.kind === "issue";
    if (!issue && (target?.kind !== "pull" || !["open", "draft"].includes(target.state))) return false;
    const message = issueBody(body, "comment");
    if (!message.trim()) return false;
    edit(state => {
      recordActivity((issue ? state.issues : state.pulls).find(x => x.id === id), `${by || "Someone"} commented`, message);
      say(state, `${by} on ${id}: ${text(message, "comment", 80)}`);
    });
    host.emit("comment:added", { target: id, by, text: message, depth: 0, ...(bot && { agent: "review-bot", delivered: true }) });
    return true;
  }
  function steer(id, body, by = "") {
    const task = host.model.byId.get(id), line = text(body, "guidance", 80);
    if (!line) return false;
    if (task?.kind === "agent" && !task.lab && task.engine === "copilot" && task.state === "running") {
      const run = runs.get(id)?.run;
      if (run) run.guidance = line;
    } else {
      const npc = host.npc(id);
      if (!copilotTask(npc)) return false;
      npc.memory.guidance = line;
    }
    edit(state => say(state, `${by} to ${id}: ${line}`));
    const run = runs.get(id)?.run;
    host.emit("agent:steered", { id, by, text: line, ...(run && { target: run.target, runId: run.id }) });
    return true;
  }
  /** A developer (producer: mona or ducky) starts a new draft floor on a feature. Returns its id, or "". */
  function build(featureId, producer, by = "") {
    const feature = host.model.byId.get(String(featureId));
    if (feature?.kind !== "feature") fail(`build: unknown feature ${featureId}`);
    if (full() || (feature.stack?.floors.length ?? 0) >= MAX_FLOORS) return "";
    let id = "";
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) return;
      id = uid(state, `${feature.id}-floor`);
      state.pulls.push({ id, branch: `work/${safeSlug(state.name, serial)}`, title: `${feature.label}: part ${serial}`, state: "draft", size: 0, author: producer,
        health: sampleHealth(quality, producer, rng), feature: feature.id });
      track(id); own(id, "pull", state);
      say(state, `${by ? `${by} ` : ""}started a floor on ${feature.label}`);
    });
    if (id) host.emit("pull:built", { id, feature: feature.id, producer, by });
    return id;
  }
  // ----- coding agents -----
  // An issue assigned to an engine (copilot, claude, ...) summons that engine's coding agent: a simulation-owned
  // person running the coder script, who walks to the issue's plot, opens a draft pull request that closes it
  // (code), builds it and leaves. One agent per open issue; issues assigned in the initial data summon none.
  const agentOf = issueId => host.model.people.find(p => p.script === CODER && p.visits[0] === issueId);
  function summon(issueId) {
    if (live) return "";
    const issue = host.model.byId.get(issueId);
    if (!enabled("people") || !enabled("pulls") || issue?.kind !== "issue" || issue.state !== "open" ||
        issue.work?.unplaced || !ENGINES.includes(issue.assignee) || agentOf(issue.id)) return "";
    if (host.model.people.length >= MAX_PEOPLE) return "";
    let id = "";
    edit(state => {
      id = uid(state, `${issue.assignee}-agent`);
      state.people.push({ id, avatar: issue.assignee, label: `${ENGINE_NAMES[issue.assignee]} coding agent`, visits: [issue.id], script: CODER });
      own(id, "person", state);
      say(state, `${ENGINE_NAMES[issue.assignee]} coding agent picked up ${issue.label}`);
    });
    host.emit("agent:assigned", { id, issue: issue.id, engine: issue.assignee });
    return id;
  }
  const mentions = (text, engine) => new RegExp(`(^|[^\\w-])@${engine}\\b`, "i").test(text || "");
  function summonRevision(pullId, text, by) {
    const pull = host.model.byId.get(pullId);
    if (live || pull?.kind !== "pull" || !["open", "draft"].includes(pull.state) || !ENGINES.includes(pull.author) ||
        by === `${ENGINE_NAMES[pull.author]} coding agent` || !mentions(text, pull.author) || !enabled("people") ||
        host.model.people.some(p => p.script === CODER && p.visits.includes(pull.id) || p.script === CODER && pull.closes && p.visits[0] === pull.closes) ||
        host.model.people.length >= MAX_PEOPLE) return "";
    let id = "";
    edit(state => {
      id = uid(state, `${pull.author}-agent`);
      state.people.push({ id, avatar: pull.author, label: `${ENGINE_NAMES[pull.author]} coding agent`, visits: [pull.id], script: CODER });
      own(id, "person", state);
      say(state, `${ENGINE_NAMES[pull.author]} coding agent is addressing feedback on ${pull.label}`);
    });
    host.emit("agent:revising", { id, pull: pull.id, engine: pull.author });
    return id;
  }
  /** A coding agent pushes commits that address feedback: a fresh quality draw, more lines and a new review round. */
  function revise(id, producer, by = "") {
    const pull = pullOf(id, "revise");
    if (pull.state !== "open" && pull.state !== "draft") return false;
    const health = Math.max(pull.health ?? 0, sampleHealth(quality, producer, rng));
    edit(state => {
      const o = state.pulls.find(x => x.id === pull.id);
      o.health = health;
      o.size = (o.size ?? 0) + 10 + Math.floor(rng() * 60);
      delete o.review;
      recordActivity(o, `${ENGINE_NAMES[producer] || by || "Someone"} pushed changes to address review feedback`);
      say(state, `${by ? `${by} ` : ""}pushed changes to ${pull.label}`);
    });
    host.emit("pull:revised", { id: pull.id, health, by });
    return true;
  }
  /**
   * A coding agent (producer: its engine) opens a draft pull request that closes an open issue. It is a floor of the
   * feature the issue is about (an "about" flow to a feature, or to one of its floors); otherwise it stands on the
   * free lot nearest the issue's plot. Returns its id, or "".
   */
  function code(issueId, producer, by = "", submission = null, body = "", baseFiles = null) {
    const issue = host.model.byId.get(String(issueId));
    if (issue?.kind !== "issue") fail(`code: unknown issue ${issueId}`);
    if (![...ENGINES, ...AVATARS].includes(producer)) fail(`code: producer is ${JSON.stringify(producer)}; expected one of ${[...ENGINES, ...AVATARS].join(", ")}`);
    body = issueBody(body, "code: body");
    if (issue.state !== "open" || issue.work?.unplaced || full()) return "";
    const about = host.model.flows.filter(f => f.from === issue.id).map(f => host.model.byId.get(f.to));
    const feature = about.map(e => e?.kind === "feature" ? e : e?.kind === "pull" && e.feature ? host.model.byId.get(e.feature) : null)
      .find(f => f && (f.stack?.floors.length ?? 0) < MAX_FLOORS);
    let id = "";
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) return;
      id = host.replay ? submission.id : uid(state, `${issue.id}-pr`);
      const branch = `work/${safeSlug(state.name, host.replay ? submission.number : serial)}`;
      state.pulls.push({ id, branch, title: issue.label, author: producer, closes: issue.id, ...(body ? { body } : {}), ...(feature ? { feature: feature.id } : {}),
        ...(submission ? { state: "open", ...submission } :
          { state: "draft", size: 0, ...(baseFiles && { files: baseFiles }), health: sampleHealth(quality, producer, rng), ...issueScope(issue) }) });
      if (!host.replay) track(id);
      own(id, "pull", state);
      const row = state.issues.find(x => x.id === issue.id);
      // Coding agents (see summon) announce their pull request on the issue, as Copilot does on GitHub.
      if (row && by === `${ENGINE_NAMES[producer]} coding agent`) recordActivity(row, `${ENGINE_NAMES[producer]} linked a pull request that will close this issue`);
      if (!feature) host.want?.(id, freeLot(issue.id));
      say(state, `${by ? `${by} ` : ""}opened a ${!submission || submission.state === "draft" ? "draft " : ""}pull request for ${issue.label}`);
    });
    if (id) host.emit("pull:built", { id, feature: feature?.id ?? "", issue: issue.id, producer, by });
    return id;
  }
  // The free lot nearest a building (in its own block first), for the pull request a coding agent builds by its plot.
  function freeLot(id) {
    const plan = host.plan, lot = plan?.lots.get(id);
    if (!lot) return null;
    for (let r = 0; r <= NEAR; r++) {
      const ring = [];
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) ring.push([lot.bx + dx, lot.bz + dz]);
      ring.sort((a, b) => Math.hypot(a[0] - lot.bx, a[1] - lot.bz) - Math.hypot(b[0] - lot.bx, b[1] - lot.bz));
      for (const [bx, bz] of ring) {
        const key = `${bx},${bz}`, block = plan.blocks.get(key);
        if ((bx === 0 && bz === 0) || plan.terrain?.has(key) || plan.map?.pinned?.has(key) || block?.pinned) continue;
        const slot = block ? block.slots.indexOf(null) : 0;
        if (slot >= 0) return { bx, bz, slot };
      }
    }
    return null;
  }
  /** A simulation-owned person (a coding agent) leaves the city: it is removed and its NPC despawns. */
  function leave(personId) {
    const o = owned.get(String(personId));
    if (o?.kind !== "person") return false;
    owned.delete(String(personId));
    edit(state => { state.people = state.people.filter(p => p.id !== String(personId)); });
    host.emit("agent:left", { id: String(personId) });
    return true;
  }
  function recordActivity(row, summary, body = "") {
    const seconds = Math.floor((timelineOffset + host.frame) * host.step);
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    row.timeline = [...(row.timeline || []), { time, text: summary, ...(body ? { body } : {}) }].slice(-MAX_TIMELINE);
  }
  function recordAssignment(row, previous, next, by) {
    const actor = by || "Someone", name = id => ENGINE_NAMES[id] || AVATAR_NAMES[id] || id;
    if (previous) recordActivity(row, `${actor} unassigned ${name(previous)}`);
    if (next) recordActivity(row, `${actor} assigned ${name(next)}`);
  }
  /**
   * Files a new open issue (see issues.js): a zoned plot is staked out in the issues district, linked to the building it is about
   * by a flow, and every agent factory on: issues fires. options.lot ({ bx, bz, slot }, see lotAt) stakes it on that
   * free lot instead. Returns its id; throws on invalid input or a full city.
   */
  function file(input, by = "", options = {}) {
    const issue = defineIssue(input, host.model);
    let id = "";
    edit(state => {
      if (buildingCount(state) >= MAX_ENTITIES) fail(`fileIssue: more than ${MAX_ENTITIES} buildings`);
      id = host.replay ? options.id : uid(state, "issue");
      const row = { id, ...(host.replay && { number: options.number }), title: issue.title, body: issue.body, state: "open", labels: issue.labels, ...(issue.assignee ? { assignee: issue.assignee } : {}),
        ...((options.work || issue.strategy) && { work: { ...options.work, ...(issue.strategy && { strategy: issue.strategy }) } }) };
      recordActivity(row, by ? `${by} opened this issue` : "Issue opened");
      if (issue.assignee) recordAssignment(row, "", issue.assignee, by);
      state.issues.push(row);
      if (issue.about && state.flows.length < MAX_FLOWS) state.flows.push({ from: id, to: issue.about, label: "about", active: true });
      own(id, "issue", state);
      host.want?.(id, options?.lot);
      say(state, `${by ? `${by} filed` : "New issue"}: ${issue.title}`);
    });
    host.emit("issue:filed", { id, about: issue.about, assignee: issue.assignee, labels: issue.labels, by });
    return id;
  }
  function canPlan(count) {
    return enabled("issues") && host.model.entities.length + host.reserved.size + count <= MAX_ENTITIES;
  }
  // Publish an epic and its children together so observers never see an implementable, childless parent.
  function createPlan({ domain, epic }, by) {
    const count = epic ? 3 : 1, ids = [];
    if (!canPlan(count)) fail("Town capacity reached");
    edit(state => {
      for (let i = 0; i < count; i++) {
        const id = uid(state, "issue");
        const title = `${planName(domain, epic, i)} (${id})`;
        const row = { id, title, state: "open", labels: epic && i === 0 ? ["epic"] : [],
          body: epic && i === 0 ? "Coordinate implementation and testing through the child issues." :
            `Deliver and verify a focused ${domain} improvement.`,
          work: { domain, priority: "maintenance", unplaced: true },
          ...(i > 0 && { related: [{ relation: "parent", ref: ids[0] }] }) };
        recordActivity(row, `${by} opened this issue`);
        state.issues.push(row);
        ids.push(id);
      }
      for (const id of ids) own(id, "issue", state);
      say(state, `${by} planned ${epic ? "an epic with two child issues" : "an issue"}`);
    });
    for (const id of ids) host.emit("issue:filed", { id, by, labels: epic && id === ids[0] ? ["epic"] : [] });
    return ids;
  }
  /**
   * Edits an issue: patch { title, body, labels, assignee, about, strategy, state, closeReason } (see issues.js; state is open or closed, and keys
   * left out keep their value). A new about replaces the issue's about flow. Returns the changed keys ([] when nothing
   * changed); throws on an unknown issue or invalid input.
   */
  function editIssue(ref, patch, by = "") {
    const issue = host.model.byId.get(String(ref));
    if (issue?.kind !== "issue") fail(`editIssue: unknown issue ${ref}`);
    if (!isObject(patch)) fail("editIssue: the patch must be an object");
    if (patch.closeReason != null && (patch.state !== "closed" || !CLOSE_REASONS.includes(patch.closeReason)))
      fail("editIssue: closeReason must be completed or not planned when closing an issue");
    const was = { title: issue.label, body: issue.body, labels: issue.labels, assignee: issue.assignee || "", about: aboutOf(host.model, issue.id),
      strategy: issue.work?.strategy ?? "", state: issue.state };
    const next = { ...defineIssue({ ...was, ...patch }, host.model, "editIssue"), state: patch.state == null ? was.state : oneOf(patch.state, STATES.issue, "editIssue: state") };
    if (next.about === issue.id) fail("editIssue: an issue cannot be about itself");
    const changed = Object.keys(next).filter(k => JSON.stringify(next[k]) !== JSON.stringify(was[k]));
    if (!changed.length) return [];
    edit(state => {
      const o = state.issues.find(x => x.id === issue.id);
      Object.assign(o, { title: next.title, body: next.body, state: next.state, labels: next.labels });
      if (changed.includes("state")) {
        if (patch.closeReason) o.closeReason = patch.closeReason;
        else delete o.closeReason;
      }
      if (next.assignee) o.assignee = next.assignee; else delete o.assignee;
      if (changed.includes("assignee") && o.work?.assigneeId) {
        o.work = { ...o.work };
        delete o.work.assigneeId;
      }
      if (changed.includes("strategy")) {
        o.work = { ...o.work, strategy: next.strategy };
        if (!next.strategy) delete o.work.strategy;
      }
      if (changed.includes("about")) {
        state.flows = state.flows.filter(f => !(f.from === issue.id && f.label === "about"));
        if (next.about && state.flows.length < MAX_FLOWS) state.flows.push({ from: issue.id, to: next.about, label: "about", active: true });
      }
      const fields = changed.filter(k => k !== "state" && k !== "assignee").map(k => k === "body" ? "description" : k === "strategy" ? "debt strategy" : k);
      const action = changed.includes("state") ? (next.state === "closed" ? "closed" : "reopened") : "edited";
      const reason = action === "closed" && patch.closeReason ? ` as ${patch.closeReason}` : "";
      if (changed.includes("state") || fields.length)
        recordActivity(o, `${by || "Someone"} ${action} this issue${reason}${fields.length ? ` (${fields.join(", ")})` : ""}`);
      if (changed.includes("assignee")) recordAssignment(o, was.assignee, next.assignee, by);
      say(state, `${by ? `${by} ${action}${reason}` : "Edited"}: ${next.title}`);
    });
    const { title, labels, assignee, about, state } = next;
    host.emit("issue:edited", { id: issue.id, changed, title, labels, assignee, about, state, by });
    return changed;
  }
  // Keep ordinary repository checks in force. Only the replay driver can
  // subsequently commit a historical result that this model would reject.
  function perform(person, action, target, intent, text) {
    const item = host.model.byId.get(target), by = person.label;
    switch (action) {
      case "createIssue": return !item && canPlan(1) && file(intent, by, { id: target, number: intent.number });
      case "code": return !item && host.model.byId.get(intent?.closes)?.kind === "issue" &&
        code(intent.closes, person.avatar, by, { id: target, number: intent.number, title: intent.title, state: "draft" }, intent.body);
      case "assign": case "delegate": return item?.kind === "issue" && editIssue(target, { assignee: intent.assignee }, by).length > 0;
      case "closeIssue": return item?.kind === "issue" && item.state === "open" &&
        editIssue(target, { state: "closed", closeReason: intent.closeReason }, by).length > 0;
      case "reopenIssue": return item?.kind === "issue" && item.state === "closed" && editIssue(target, { state: "open" }, by).length > 0;
      case "review": return item?.kind === "pull" && review(target, intent.review, by);
      case "repair": return item?.kind === "pull" && repair(target, person.avatar, by);
      case "ready": return item?.kind === "pull" && markReady(target, by);
      case "merge": return item?.kind === "pull" && merge(target, by);
      case "chat": return comment(target, text, by);
      default: return false;
    }
  }
  if (live) {
    const real = name => () => fail(host.replay ? `${name}: historical replay is read-only` : `${name}: a live city changes on GitHub, not in the simulation`);
    const no = () => false, none = () => "";
    // Nothing is ever dispatched here, so the status is the real run's: its GitHub state, and only its real triggers decide
    // whether it can be dispatched (GitHub queues a dispatch behind a running one).
    const runStatus = id => {
      const s = actions.status(id);
      if (!s) return null;
      const reason = host.replay ? "replay" : s.reason === "trigger" ? "trigger" : "";
      return { ...s, dispatchable: !reason, reason, until: null, failed: null, jobs: [] };
    };
    return { tick, ...(host.replay && { perform }), set: real("setWorkflow"), add: real("addWorkflow"), dispatch: real("dispatch"), dispatchWork: real("dispatchWork"), cancelWork: real("cancelWork"), status, setActions: real("setActions"), dispatchRun: real("dispatchRun"), addActions: real("addActions"), release: real("release"), star: no, runStatus,
      file: real("fileIssue"), editIssue: real("editIssue"), startSession: real("startSession"), replySession: real("replySession"), withOverrides, carry, economy: snapshot, review: no, repair: no, upgrade: no, merge: no, revise: no, proposeTownByte: real("proposeTownByte"), resolveTownByte: no, markReady: no, comment: no, steer: no, build: none, code: none, editPull: no, advisory: real("advisory"), leave, summon, SHODDY };
  }
  return { tick, actions, set, add, dispatch: (id, target) => !!enqueueDispatch(id, target), status, episodes: () => graph,
    syncEpisodes, publish, saveWork, resumeWork, deliver, canPlan, createPlan, dependencyPull, dependencyDocks,
    saveEvent: event => ({ event, source: event[commentRun] }),
    restoreEvent: ({ event, source }) => Object.freeze(source == null ? event : { ...event, [commentRun]: source }),
    saveContinuation: () => ({
      sessions: [...taskAgents].map(([target, { agent, until }]) => ({ target, id: agent.id, until })),
      owned: [...owned], overrides: [...overrides], stargazers: [...stargazers], managedDocks: [...managedDocks],
      graph, nextSample, dirty: dirty || sampled !== host.model, clockOnly: clockOnly === host.model,
    }),
    land, postReview: id => comment(id, "Automated review complete. This comment is not an approval.", "Review bot", true),
    readyForReview,
    forgetIssues(ids) {
      for (const id of ids) { owned.delete(id); createdBy.delete(id); }
    },
    canSubmit: () => !full() && host.model.entities.length + host.reserved.size < MAX_ENTITIES,
    dispatchWork: (id, item, agent) => takeWork(id, item, agent, false), cancelWork: (id, item) => takeWork(id, item, null, true),
    setActions: actions.set, addActions, release, star, dispatchRun: actions.dispatch, runStatus: actions.status, file, editIssue, startSession, replySession, withOverrides, carry, economy: snapshot, review, repair, upgrade, advisory, merge, closePull, revise, proposeTownByte, resolveTownByte, markReady, comment, steer, build, code, editPull, leave, summon, SHODDY };
}

function isFarm(workflow, lab) {
  return lab !== true && workflow.on === "schedule" && workflow.outputs.some(out => out === "create-issue" || out === "create-pull-request");
}

export { defineWorkflow, isFarm, toMarkdown, toState, createRunner, copilotTask, DEFAULT as DEFAULT_WORKFLOW, triggerYaml, SCHEDULES, DEFAULT_SCHEDULE, STOP_AFTER, IMPORT, MAX_IMPORTS, MEMORY_BRANCH_NAME, engineImports, validModel, defineSessionPrompt, defineSessionHistory, SESSION_PROMPT_LIMIT };
