// An open community outside the roster. People who are not residents file issues and open pull
// requests at random times, decide whether to wait for maintainers and decide whether to come back.
// Residents follow their assigned playbooks. With lifecycle enabled authors can also address public feedback.
// See spec/community-model.md for the evidence and the uncalibrated choices.
import { fail, isObject, random } from "../util.js";
import { issueName } from "../safe-names.js";
import { DOMAINS, draw, fields, sample, whole } from "./manifest.js";
import { HOUR, WEEK } from "./settings.js";
import { admit, availableActor, outcome as recordOutcome, participate } from "./organization.js";
import { connect } from "./relationships.js";
import { evidence } from "./reputation.js";

const bounds = {
  issuesPerWeek: [0, 0, 1000], pullsPerWeek: [0, 0, 1000], newcomerPercent: [50, 0, 100],
  patienceHours: [336, 1, 2160], mergedReturnPercent: [50, 0, 100], unmergedReturnPercent: [25, 0, 100],
};
const MAX_CONTRIBUTORS = 4096, MAX_TRACKED = 1024, MAX_SAMPLES = 512, MAX_ARRIVALS = 64;
const PRIORITIES = [["maintenance", 50], ["ux", 40], ["security", 10]];
// Most outside contributions are small (Pinto et al. 2016); sizes are illustrative.
const SIZES = [[8, 40], [60, 35], [200, 20], [600, 5]];

export function communitySettings(input) {
  if (input == null) return null;
  const at = "game.simulation.community";
  const profiles = ["issueHourlyPercent", "pullHourlyPercent"];
  fields(input, [...Object.keys(bounds), ...profiles], at);
  const result = Object.fromEntries(Object.entries(bounds).map(([key, [initial, lo, hi]]) =>
    [key, whole(key in input ? input[key] : initial, lo, hi, `${at}.${key}`)]));
  for (const key of profiles) if (key in input) {
    if (!Array.isArray(input[key]) || input[key].length !== 168) fail(`${at}.${key} must contain 168 hourly percentages`);
    result[key] = Array.from(input[key], (value, i) => whole(value, 0, 1000, `${at}.${key}[${i}]`));
  }
  return result;
}

export function communityState() {
  return { next: { issue: null, pull: null }, arrivals: { issue: 0, pull: 0 }, dropped: 0, people: [], tracked: [],
    outcomes: { merged: 0, closed: 0, abandoned: 0, unanswered: 0, resolved: 0, unresolved: 0 }, responses: [] };
}

const count = n => Number.isSafeInteger(n) && n >= 0;
export function restoreCommunity(saved, now) {
  if (saved == null) return communityState();
  const state = structuredClone(saved);
  const time = t => t === null || Number.isSafeInteger(t) && t >= 0;
  if (!isObject(state) || !isObject(state.next) || !time(state.next.issue) || !time(state.next.pull) ||
      !isObject(state.arrivals) || !count(state.arrivals.issue) || !count(state.arrivals.pull) || !count(state.dropped) ||
      !isObject(state.outcomes) || !Object.keys(communityState().outcomes).every(k => count(state.outcomes[k])) ||
      !Array.isArray(state.people) || state.people.length > MAX_CONTRIBUTORS || state.people.some(p =>
        typeof p?.id !== "string" || !count(p.contributions) || !count(p.merged) || typeof p.active !== "boolean") ||
      !Array.isArray(state.tracked) || state.tracked.length > MAX_TRACKED || state.tracked.some(t =>
        typeof t?.id !== "string" || !["issue", "pull"].includes(t.kind) || typeof t.author !== "string" ||
        !time(t.opened) || t.opened > now || !time(t.since) || !time(t.responded) || !count(t.patience) || typeof t.progress !== "string") ||
      !Array.isArray(state.responses) || state.responses.length > MAX_SAMPLES || !state.responses.every(count))
    fail("Invalid saved community");
  return state;
}

export function communityWake(ctx) {
  const c = ctx.community;
  if (!ctx.config.community) return Infinity;
  let wake = Math.min(c.next.issue ?? Infinity, c.next.pull ?? Infinity);
  if (c.next.issue === null && c.next.pull === null) wake = ctx.now;
  for (const t of c.tracked) if (t.kind === "pull" && availableActor(ctx, t.author))
    wake = Math.min(wake, Math.max(ctx.now + 1, t.since + t.patience));
  return wake;
}

const rngOf = (ctx, ...key) => random(JSON.stringify([ctx.seed, ctx.model.name, "community", ...key]));
const rate = (config, kind) => config[kind === "issue" ? "issuesPerWeek" : "pullsPerWeek"];

// Invert the cumulative intensity of a repeating, piecewise-constant Poisson process.
export function weeklyArrival(from, perWeek, u, percentages) {
  const weekly = percentages.reduce((sum, value) => sum + value * HOUR, 0);
  if (!perWeek || !weekly) return Number.MAX_SAFE_INTEGER;
  let remaining = -Math.log(1 - u) * WEEK / perWeek * 100;
  const cycles = Math.max(0, Math.ceil(remaining / weekly) - 1);
  let at = from + cycles * WEEK;
  remaining -= cycles * weekly;
  while (true) {
    const hour = Math.floor(at / HOUR) % 168, weight = percentages[hour];
    const duration = HOUR - at % HOUR, exposure = duration * weight;
    if (weight && remaining <= exposure) return Math.max(from + 1, Math.ceil(at + remaining / weight));
    remaining -= exposure;
    at += duration;
  }
}

function schedule(ctx, kind, from) {
  if (ctx.config.adoption?.mode === "endogenous") return Number.MAX_SAFE_INTEGER;
  const perWeek = rate(ctx.config.community, kind);
  if (!perWeek) return Number.MAX_SAFE_INTEGER;
  const u = rngOf(ctx, "arrival", kind, ctx.community.arrivals[kind])();
  const percentages = ctx.config.community[kind === "issue" ? "issueHourlyPercent" : "pullHourlyPercent"];
  if (percentages) return weeklyArrival(from, perWeek, u, percentages);
  return from + Math.max(1, Math.ceil(-Math.log(1 - u) * WEEK / perWeek));
}

// Preferential attachment: a returning contributor is drawn in proportion to their past contributions.
function contributor(ctx, kind) {
  const c = ctx.community, rng = rngOf(ctx, "author", kind, c.arrivals[kind]);
  const active = c.people.filter(p => ctx.org && ctx.config.organization.lifecycle ? availableActor(ctx, p.id) : p.active);
  const fresh = !active.length || rng() * 100 < ctx.config.community.newcomerPercent;
  if (fresh && c.people.length < MAX_CONTRIBUTORS) {
    const person = { id: `contributor-${c.people.length + 1}`, contributions: 0, merged: 0, active: true };
    if (ctx.org) while (ctx.org.actors.has(person.id)) person.id += "-outside";
    c.people.push(person);
    return person;
  }
  if (!active.length && ctx.org && ctx.config.organization.lifecycle) return null;
  const pool = active.length ? active : c.people;
  let ticket = rng() * pool.reduce((n, p) => n + p.contributions + 1, 0);
  return pool.find(p => (ticket -= p.contributions + 1) < 0) ?? pool.at(-1);
}

function track(ctx, kind, id, author, counted = true) {
  const c = ctx.community, { patienceHours } = ctx.config.community;
  const patience = Math.round(patienceHours * HOUR * (0.5 + rngOf(ctx, "patience", id)()));
  c.tracked.push({ id, kind, author: author.id, opened: ctx.now, since: ctx.now, responded: null, patience, progress: "0:0" });
  if (counted) author.contributions++;
  if (kind === "issue") participate(ctx, author.id, kind);
}

function fileIssue(ctx, host, author, n, counted = true) {
  if (!host.canPlan(1)) return null;
  const rng = rngOf(ctx, "issue", n), domain = DOMAINS[Math.floor(rng() * DOMAINS.length)];
  const { area, title } = issueName(rng, domain);
  const id = host.fileIssue({ title, body: "" }, author.id,
    { work: { domain, priority: sample(PRIORITIES, ctx.seed, ctx.model.name, "community", "priority", n), regions: [area] } });
  track(ctx, "issue", id, author, counted);
  return id;
}

function available(ctx, e) {
  return e.kind === "issue" && e.state === "open" && !e.assignee && !e.work?.assigneeId && !e.work?.unplaced &&
    !e.labels?.includes("epic") && !ctx.linked.has(e.id) && ![...ctx.jobs.values()].some(j => j.target === e.id);
}

// About half the time an outside author fixes something they reported themselves ("scratch an itch").
function openPull(ctx, host, author, n, target = null) {
  if (!host.canSubmit()) return false;
  const c = ctx.community, mine = new Set(c.tracked.filter(t => t.kind === "issue" && t.author === author.id).map(t => t.id));
  const open = ctx.model.entities.filter(e => available(ctx, e));
  let issue = open.find(e => target ? e.id === target : mine.has(e.id));
  if (target && !issue) return false;
  if (!issue && draw(2, ctx.seed, ctx.model.name, "community", "itch", n) && open.length)
    issue = open[draw(open.length, ctx.seed, ctx.model.name, "community", "pick", n)];
  if (!issue) {
    // One arrival is one contribution, even when the author files the issue it fixes.
    const id = fileIssue(ctx, host, author, `pull:${n}`, false);
    issue = id && ctx.model.byId.get(id);
    if (!issue) return false;
  }
  const { domain = "ui", priority = "maintenance" } = issue.work ?? {};
  const size = sample(SIZES, ctx.seed, ctx.model.name, "community", "size", n);
  const id = host.submit(issue.id, "ducky", author.id, { domain, priority, authorId: author.id, head: `community:${n}` },
    null, undefined, size, "", "open");
  if (!id) return false;
  track(ctx, "pull", id, author);
  return true;
}

// A representative can return to fix a problem they reported. Keep the
// external Poisson clocks and their draw indices independent of these visits.
export function userReport(ctx, host, group, slot, problem, patch) {
  const c = ctx.community, key = `user-${group}-${slot}`;
  if (c.tracked.length >= MAX_TRACKED || !host.canPlan(1)) return null;
  let author = c.people.find(p => p.user === key);
  if (!author) {
    if (c.people.length >= MAX_CONTRIBUTORS) return null;
    let id = key;
    while (ctx.org.actors.has(id)) id += "-outside";
    author = { id, user: key, contributions: 0, merged: 0, active: true };
    c.people.push(author);
  }
  if (!admit(ctx, author.id, `user:${ctx.now}:${problem.key}`)) return null;
  const { title, body, capability, effect } = problem;
  const domain = effect === "bug" ? "ops" : effect === "compatibility" ? "api" : "ui";
  const priority = domain === "ui" ? "ux" : "maintenance";
  const id = host.fileIssue({ title, body }, author.id, { work: { domain, priority, regions: [capability] } });
  const newcomer = !author.contributions;
  track(ctx, "issue", id, author);
  const pull = patch && c.tracked.length < MAX_TRACKED && openPull(ctx, host, author, `user-${id}`, id) ?
    c.tracked.at(-1).id : null;
  return { id, owner: author.id, newcomer, pull };
}

function settle(ctx, t, outcome) {
  const c = ctx.community, { mergedReturnPercent, unmergedReturnPercent } = ctx.config.community;
  const person = c.people.find(p => p.id === t.author);
  c.outcomes[outcome]++;
  if (outcome === "abandoned" && t.responded === null) c.outcomes.unanswered++;
  const success = outcome === "merged" || outcome === "resolved";
  if (person) {
    if (success) person.merged++;
    // Joiners whose first report gets fixed are more than twice as likely to stay (Zhou & Mockus 2012).
    person.active = draw(100, ctx.seed, ctx.model.name, "community", "return", person.id, person.contributions) <
      (success ? mergedReturnPercent : unmergedReturnPercent);
    recordOutcome(ctx, t, success, success ? mergedReturnPercent : unmergedReturnPercent);
  }
}

/** Advance the community to ctx.now. Returns the events to record on the board. */
export function stepCommunity(ctx, host) {
  const config = ctx.config.community;
  if (!config) return [];
  const c = ctx.community, events = [];
  if (c.next.issue === null && c.next.pull === null) {
    c.next.issue = schedule(ctx, "issue", ctx.now);
    c.next.pull = schedule(ctx, "pull", ctx.now);
  }
  const keep = [];
  for (const t of c.tracked) {
    const e = ctx.model.byId.get(t.id);
    if (t.kind === "issue") {
      if (e?.state === "open") keep.push(t);
      else settle(ctx, t, e?.closeReason === "not planned" ? "unresolved" : "resolved");
      continue;
    }
    if (ctx.config.organization?.lifecycle && (e?.kind !== "pull" || e.work?.authorId !== t.author)) {
      settle(ctx, t, "closed");
      continue;
    }
    if (!e || e.state === "merged" || e.state === "closed") {
      // A review can merge a pull request at once; the merge or a maintainer's close is then the first response.
      if (t.responded === null && e) c.responses = [...c.responses, ctx.now - t.opened].slice(-MAX_SAMPLES);
      settle(ctx, t, e?.state === "merged" ? "merged" : "closed");
      continue;
    }
    const p = ctx.items.get(t.id), progress = `${p?.reviewers.length ?? 0}:${p?.revision ?? 0}`;
    if (progress !== t.progress) {
      t.progress = progress;
      t.since = ctx.now;
      if (t.responded === null) {
        t.responded = ctx.now;
        c.responses = [...c.responses, ctx.now - t.opened].slice(-MAX_SAMPLES);
      }
    }
    if (!availableActor(ctx, t.author) || ctx.now < t.since + t.patience) { keep.push(t); continue; }
    // The author, not the engine, gives up on a pull request that has waited too long for maintainers.
    if (p && t.followUp?.started != null) {
      for (const reviewer of p.reviewers) connect(ctx, reviewer, t.author, p.domain, "broken");
      evidence(ctx, t.author, "reliability", p.domain, false);
    }
    settle(ctx, t, "abandoned");
    host.publish(new Map([[t.id, { state: "closed" }]]), { type: "pull:closed", id: t.id, by: t.author });
    events.push(["abandoned", { target: t.id, owner: t.author, responded: t.responded !== null }]);
  }
  c.tracked = keep;
  for (const kind of ["issue", "pull"]) {
    for (let i = 0; i < MAX_ARRIVALS && c.next[kind] <= ctx.now; i++) {
      const n = c.arrivals[kind]++;
      c.next[kind] = schedule(ctx, kind, c.next[kind]);
      if (c.tracked.length >= MAX_TRACKED) { c.dropped++; continue; }
      const author = contributor(ctx, kind);
      if (!author || !admit(ctx, author.id, `${kind}:${n}`)) { c.dropped++; continue; }
      const newcomer = author.contributions === 0;
      const id = kind === "issue" ? fileIssue(ctx, host, author, n) : openPull(ctx, host, author, n) && c.tracked.at(-1).id;
      if (!id) { c.dropped++; continue; }
      events.push(["community", { kind, target: id, owner: author.id, newcomer }]);
    }
    if (c.next[kind] <= ctx.now) c.next[kind] = schedule(ctx, kind, ctx.now);
  }
  return events;
}

const quantile = (rows, q) => rows.length ? rows.toSorted((a, b) => a - b)[Math.ceil(q * rows.length) - 1] : null;
const hours = s => s == null ? null : Math.round(s / 36) / 100;

export function communitySummary(ctx) {
  if (!ctx.config.community) return null;
  const c = ctx.community, people = c.people.filter(p => p.contributions);
  const contributions = people.map(p => p.contributions).sort((a, b) => b - a);
  const total = contributions.reduce((n, k) => n + k, 0), top = Math.ceil(contributions.length / 5);
  return {
    arrivals: { ...c.arrivals }, dropped: c.dropped, contributors: people.length,
    active: people.filter(p => ctx.org && ctx.config.organization.lifecycle ? availableActor(ctx, p.id) : p.active).length,
    oneTime: people.filter(p => p.contributions === 1).length, returning: people.filter(p => p.contributions > 1).length,
    topFifthShare: total ? Math.round(100 * contributions.slice(0, top).reduce((n, k) => n + k, 0) / total) / 100 : null,
    outcomes: { ...c.outcomes, openPulls: c.tracked.filter(t => t.kind === "pull").length,
      openIssues: c.tracked.filter(t => t.kind === "issue").length },
    firstResponseHours: { responded: c.responses.length, median: hours(quantile(c.responses, .5)), p90: hours(quantile(c.responses, .9)) },
  };
}
