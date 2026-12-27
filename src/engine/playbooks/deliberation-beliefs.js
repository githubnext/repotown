import { random } from "../util.js";

const clamp = x => Math.max(0, Math.min(1, x));
export const sample = (...keys) => random(JSON.stringify(["deliberation", ...keys]))();
const halfLife = (d, age) => 2 ** (-age / (d.config.halfLife ?? 604800));

// Neither revision rule takes a reference answer. Weights are evidence mass,
// not calibrated probabilities that the author is right.
function estimate(d, row, now) {
  const prior = row.prior, mass = 1 + 3 * (d.config.social?.anchoring ?? 0);
  let total = mass, sum = prior * mass, odds = Math.log((prior + .01) / (1.01 - prior)) * mass;
  for (const o of row.observations) {
    const weight = o.weight * halfLife(d, now - o.at);
    total += weight;
    sum += o.position * weight;
    odds += weight * (2 * o.position - 1);
  }
  const strength = d.config.update === "odds" ? 1 / (1 + Math.exp(-odds)) : sum / total;
  const confidence = clamp((1 - 1 / total) * (.5 + Math.abs(strength - .5)) + (d.config.social?.overconfidence ?? 0));
  return { strength, confidence, uncertainty: 1 - confidence };
}

export function opinion(d, actor, claim) {
  const row = d.beliefs.find(b => b.actor === actor && b.claim === claim);
  if (row) return estimate(d, row, d.now);
  const person = d.actors.find(a => a.id === actor);
  return { strength: person?.priors?.[claim] ?? .5, confidence: 0, uncertainty: 1 };
}

export function priorBelief(actor, claim, prior) {
  return { actor, claim, prior, observations: [], history: [] };
}

export function beliefsAt(d, actor) {
  return d.beliefs.filter(row => !actor || row.actor === actor).map(row => ({
    ...row, ...estimate(d, row, d.now), freshAt: row.observations.at(-1)?.at ?? null,
  }));
}

export function observeClaim(d, event, person, channel, context) {
  const actor = person.id, { claim, position, author, evidence, provenance } = event;
  if (!claim || position == null) return;
  const source = d.actors.find(a => a.id === author), social = d.config.social ?? {};
  const domain = d.claims.find(c => c.id === claim).domain;
  const skill = source.domains?.[domain] ?? source.expertise ?? .5;
  const tie = context?.relationship?.(actor, author, domain) ?? {};
  let row = d.beliefs.find(b => b.actor === actor && b.claim === claim);
  if (!row) {
    row = priorBelief(actor, claim, person.priors?.[claim] ?? .5);
    d.beliefs.push(row);
  }
  // Never treat relays, summaries, or multiple opinions from one model
  // as new observations. A saturated ledger stops admitting new roots.
  const root = provenance.root;
  if (row.observations.some(o => o.root === root)) { d.metrics.redundant++; return; }
  if (row.observations.length >= 32) { d.metrics.saturated++; return; }
  const current = estimate(d, row, event.delivery).strength;
  const inverted = actor !== author && sample(d.seed, event.id, actor, "read") < channel.error;
  const value = inverted ? 1 - position : position;
  const distance = Math.abs(value - current);
  const trust = tie.trust ?? person.trust?.[author] ?? .5;
  const credibility = clamp(.5 + (trust - .5) * .5 + (tie.reputation ?? 0) / 200 +
    (social.expertise ?? .5) * (skill - .5) + (social.seniority ?? 0) * ((source.status ?? .5) - .5) +
    (social.familiarity ?? 0) * (tie.familiarity ?? 0) + (social.reciprocity ?? 0) * (tie.reciprocity ?? 0) +
    (source.model ? social.automationBias ?? 0 : 0) + (social.trustRecovery ?? 0) * Math.max(0, .5 - trust));
  const weight = distance > (d.config.confidenceRadius ?? 1) ? 0 :
    4 * (evidence?.reliability ?? .5) * event.confidence * credibility * (1 - (social.confirmation ?? 0) * distance) *
    halfLife(d, event.delivery - (evidence?.observed ?? event.created));
  row.observations.push({ id: event.id, root, author, at: event.delivery, position: value, weight, credibility, inverted });
  row.history.push({ at: event.delivery, ...estimate(d, row, event.delivery) });
  if (row.history.length > 16) row.history.shift();
  if (actor !== author) source.influence += weight;
}

export function withdraw(d, event) {
  for (const row of d.beliefs) {
    const o = row.observations.find(o => o.id === event.id && event.claim === row.claim);
    if (!o) continue;
    o.weight = 0;
    row.history.push({ at: d.now, ...estimate(d, row, d.now) });
    if (row.history.length > 16) row.history.shift();
  }
}

export function recommend(d, actor) {
  const person = d.actors.find(a => a.id === actor);
  if (!person) return null;
  const seen = d.events.filter(e => e.readBy.includes(actor) && !e.withdrawn);
  const opinions = seen.filter(e => e.choice && ["recommendation", "commitment"].includes(e.kind));
  const social = d.config.social ?? {};
  let best = null, utility = -Infinity;
  for (const p of d.proposals) {
    if (!p.readBy.includes(actor) || p.withdrawn || p.superseded) continue;
    const exposure = p.assumptions.reduce((risk, claim) => risk + 1 - opinion(d, actor, claim).strength, 1);
    const pull = opinions.reduce((n, e) => n + (e.choice === p.id ? 1 : 0), 0) / Math.max(1, opinions.length);
    const authority = opinions.some(e => e.choice === p.id && e.author === d.authority);
    const influence = pull * (social.conformity ?? 0) + (authority ? (social.status ?? 0) +
      (1 - (social.safety ?? 1)) * (social.reluctance ?? 0) + (social.avoidance ?? 0) : 0);
    const score = p.benefit * (1 + influence) - (person.costWeight ?? 1) * p.cost -
      (person.horizon ?? 1) * p.maintenance - (person.riskWeight ?? 1) * p.risk * exposure;
    if (score > utility) { utility = score; best = p.id; }
  }
  return best;
}

// Compute pairwise squared distances from sufficient statistics, not pairs.
export function understanding(d, beliefs) {
  const groups = new Map();
  let calibration = 0, squared = 0, known = 0, requirements = 0, correct = 0;
  for (const { claim, strength, confidence } of beliefs) {
    const c = d.claims.find(c => c.id === claim);
    const g = groups.get(claim) ?? { claim, kind: c.kind, count: 0, sum: 0, squared: 0 };
    g.count++; g.sum += strength; g.squared += strength ** 2;
    groups.set(claim, g);
    if (typeof c.truth !== "boolean") continue;
    const right = (strength >= .5) === c.truth;
    known++;
    squared += (strength - Number(c.truth)) ** 2;
    calibration += (confidence - Number(right)) ** 2;
    if (c.kind === "requirement") { requirements++; if (right) correct++; }
  }
  const claims = [...groups.values()].map(g => ({ claim: g.claim, kind: g.kind, count: g.count,
    disagreement: g.count < 2 ? null : Math.max(0, 2 * (g.count * g.squared - g.sum ** 2) / (g.count * (g.count - 1))) }));
  const shared = claims.filter(c => c.disagreement != null);
  const similarity = shared.length ? 1 - shared.reduce((n, c) => n + c.disagreement, 0) / shared.length : null;
  return { claims, similarity, coverage: d.claims.length ? beliefs.length / (d.actors.length * d.claims.length) : null,
    beliefError: known ? squared / known : null, calibration: known ? calibration / known : null,
    interpretationAccuracy: requirements ? correct / requirements : null };
}

// Only the privileged projection can call this scorer. These are observations
// at the current cut, not judgments of the speakers' intent or causal effects.
export function indicators(d, beliefs) {
  const m = d.metrics, last = d.records.at(-1);
  const claims = new Map(d.claims.map(c => [c.id, c]));
  const known = new Set(d.events.filter(e => e.delivered && e.evidence && !e.withdrawn).map(e => e.claim));
  const assumed = new Set(d.proposals.filter(p => !p.withdrawn && !p.superseded).flatMap(p => p.assumptions));
  const total = d.actors.reduce((n, a) => n + a.influence, 0);
  const humans = new Set(d.actors.filter(a => !a.model).map(a => a.id));
  let comparisons = 0, agreements = 0, acceptedErrors = 0, correctObjections = 0, scoredAI = 0, errorAI = 0;
  for (const e of d.events) {
    if (e.withdrawn || !e.delivered || e.position == null) continue;
    const truth = claims.get(e.claim)?.truth;
    const right = (e.position >= .5) === truth;
    if (e.kind === "objection" && right) correctObjections++;
    if (!e.provenance.model) continue;
    if (typeof truth === "boolean") {
      scoredAI++;
      errorAI += (e.confidence - Number(right)) ** 2;
    }
    for (const b of beliefs) if (b.claim === e.claim && humans.has(b.actor) && e.readBy.includes(b.actor)) {
      comparisons++;
      if ((b.strength >= .5) !== (e.position >= .5)) continue;
      agreements++;
      if (!right && typeof truth === "boolean" && last?.assumptions.includes(e.claim) && b.strength >= .5) acceptedErrors++;
    }
  }
  return {
    unresolvedAssumptions: [...assumed].filter(c => !known.has(c)).length,
    evidenceCoverage: assumed.size ? [...assumed].filter(c => known.has(c)).length / assumed.size : null,
    influenceShare: total ? Math.max(...d.actors.map(a => a.influence)) / total : null,
    participation: d.actors.filter(a => a.sent).length / d.actors.length,
    aiCalibration: scoredAI ? errorAI / scoredAI : null, humanAiAgreement: comparisons ? agreements / comparisons : null,
    acceptedErrors, correctObjections, summaryFidelity: m.summarized + m.omitted ? m.summarized / (m.summarized + m.omitted) : null,
    predictionError: last?.actual ? last.actual.cost - last.expected.cost : null,
    realizedOutcome: last?.actual?.value ?? null,
    personHours: m.effort / 3600, meetingHours: m.meeting / 3600,
  };
}
