import { ACTIONS, compare, draw, freeze, isMeeting } from "./manifest.js";
import { standingScore } from "./reputation.js";
import { competency, HOUR, WEEK, responsible } from "./settings.js";
import { knowledge } from "./knowledge.js";
import { indexOfGraph } from "../software/graph.js";
import { pathFor } from "./architecture.js";
import { policyStatus } from "../checks.js";
import { runs } from "./runners.js";
import { belief } from "./ai-trust.js";

// This hook cannot be installed by a JSON game, save, extension or playbook.
export const STUDY = Symbol("synthetic playbook study");
export const QUANTUM = 1024;
export const actions = Object.freeze(Object.keys(ACTIONS).filter(action => !isMeeting(action)));
export const schema = freeze({
  version: 1, missing: null,
  features: [
    ...actions.map(name => [`is_${name}`, "action", 0, 1]),
    ["population", "town", 0, 64], ["open", "town", 0, 2000], ["occupied", "town", 0, 576],
    ["breadth", "repository", 1, 8], ["conflicts", "repository", 0, Number.MAX_SAFE_INTEGER],
    ["checksFailed", "repository", 0, 1], ["skill", "personality", 0, 100, true],
    ["riskAversion", "personality", 0, 10], ["switchCost", "personality", 0, 100],
    ["proficiency", "personality", 0, 2], ["manager", "personality", 0, 1],
    ["base", "utility", -100, 100], ["urgency", "utility", 0, 6], ["affinity", "utility", -100, 100],
    ["preference", "utility", -100, 100], ["minutes", "utility", 0, Number.MAX_SAFE_INTEGER],
    ["principal", "debt", 0, Number.MAX_SAFE_INTEGER, true], ["forecast", "debt", 0, Number.MAX_SAFE_INTEGER, true],
    ["available", "economic", 0, 100000], ["pay", "economic", 0, 200],
    ["relationship", "collaboration", 0, 4], ["votes", "collaboration", 0, 64],
    ["ageHours", "temporal", 0, Number.MAX_SAFE_INTEGER], ["recentMerges", "temporal", 0, Number.MAX_SAFE_INTEGER],
    ["sessions", "delegation", 0, 8], ["sessionLimit", "delegation", 0, 8],
  ].map(([name, group, min, max, nullable = false]) => ({ name, group, min, max, nullable })),
});
export const index = Object.freeze(Object.fromEntries(schema.features.map(({ name }, i) => [name, i])));

// Keep the board's rational ordering, including at ties separated by less than one residual unit.
export function compareUtility(a, b, left = 0, right = 0) {
  const x = BigInt(a.expectedMinutes100), y = BigInt(b.expectedMinutes100);
  const delta = BigInt(b.numerator) * x - BigInt(a.numerator) * y;
  return compare(left === right ? delta : delta * BigInt(QUANTUM) + BigInt(right - left) * x * y, 0n);
}

export function reviewPaths(ctx, item) {
  const repo = item.repo || ctx.model.byId.get(item.id)?.repo || ctx.model.name;
  const paths = new Set(item.regions.map(region => JSON.stringify([repo, item.domain, region])));
  if (item.architecture && ctx.architecture) {
    const { components } = indexOfGraph(ctx.architecture);
    for (const id of [...item.architecture.intended, ...item.architecture.adapted]) {
      const c = components.get(id);
      if (c) paths.add(pathFor(ctx, c));
    }
  }
  return item.architecture ? [...paths].slice(0, 8) : [...paths];
}

// Rebuild from completed work only; tentative claims in later rounds must not change these scores.
export function reviewerScores(ctx, policy) {
  const residents = new Set(ctx.roster()), reviews = new Map(), jobs = new Map(), coverage = new Map();
  for (const { owner } of ctx.jobs.values()) jobs.set(owner, (jobs.get(owner) ?? 0) + 1);
  for (const { at, owner, paths } of ctx.receipts ?? []) {
    if (at < ctx.now - WEEK || at >= ctx.now) continue;
    reviews.set(owner, (reviews.get(owner) ?? 0) + 1);
    if (!residents.has(owner)) continue;
    for (const path of paths) {
      if (!coverage.has(path)) coverage.set(path, new Set());
      coverage.get(path).add(owner);
    }
  }
  return (person, target) => {
    const item = ctx.items.get(target), paths = reviewPaths(ctx, item);
    let familiar = 0, single = 0;
    for (const path of paths) {
      const owners = coverage.get(path);
      if (owners?.has(person.id)) familiar++;
      else if (owners?.size === 1) single++;
    }
    const n = reviews.get(person.id) ?? 0, j = jobs.get(person.id) ?? 0, f = familiar / paths.length;
    const E = Math.round((competency(person, item.domain) + 100 * Math.max(f, knowledge(ctx, person.id, item))) / 2);
    const L = Math.min(100, 10 * n + 20 * j), B = Math.round(100 * single / paths.length);
    const score = policy === "expert" ? E : policy === "load" ? 0 - L : policy === "balanced" ? 2 * E - 2 * L + B :
      policy === "distribute" ? B - L - Math.round(50 * f) :
      policy === "random" ? draw(10000, ctx.seed, item.key, item.head, person.id, "review-seat") :
      policy === "reputation" ? standingScore(ctx, person.id, item.domain, "review", .25) : null;
    return { policy, score, E, L, B, n, j, f };
  };
}

export function rank(offers, adjustments) {
  // Input is already in the board's tie-break order for equal baseline scores.
  return offers.map((_, i) => i).sort((i, j) => {
    const a = offers[i], b = offers[j];
    return compareUtility(a, b, adjustments[i], adjustments[j]) ||
      a.opened - b.opened || compare(a.seat, b.seat) || compare(a.rule, b.rule);
  });
}

export function observeDecision(ctx, person, offers, available, sessions, occupied, skills = false) {
  const { now, model, items } = ctx;
  const pressure = skills && ctx.config.runnerSlots ? runs(ctx).length / ctx.config.runnerSlots : null;
  const observer = skills && ctx.ai?.people.get(person.id);
  const population = ctx.roster().length, recent = ctx.merges.filter(m => now - m.time <= 24 * HOUR).length;
  const proficiency = ["learning", "practiced", "experienced"].indexOf(person.proficiency);
  const personality = person.riskAversion >= 2 ? "cautious" : person.switchCost ? "focused" : "balanced";
  return {
    time: now, owner: person.id, role: person.role, personality, proficiency: person.proficiency,
    population, occupied, available, sessions,
    failureRate: ctx.stats.prTests ? (ctx.stats.prFlakes + ctx.stats.prTestBreaks + ctx.stats.prFindingRuns) / ctx.stats.prTests : null,
    offers: offers.map(({ action, parts, numerator, expectedMinutes100, opened, pay, target, seat, rule, architecture,
      assisted, escalate, adjustment }) => {
      const p = items.get(target), e = model.byId.get(target);
      // Only public, current observations. In particular never copy p.bugs, p.quality, future draws or job state.
      return { action, target, seat, rule, opened, observedAt: now, repository: e.repo || model.name, numerator, expectedMinutes100,
        ...(skills && { signals: {
          pressure, familiarity: knowledge(ctx, person.id, p), requested: Number(!!parts.requested),
          agentTrust: observer && action === "delegate" ? belief(observer, ctx.config.aiTrust, "copilot", p.domain, now).trust : null,
          handoff: Number(!!(assisted || escalate)), dependencies: e.related?.length ?? 0,
          advice: (adjustment ?? 0) / QUANTUM, head: p.head ?? null,
        } }),
        ...(architecture && { architecture: structuredClone(architecture) }),
        features: [
          ...actions.map(a => Number(a === action)), population, items.size, occupied, architecture ? Math.min(8, architecture.breadth) : p.regions.length, p.conflicts,
          Number(policyStatus(e) === "failure"), competency(person, p.domain) ?? null, person.riskAversion, person.switchCost,
          proficiency, Number(responsible(person, "planning")), parts.base, parts.urgency, parts.affinity, parts.preference, expectedMinutes100 / 100,
          architecture ? (e.debtMetrics?.principal ?? 0) + architecture.principal : e.debtMetrics?.principal ?? null,
          architecture ? (e.debtMetrics?.forecast ?? 0) + architecture.minutes : e.debtMetrics?.forecast ?? null,
          available, pay, parts.relationship, p.votes.length,
          (now - opened) / HOUR, recent, sessions, person.sessionLimit,
        ] };
    }),
  };
}
