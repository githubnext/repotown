// Latent behaviors belong to the simulation, never to the selector or the PR inspector.
import { clamp, random } from "../util.js";
import { ENGINES } from "../catalog.js";
import { sampleHealth } from "../quality.js";
import { draw, sample } from "./manifest.js";
import { DAY, WEEK, competency, developer } from "./settings.js";
import defects from "./defects.json" with { type: "json" };

const chance = (ability, factor) => Math.round(ability * factor / 100);
export const known = p => p.bugs.filter(b => b.found);
export const suites = config => Object.fromEntries(Object.entries(defects.profiles).map(([name, profile]) =>
  [name, { ...profile, ...config.coverage[name] }]));

export function defectLedger() {
  return Object.fromEntries(Object.keys(defects.profiles).map(type => [type, {
    initial: 0, regressions: 0, test: 0, review: 0, removed: 0, failed: 0, escaped: 0, pending: 0, knownPending: 0,
    withdrawn: 0, knownWithdrawn: 0, knownEscaped: 0,
  }]));
}

export function changeHistory(ctx, repo, domain, regions) {
  if (ctx.now - ctx.observingSince < WEEK) return [];
  return regions.map(region => {
    let recent = 0, prior = 0;
    for (const merge of ctx.merges) {
      const age = ctx.now - merge.time;
      if (age <= 0 || age > WEEK || merge.repo !== repo || merge.domain !== domain || !merge.regions.includes(region)) continue;
      if (age <= DAY) recent++;
      else prior++;
    }
    return { region, recent, prior };
  });
}

export function burst({ recent, prior }) {
  const expected = prior / 6;
  return recent < 2 ? 0 : clamp((recent - expected) / (expected + 2), 0, 1);
}

export function faultTickets(quality, score, strength) {
  const base = (100 - quality) / 200;
  const oddsFactor = 2 ** (score * strength / 100);
  return Math.round(200 * base * oddsFactor / (1 - base + base * oddsFactor));
}

function introduce(ctx, p, id, score) {
  const key = [ctx.seed, p.key, id];
  if (draw(200, ...key, "fault") >= faultTickets(p.quality, score, ctx.config.burstStrengthPercent)) return;
  const type = sample(Object.entries(defects.mix[p.domain]), ...key, "category");
  const totals = ctx.ledger[type];
  totals[p.revision ? "regressions" : "initial"]++;
  totals.pending++;
  p.bugs.push({ id, type, found: null });
}

export function produce(ctx, p, pull) {
  const key = [ctx.seed, p.key];
  const owner = p.sponsor || p.author;
  const skill = owner ? competency(developer(ctx.config, owner), p.domain) : null;
  const ability = skill ?? 60 + draw(36, ...key, "external");
  const engine = ENGINES.includes(pull.author);
  const health = engine && (pull.health ?? sampleHealth(ctx.quality, pull.author, random(JSON.stringify([...key, "engine"]))));
  const base = !engine ? ability : p.sponsor ? Math.round((ability + health) / 2) : health;
  p.quality = clamp(base + sample([[-12, 20], [0, 60], [12, 20]], ...key, "craft"), 0, 100);
  p.bugs = [];
  for (const [i, region] of p.regions.entries())
    introduce(ctx, p, `region:${region}`, p.history.length ? burst(p.history[i]) : 0);
}

// A rerun doesn't change a test's reach, or a reviewer's blind spot on an unchanged behavior.
export function findDefects(ctx, p, reviewer = null) {
  let found = false;
  for (const b of p.bugs) {
    if (b.found) continue;
    const profile = ctx.suites[b.type], key = [ctx.seed, p.key, b.id];
    const detected = reviewer ?
      draw(100, ...key, reviewer.id, "notice") < chance(competency(reviewer, p.domain), profile.notice) :
      draw(100, ...key, "reach") < profile.reach && draw(100, ...key, "assertion") < profile.assertion;
    if (detected) {
      b.found = reviewer ? "review" : "test";
      ctx.ledger[b.type][b.found]++;
      ctx.ledger[b.type].knownPending++;
      found = true;
    }
  }
  return found;
}

export function revise(ctx, p, fixer) {
  const ability = competency(fixer, p.domain), key = [ctx.seed, p.key, ++p.revision];
  p.bugs = p.bugs.filter(b => {
    if (!b.found) return true;
    const totals = ctx.ledger[b.type];
    if (draw(100, ...key, b.id, "repair") >= chance(ability, ctx.suites[b.type].repair)) {
      totals.failed++;
      return true;
    }
    totals.removed++;
    totals.pending--;
    totals.knownPending--;
    return false;
  });
  if (draw(100, ...key, "improve") < ability)
    p.quality = Math.min(100, p.quality + sample([[3, 50], [7, 35], [12, 15]], ...key, "gain"));
  const score = p.history.length ? p.history.reduce((sum, row) => sum + burst(row), 0) / p.history.length : 0;
  introduce(ctx, p, `edit:${p.revision}`, score);
  // Like GitHub's most-recent-push rule: earlier fixers may approve a later head.
  p.contributors = [...new Set([p.author, p.sponsor, fixer.id].filter(Boolean))];
  p.votes = [];
  p.reviewers = [];
  p.head = `playbook:${p.episode}:${p.revision}`;
  p.opened = ctx.now;
}

// A withdrawn or externally replaced head is unresolved, not evidence that anyone fixed its defects.
export function retire(ctx, p, merged) {
  if (merged && p.quality != null) {
    ctx.stats.managedMerges++;
    if (p.bugs.length) ctx.stats.defectiveMerges++;
  }
  for (const b of p.bugs) {
    const totals = ctx.ledger[b.type];
    if (!merged) {
      totals.withdrawn++;
      if (b.found) totals.knownWithdrawn++;
      continue;
    }
    totals.pending--;
    totals.escaped++;
    if (b.found) {
      totals.knownPending--;
      totals.knownEscaped++;
    }
  }
}
