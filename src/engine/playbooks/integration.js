import { fail } from "../util.js";
import { workflowCI } from "../actions.js";
import { groupTarget } from "../checks.js";
import { sameRefs } from "../townbyte/history.js";
import { machine } from "./statebyte.js";
import definition from "./merge-group.sb.json" with { type: "json" };
import { whole } from "./manifest.js";
import { protectedPull, sizeOf } from "./settings.js";
import { mergeFiles } from "./coding.js";
import { finishAttempt, startBuild } from "./attention.js";
import { cancelRun, H, same } from "./runners.js";
import { overlap } from "./review-path.js";
import { runSpecificationTree, specificationTree, validateSpecificationTree } from "./specification.js";

const group = machine(definition);
export function validateTree(model) {
  for (const e of model.entities) if (e.kind === "pull" && !protectedPull(model, e) && (e.work?.files || e.files))
    fail("Merge queue write sets require one repository and default branch");
}
export function integration() {
  return { baseVersion: 0, nextEntry: 1, nextGroup: 1, requests: [], queue: [], groups: [], fill: null, latches: [],
    stats: { requested: 0, removed: 0, landed: 0, pushes: 0, rebuilds: 0, evictions: {} } };
}
export const entryFor = (s, p) => s.queue.find(e => same(e.H, H(p))) ?? s.requests.find(e => same(e.H, H(p)));
const refs = ({ main, base, head }) => ({ main, base, head });
export function enqueue(ctx, p, by, explicit) {
  const s = ctx.integration, e = ctx.model.byId.get(p.id);
  if (entryFor(s, p)) return true;
  const latch = s.latches.findIndex(l => same(l.H, H(p)));
  if (latch >= 0) {
    if (!explicit) return false;
    s.latches.splice(latch, 1);
  }
  const risk = 2 * (sizeOf(e) - 1) + Math.min(4, p.conflicts) + Math.min(4, p.revision);
  const entry = { seq: s.nextEntry++, id: p.id, H: H(p), requestedAt: ctx.now, by, risk,
    ...(e.sourceMerge && { sourceRefs: refs(e.sourceMerge) }) };
  s.requests.push(entry);
  s.stats.requested++;
  ctx.dirty = true;
  ctx.emit("merge_queue:requested", { id: p.id, H: H(p), seq: entry.seq, at: ctx.now, risk, by });
  if (ctx.note) Object.assign(entry, { cause: ctx.note("queue", "requested", { target: p.id, actor: by, ref: ["entry", entry.seq] }) });
  return true;
}

// Dispatched groups always form a prefix of the admitted entries. A gap requires a rebuild.
export function invalidate(ctx, index, reason, cause = undefined, settled = new Set()) {
  const s = ctx.integration;
  if (!index) s.fill = null;
  while (s.groups.length > index) {
    const g = s.groups.splice(index, 1)[0];
    group.step(g, "invalidate");
    if (g.phase !== "green" && !g.settled && !settled.has(g)) cancelRun(ctx, g.run);
    ctx.checkService?.retire(groupTarget(g.id));
    const tail = s.queue.find(e => e.seq === g.tailSeq);
    if (tail && ctx.note) tail.cause = ctx.note("queue", "invalidated", { target: tail.id, cause,
      ref: ["group", g.id], gate: { reason } });
    s.stats.rebuilds++;
  }
  ctx.dirty = true;
}
export function remove(ctx, entry, reason, by = "Queue", settled = new Set()) {
  const s = ctx.integration, index = s.queue.indexOf(entry);
  const failed = reason === "timeout" || reason === "failure";
  let cause = entry.cause;
  if (index < 0) s.requests.splice(s.requests.indexOf(entry), 1);
  else {
    const g = s.groups[index];
    if (!index) s.fill = null;
    if (g) {
      cause = g.cause;
      group.step(g, failed ? reason === "timeout" ? "timeout" : "fail" : "invalidate");
      if (g.phase !== "green" && !g.settled && !settled.has(g)) cancelRun(ctx, g.run);
      ctx.checkService?.retire(groupTarget(g.id));
      s.groups.splice(index, 1);
    }
    s.queue.splice(index, 1);
  }
  s.latches.push({ H: entry.H, reason, by, at: ctx.now });
  s.stats.removed++;
  s.stats.evictions[reason] = (s.stats.evictions[reason] ?? 0) + 1;
  const eviction = ctx.note?.("queue", "evicted", { target: entry.id, actor: by, ref: ["entry", entry.seq], cause, gate: { reason } });
  if (index >= 0) invalidate(ctx, index, reason, eviction, settled);
  ctx.emit("merge_queue:removed", { id: entry.id, H: [...entry.H], reason, by, at: ctx.now });
  ctx.dirty = true;
}
export function forget(ctx, p) {
  const s = ctx.integration;
  if (!s) return;
  const entry = entryFor(s, p);
  if (entry) remove(ctx, entry, "replaced");
  s.latches = s.latches.filter(l => !same(l.H, H(p)));
}
export function recheck(ctx, ready) {
  const s = ctx.integration;
  for (const e of [...s.queue, ...s.requests]) {
    const p = ctx.items.get(e.id), pull = ctx.model.byId.get(e.id);
    if (!p || !same(H(p), e.H) || !ready(p) || e.sourceRefs && !sameRefs(pull.sourceMerge, e.sourceRefs))
      remove(ctx, e, "ineligible");
  }
  // A protection edit can change the required group suite without changing H or PR checks.
  if (s.groups.length) {
    const suite = workflowCI(ctx.model, "merge_group");
    const changed = s.groups.findIndex((g, i) => !!g.run !== !!suiteFor(ctx, s.queue.slice(0, i + 1), suite) ||
      !same(g.requiredChecks, ctx.model.byId.get(s.queue[i].id).requiredChecks) ||
      g.phase === "green" && g.requiredChecks && !ctx.checkService.decide(groupTarget(g.id), g).eligible);
    if (changed >= 0) invalidate(ctx, changed, "coverage changed");
  }
}

function nextRequest(ctx) {
  const { queue, requests } = ctx.integration, { order, agingMinutes } = ctx.config.mergeQueue;
  if (!requests.length || queue.length >= 100 || queue[0]?.sourceRefs) return;
  if (requests[0].sourceRefs) return queue.length ? undefined : requests[0];
  if (order === "fifo" || ctx.now - requests[0].requestedAt >= agingMinutes * 60) return requests[0];
  let best = requests[0];
  for (const e of requests) {
    if (e.sourceRefs) break;
    if (e.risk < best.risk) best = e;
  }
  return best;
}
function suiteFor(ctx, entries, suite = workflowCI(ctx.model, "merge_group")) {
  if (ctx.model.byId.get(entries[0].id).requiredChecks) return suite;
  if (!suite?.build && !suite?.test) return null;
  if (entries.some(e => ctx.model.byId.get(e.id).requireCI !== false) &&
      (ctx.ci?.build && !suite.build || ctx.ci?.test && !suite.test)) return null;
  return suite;
}
function dispatch(ctx) {
  const s = ctx.integration, { buildConcurrency, timeoutMinutes } = ctx.config.mergeQueue;
  let credits = buildConcurrency - s.groups.filter(g => g.phase !== "green").length;
  while (credits-- > 0) {
    let entry = s.queue[s.groups.length];
    if (!entry) {
      entry = nextRequest(ctx);
      if (!entry) break;
      s.requests.splice(s.requests.indexOf(entry), 1);
      entry.admittedAt = ctx.now;
      s.queue.push(entry);
    }
    const entries = s.queue.slice(0, s.groups.length + 1);
    const g = { id: [ctx.model.name, ctx.model.branch.label, s.nextGroup++], tailSeq: entry.seq,
      baseVersion: s.baseVersion, prefix: entries.map(e => e.H), sentAt: ctx.now,
      expires: ctx.now + timeoutMinutes * 60, phase: group.start };
    const suite = suiteFor(ctx, entries);
    const rules = ctx.model.byId.get(entry.id).requiredChecks;
    if (rules) g.requiredChecks = rules;
    ctx.checkService?.trigger(groupTarget(g.id), "checks_requested", entries.flatMap(e => ctx.items.get(e.id).files.map(f => f.path)));
    group.step(g, suite || rules ? "queue" : "missing");
    if (suite) {
      g.run = startBuild(ctx, null, suite, "group", g.id);
      if (ctx.config.specifications.length) g.run.specifications = specificationTree(ctx.specificationMain,
        entries.map(e => ctx.items.get(e.id)), `group:${JSON.stringify(g.id)}`);
    } else if (rules) {
      group.step(g, "grant");
      g.settled = true;
    }
    s.groups.push(g);
    if (ctx.note) g.cause = ctx.note("queue", g.phase, { target: entry.id, ref: ["group", g.id], cause: entry.cause,
      ...(!suite && { gate: { reason: "Missing merge_group checks" } }) });
    if (ctx.note && g.run) g.run.cause = g.cause;
    ctx.emit("merge_group:checks_requested", { id: [...g.id], prefix: structuredClone(g.prefix) });
  }
}
export function granted(ctx, run) {
  const g = ctx.integration.groups.find(g => g.run === run);
  group.step(g, "grant");
}

export function settleGroups(ctx) {
  const s = ctx.integration, results = new Map();
  // Charge all simultaneous finishes before consuming any evidence, even if a predecessor fails.
  for (const g of s.groups) if (g.phase === "running" && !g.settled && g.run.due != null && g.run.due <= ctx.now) {
    const candidate = new Map(ctx.main);
    for (const e of s.queue.slice(0, g.prefix.length)) mergeFiles(candidate, ctx.items.get(e.id).files);
    const files = [...candidate.values()];
    const failure = finishAttempt(ctx, g.run, ["merge_group", g.id], files, g.run.specifications?.length ?
      checks => runSpecificationTree(g.run.specifications, checks, ctx.now, files, ctx.seed) : null);
    results.set(g, failure);
    if (g.requiredChecks) g.settled = true;
  }
  for (let i = 0; i < s.groups.length; i++) {
    const g = s.groups[i], entry = s.queue[i];
    if (g.phase === "green") continue;
    if (g.settled) {
      const decision = ctx.checkService.decide(groupTarget(g.id), g);
      if (decision.eligible) results.set(g, null);
      else if (decision.failed.length) results.set(g, "failure");
      else results.delete(g);
    }
    if (results.has(g) && !results.get(g)) {
      group.step(g, "pass");
      g.passedAt = ctx.now;
      ctx.dirty = true;
      ctx.note?.("queue", "checked", { target: entry.id, ref: ["group", g.id], cause: g.cause });
    } else if (results.has(g) || g.expires <= ctx.now) {
      const reason = results.get(g) === "cancelled" ? "cancelled" : results.has(g) ? "failure" : "timeout";
      remove(ctx, entry, reason, "Queue", new Set(results.keys()));
      break;
    }
  }
}

export function front(ctx) {
  const s = ctx.integration, config = ctx.config.mergeQueue;
  let k = 0;
  while (k < config.maxMerge && s.groups[k]?.phase === "green") k++;
  return { k, deadline: s.fill ? s.fill.since + config.fillMinutes * 60 : null };
}
function fill(ctx) {
  const s = ctx.integration;
  if (s.groups[0]?.phase !== "green") s.fill = null;
  else if (!s.fill) {
    s.fill = { firstSeq: s.queue[0].seq, since: ctx.now };
    ctx.note?.("queue", "filling", { target: s.queue[0].id });
  }
}
export function integrate(ctx, ready, land, covered, canLand) {
  const s = ctx.integration;
  recheck(ctx, ready);
  fill(ctx);
  const { k, deadline } = front(ctx);
  if (k && (k >= ctx.config.mergeQueue.minMerge || ctx.now >= deadline)) {
    const batch = [];
    for (const entry of s.queue.slice(0, k)) {
      const p = ctx.items.get(entry.id);
      if (covered(p) && batch.some(prior => overlap(ctx, prior, p)?.seconds)) break;
      if (batch.length && !canLand([...batch.map(p => p.id), p.id])) break;
      batch.push(p);
    }
    const n = batch.length;
    const committed = s.groups.splice(0, n);
    for (const g of committed) group.step(g, "commit");
    s.queue.splice(0, n);
    s.stats.landed += n;
    s.stats.pushes++;
    s.fill = null;
    s.baseVersion++;
    for (const g of s.groups) {
      g.prefix = g.prefix.slice(n);
      g.baseVersion = s.baseVersion;
    }
    land(batch, committed.map(g => groupTarget(g.id)));
    for (const g of committed) ctx.checkService?.retire(groupTarget(g.id));
    recheck(ctx, ready);
    fill(ctx);
    if (s.fill) ctx.nextChoice = ctx.now + 1;
  }
  dispatch(ctx);
}
export function queueWake(ctx) {
  const { groups, fill } = ctx.integration;
  for (const g of groups) if (g.phase !== "green") ctx.wake = Math.min(ctx.wake, g.expires, g.settled ? Infinity : g.run?.due ?? Infinity);
  if (fill) ctx.wake = Math.min(ctx.wake, Math.max(ctx.now + 1, front(ctx).deadline));
}

export function validateQueue(ctx, validBuild) {
  const s = ctx.integration, config = ctx.config.mergeQueue;
  if (!config) {
    if (s != null) fail("Unexpected saved merge queue");
    return;
  }
  const invalid = () => fail("Invalid saved merge queue");
  const count = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => whole(v, min, max, "saved merge queue");
  count(s?.baseVersion);
  count(s.nextGroup, 1);
  count(s.nextEntry, 1);
  const heads = new Set(), seqs = new Set(), ids = new Set();
  const actor = value => typeof value === "string" && value.length <= 120;
  if (![s.queue, s.requests, s.groups, s.latches].every(Array.isArray) || s.queue.length > 100 ||
      s.groups.length > s.queue.length || s.groups.filter(g => g.phase !== "green").length > config.buildConcurrency ||
      s.queue.length > 1 && s.queue.some(e => e.sourceRefs)) invalid();
  for (const e of [...s.queue, ...s.requests]) {
    const p = ctx.items.get(e.id), pull = ctx.model.byId.get(e.id);
    if (!p || !protectedPull(ctx.model, pull) || !actor(e.by) || !same(e.H, H(p)) || seqs.has(e.seq) || heads.has(p.key) ||
        (pull.sourceMerge ? !sameRefs(pull.sourceMerge, e.sourceRefs) : e.sourceRefs != null)) invalid();
    seqs.add(e.seq);
    heads.add(p.key);
    count(e.seq, 1, s.nextEntry - 1);
    count(e.risk, 0, 14);
    count(e.requestedAt, p.opened, ctx.now);
    if (s.queue.includes(e)) count(e.admittedAt, e.requestedAt, ctx.now);
    else if ("admittedAt" in e) invalid();
  }
  if (s.requests.some((e, i) => i && e.seq <= s.requests[i - 1].seq)) invalid();
  for (const l of s.latches) {
    const p = [...ctx.items.values()].find(p => same(H(p), l.H));
    if (!p || heads.has(p.key) || !actor(l.by) || !Object.hasOwn(s.stats.evictions, l.reason)) invalid();
    heads.add(p.key);
    count(l.at, p.opened, ctx.now);
  }
  for (const [i, g] of s.groups.entries()) {
    if (g.run?.specifications) validateSpecificationTree(g.run.specifications);
    const entries = s.queue.slice(0, i + 1), seq = g.id?.[2];
    count(seq, 1, s.nextGroup - 1);
    count(g.sentAt, s.queue[i].admittedAt, ctx.now);
    const suite = suiteFor(ctx, entries);
    if (ids.has(seq) || !same(g.id, [ctx.model.name, ctx.model.branch.label, seq]) ||
        g.baseVersion !== s.baseVersion || g.tailSeq !== s.queue[i].seq || !same(g.prefix, entries.map(e => e.H)) ||
        g.expires !== g.sentAt + config.timeoutMinutes * 60 || g.phase !== "green" && g.expires < ctx.now ||
        !same(g.requiredChecks, ctx.model.byId.get(s.queue[i].id).requiredChecks) ||
        g.phase === "green" && (g.passedAt > g.expires || g.requiredChecks && !ctx.checkService.decide(groupTarget(g.id), g).eligible) ||
        (suite ? !validBuild(g.run, g.phase === "green" || g.settled) || g.run.attempt || g.run.queuedAt !== g.sentAt ||
          g.run.build !== suite.build || g.run.test !== suite.test ||
          (g.phase === "green" ? g.passedAt < g.run.due :
            g.phase !== (g.run.start == null ? "queued" : "running") || g.passedAt != null) :
          (g.requiredChecks ? !g.settled || !["running", "green"].includes(g.phase) : g.phase !== "missing") || g.run != null)) invalid();
    ids.add(seq);
  }
  if (!!s.fill !== (s.groups[0]?.phase === "green") || s.fill && s.fill.firstSeq !== s.queue[0].seq) invalid();
  if (s.fill) count(s.fill.since, s.groups[0].passedAt, ctx.now);
  for (const key of ["requested", "removed", "landed", "pushes", "rebuilds"]) count(s.stats?.[key]);
  let evicted = 0;
  for (const [reason, n] of Object.entries(s.stats.evictions)) {
    if (!["timeout", "failure", "cancelled", "ineligible", "manual", "conflict", "replaced"].includes(reason)) invalid();
    evicted += count(n, 1);
  }
  if (s.stats.removed !== evicted || s.stats.requested !== s.nextEntry - 1 || s.stats.requested !== s.queue.length + s.requests.length +
      s.stats.removed + s.stats.landed || s.stats.pushes > s.stats.landed) invalid();
}
