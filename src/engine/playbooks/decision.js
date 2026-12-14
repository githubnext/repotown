import { ACTIONS, compare, freeze, isMeeting } from "./manifest.js";
import { competency, HOUR } from "./settings.js";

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

export function rank(offers, adjustments) {
  // Input is already in the board's tie-break order for equal baseline scores.
  return offers.map((_, i) => i).sort((i, j) => {
    const a = offers[i], b = offers[j];
    return compareUtility(a, b, adjustments[i], adjustments[j]) ||
      a.opened - b.opened || compare(a.seat, b.seat) || compare(a.rule, b.rule);
  });
}

export function observeDecision(ctx, person, offers, available, sessions, occupied) {
  const { now, model, items } = ctx;
  const population = ctx.roster().length, recent = ctx.merges.filter(m => now - m.time <= 24 * HOUR).length;
  const proficiency = ["learning", "practiced", "experienced"].indexOf(person.proficiency);
  const personality = person.riskAversion >= 2 ? "cautious" : person.switchCost ? "focused" : "balanced";
  return {
    time: now, owner: person.id, role: person.role, personality, proficiency: person.proficiency,
    population, occupied, available, sessions,
    failureRate: ctx.stats.prTests ? (ctx.stats.prFlakes + ctx.stats.prTestBreaks + ctx.stats.prFindingRuns) / ctx.stats.prTests : null,
    offers: offers.map(({ action, parts, numerator, expectedMinutes100, opened, pay, target, seat, rule }) => {
      const p = items.get(target), e = model.byId.get(target);
      // Only public, current observations. In particular never copy p.bugs, p.quality, future draws or job state.
      return { action, target, seat, rule, opened, observedAt: now, repository: e.repo || model.name, numerator, expectedMinutes100,
        features: [
          ...actions.map(a => Number(a === action)), population, items.size, occupied, p.regions.length, p.conflicts,
          Number(e.checks === "failure"), competency(person, p.domain) ?? null, person.riskAversion, person.switchCost,
          proficiency, Number(person.role === "pm"), parts.base, parts.urgency, parts.affinity, parts.preference, expectedMinutes100 / 100,
          e.debtMetrics?.principal ?? null, e.debtMetrics?.forecast ?? null, available, pay, parts.relationship, p.votes.length,
          (now - opened) / HOUR, recent, sessions, person.sessionLimit,
        ] };
    }),
  };
}
