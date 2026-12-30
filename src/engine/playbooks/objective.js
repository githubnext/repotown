import { fail, oneOf, random } from "../util.js";
import { sampleRun } from "../economy.js";
import { checksAllowMerge } from "../checks.js";
import { reviewRequirements } from "./review-requirements.js";
import { DOMAINS, fields, freeze, whole } from "./manifest.js";

export const policies = ["monolith", "module", "tiny", "critical-path", "ownership", "review-aware", "dynamic", "redundant"];
const kinds = ["ordering", "data", "interface", "shared-artifact", "approval", "information"];
const sum = xs => xs.reduce((a, b) => a + b, 0);
const text = s => typeof s === "string" && s.trim() && s.length <= 120;
const strings = xs => Array.isArray(xs) && xs.length <= 32 && xs.every(text) && new Set(xs).size === xs.length;

// Dilworth: width is the minimum chain cover, not the largest BFS layer.
function width(order, edges) {
  const after = new Map(), matched = new Map();
  for (const { id } of order) {
    const next = edges.filter(e => e.from === id).map(e => e.to);
    after.set(id, new Set(next.flatMap(to => [to, ...after.get(to)])));
  }
  function augment(id, seen) {
    for (const to of after.get(id)) {
      if (seen.has(to)) continue;
      seen.add(to);
      if (!matched.has(to) || augment(matched.get(to), seen)) {
        matched.set(to, id);
        return true;
      }
    }
    return false;
  }
  for (const { id } of order) augment(id, new Set());
  return order.length - matched.size;
}

// Topological longest paths in productive seconds; slack is relative to the
// earliest possible join, not a promise about resource-constrained execution.
export function paths(children, edges) {
  const rows = new Map(), levels = [];
  while (rows.size < children.length) {
    const before = rows.size;
    for (const c of children) {
      if (rows.has(c.id)) continue;
      const parents = edges.filter(e => e.to === c.id).map(e => rows.get(e.from));
      if (parents.includes(undefined)) continue;
      const prior = parents.sort((a, b) => b.end - a.end)[0];
      const level = Math.max(-1, ...parents.map(p => p.level)) + 1;
      levels[level] = (levels[level] ?? 0) + 1;
      rows.set(c.id, { id: c.id, level, end: (prior?.end ?? 0) + c.effort,
        path: [...prior?.path ?? [], c.id], effort: c.effort });
    }
    if (before === rows.size) fail("Objective dependency cycle or missing predecessor");
  }
  const order = [...rows.values()].reverse();
  const last = order.filter(r => children.find(c => c.id === r.id).required !== false).sort((a, b) => b.end - a.end)[0];
  if (!last) fail("Objective needs a required child");
  for (const r of order) {
    const successors = edges.filter(e => e.from === r.id).map(e => rows.get(e.to));
    const required = children.find(c => c.id === r.id).required !== false;
    const limits = successors.filter(s => s.latest != null).map(s => s.latest - s.effort);
    if (required) limits.push(last.end);
    r.latest = limits.length ? Math.min(...limits) : null;
  }
  return { criticalPath: last.path, span: last.end, depth: levels.length, width: width(order, edges),
    slack: Object.fromEntries(order.map(r => [r.id, r.latest == null ? null : r.latest - r.end])) };
}

export function objectiveSettings(input) {
  fields(input, ["id", "version", "value", "risk", "deadline", "budget", "join", "boundary", "policy",
    "children", "edges", "concurrency", "handoff", "validate", "wip"], "objective");
  const o = structuredClone(input);
  oneOf(o.policy, policies, "objective.policy");
  oneOf(o.join, ["required", "all"], "objective.join");
  oneOf(o.boundary, ["merge", "green-main", "production"], "objective.boundary");
  for (const k of ["version", "value", "deadline", "budget", "wip"])
    whole(o[k], 1, Number.MAX_SAFE_INTEGER, `objective.${k}`);
  whole(o.risk, 0, 100, "objective.risk");
  whole(o.concurrency, 1, 32, "objective.concurrency");
  whole(o.handoff, 0, 86400, "objective.handoff");
  if (!text(o.id) || typeof o.validate !== "boolean" || !Array.isArray(o.children) || !o.children.length ||
      o.children.length > 32 || !Array.isArray(o.edges) || o.edges.length > 256) fail("Invalid objective");
  const ids = o.children.map(c => c.id);
  if (!strings(ids) || ids.includes(o.id)) fail("Invalid or duplicate objective child");
  for (const c of o.children) {
    fields(c, ["id", "required", "inputs", "outputs", "contract", "version", "capabilities", "regions", "effort",
      "model", "profile", "quality", "tickets", "variant", "alternative"], "child");
    if (typeof c.required !== "boolean" || !text(c.contract) || !text(c.model) || !text(c.profile) ||
        ![c.inputs, c.outputs, c.capabilities, c.regions].every(strings) || !c.outputs.length ||
        !c.regions.length || c.regions.length > 8) fail("Invalid child contract");
    for (const k of c.capabilities) oneOf(k, DOMAINS, "child capability");
    whole(c.version, 1, 1000000, "contract version");
    whole(c.effort, 1, 604800, "child effort");
    whole(c.quality, 0, 100, "child quality");
    if (!Array.isArray(c.tickets) || c.tickets.length !== c.outputs.length ||
        c.tickets.some(n => !Number.isInteger(n) || n < 0 || n >= 100)) fail("Invalid defect tickets");
    if (c.variant != null) {
      if (o.policy !== "dynamic") fail("Only dynamic objectives have variants");
      oneOf(c.variant, ["coarse", "split"], "dynamic variant");
    }
    if (c.alternative != null) {
      const original = o.children.find(x => x.id === c.alternative);
      if (o.policy !== "redundant" || !original || original.alternative || c.required || !original.required ||
          original.contract !== c.contract || JSON.stringify(original.outputs) !== JSON.stringify(c.outputs))
        fail("Invalid redundant solution");
    }
  }
  if (o.policy === "monolith" && ids.length !== 1) fail("Monolith requires one child");
  if (o.policy === "dynamic") {
    const variants = ["coarse", "split"].map(v => o.children.filter(c => c.variant === v).flatMap(c => c.outputs).sort());
    if (!o.children.some(c => c.required && !c.variant) || !variants[0].length ||
        JSON.stringify(variants[0]) !== JSON.stringify(variants[1])) fail("Invalid dynamic remainder");
  }
  const seen = new Set();
  for (const e of o.edges) {
    fields(e, ["from", "to", "kind", "speculate", "participants", "invalidate"], "edge");
    oneOf(e.kind, kinds, "edge.kind");
    oneOf(e.invalidate, ["change", "never"], "edge.invalidate");
    const key = JSON.stringify([e.from, e.to, e.kind]);
    if (!ids.includes(e.from) || !ids.includes(e.to) || seen.has(key) || typeof e.speculate !== "boolean" ||
        !strings(e.participants) || (e.kind === "approval" && e.speculate)) fail("Invalid objective edge");
    const source = o.children.find(c => c.id === e.from), target = o.children.find(c => c.id === e.to);
    if (source.alternative || source.variant && source.variant !== target.variant) fail("Invalid dependency on inactive alternative");
    seen.add(key);
  }
  paths(o.children, o.edges);
  for (const c of o.children) {
    const dependencies = o.edges.filter(e => e.to === c.id);
    if (c.inputs.some(input => !dependencies.some(e => o.children.find(x => x.id === e.from).outputs.includes(input))))
      fail("Missing objective input producer");
    if (c.alternative) {
      const original = o.edges.filter(e => e.to === c.alternative).map(e => ({ ...e, to: c.id }));
      if (JSON.stringify(original) !== JSON.stringify(dependencies)) fail("Redundant solutions need the same dependencies");
    }
  }
  return freeze(o);
}

export function startObjective(o, now) {
  return { id: o.id, version: o.version, started: now, delivered: null, joined: null, variant: null,
    compute: 0, clean: 0, aic: 0, children: o.children.map(c => ({ id: c.id, started: null, submitted: null,
      evidence: null, owner: null, agent: null, consumed: [], planning: 0, handoff: 0, execution: 0,
      rework: 0, invalidated: 0, invalidatedSeconds: 0, winner: null })) };
}

export const childOf = (ctx, id) => ctx.objective?.children.find(c => c.id === id);
const spec = (ctx, id) => ctx.config.objective.children.find(c => c.id === id);
const active = (ctx, c) => !c.variant || ctx.objective.variant === c.variant;
const incoming = (ctx, id) => ctx.config.objective.edges.filter(e => e.to === id && active(ctx, spec(ctx, e.from)));
const root = (ctx, id) => childOf(ctx, spec(ctx, id).alternative ?? id);
const winningChild = (ctx, id) => {
  const row = root(ctx, id);
  return childOf(ctx, row.winner ?? row.id);
};
const evidence = (ctx, id) => winningChild(ctx, id).evidence;
const required = ctx => ctx.config.objective.children.filter(c => active(ctx, c) && !c.alternative &&
  (c.required || ctx.config.objective.join === "all"));

export function dispatchBlock(ctx, id, person, occupied) {
  if (!childOf(ctx, id)) return null;
  const o = ctx.config.objective, c = spec(ctx, id);
  if (!active(ctx, c) || root(ctx, id).winner || ctx.objective.delivered != null) return "Inactive objective child";
  if (c.capabilities.some(k => person.skills && !Object.hasOwn(person.skills, k))) return "Missing child capability";
  if (incoming(ctx, id).some(e => !evidence(ctx, e.from) && (!e.speculate || o.validate))) return "Waiting for validated inputs";
  const claims = [...occupied.values()].filter(j => ["code", "delegate"].includes(j.action) && childOf(ctx, j.target));
  if (claims.length >= o.concurrency) return "Objective concurrency limit";
  const pending = ctx.objective.children.filter(r => r.submitted != null && !evidence(ctx, r.id) && ctx.linked.has(r.id));
  if (pending.length + claims.length >= o.wip) return "Objective WIP limit";
  if (ctx.objective.compute + sum(claims.filter(j => !j.objectiveId).map(j => compute(spec(ctx, j.target)))) + compute(c) > o.budget)
    return "Objective compute budget";
  return null;
}

// Reserve one minute of context construction plus the selected model's edit allocation.
const compute = c => 60 + c.effort * (c.model === "deliberate" ? 2 : 1);

export function claimChild(ctx, job) {
  const row = childOf(ctx, job.target);
  if (!row || !["delegate", "code"].includes(job.action)) return;
  const c = spec(ctx, row.id), o = ctx.config.objective;
  row.owner = job.owner;
  row.agent = job.action === "delegate" ? "copilot" : null;
  row.started ??= ctx.now;
  row.consumed = incoming(ctx, row.id).map(e => ({ from: e.from, head: evidence(ctx, e.from)?.head ?? null,
    outputs: evidence(ctx, e.from)?.outputs ?? [] }));
  job.objectiveId = o.id;
  job.effort = c.effort;
  row.claims = (row.claims ?? 0) + 1;
  ctx.objective.compute += compute(c);
  if (row.agent) {
    const rng = random(JSON.stringify([ctx.seed, row.id, row.claims]));
    ctx.objective.aic += sampleRun({ id: c.model, engine: row.agent }, rng).aic;
  }
  job.handoff = row.consumed.length * (o.handoff + (o.validate ? ctx.config.manualMinutes * 60 : 0));
  job.left += job.handoff + 60;
}

export function accountChild(ctx, job, dt) {
  const row = childOf(ctx, job.objectiveId ? job.target : ctx.model.byId.get(job.target)?.closes);
  if (!row) return;
  if (job.action === "repair") row.rework += dt;
  else if (job.objectiveId) {
    const handoff = Math.min(dt, job.handoff);
    job.handoff -= handoff;
    row.handoff += handoff;
    if (["brief", "preparing", "think"].includes(job.phase)) row.planning += dt - handoff;
    else row.execution += dt - handoff;
  }
}

// Speculation may produce a PR but never authorizes integration. Reconcile
// against immutable landed heads; a stale contract is one ordinary repair.
export function childGate(ctx, p, update = false) {
  const row = childOf(ctx, ctx.model.byId.get(p.id)?.closes);
  if (!row) return true;
  if (row.pull !== p.id || row.evidence) return false;
  const parent = root(ctx, row.id);
  if (parent.winner && parent.winner !== row.id || !active(ctx, spec(ctx, row.id))) return false;
  const edges = incoming(ctx, row.id);
  if (edges.some(e => !evidence(ctx, e.from))) return false;
  const stale = edges.some(e => e.invalidate === "change" &&
    row.consumed.find(x => x.from === e.from)?.head !== evidence(ctx, e.from).head);
  if (stale && update && !p.staleContract) {
    p.staleContract = true;
    row.invalidated++;
    row.invalidatedSeconds += p.implementationSeconds ?? 0;
    ctx.dirty = true;
  }
  return !stale;
}

export function refreshChild(ctx, p) {
  if (!p.staleContract) return;
  const row = childOf(ctx, ctx.model.byId.get(p.id).closes);
  for (const x of row.consumed) {
    x.head = evidence(ctx, x.from).head;
    x.outputs = evidence(ctx, x.from).outputs;
  }
  delete p.staleContract;
}

export function selectChild(ctx, p) {
  const row = childOf(ctx, ctx.model.byId.get(p.id)?.closes);
  if (row) root(ctx, row.id).winner ??= row.id;
}

export function landChild(ctx, p, pull) {
  const row = childOf(ctx, pull.closes);
  if (!row) return;
  const s = ctx.objective, o = ctx.config.objective;
  if (p.quality != null && !p.bugs.length) s.clean++;
  if (row.evidence || !childGate(ctx, p) || !row.submitted || p.staleContract || reviewRequirements(p).needed ||
      !checksAllowMerge(pull) || row.pull !== p.id) return;
  selectChild(ctx, p);
  const c = spec(ctx, row.id);
  row.evidence = { at: ctx.now, pull: p.id, head: p.head, version: c.version, outputs: c.outputs,
    checks: pull.checks, reviewers: [...p.votes] };
  if (o.policy === "dynamic" && !s.variant) {
    const reviewers = new Set([...ctx.books.values()].filter(b => b.enabled && b.rules.some(r => r.action.id === "review"))
      .flatMap(b => b.developers.map(d => d.id)));
    const spare = reviewers.size > 1 && ctx.config.runnerSlots > 1 && o.concurrency > 1 && ctx.config.mergeQueue?.buildConcurrency > 1;
    s.variant = spare && ctx.now - row.submitted < c.effort ? "split" : "coarse";
  }
  if (s.joined == null && required(ctx).every(x => evidence(ctx, x.id))) {
    s.joined = ctx.now;
    if (o.boundary === "merge") s.delivered = ctx.now;
  }
}

export function shipObjective(ctx, pulls) {
  const s = ctx?.objective;
  if (!s || s.delivered != null || ctx.config.objective.boundary !== "production") return;
  for (const child of s.children) {
    if (child.evidence && pulls.includes(child.evidence.pull)) child.shipped = ctx.now;
  }
  if (s.joined != null && required(ctx).every(c => winningChild(ctx, c.id).shipped != null))
    s.delivered = ctx.now;
}

export function restoreObjective(ctx, saved) {
  const o = ctx.config.objective;
  if (!o && !saved) return;
  if (!o || saved?.id !== o.id || saved.version !== o.version || saved.children?.length !== o.children.length)
    fail("Invalid saved objective");
  ctx.objective = saved;
  whole(saved.compute, 0, o.budget, "saved compute");
  whole(saved.clean, 0, ctx.stats.managedMerges, "saved objective merges");
  whole(saved.started, 0, ctx.now, "saved objective start");
  if (!Number.isFinite(saved.aic) || saved.aic < 0 || ![null, "coarse", "split"].includes(saved.variant) ||
      saved.variant && o.policy !== "dynamic") fail("Invalid saved objective state");
  for (const [i, row] of saved.children.entries()) {
    if (row.id !== o.children[i].id || row.winner && !o.children.some(c => c.id === row.winner &&
        (c.alternative ?? c.id) === row.id)) fail("Invalid saved child");
    for (const k of ["planning", "handoff", "execution", "rework", "invalidated", "invalidatedSeconds"])
      whole(row[k], 0, Number.MAX_SAFE_INTEGER, `saved ${k}`);
    whole(row.claims ?? 0, 0, Number.MAX_SAFE_INTEGER, "child claims");
    if (row.started != null) whole(row.started, saved.started, ctx.now, "child start");
    if (row.submitted != null) whole(row.submitted, row.started, ctx.now, "submission");
    if (!Array.isArray(row.consumed) || row.consumed.length > o.edges.length ||
        row.started != null && !active(ctx, o.children[i])) fail("Invalid saved child inputs");
    if (row.shipped != null) {
      if (!row.evidence || o.boundary !== "production") fail("Invalid saved production evidence");
      whole(row.shipped, row.evidence.at, ctx.now, "child activation");
    }
    if (!row.evidence) continue;
    whole(row.evidence.at, row.submitted, ctx.now, "child completion");
    const pull = ctx.model.byId.get(row.evidence.pull);
    // The town retires completed lots and removes their closes links.
    if (pull && (pull.state !== "merged" || pull.closes && pull.closes !== row.id || pull.work?.head !== row.evidence.head) ||
        row.submitted == null || row.pull !== row.evidence.pull || JSON.stringify(row.evidence.outputs) !== JSON.stringify(o.children[i].outputs) ||
        row.evidence.version !== o.children[i].version || !text(row.evidence.head) ||
        root(ctx, row.id).winner !== row.id || incoming(ctx, row.id).some(e => !evidence(ctx, e.from) ||
          evidence(ctx, e.from).at > row.evidence.at)) fail("Invalid saved child evidence");
  }
  if (sum(saved.children.map((r, i) => (r.claims ?? 0) * compute(o.children[i]))) !== saved.compute)
    fail("Invalid saved objective compute settlement");
  const times = required(ctx).map(c => evidence(ctx, c.id)?.at);
  if (o.boundary === "production") {
    const shipped = required(ctx).map(c => winningChild(ctx, c.id).shipped);
    if (saved.delivered !== (shipped.every(Number.isFinite) ? Math.max(...shipped) : null))
      fail("Invalid saved production delivery");
  }
  if (saved.joined !== (times.every(Number.isFinite) ? Math.max(...times) : null) ||
      o.boundary === "merge" && saved.joined !== saved.delivered ||
      saved.delivered != null && (saved.joined == null || saved.delivered < saved.joined || saved.delivered > ctx.now))
    fail("Invalid saved objective join");
}

export function objectiveSnapshot(ctx) {
  const s = ctx.objective, o = ctx.config.objective;
  const children = o.children.filter(c => active(ctx, c) && !c.alternative)
    .map(c => o.join === "all" ? { ...c, required: true } : c);
  const edges = o.edges.filter(e => children.some(c => c.id === e.from) && children.some(c => c.id === e.to));
  const end = s.delivered ?? ctx.now, lead = end - s.started;
  const times = required(ctx).map(c => evidence(ctx, c.id)?.at).filter(Number.isFinite);
  const work = s.children.filter(r => r.started != null).map(r => r.execution);
  return { ...s, ...paths(children, edges), policy: o.policy, risk: o.risk, deadline: o.deadline, budget: o.budget,
    boundary: o.boundary, join: o.join, value: s.delivered == null ? 0 : o.value,
    lead: s.delivered == null ? null : lead, joinWait: times.length ? (s.joined ?? end) - Math.min(...times) : null,
    imbalance: work.length ? Math.max(...work) - Math.min(...work) : null,
    children: s.children.map((r, i) => {
      const { tickets: _latent, quality: _quality, ...child } = o.children[i];
      return { ...child, ...r, parent: o.id,
        upstream: incoming(ctx, r.id).map(e => e.from), downstream: edges.filter(e => e.from === r.id).map(e => e.to),
        waiting: Math.max(0, (r.evidence?.at ?? end) - s.started - r.execution - r.handoff - r.planning - r.rework) };
    }) };
}
