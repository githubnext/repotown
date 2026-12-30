import { ENGINES } from "../catalog.js";
import { checksAllowMerge } from "../actions.js";
import { fail } from "../util.js";
import { compare, freeze } from "./manifest.js";
import { needsRepair, seat } from "./board.js";
import { front } from "./integration.js";
import { protectedPull } from "./settings.js";
import { H, runs, runnerTotals, same } from "./runners.js";
import { reviewRequirements } from "./review-requirements.js";

const caps = { items: 128, runs: 128, groups: 100, rows: 32 };
const bytes = new TextEncoder();
const count = n => Number.isSafeInteger(n) && n >= 0;
const openPull = e => e.kind === "pull" && (e.state === "open" || e.state === "draft");

function stock(ctx, active = runs(ctx)) {
  const s = ctx.integration, pending = ctx.airport?.pending;
  let open = 0, agentDrafts = 0, agentUnreviewed = 0, humanSeats = 0, humanClaims = 0;
  for (const e of ctx.model.entities) if (openPull(e)) {
    const agent = ENGINES.includes(e.author);
    if (e.state === "draft") { if (agent) agentDrafts++; continue; }
    open++;
    const p = ctx.items.get(e.id);
    if (!p?.managed) continue;
    if (agent && p.firstHumanAt == null) agentUnreviewed++;
    humanSeats += reviewRequirements(p).outstanding;
  }
  for (const j of ctx.jobs.values()) if (j.action === "review") humanClaims++;
  const ciQueued = active.filter(r => r.start == null).length;
  const green = s?.groups.filter(g => g.phase === "green").length ?? null;
  const { available, reserved, paid, expired } = ctx.payroll;
  return { open, agentDrafts, agentUnreviewed, humanSeats, humanClaims, ciQueued, ciRunning: active.length - ciQueued,
    requests: s?.requests.length ?? null, entries: s?.queue.length ?? null, building: s ? s.groups.length - green : null,
    green, batches: s ? Number(!!s.fill) : null, deployBatches: pending ? Number(pending.ordinary > 0) : null,
    deployRequests: pending?.ordinary ?? null, emergency: pending?.emergency ?? null, available, reserved, paid, expired };
}

export function validatePipeline(ctx, log) {
  if (!ctx.config.explain) {
    if (log) fail("Unexpected saved explanation");
    return;
  }
  const invalid = () => fail("Invalid saved explanation");
  if (!Array.isArray(log?.rows) || log.rows.length > 256 || !count(log.evicted) ||
      log.nextSeq !== log.evicted + log.rows.length + 1 || !count(log.serial) || !log.serial ||
      !count(log.at) || log.at > ctx.now || !log.blockers || !log.stock || !count(log.budgetRefusals) ||
      log.exhaustedAt !== null && (!count(log.exhaustedAt) || log.exhaustedAt > ctx.now)) invalid();
  const current = stock(ctx), keys = Object.keys(current);
  let prior, time = 0;
  for (const [i, row] of log.rows.entries()) {
    if (row.seq !== log.evicted + i + 1 || !count(row.at) || row.at < time || row.at > ctx.now ||
        row.cause != null && (!count(row.cause) || !row.cause || row.cause >= row.seq) ||
        typeof row.kind !== "string" || typeof row.outcome !== "string" || !row.before || !row.delta ||
        Object.keys(row.delta).some(k => !keys.includes(k) || !Number.isSafeInteger(row.delta[k])) ||
        row.reset && Object.keys(row.delta).length) invalid();
    const next = {};
    for (const k of keys) {
      const value = row.before[k];
      if (prior && prior[k] !== value || value !== null && !count(value) || value === null && k in row.delta) invalid();
      next[k] = row.reset ? row.reset[k] : value === null ? null : value + (row.delta[k] ?? 0);
      if (next[k] !== null && !count(next[k])) invalid();
    }
    prior = next;
    time = row.at;
  }
  for (const owner of [...ctx.jobs.values(), ...runs(ctx), ...ctx.integration?.queue ?? [],
    ...ctx.integration?.requests ?? [], ...ctx.integration?.groups ?? []]) {
    if (owner.cause != null && (!count(owner.cause) || !owner.cause || owner.cause >= log.nextSeq)) invalid();
  }
  if (prior && keys.some(k => prior[k] !== log.stock[k]) ||
      keys.some(k => !["deployBatches", "deployRequests", "emergency"].includes(k) && log.stock[k] !== current[k])) invalid();
  ctx.explanation = log;
}

export function attachPipeline(ctx, host) {
  ctx.airport = host.production;
  if (!ctx.config.explain) return;
  ctx.awaitsAdoption = host.awaitsAdoption;
  const log = ctx.explanation ??= { serial: 0, nextSeq: 1, rows: [], evicted: 0, blockers: {}, stock: stock(ctx),
    exhaustedAt: ctx.payroll.available ? null : ctx.now, budgetRefusals: 0 };
  ctx.lastPeriod = ctx.payroll.period;
  ctx.note = (kind, outcome, detail = {}) => {
    const before = log.stock, next = stock(ctx), delta = {};
    if (!next.available) log.exhaustedAt ??= ctx.now;
    if (kind === "rule" && detail.gate?.reason === "Not enough payroll") log.budgetRefusals++;
    const reset = Object.keys(before).some(key => (before[key] === null) !== (next[key] === null));
    if (!reset) for (const key of Object.keys(before)) if (before[key] !== next[key]) delta[key] = next[key] - before[key];
    const p = ctx.items.get(detail.target);
    const row = { seq: log.nextSeq++, at: ctx.now, kind, outcome, ...detail,
      ...(p && { episode: p.episode, head: p.head }), before, delta, ...(reset && { reset: next }) };
    log.stock = next;
    log.rows.push(row);
    if (log.rows.length > 256) { log.rows.shift(); log.evicted++; }
    return row.seq;
  };
  const restart = !same(log.stock, stock(ctx));
  if (restart) ctx.note("production", "restart");
  samplePipeline(ctx, !restart);
}

export function observeProduction(ctx, state) {
  ctx.airport = state;
  ctx.note?.("production", state ? "productionSample" : "restart", { productionAt: state?.at ?? null });
}

function itemRow(ctx, e, positions) {
  const p = ctx.items.get(e.id), managed = !!p?.managed, position = positions.get(e.id) ?? null;
  const waits = [], owner = ctx.jobs.get(seat("review", e.id))?.owner ?? null;
  if (!p) waits.push("draft");
  else {
    if (managed && needsRepair(p, e)) waits.push("repair");
    if (!checksAllowMerge(e)) waits.push("ci");
    if (managed ? !p.H || reviewRequirements(p).needed || p.botState === "pending" : e.review !== "approved") waits.push("review");
    if (e.stack.conflict || e.sourceMerge?.problem) waits.push("stack");
    if (ctx.awaitsAdoption(e.id, H(p))) waits.push("adoption");
    if (ctx.integration && protectedPull(ctx.model, e)) waits.push("integration");
  }
  const stage = waits[0] ?? "ready";
  const s = ctx.integration, g = position && s.groups[position - 1];
  const reason = stage === "integration" ? g?.phase === "missing" ? "Missing merge_group checks" :
    g?.phase ?? (position ? "Rebuilding" : s.requests.some(r => r.id === e.id) ? "Waiting for build credit" :
      s.latches.find(l => same(l.H, H(p)))?.reason ?? "Waiting for queue request") :
    stage === "review" && p?.botState === "pending" ? "Waiting for bot comment" :
      stage === "review" && p?.offerAt > ctx.now ? "Waiting for first review offer" :
      stage === "ready" ? null : `Waiting for ${stage}`;
  return { repo: e.repo || ctx.model.name, id: e.id, episode: p?.episode ?? null, head: p?.head ?? null,
    opened: p?.opened ?? null, route: p?.route ?? null, humanGoal: p?.humanGoal ?? null, votes: managed ? p.votes.length : null,
    checks: e.checks || null, stage, waits, reason, owner, position };
}

function bound(sample) {
  for (const [key, max] of Object.entries(caps)) {
    const list = sample[key];
    sample.omitted[key] = Math.max(0, list.length - max);
    sample[key] = key === "rows" ? list.slice(-max) : list.slice(0, max);
  }
  for (;;) {
    sample.firstSeq = sample.rows[0]?.seq ?? null;
    sample.lastSeq = sample.rows.at(-1)?.seq ?? null;
    sample.limited = Object.values(sample.omitted).some(Boolean);
    const over = bytes.encode(JSON.stringify(sample)).length - 128 * 1024;
    if (over <= 0) return;
    let left = over;
    for (const key of ["rows", "runs", "groups", "items"]) {
      while (sample[key].length && left > 0) {
        const row = key === "rows" ? sample.rows.shift() : sample[key].pop();
        left -= bytes.encode(JSON.stringify(row)).length + 1;
        sample.omitted[key]++;
      }
    }
    if (left === over) fail("Pipeline totals exceed public sample limit");
  }
}

export function samplePipeline(ctx, restoring = false) {
  const log = ctx.explanation;
  if (!log) return;
  const s = ctx.integration, active = runs(ctx), gauges = stock(ctx, active);
  if (!same(log.stock, gauges)) ctx.note("world", "external");
  const positions = new Map(s?.queue.map((e, i) => [e.id, i + 1]));
  const items = ctx.model.entities.filter(openPull).sort((a, b) => compare(a.id, b.id)).map(e => itemRow(ctx, e, positions));
  const targets = new Map();
  for (const p of ctx.items.values()) if (p.ci) targets.set(p.ci, p.id);
  for (const j of ctx.jobs.values()) if (j.ci) targets.set(j.ci, j.target);
  const groups = s?.groups.map(({ id, phase, sentAt, expires, run }, i) => {
    const tail = s.queue[i].id;
    if (run) targets.set(run, tail);
    return { id, tail, position: i + 1, phase, sentAt, expires };
  }) ?? [];
  const { buildConcurrency = null, minMerge = null, maxMerge = null } = ctx.config.mergeQueue ?? {};
  const { k, deadline } = s ? front(ctx) : { k: null, deadline: null };
  const { arrivals, submissions, merges, closed, replaced, changes, reviews, reviewSeconds, repairs, botPosts,
    botReadSeconds, botAccepted, botDropped, botDeferred, botUndeliverable, retries, ciDebtSeconds, collisions, collisionSeconds } = ctx.stats;
  const airport = ctx.airport;
  const labor = [...ctx.minds.values()].map(m => m.totals);
  const reviewers = new Map();
  for (const r of ctx.receipts) reviewers.set(r.owner, (reviewers.get(r.owner) ?? 0) + 1);
  const oldest = rows => rows.length ? Math.min(...rows) : null;
  const queued = active.filter(r => r.start == null);
  const pending = s && [...s.queue, ...s.requests];
  const riskSince = high => {
    const times = pending.filter(e => (e.risk >= 4) === high).map(e => e.requestedAt).sort((a, b) => b - a);
    return times[Math.ceil(.9 * times.length) - 1] ?? null;
  };
  const totals = { arrivals, submissions, merges, closed, replaced, changes, reviews, reviewSeconds, repairs, botPosts,
    botReadSeconds, botAccepted, botDropped, botDeferred, botUndeliverable, retries, ciDebtSeconds, collisions, collisionSeconds,
    oldestOpenAt: oldest(items.flatMap(row => row.opened == null ? [] : [row.opened])),
    oldestQueuedAt: oldest(queued.map(r => r.queuedAt)),
    budgetRefusals: log.budgetRefusals, exhaustedAt: log.exhaustedAt,
    recoverySeconds: labor.reduce((sum, t) => sum + t.recovering, 0),
    reviewerConcentration: ctx.receipts.length ? [...reviewers.values()].reduce((sum, n) =>
      sum + (n / ctx.receipts.length) ** 2, 0) : null,
    runners: runnerTotals(ctx, active), queue: s ? { ...s.stats, oldestRequestAt: s.requests[0]?.requestedAt ?? null,
      lowRiskP90Since: riskSince(false), highRiskP90Since: riskSince(true),
      landedPerPush: s.stats.pushes ? s.stats.landed / s.stats.pushes : null } : null,
    unsubmitted: [...ctx.items.values()].filter(p => p.kind === "issue" && !ctx.linked.has(p.id)).length,
    sessions: [...ctx.jobs.values()].filter(j => j.action === "delegate").length,
    unreviewed: Object.fromEntries(["human", "mixed", "none", "bot"].map(route => [route, items.filter(row =>
      row.route === route && ctx.items.get(row.id).firstHumanAt == null && ENGINES.includes(ctx.model.byId.get(row.id).author)).length])),
    production: airport ? { ...airport.pending, freeze: !!airport.freeze, failed: airport.metrics.failed,
      meanLeadHours: airport.delivery.meanLeadHours, onCall: airport.owner } : null };
  const sample = { version: 1, serial: log.serial + 1, at: ctx.now, productionAt: airport?.at ?? null, stock: gauges,
    limits: { slots: ctx.config.runnerSlots ?? null, buildConcurrency, minMerge, maxMerge, k, fillDeadline: deadline,
      missing: s ? groups.filter(g => g.phase === "missing").length : null },
    totals, items, groups, runs: active.map(r => ({ serial: r.serial, kind: r.kind, target: targets.get(r) ?? r.target,
      queuedAt: r.queuedAt, start: r.start ?? null, due: r.due ?? null })),
    rows: log.rows, evicted: log.evicted, omitted: {}, limited: false };
  bound(sample);
  const key = JSON.stringify({ ...sample, serial: 0, at: 0 });
  if (key === ctx.sampleKey) return;
  ctx.sampleKey = key;
  if (!restoring || !log.serial) {
    log.serial++;
    log.at = ctx.now;
  }
  sample.serial = log.serial;
  sample.at = log.at;
  ctx.pipeline = freeze(structuredClone(sample));
  if (!restoring) ctx.emit("pipeline:changed", { serial: log.serial });
}
