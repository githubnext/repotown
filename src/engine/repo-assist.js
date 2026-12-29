import { clamp, fail } from "./util.js";
import { draw, whole } from "./playbooks/manifest.js";
import { headOf } from "./playbooks/settings.js";
import { toState } from "./workflow.js";

// The source pins the routing contract, not the synthetic worker measurements.
const profiles = {
  "issue-triage": [15, 2, 8],
  "issue-fix": [60, 10, 0],
  maintenance: [45, 8, 5],
  "pr-upkeep": [90, 6, 2],
};

export function repoAssist(options = {}) {
  const { id = "repo-assist", strategy = "rank", budget = 200, concurrency = 3, dispatches = 3,
    start = 0, every = 6, stop, mode = "review", repositories = 1, rollout = 100, inventory,
    cooldown = 0, outstanding = 2, capability = 75, threshold = 55, pauseAt, resumeAt = 0 } = options;
  const workers = {}, policy = { mode, "max-repositories": repositories, "rollout-percent": rollout, workers: {} };
  for (const [key, [minutes, credits, specialization]] of Object.entries(profiles)) {
    const workflow = `repo-assist-${key}`;
    workers[key] = { workflow, minutes, credits, specialization, failure: 8, noop: 8, partial: 15 };
    policy.workers[key] = { workflow };
  }
  return { version: 1, id, model: "repo-assist", policy, inventory, strategy,
    source: { repository: "githubnext/gh-cao", path: ".github/workflows/repo-assist.md",
      revision: "2f937ff7fbe657676667bc020a0a155b70e562e3" },
    schedule: { start, every, stop }, resources: { budget, concurrency, dispatches, orchestrator: { credits: 1, minutes: 15 } },
    perTarget: 3, cooldown, outstanding, capability, threshold, pauseAt, resumeAt, workers,
    weights: { triage: 4, fix: 5, maintenance: 3, upkeep: 8, activity: 1, pressure: 0, ...options.weights } };
}

function validate(spec) {
  whole(spec.perTarget, 1, 3, "workers per repository");
  for (const key of ["capability", "threshold"]) whole(spec[key], 0, 100, key);
  for (const key of ["outstanding", "cooldown"]) whole(spec[key], 0, 10000, key);
  if (spec.pauseAt != null) whole(spec.resumeAt, 0, whole(spec.pauseAt, 1, 100000, "pause") - 1, "resume");
  for (const value of Object.values(spec.weights)) if (!Number.isFinite(value)) fail("Invalid ranking weight");
  for (const [key, profile] of Object.entries(spec.workers)) {
    if (!Object.hasOwn(profiles, key) || profile.workflow !== `repo-assist-${key}`) fail("Unknown Repo Assist profile");
    whole(profile.specialization, -100, 100, "specialization");
    for (const k of ["failure", "noop", "partial"]) whole(profile[k], 0, 100, k);
  }
}

// Explicit projection: no defect ledger, pending jobs' results, private
// beliefs, generated future intake, actor identity or reference to the town.
export function repoSignals({ world, name, surface, recent, pressure }) {
  const pulls = world.model.entities.filter(p => p.kind === "pull" && p.state === "open");
  const linked = new Set(pulls.map(p => p.closes));
  const owned = pulls.filter(p => p.agentWorkflow?.startsWith("repo-assist-") && p.author === "copilot" &&
    world.model.byId.get(p.closes)?.repo === name);
  const blockers = owned.filter(p => p.checks === "failure" || p.review === "changes" || p.stack?.conflict)
    .map(p => ({ id: p.id, head: headOf(p) }));
  const issues = world.model.entities.filter(e => e.kind === "issue" && e.repo === name &&
    e.state === "open" && e.work && !linked.has(e.id)).map(e => ({
    id: e.id, labels: [...e.labels], assigned: !!e.assignee, specificity: e.body?.length ? 85 : 35,
    bounded: e.work.regions.length <= 2 && e.work.priority !== "security",
    maintenance: surface.debt > 0 && e.work.priority === "maintenance" && e.work.regions.length === 1 &&
      e.work.operations?.some(op => op.type === "repay"),
  }));
  return { issues, blockers, outstanding: owned.length, recent, pressure, coverage: surface.coverage };
}

function plan({ issues, blockers, outstanding, recent, pressure, coverage }, { weights, threshold, outstanding: limit }) {
  const tasks = [];
  const triage = issues.filter(i => !i.assigned && !i.labels.length);
  const fix = issues.filter(i => i.bounded && !i.maintenance && i.specificity >= threshold &&
    i.labels.some(label => ["bug", "help wanted", "good first issue"].includes(label)));
  const maintenance = issues.filter(i => i.maintenance);
  const activate = (worker, item) => {
    if (item) tasks.push({ worker, target: item.id, head: item.head, specificity: item.specificity ?? 80 });
  };
  activate("pr-upkeep", blockers[0]);
  activate("issue-triage", triage[0]);
  activate("issue-fix", fix[0]);
  activate("maintenance", maintenance[0]);
  if (outstanding >= limit) for (const task of tasks)
    if (["issue-fix", "maintenance"].includes(task.worker)) task.blocked = "outstanding PR limit";
  const score = weights.upkeep * blockers.length + weights.triage * triage.length + weights.fix * fix.length +
    weights.maintenance * maintenance.length * (2 - coverage) + weights.activity * recent - weights.pressure * pressure;
  const reason = `${triage.length} unlabelled, ${fix.length} bounded, ${maintenance.length} debt, ` +
    `${blockers.length} blocked, activity ${recent}, queue ${pressure}`;
  return { tasks, score, reason };
}

// Separate deterministic tickets for execution, usefulness and quality. A
// worker/repo intercept persists; a common shift shock crosses repositories.
function outcome(context, task, spec, seed, start) {
  const { name, surface, pressure, trust, recent } = context;
  const { worker, target, specificity } = task, profile = spec.workers[worker];
  const key = [seed, name, worker];
  const ticket = label => draw(100, ...key, target, start, label);
  const shock = draw(100, seed, Math.floor(start / 6), "outage") < 8 ? -30 : 0;
  const fit = draw(21, ...key, "fit") - 10;
  const skill = spec.capability === 100 ? 100 : clamp(Math.round(spec.capability + profile.specialization + fit + shock +
    15 * (surface.maturity - surface.complexity) + 12 * (surface.coverage - .5) + .15 * (specificity - 70) -
    2 * pressure - surface.debt / 20 + 6 * (trust - .5) + recent - context.competing), 0, 99);
  const rate = field => profile[field] * (100 - skill) / 25;
  if ((context.failureTicket == null ? ticket("failure") : 100 * context.failureTicket) < rate("failure")) return { outcome: "failure" };
  if (ticket("noop") < rate("noop")) return { outcome: "noop" };
  const partial = ticket("partial") < rate("partial");
  const quality = skill === 100 ? 100 : clamp(skill + ticket("quality") % 21 - 10 - (partial ? 20 : 0), 0, 100);
  const effect = worker === "issue-triage" ? partial ? "classify" : "classify and assign" :
    worker === "pr-upkeep" ? "revise head" : worker === "maintenance" ? "refactor" : "fix";
  return { outcome: partial ? "partial" : "success", quality, effect,
    evidence: { target, base: task.head ?? "main", effect, specificity, workflow: profile.workflow } };
}

function apply(context, task, result, { workflow }) {
  const { world, bridge, owner, name } = context;
  const { target, worker } = task;
  const item = world.model.byId.get(target);
  const duplicate = { status: "duplicate", reason: "superseded or already claimed" };
  if (item?.state !== "open") return duplicate;
  if (worker === "pr-upkeep") {
    if (item.author !== "copilot" || !item.agentWorkflow?.startsWith("repo-assist-") ||
        world.model.byId.get(item.closes)?.repo !== name || headOf(item) !== task.head) return duplicate;
    return bridge.repair(target, task.head, result.quality, result.minutes) ?
      { status: "revised", pull: target, head: headOf(world.model.byId.get(target)) } :
      { status: "noop", reason: "repair unavailable or outside scope" };
  }
  if (item.repo !== name || item.kind !== "issue" ||
      world.model.entities.some(p => p.kind === "pull" && p.closes === target && p.state !== "closed")) return duplicate;
  if (worker === "issue-triage") {
    if (item.assignee || item.labels.length) return duplicate;
    const state = toState(world.model), issue = state.issues.find(i => i.id === target);
    issue.labels = [item.work.priority === "maintenance" ? "maintenance" : "help wanted"];
    if (result.outcome === "success" && !world.playbooks.inspect(target)?.owners.length) {
      issue.body = `${issue.body ?? ""}\nCheck ${item.work.regions.join(", ")} with the component tests.`;
      issue.assignee = world.model.byId.get(owner).avatar;
      issue.work = { ...issue.work, assigneeId: owner };
    }
    world.update(state);
    return { status: "triaged", label: issue.labels[0], assignee: issue.work.assigneeId };
  }
  if (world.playbooks.inspect(target)?.owners.length) return duplicate;
  if (repoSignals(context).outstanding >= result.limit) return { status: "noop", reason: "outstanding PR limit" };
  if (worker === "maintenance" && !context.surface.debt) return { status: "noop", reason: "debt retired" };
  const pull = bridge.propose(target, workflow, owner, result.quality, worker === "maintenance" ? "refactor" : "standard");
  return pull ? { status: "proposed", pull } : { status: "noop", reason: "board full" };
}

export const repoAssistAdapter = { validate, plan, apply, outcome(context, task, spec, seed, start) {
  return { ...outcome(context, task, spec, seed, start), minutes: spec.workers[task.worker].minutes, limit: spec.outstanding };
} };
