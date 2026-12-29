import { index, QUANTUM, rank, schema } from "../../src/engine/playbooks/decision.js";
import { bound, infer, quantize } from "../../src/engine/playbooks/inference.js";
import { contracts, familyOf, priors, project, validatePrior } from "../../src/engine/playbooks/skill-priors.js";
import { adjustment, loadSkills } from "../../src/engine/playbooks/skills.js";
import { decisions, digest } from "./data.mjs";
import { spsa } from "./campaign.mjs";
import { attainment } from "./evolution.mjs";
import { normalizeHistory } from "./repository-history.mjs";
import { simulate } from "./simulator.mjs";
import { mean } from "./statistics.mjs";
import { train } from "./train.mjs";

// History without a decision-time menu can document boundaries but cannot label rejected alternatives.
export function demonstrations(source, input) {
  let rows;
  if (source === "history") {
    const { timeline, start, development } = normalizeHistory(input);
    rows = timeline.filter(e => e.at >= start && e.at < development && e.verb === "review" && e.actorKind === "human" &&
      ["APPROVED", "CHANGES_REQUESTED"].includes(e.state)).map(e => ({
      owner: e.actor, time: e.at, action: "review", target: e.item, state: e.state, selected: null,
    }));
  } else if (["player", "model", "playbook", "study"].includes(source)) {
    rows = source === "study" ? decisions(input) : input.map(r => r.offers ? r : {
      ...r, owner: r.owner ?? r.actorId ?? r.actor, target: r.target ?? r.entityId, time: r.time ?? r.at,
    });
  } else throw new Error("Unknown demonstration source");
  const segments = [], current = new Map();
  for (const row of rows) {
    const offer = row.offers?.[row.selected];
    const { action, target } = offer ?? row;
    const skill = familyOf(action);
    if (row.offers && (!offer || !row.run || !row.group || !row.seed || !Number.isSafeInteger(row.selected) ||
        row.offers.some(o => typeof o.repository !== "string" || !o.repository || !Number.isSafeInteger(o.numerator) ||
          !Number.isSafeInteger(o.expectedMinutes100) || o.expectedMinutes100 <= 0)))
      throw new Error("Unattributed choice menu");
    if (!skill) { current.delete(row.owner); continue; }
    if (row.owner == null || target == null || !Number.isFinite(row.time))
      throw new Error("Incomplete demonstration");
    const key = JSON.stringify([row.run, row.goal, row.role, action, target, row.state, offer?.signals?.head ?? row.head]);
    let segment = current.get(row.owner);
    if (!segment || segment.key !== key) {
      segment = { source, skill, owner: row.owner, target, action, key, rows: [] };
      current.set(row.owner, segment);
      segments.push(segment);
    }
    segment.rows.push(row);
    if (row.outcome || row.type === "playbook:completed" || row.type === "playbook:cancelled") current.delete(row.owner);
  }
  return segments;
}

function examples(segments, skill, prior) {
  const rows = [];
  for (const segment of segments) if (segment.skill === skill) for (const d of segment.rows) {
    if (!d.offers) continue;
    const offers = [];
    let selected = -1;
    for (const [i, o] of d.offers.entries()) {
      if (familyOf(o.action) !== skill) continue;
      const point = prior ? project(prior, o) : { coordinate: 0 };
      if (point.rejected) continue;
      if (i === d.selected) selected = offers.length;
      offers.push({ ...o, coordinate: point.coordinate });
    }
    if (selected >= 0 && offers.length > 1) rows.push({ ...d, selected, offers, weight: d.weight ?? 1 });
  }
  return rows;
}

// Optimize a monotone, saturating preference. A prior fixes direction; imitation learns strength and center.
function calibrate(rows, seed) {
  let best, loss = Infinity;
  spsa([.5, .5], 3, seed, ([gain, offset]) => {
    const model = { gain: .25 + 3.75 * gain, offset: offset * 2 - 1 };
    const value = mean(rows.map(({ offers, selected }) => {
      const scores = offers.map(o => o.numerator / o.expectedMinutes100 + adjustment({ model }, o.coordinate) / QUANTUM);
      const max = Math.max(...scores);
      return max + Math.log(scores.reduce((sum, x) => sum + Math.exp(x - max), 0)) - scores[selected];
    }));
    if (value < loss) { loss = value; best = model; }
    return value;
  }, () => {});
  return best;
}

export function fitSkills(segments, proposals = priors) {
  if (!Array.isArray(proposals) || proposals.length + Object.keys(contracts).length > 32) throw new Error("Invalid prior budget");
  const names = new Set(), policies = [];
  const plans = proposals.map(p => validatePrior(p));
  for (const skill of Object.keys(contracts)) {
    for (const prior of [null, ...plans.filter(p => p.skill === skill)]) {
      const name = prior?.id ?? `full-${skill}`;
      if (names.has(name)) throw new Error("Duplicate policy name");
      names.add(name);
      const rows = examples(segments, skill, prior);
      if (!rows.length) continue;
      const seed = `skills-v1-${name}`;
      const model = prior ? calibrate(rows, seed) : train(rows, null, { hidden: [], epochs: 10 }, seed).model;
      const source = digest(rows.map(d => [d.seed, d.owner, d.time, d.selected, d.offers.map(o => [o.target,
        o.numerator, o.expectedMinutes100, prior ? o.coordinate : o.features])]));
      policies.push({ version: 1, name, skill, prior, model, training: { seed, source, examples: rows.length,
        episodes: [...new Set(rows.map(d => d.run))], repositories: [...new Set(rows.flatMap(d => d.offers.map(o => o.repository)))],
        groups: [...new Set(rows.map(d => d.group))], sources: [...new Set(segments.map(s => s.source))] } });
    }
  }
  return policies;
}

export function perturb(policy, offer) {
  const p = policy.prior, before = project(p, offer);
  if (before.rejected) throw new Error("Perturbation needs an applicable observation");
  const verified = [];
  for (const name of p.irrelevant) {
    const changed = { ...offer, features: [...offer.features], signals: { ...offer.signals } };
    if (Object.hasOwn(index, name)) {
      const i = index[name], { min, max } = schema.features[i];
      changed.features[i] = changed.features[i] === min ? max : min;
    } else changed.signals[name] = changed.signals[name] === 0 ? 1 : 0;
    const after = project(p, changed);
    if (after.coordinate !== before.coordinate || adjustment(policy, after.coordinate) !== adjustment(policy, before.coordinate))
      throw new Error(`Failed invariance: ${name}`);
    verified.push(name);
  }
  return verified;
}

export function probe(policy, support, d) {
  const applied = d.offers.map(o => {
    if (familyOf(o.action) !== policy.skill) return 0;
    if (!policy.prior) return quantize(infer(policy.model, o.features), bound(policy.model));
    const point = project(policy.prior, o);
    return point.rejected || point.coordinate < support.min || point.coordinate > support.max ? 0 :
      adjustment(policy, point.coordinate);
  });
  const ranking = rank(d.offers, applied);
  return { applied, ranking, selected: ranking[0] };
}

const gates = { primary: [{ metric: "merges", direction: "max", minimum: 1 }],
  guardrails: [{ metric: "escaped", direction: "min", margin: .5 }, { metric: "merges", direction: "max", margin: 2 }] };

// A local, experimental use gate, NOT the policy registry's confirmatory deployment qualification.
export async function qualifySkills(policies, panel, horizons) {
  if (!panel.length || new Set(panel.map(input => input.meta.group)).size !== panel.length)
    throw new Error("Expected independent qualification groups");
  const variants = [];
  const run = (input, probe = null) => {
    const { metrics, violations, run, events } = simulate(input, { horizons, skillSignals: true, probe });
    return { ...input.meta, metrics, violations, run, events, exposed: run.decisions.some(d => d.applied.some(Boolean)) };
  };
  const reference = panel.map(input => run(input));
  const episodes = panel.map(({ meta, data }) => ({ id: meta.id, group: meta.group, repository: data.name, state: meta.stateHash }));
  const source = digest({ episodes, horizons, gates });
  for (const policy of policies) {
    const { training, prior, skill } = policy;
    if (episodes.some(r => training.groups.includes(r.group) || training.episodes.includes(r.id) ||
        training.repositories.includes(r.repository)) ||
        reference.some(r => r.run.decisions.some(d => d.offers.some(o => training.repositories.includes(o.repository)))))
      throw new Error("Skill qualification leakage");
    const offers = reference.flatMap(r => r.run.decisions.flatMap(d => d.offers)).filter(o => familyOf(o.action) === skill);
    const points = offers.flatMap(o => {
      const point = prior ? project(prior, o) : { coordinate: 0 };
      return point.rejected ? [] : [{ o, x: point.coordinate }];
    });
    if (!points.length) continue;
    const xs = points.map(p => p.x);
    const support = { min: Math.min(...xs), max: Math.max(...xs) };
    const verified = prior ? perturb(policy, points[0].o) : [];
    for (const { o } of points.slice(1, 16)) if (prior) perturb(policy, o);
    const trials = panel.map(input => run(input, d => probe(policy, support, d)));
    const fitness = attainment(gates, reference, trials);
    const violations = trials.reduce((n, r) => n + r.violations.length, 0);
    const exits = trials.reduce((n, r) => n + r.run.decisions.filter(d => {
      if (familyOf(d.action) !== skill || !d.applied[d.selected] || d.outcome?.status !== "completed" ||
          d.outcome.time >= r.run.end) return false;
      if (skill !== "ci") return true;
      if (d.outcome.publishedHead == null || d.action === "investigate" && d.outcome.result !== "rerun") return false;
      const check = r.events.find(e => e.type === "playbook:checks" && e.target === d.outcome.target &&
        e.checks !== "pending" && e.time >= d.outcome.time && e.time < r.run.end);
      return check?.checks === "success" && check.head === d.outcome.publishedHead;
    }).length, 0);
    const id = digest(policy);
    const evidence = { policy: id, source, examples: points.length, ...support, verified,
      perturbations: verified.length * Math.min(points.length, 16), rejected: offers.length - points.length,
      exits, violations, fitness, invariants: !violations,
      qualified: !!exits && fitness?.missed === 0 && (!prior || support.max > support.min) };
    variants.push({ id, policy, evidence });
  }
  const library = { version: 1, schema: schema.version, contracts, qualification: { episodes, horizons, gates }, variants };
  return loadSkills(library, digest(library));
}
