import { continuation } from "../../public/cracktro/studies/continuation-model.js";
import { eventUniform, seedFor } from "../../public/forecast/sampling.js";
import { sum } from "../policy/statistics.mjs";
import { classes, ingest } from "./receipts.mjs";
import { boundary } from "./reconstruction.mjs";

export const horizons = [24, 168, 672, 2016];
export const enterprises = [8121, 8122, 8123, 8124];
const week = 168;
const maintenance = i => ["maintenance", "remediation"].includes(i.kind);

// Draw only into a private continuation. Unknown fields stay absent from
// reconstructed history, including whether a run-only workflow is still live.
export function portfolioDraw(state, draw) {
  const people = draw.actors.filter(a => !["agent", "bot"].includes(a.kind));
  const assets = [];
  for (const a of Object.values(state.inventory)) {
    const u = name => eventUniform(draw.seed, "portfolio", a.id, name);
    if (a.installed === false || !a.history || a.installed == null &&
        (!a.runs.length || u("live") >= 1 / (1 + (state.origin - a.runs.at(-1)) / (4 * week)))) continue;
    const local = people.filter(p => p.eligible.includes(a.repo) || Object.hasOwn(p.repos, a.repo));
    const pool = local.length ? local : people;
    const known = draw.actorMap?.[a.owner] ?? a.owner;
    const owner = people.some(p => p.id === known) ? known : pool[Math.floor(u("owner") * pool.length)]?.id ?? "default-0";
    const pending = draw.items.find(i => maintenance(i) && i.links.includes(a.id));
    const failures = a.failures ?? 0, runs = Math.max(failures, a.usage ?? 0);
    const debt = a.debt ?? (pending || u("debt") < (1 + failures) / (runs + 2) ? 120 : 0);
    const created = -Math.floor((state.origin - (a.created ?? a.history[0].at)) / week);
    assets.push({ id: a.id, repo: a.repo, owner, kind: a.assetKind ?? (u("kind") < .5 ? "actions" : "script"),
      dependencies: a.pins ?? (u("runtime") < .7 ? { runtime: "1.0.0" } : { tool: "1.0.0" }),
      configuration: a.configuration ?? 1 + Math.floor(2 * u("config")), implementation: a.implementation ?? 2,
      documentation: a.documentation ?? u("docs") < (a.maintenance.length ? .8 : .5),
      runs, requests: runs, failures, confidence: (runs + 1 - failures) / (runs + 2), maintenanceHours: a.maintenanceHours ?? 0,
      lastUsed: a.runs.length ? -Math.floor((state.origin - a.runs.at(-1)) / week) : null,
      created, debt, backlog: debt ? [{ cause: "carry", minutes: debt, week: 0 }] : [], pending: pending?.id ?? null });
  }
  const automationShare = Object.fromEntries(draw.repos.map(repo => {
    const offered = Object.values(state.items).filter(i => i.repo === repo && ["issue", "external"].includes(i.kind) && i.created != null);
    return [repo, offered.length ? offered.filter(i => i.automated).length / offered.length : 1];
  }));
  const uncertainInventory = Object.values(state.inventory).some(a => a.history && a.installed == null);
  return { ...draw, assets, automationShare, uncertainInventory };
}

// Resample whole observed calendar revisions, not a downward adjustment of
// service capacity. An announced change overrides sampled availability.
export function evolvingSchedule(prefix, initial, fixed, horizon, seed) {
  const rows = [...fixed];
  for (const p of initial.actors) {
    const history = prefix.events.filter(e => e.type === "calendar" && (initial.actorMap?.[e.actor] ?? e.actor) === p.id);
    if (history.length < 2) continue;
    for (let t = week; t < horizon; t += week) {
      const at = initial.origin + t;
      if (fixed.some(e => e.type === "calendar" && (initial.actorMap?.[e.actor] ?? e.actor) === p.id && e.at <= at)) break;
      const index = Math.floor(eventUniform(seed, "calendar", p.id, t) * history.length);
      rows.push({ type: "calendar", at, actor: p.id, calendar: history[index].calendar });
    }
  }
  return rows.sort((a, b) => a.at - b.at);
}

function scenario(seed, weeks, count, demo = false) {
  const repo = "studio", actors = [], events = [], incoming = [];
  const u = (...args) => eventUniform(seed, "fixture", ...args);
  for (let i = 0; i < (demo ? 2 : 4); i++) {
    const id = `human-${i}`, teams = ["engineering"];
    const base = { repo, actor: id, object: id, actorType: "person", at: 0 };
    events.push({ ...base, type: "join", team: teams[0], kind: "team" },
      { ...base, type: "responsible", kind: "actor" });
    for (let w = 0; w < weeks; w++) {
      const offset = demo ? 0 : Math.floor(5 * u("shift", i, w));
      const calendar = Array.from({ length: week }, (_, h) => h < 120 && (h + offset) % 24 < 8);
      events.push({ ...base, type: "calendar", kind: "calendar", calendar, at: w * week });
      if (!w) actors.push({ id, kind: "person", teams, repos: { [repo]: 1 }, eligible: [repo], calendar });
    }
  }
  const assets = Array.from({ length: count }, (_, i) => ({ id: `asset-${i}`, repo, owner: actors[i % actors.length].id,
    kind: i === 0 ? "agentic" : "actions", dependencies: { runtime: "1.0.0", action: "1.0.0", tool: "1.0.0" },
    created: -1, configuration: 2, implementation: 4, documentation: true, debt: 0, backlog: [] }));
  for (const a of assets) events.push({ at: 0, type: "install", kind: "automation", repo, object: a.id,
    owner: a.owner, assetKind: a.kind, pins: a.dependencies, configuration: a.configuration,
    implementation: a.implementation, documentation: true, debt: 0 });
  events.push({ at: 0, type: "capacity", kind: "runner", object: "pool", repo, capacity: 1 },
    { at: 0, type: "policy", kind: "policy", object: "review", repo, approvals: 1 });
  for (let d = 0; d < weeks * 7; d++) {
    const n = d % 7 < 5 ? 4 + Math.floor(3 * u("load", d)) : 1;
    for (let i = 0; i < n; i++) incoming.push({ repo, kind: "issue", type: "arrive", id: `task-${d}-${i}`,
      at: d * 24 + Math.floor(18 * u("hour", d, i)) });
  }
  const initial = { version: 1, origin: 0, actors, repos: [repo], capacity: 1, assets, policies: {}, items: [],
    automationShare: { [repo]: .25 + .1 * count },
    automation: demo ? [] : [repo] };
  const options = { maintenance: true, feedback: true, installation: true, service: 2,
    environmentRates: { churn: 55, evolution: 48 },
    schedule: events.filter(e => e.type === "calendar" && e.at > 0 && !demo) };
  return { initial, incoming, events, options };
}

export function syntheticPanel(seed, reveal = false) {
  const origins = [4 * week, 16 * week], end = 28 * week;
  const { initial, incoming, events, options } = scenario(seed, 28, 2 + seed % 4);
  const until = reveal ? end : origins.at(-1);
  const run = continuation(initial, incoming, options, seedFor(seed, "truth"));
  for (let t = 0; t < until; t++) run.step();
  for (const e of run.evidence()) {
    const [root, ...links] = e.objects;
    events.push({ ...e, kind: root.kind, object: root.id, links,
      actorType: e.actor === "automation" ? "agent" : "person" });
  }
  // The conditional projection beyond the last origin contains only intake.
  const projected = incoming.filter(i => i.at >= until).map(i => ({ ...i, object: i.id }));
  const coverage = [{ repo: initial.repos[0], start: 0, end, status: "complete", types: Object.values(classes).flat() }];
  // The event key breaks ties in effective order. It must not depend on how
  // many protected events were present when we projected the external intake.
  const store = ingest([{ source: "enterprise", observedAt: 0, coverage, events: [...events, ...projected].map((e, i) =>
    ({ ...e, eventId: e.type === "arrive" ? "entry" : `event-${i}`, observedAt: e.at })) }], "synthetic-adequacy-panel");
  return { store, plan: boundary(), start: 0, end, origins, horizons, source: "synthetic" };
}

export function demonstration() {
  const seed = 719;
  const runs = [1, 5, 0].map(count => {
    const { initial, incoming, options } = scenario(seed, 12, count, true);
    return continuation(initial, incoming, { ...options, firstReview: week, maintenance: count > 0 }, seed);
  });
  const rows = [];
  for (let w = 0; w <= 12; w++) {
    const [lean, busy, forecast] = runs.map(run => {
      if (w) for (let h = 0; h < week; h++) run.step();
      const events = run.evidence();
      const product = events.filter(e => e.type === "complete" && !maintenance(e.objects[0])).length;
      return { product, value: 10 * product, maintenance: events.filter(e => e.type === "arrive" && maintenance(e.objects[0])).length,
        debt: sum(run.lifecycles.map(l => l.measures().debt)) };
    });
    rows.push({ week: w, lean, busy, forecast });
  }
  return { rows };
}
