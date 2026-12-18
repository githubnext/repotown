import { inflateRawSync } from "node:zlib";
import { fields, whole } from "../../src/engine/playbooks/manifest.js";
import { digest } from "./data.mjs";
import { timestamp } from "./history.mjs";
import { counts, mean, sum } from "./statistics.mjs";

const hour = 3600000, week = 168;
export const personas = ["author", "reviewer", "mixed", "unknown"];
const deadlines = [8, 24, 48];
const decisive = state => ["APPROVED", "CHANGES_REQUESTED"].includes(state);
const key = value => typeof value === "string" && value.trim() && value.length <= 256;

// Replay v1 has no reliable dated closing references or human/bot classification.
// Only use it to condition on PR arrivals, never to infer coding events.
export async function replayHistory(file, options) {
  fields(options, ["town", "development", "split", "humans", "bots", "opened"], "replay");
  const { town = 0, development, split, humans = [], bots = [], opened = {} } = options;
  if (![humans, bots].every(list => Array.isArray(list) && list.every(key)) || humans.some(id => bots.includes(id)))
    throw new Error("Expected disjoint human and bot aliases");
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const meta = db.prepare("SELECT version, since, until FROM replay").get();
    const row = db.prepare("SELECT baseline FROM towns WHERE id = ?").get(whole(town, 0, 100000, "town"));
    if (meta?.version !== 1 || !(row?.baseline instanceof Uint8Array)) throw new Error("Expected one replay v1 town");
    const events = [], iso = ms => new Date(ms).toISOString();
    for (const [id, pull] of JSON.parse(inflateRawSync(row.baseline).toString())) {
      if (!id.startsWith("pulls/") || !["open", "draft"].includes(pull.state)) continue;
      if (!opened[pull.id] || timestamp(opened[pull.id]) >= Number(meta.since))
        throw new Error("Supply replay.opened dates for open baseline PRs or mine an earlier window");
      events.push({ id: `prior:${id}`, item: pull.id, at: opened[pull.id], verb: "pull", actorKind: "unknown", draft: pull.state === "draft",
        ...(["approved", "changes"].includes(pull.review) && { priorReview: pull.review }) });
    }
    for (const r of db.prepare("SELECT at, seq, actor, target, action, ops FROM activity WHERE town = ? AND at < ? ORDER BY at, seq")
      .iterate(town, meta.until)) {
      const item = String(r.target), actor = String(r.actor || "");
      const op = JSON.parse(String(r.ops)).find(o => o.key === `pulls/${item}`);
      if (!op) continue;
      const { state, review } = op.value;
      const event = { at: iso(r.at), id: String(r.seq), item, ...(actor && { actor,
        actorKind: bots.includes(actor) || actor.startsWith("copilot-") ? "bot" : humans.includes(actor) ? "human" : "unknown" }) };
      if (op.op === "put") events.push({ ...event, verb: "pull", draft: state === "draft" });
      else if (r.action === "review" && ["approved", "changes"].includes(review))
        events.push({ ...event, verb: "review", state: review === "approved" ? "APPROVED" : "CHANGES_REQUESTED" });
      else if (state) events.push({ ...event, verb: { merged: "merge", closed: "close", open: "open", draft: "draft" }[state] });
    }
    return { start: iso(meta.since), development, split, asOf: iso(meta.until), streams: ["pull", "review", "close", "merge"], events };
  } finally {
    db.close();
  }
}

export function normalizeHistory(input) {
  fields(input, ["start", "development", "split", "asOf", "streams", "events", "through"], "history");
  const { streams, events, through = [] } = input;
  if (!Array.isArray(streams) || !["pull", "review", "close", "merge"].every(s => streams.includes(s)) ||
      streams.some(s => !["issue", "pull", "review", "close", "merge"].includes(s)) || !Array.isArray(events) || !Array.isArray(through))
    throw new Error("Declare complete pull, review, close and merge streams and supply events");
  const coding = streams.includes("issue");
  const [start, development, split, ...ends] = [input.start, input.development, input.split, input.asOf, ...through].map(timestamp);
  const boundaries = [start, development, split, ...ends];
  for (let i = 1; i < boundaries.length; i++) {
    const hours = (boundaries[i] - boundaries[i - 1]) / hour;
    if (hours < 48 || hours > 24 * 366 || !Number.isInteger(hours * 4))
      throw new Error("Expected chronological windows of 48 hours to one year in quarter-hour increments");
  }
  const seen = new Map(), actors = new Map(), items = new Map(), rows = [];
  let arrivals = 0, outcomes = 0;
  let duplicates = 0;
  for (const e of events) {
    fields(e, ["id", "at", "verb", "actor", "actorKind", "item", "issue", "external", "state", "draft", "priorReview"], "event");
    if (!key(e.id) || !key(e.item)) throw new Error("Expected source event ID and item key");
    const hash = digest(e);
    if (seen.has(e.id)) {
      if (seen.get(e.id) !== hash) throw new Error("Conflicting duplicate event ID");
      duplicates++;
      continue;
    }
    seen.set(e.id, hash);
    const at = timestamp(e.at);
    if (at >= ends.at(-1)) throw new Error("Event outside observation end");
    rows.push({ ...e, at });
  }
  // Allocate opaque indices only in chronological order. Later identities never
  // shift earlier slots. Neither source keys nor replay aliases leave this adapter.
  const timeline = rows.sort((a, b) => a.at - b.at).map(e => {
    const { verb, actorKind = "unknown", state } = e;
    if (!["human", "bot", "unknown"].includes(actorKind) || (e.actor !== undefined || actorKind !== "unknown") && !key(e.actor))
      throw new Error("Invalid actor or actor kind");
    if (e.actor && !actors.has(e.actor)) actors.set(e.actor, { id: actors.size, kind: actorKind });
    if (e.actor && actors.get(e.actor).kind !== actorKind) throw new Error("Conflicting actor classifications");
    const actor = actorKind === "human" ? actors.get(e.actor).id : null;
    if (verb === "issue" || verb === "pull") {
      if (!streams.includes(verb) || items.has(e.item)) throw new Error("Unexpected or duplicate item opening");
      // Endogenous PRs must not change the IDs (and random draws) of later inputs.
      items.set(e.item, { id: e.issue ? `linked-${outcomes++}` : `input-${arrivals++}`, kind: verb, open: true });
    }
    const item = items.get(e.item);
    if (!item || !["issue", "pull", "review", "request", "merge", "close", "open", "draft"].includes(verb) ||
        item.kind !== "pull" && !["issue", "close", "open"].includes(verb))
      throw new Error("Expected a supported event on an already opened item");
    if (verb === "review" && !decisive(state) && !["COMMENTED", "DISMISSED", "PENDING"].includes(state))
      throw new Error("Unknown review state");
    if (["draft", "external"].some(k => k in e && (verb !== "pull" || typeof e[k] !== "boolean")) ||
        "priorReview" in e && (verb !== "pull" || e.at >= start || !["approved", "changes"].includes(e.priorReview)))
      throw new Error("Invalid PR opening metadata");
    if (state !== undefined && verb !== "review") throw new Error("Only reviews carry a verdict");
    const issue = items.get(e.issue);
    if ("issue" in e && (verb !== "pull" || issue?.kind !== "issue" || !issue.open || e.external || e.draft) ||
        coding && verb === "pull" && !issue && !e.external)
      throw new Error("Coding fits require a dated issue link at non-draft PR creation or explicit external:true");
    if (verb === "close" || verb === "merge") item.open = false;
    if (verb === "open") item.open = true;
    return { at: e.at, verb, item: item.id, actor, actorKind, issue: issue?.id, state, draft: e.draft, priorReview: e.priorReview };
  });
  return { start, development, split, ends, actions: coding ? ["code", "review"] : ["review"], timeline, duplicates, actors };
}

// Both historical and simulated observations use exactly the same cohorts.
export function observations(events, hours) {
  const items = new Map(), responses = [], merges = [], queue = {};
  let next = 0;
  for (let day = 1; day <= Math.ceil(hours / 24); day++) {
    const end = Math.min(hours, day * 24);
    while (next < events.length && events[next].at < end) {
      const e = events[next++];
      if (e.verb === "issue" || e.verb === "pull") {
        items.set(e.item, { ...e, open: true, first: e.priorReview || e.priorCode ? e : null });
      }
      const item = items.get(e.item);
      if (e.verb === "review" && decisive(e.state) || e.verb === "pull" && e.issue) {
        const target = e.issue ? items.get(e.issue) : item;
        if (e.verb === "review") item.priorReview = e.state === "APPROVED" ? "approved" : "changes";
        if (target && !target.first) {
          target.first = e;
          if (e.at >= 0) responses.push({ action: e.issue ? "code" : "review", target, event: e });
        }
      } else if (e.verb === "merge" || e.verb === "close") {
        item.open = false;
        if (e.verb === "merge" && e.at >= 0) merges.push(e.at);
      } else if (e.verb === "open" || e.verb === "draft") {
        item.open = true;
        item.draft = e.verb === "draft";
      }
    }
    const open = [...items.values()].filter(i => i.open);
    const waiting = open.filter(i => i.verb === "pull" && !i.first);
    queue[`queue.issues.${day}`] = open.filter(i => i.verb === "issue").length;
    queue[`queue.waiting.${day}`] = waiting.length;
    queue[`queue.stale.${day}`] = waiting.filter(i => end - i.at > 48).length;
  }
  return { items: [...items.values()], responses, merges, queue };
}

export function windowOf(history, start, end) {
  const hours = (end - start) / hour;
  const rows = history.timeline.filter(e => e.at < end).map(e => ({ ...e, at: (e.at - start) / hour }));
  const prior = observations(rows.filter(e => e.at < 0), 1).items.filter(i => i.open);
  const arrivals = rows.filter(e => e.at >= 0 && (e.verb === "issue" || e.verb === "pull" && !e.issue));
  const inputs = [...prior.map(({ first, open, ...row }) => ({
    ...row, ...(row.verb === "issue" && first && { priorCode: true }),
  })), ...arrivals];
  const events = rows.filter(e => e.at >= 0);
  const coverage = { events: events.length, actors: counts(events.map(e => e.actorKind)), arrivals: arrivals.length, backlog: prior.length };
  return { hours, inputs, events, coverage, observed: observations(rows, hours) };
}

export function profileRoster(history, limit) {
  const { events, observed } = windowOf(history, history.start, history.development);
  const ledger = new Map(), totals = { code: 0, review: 0 };
  const opened = new Map(observed.items.map(row => [row.item, row]));
  for (const e of events) {
    if (e.actor === null) continue;
    const action = e.issue ? "code" : e.verb === "review" && decisive(e.state) ? "review" : null;
    if (!action && e.verb !== "request") continue;
    if (!ledger.has(e.actor)) ledger.set(e.actor, { weeks: new Map(), seen: new Set(), code: 0, review: 0 });
    const person = ledger.get(e.actor), index = Math.floor(e.at / week);
    if (!person.weeks.has(index)) person.weeks.set(index, { days: new Set(), code: 0, review: 0, requests: 0, delays: [] });
    const row = person.weeks.get(index);
    if (!action) { row.requests++; continue; }
    const id = e.issue ?? e.item;
    if (person.seen.has(id)) continue;
    person.seen.add(id);
    person[action]++;
    totals[action]++;
    row[action]++;
    row.days.add(Math.floor(e.at / 24));
    const item = opened.get(id);
    if (item.first === e) row.delays.push(deadlines.find(h => e.at - item.at < h) ?? "later");
  }
  const mix = totals.review / (totals.code + totals.review || 1);
  const profiles = new Map();
  for (const [id, person] of ledger) {
    const n = person.seen.size;
    if (!n) continue;
    const weeks = [...person.weeks].map(([index, w]) => ({ ...w, index, days: w.days.size, delays: counts(w.delays) }));
    const share = (person.review + 5 * mix) / (n + 5);
    const distances = { mixed: Math.abs(share - .5), author: Math.abs(share - .1), reviewer: Math.abs(share - .9) };
    const ranked = Object.keys(distances).sort((a, b) => Math.round((distances[a] - distances[b]) * 1e12));
    const active = weeks.filter(w => w.days);
    const supported = n >= 5 && active.length >= 2;
    const first = sum(active.flatMap(w => Object.values(w.delays)));
    const features = supported ? {
      itemsPerActiveWeek: n / active.length, daysPerActiveWeek: mean(active.map(w => w.days)),
      ...(first >= 5 && { firstWithin8hPct: 100 * sum(active.map(w => w.delays[8] ?? 0)) / first }),
    } : null;
    profiles.set(id, { persona: supported && totals.code && totals.review ? ranked[0] : "unknown",
      n, weeks, features, distances, gap: distances[ranked[1]] - distances[ranked[0]] });
  }
  return allocateRoster(profiles, limit, []);
}

function allocateRoster(profiles, limit, rules) {
  const population = Math.min(limit, profiles.size || 1);
  const groups = counts([...profiles.values()].map(p => p.persona));
  const labels = [...personas, ...rules.flatMap(r => [r.lower, r.upper])];
  const shares = labels.map(persona => ({ persona, quota: population * (groups[persona] ?? 0) / (profiles.size || 1) }));
  if (!profiles.size) shares.find(s => s.persona === "unknown").quota = 1;
  const slots = shares.flatMap(s => Array(Math.floor(s.quota)).fill(s.persona));
  shares.sort((a, b) => b.quota % 1 - a.quota % 1);
  for (const s of shares) if (slots.length < population) slots.push(s.persona);
  slots.sort((a, b) => labels.indexOf(a) - labels.indexOf(b));
  const actors = new Map();
  for (const [actor, { persona }] of profiles) {
    const slot = slots.findIndex((p, i) => p === persona && !actors.has(i));
    if (slot >= 0 && population === profiles.size) actors.set(slot, actor);
  }
  return { profiles, actors, slots, groups, labels, rules, pooled: profiles.size > population,
    uncovered: Object.keys(groups).filter(p => !slots.includes(p)) };
}

export function personaInputs(roster, actions, disclosure) {
  const prompts = [];
  for (const group of personas) {
    const rows = [...roster.profiles.values()].filter(p => p.persona === group && p.features);
    if (rows.length < Math.max(4, disclosure)) continue;
    const thresholds = {};
    for (const metric of Object.keys(rows[0].features)) {
      const values = rows.map(p => p.features[metric]);
      if (!values.every(Number.isFinite)) continue;
      const threshold = Math.round(mean(values) * 100) / 100;
      const lower = values.filter(v => v < threshold).length;
      if (lower >= 2 && values.length - lower >= 2) thresholds[metric] = threshold;
    }
    if (!Object.keys(thresholds).length) continue;
    prompts.push({ group, actions, thresholds, contributors: rows.length,
      instruction: `Design two distinct NPC personas for this activity cohort. Choose one supplied metric that best distinguishes observable behavior.
Thresholds are cohort means. "lower" is below the threshold and "upper" is at or above it.
itemsPerActiveWeek counts distinct items acted on, daysPerActiveWeek counts active days, firstWithin8hPct measures the share of first responses before 8 hours.
Return only {"metric":"one key from thresholds","lower":"new-persona-id","upper":"another-new-persona-id"}.
Use descriptive lowercase kebab-case IDs of at most 32 characters reflecting that metric, not names or judgments.
Do not infer roles, intent, skill or working hours. Reserved IDs: author, reviewer, mixed, unknown, busiest.` });
  }
  return prompts;
}

export function splitPersona(roster, input, change, limit) {
  fields(change, ["metric", "lower", "upper"], "persona split");
  const { metric, lower, upper } = change;
  if (typeof metric !== "string" || !Object.hasOwn(input.thresholds, metric)) throw new Error("Unsupported persona metric");
  if (lower === upper || [lower, upper].some(id => typeof id !== "string" || id.length > 32 ||
      !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || roster.labels.includes(id) || ["busiest", "constructor"].includes(id)))
    throw new Error("Expected two distinct new persona IDs");
  const { group } = input, threshold = input.thresholds[metric];
  const profiles = new Map(roster.profiles);
  for (const [id, p] of profiles) if (p.persona === group && p.features) {
    profiles.set(id, { ...p, persona: p.features[metric] < threshold ? lower : upper });
  }
  const next = allocateRoster(profiles, limit, [...roster.rules, { group, metric, threshold, lower, upper }]);
  if ([lower, upper].some(id => !next.slots.includes(id)) || next.uncovered.some(id => roster.slots.includes(id)))
    throw new Error("Not enough NPC slots for this persona split");
  return next;
}

export function measures(observed, hours, actions, classify, individual, labels = personas) {
  const { items, responses, merges, queue } = observed;
  const cells = { ...queue }, support = {};
  if (!actions.includes("code")) for (const id of Object.keys(cells)) if (id.startsWith("queue.issues.")) delete cells[id];
  for (let i = 0; i * week < hours; i++) {
    const inWeek = t => t >= i * week && t < (i + 1) * week;
    cells[`flow.merge.${i + 1}`] = merges.filter(inWeek).length;
    const active = responses.filter(r => r.event.actorKind !== "bot" && inWeek(r.event.at));
    if (active.every(r => r.event.actor != null))
      cells[`staffing.active.${i + 1}`] = new Set(active.map(r => r.event.actor)).size;
    for (const action of actions) {
      const completed = responses.filter(r => r.action === action && inWeek(r.event.at));
      cells[`flow.${action}.${i + 1}`] = completed.length;
      const people = active.filter(r => r.action === action).map(r => r.event.actor);
      if (people.every(id => id != null)) for (const persona of labels)
        cells[`staffing.${action}.${persona}.${i + 1}`] = new Set(people.filter(id => classify(id) === persona)).size;
    }
  }
  for (const action of actions) {
    const all = items.filter(i => i.at >= 0 && i.verb === (action === "code" ? "issue" : "pull"));
    const cohort = all.filter(i => i.at + 48 <= hours);
    const completed = responses.filter(r => r.action === action);
    const people = completed.filter(r => r.event.actorKind !== "bot").map(r => r.event.actor);
    const known = people.filter(id => id != null);
    support[action] = { count: cohort.length, censored: all.length - cohort.length, responses: people.length,
      attributed: known.length, contributors: new Set(known).size };
    for (const h of deadlines) cells[`response.${action}.${h}`] = cohort.length ?
      100 * mean(cohort.map(i => Number(!!i.first && i.first.at - i.at < h))) : null;
    const byPersona = counts(people.map(classify));
    for (const persona of labels)
      cells[`participation.${action}.${persona}`] = people.length ? 100 * (byPersona[persona] ?? 0) / people.length : null;
    if (individual) {
      cells[`participation.${action}.busiest`] = known.length ? 100 * Math.max(...Object.values(counts(known))) / known.length : null;
    }
  }
  return { cells, support };
}
