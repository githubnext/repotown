import { clamp, fail } from "../util.js";
import { activities, edgeKey, indexOfGraph, interventions, LIMIT, node } from "./graph.js";
import { chance, changeImpact, fitness } from "./impact.js";

// Neutral defaults: origin alone changes neither ability nor cost.
const defaults = { speed: 1, maintenance: 1, verification: 1, awareness: .5, context: .75, reuse: 1, consistency: 1,
  dependencies: 0, testGeneration: 0, refactoring: 1, discovery: .25, reviewers: 0 };
export const profileFor = (config, actor) => ({ ...defaults, ...config.profiles?.[actor.agent ? "agent" : "human"] });
const cap = x => clamp(x, 0, 1);
export const sum = xs => xs.reduce((a, b) => a + b, 0);
export const total = cost => sum(Object.values(cost));
const knows = (actor, c) => Math.max(actor.knowledge?.(c) ?? 0, c.owners.includes(actor.id) ? 1 : c.team && c.team === actor.team ? .5 : 0);
export const costOfAdaptation = c => Math.min(10080, Math.ceil(6 + 2 * c.complexity + 6 * (1 - c.stability) + Math.log2(c.size + 1)));
// Seeded obligations can span several independently repayable components.
// Charge the difference between balances, so odd principals still sum exactly.
export const balance = (d, outstanding = d.outstanding.length) =>
  Math.ceil(d.principal * outstanding / (d.revision ? 1 : d.components.length));
export const debtCharge = (d, principal = balance(d)) => Math.min(30, Math.ceil(principal / 5));
export const missingContacts = (teams, config, actor) => [...teams].filter(t =>
  !config.communication?.some(pair => pair.includes(t) && pair.includes(actor.team)) && !actor.connected?.(t)).length;

export function visibility(actor, profile, key, steps = []) {
  const searches = new Set(steps);
  return (edge, c) => {
    if (searches.has("analysis") && !edge.implicit || searches.has("usages") && edge.kind === "import") return true;
    const familiar = knows(actor, c);
    const help = Number(searches.has("dependencies")) * .2 + Number(searches.has("contracts") && !edge.private) * .2 +
      Number(searches.has("documentation")) * .4 * c.documentation + Number(searches.has("tests")) * .35 * c.coverage +
      Number(searches.has("expert") && c.owners.length > 0) * .4 + Number(searches.has("review")) * .3;
    const p = cap(profile.awareness * profile.context + (1 - profile.awareness) * familiar + .15 * c.documentation + help);
    return chance(edge.implicit ? p * .5 : p, key, actor.id, edgeKey(edge), "visible");
  };
}

function forecast(g, ops, options, actor, profile, steps) {
  const result = changeImpact(g, ops, { ...options, visible: visibility(actor, profile, options.seed, steps) });
  const predicted = new Set(result.required), history = indexOfGraph(g).history;
  if (steps.includes("history")) for (const [i, { component: id }] of ops.entries()) {
    if (options.outcomes && options.outcomes[i] !== "completed") continue;
    for (const e of (history.get(id) ?? []).slice(0, options.limit ?? 512)) {
      if (e.count >= 2 && !result.intended.includes(e.to) && !indexOfGraph(g).components.get(e.to)?.retired) predicted.add(e.to);
    }
  }
  return { ...result, predicted: [...predicted] };
}

function design(g, request, profile, key) {
  const { components, outgoing } = indexOfGraph(g);
  const result = [], extracted = new Set();
  for (const original of request.operations) {
    const op = structuredClone(original), id = op.component, c = components.get(id);
    if (op.type === "add" || !c) {
      result.push(op);
      continue;
    }
    const isChange = ["interface", "schema", "behavior"].includes(op.type);
    const approach = request.approach ?? "direct";
    if (isChange && approach === "adapter") {
      op.type = "adapter";
      op.added = (op.added ?? 0) + 20;
    }
    if (isChange && approach === "encapsulate" && !c.contract.encapsulated) result.push({ component: id, type: "encapsulate" });
    if (approach === "shortcut") {
      if (op.other && !op.edge) result.push({ type: "dependency", component: id, debt: "bypass",
        edge: { from: id, to: op.other, private: true } });
      else op.debt ??= "bypass";
    }
    if (approach === "repay") result.push({ component: id, type: "repay" });
    if (approach === "migrate" && op.other && !op.edge && !op.node) op.type = "migrate";
    if (approach === "delete" && !op.edge && !op.node) op.type = op.capability ? "removeCapability" : "simplify";
    if (approach === "consolidate" && op.other && !op.edge && !op.node) op.type = "deduplicate";
    if (["extract", "abstract"].includes(approach) && op.type === "implementation" && !extracted.has(id)) {
      extracted.add(id);
      const name = `${id.slice(0, 80)}-part-${g.revision + 1}`;
      result.push({ type: "extract", component: id, node: { id: name, domain: c.domain, district: c.district,
        kind: approach === "abstract" ? "interface" : "module", owners: c.owners,
        ...(c.team && { team: c.team }), ...(c.repo && { repo: c.repo }), ...(c.unit && { unit: c.unit }) } });
    }
    if (op.type === "addCapability" && op.other && !c.capabilities.includes(op.capability) &&
        components.get(op.other)?.capabilities.includes(op.capability)) {
      const reuse = approach === "reuse" || approach !== "local" && chance(profile.reuse, key, id, "reuse");
      if (reuse) result.push({ type: "dependency", component: id, capability: op.capability,
        edge: { from: id, to: op.other, kind: "interface", requires: [op.capability] } });
      else result.push({ type: "duplicate", component: id, other: op.other, capability: op.capability });
    }
    if (op.type === "implementation" && op.other && chance(profile.dependencies, key, id, "introduce") &&
        !outgoing.get(id)?.some(e => e.to === op.other))
      result.push({ type: "dependency", component: id, debt: "dependency", edge: { from: id, to: op.other, kind: "import" } });
    if (!chance(profile.consistency, key, id, "consistent") && !interventions.includes(op.type)) op.debt ??= "mixed";
    result.push(op);
    if (chance(profile.testGeneration, key, id, "write-tests") && op.type !== "tests") result.push({ type: "tests", component: id });
  }
  if (result.length > 64) fail("Architecture design exceeds 64 operations; decompose the issue");
  return result;
}

const optionsFor = (config, seed) => ({ seed, limit: config.limit ?? 512, depth: config.depth ?? 32, uncertainty: config.uncertainty ?? .25 });
export function estimateImpact(g, config, request, actor, seed) {
  const profile = profileFor(config, actor);
  const ops = design(g, request, profile, seed);
  return forecast(g, ops, optionsFor(config, seed), actor, profile, []);
}

// Price against the proposed sequence, then recheck it on a moved base.
// A dependent write cannot attach to a different branch's same-named node.
export function checkOperations(index, operations, outcome) {
  const fresh = new Map(), retired = new Set(), edgeChanges = new Map();
  const unavailable = new Set();
  const available = id => {
    const c = index.components.get(id) ?? fresh.get(id);
    return c && !c.retired && !retired.has(id) && !unavailable.has(id);
  };
  const outcomes = operations.map((op, i) => {
    const result = outcome(op, i);
    const missing = op.type !== "add" && !available(op.component) ||
      op.node && (index.components.has(op.node.id) || fresh.has(op.node.id) || index.components.size + fresh.size >= LIMIT) ||
      op.other && !(op.type === "adapt" && index.components.has(op.other)) && !available(op.other) ||
      op.edge && !available(op.edge.to);
    if (missing || result !== "completed") {
      if (op.node && !fresh.has(op.node.id)) unavailable.add(op.node.id);
      return missing ? "unavailable" : result;
    }
    if (op.edge) {
      const key = edgeKey(op.edge);
      const source = op.graph === "behavioral" ? index.calls : index.outgoing;
      if (op.type !== "dependency" && !(edgeChanges.get(key) ??
          source.get(op.component)?.some(edge => edgeKey(edge) === key))) return "unavailable";
      edgeChanges.set(key, op.type === "dependency");
      if (op.type === "invert") edgeChanges.set(edgeKey({ ...op.edge, from: op.edge.to, to: op.edge.from }), true);
    }
    if (op.node) {
      unavailable.delete(op.node.id);
      fresh.set(op.node.id, node(op.node));
    }
    if (op.type === "merge" || op.type === "retire") retired.add(op.component);
    return "completed";
  });
  return { outcomes, fresh };
}

export function planChange(g, config, request, actor, seed, minutes, now) {
  const index = indexOfGraph(g), options = optionsFor(config, seed), profile = actor.external ? defaults : profileFor(config, actor);
  const steps = [...new Set([...(request.activities ?? []), ...(request.approach === "analyze" ? ["analysis"] :
    request.approach === "expert" ? ["expert", "review"] : [])])];
  const operations = actor.external ? structuredClone(request.operations) : design(g, request, profile, seed);
  const initial = forecast(g, operations, options, actor, profile, []);
  const informed = steps.length ? forecast(g, operations, options, actor, profile, steps) : initial;
  const { outcomes, fresh } = checkOperations(index, operations, (op, i) =>
    interventions.includes(op.type) && !chance(profile.refactoring, seed, i, "refactor") ? "incomplete" : "completed");
  const impact = changeImpact(g, operations, { ...options, outcomes });
  const predicted = informed.predicted, estimates = new Set(predicted);
  const actionable = outcomes.every(v => v === "completed") ? informed :
    forecast(g, operations, { ...options, outcomes }, actor, profile, steps);
  const discovered = impact.required.filter(id => !estimates.has(id) &&
    chance(profile.discovery, seed, id, actor.id, "implementation"));
  const explicit = operations.filter((o, i) => o.type === "adapt" && outcomes[i] === "completed").map(o => o.component);
  const policy = request.adapt ?? "known";
  const adapted = [...new Set([...explicit, ...(policy === "none" ? [] :
    [...(policy === "predicted" ? actionable.predicted : actionable.required), ...discovered])])]
    .filter(id => !actor.canWrite || actor.canWrite(index.components.get(id)));
  const otherTargets = operations.flatMap((op, i) => outcomes[i] !== "completed" ? [] :
    op.type === "merge" ? [op.other] : op.type === "invert" ? [op.edge.to] : []);
  const writes = new Set(adapted);
  const write = [...new Set([...impact.intended, ...adapted, ...otherTargets])];
  const touched = write.map(id => index.components.get(id) ?? fresh.get(id)).filter(c => c && !c.retired);
  const teams = new Set(), units = new Set(), repositories = new Set(), charges = new Set(), payments = new Set();
  const assumptions = new Map(), missed = impact.required.filter(id => !writes.has(id));
  const implementation = Math.max(1, Math.ceil(minutes / profile.speed));
  const cost = { implementation, comprehension: sum(steps.map(s => activities[s])), coordination: 0, verification: 0, remediation: 0 };
  let adaptation = 0, saving = 0, intervention = 0, generatedMaintenance = 0;
  for (const c of touched) {
    if (c.team && c.team !== actor.team) teams.add(c.team);
    if (c.unit) units.add(c.unit);
    if (c.repo) repositories.add(c.repo);
    const complexity = Math.log2(1 + c.size) * (1 + Math.log2(1 + c.complexity)) * (2 - c.cohesion);
    const comprehension = Math.ceil(complexity * (1 - knows(actor, c)) * (1 - .5 * c.documentation) *
      (c.generatedLines ? profile.maintenance : 1));
    cost.comprehension += comprehension;
    if (c.generatedLines) generatedMaintenance += comprehension;
    if (writes.has(c.id) && !explicit.includes(c.id)) adaptation += costOfAdaptation(c);
    for (const d of index.liabilities.get(c.id) ?? []) charges.add(d);
    for (const e of (index.outgoing.get(c.id) ?? []).slice(0, options.limit)) {
      const provider = index.components.get(e.to);
      if (provider) assumptions.set(e.to, provider.contract.version);
    }
  }
  cost.implementation += Math.ceil(adaptation / profile.speed);
  for (const [i, op] of operations.entries()) {
    const c = index.components.get(op.component) ?? fresh.get(op.component);
    if (outcomes[i] === "unavailable") continue;
    const refactor = interventions.includes(op.type);
    if (op.type === "adapter") cost.implementation += Math.ceil(costOfAdaptation(c) * 1.5);
    if (refactor) {
      const scale = ["split", "merge", "replace", "encapsulate", "extract"].includes(op.type) ? 2 : 1;
      const effort = Math.ceil(scale * costOfAdaptation(c) / profile.speed);
      intervention += effort;
      cost.remediation += effort;
      if (op.type === "repay" && outcomes[i] === "completed") for (const d of index.liabilities.get(c.id) ?? [])
        if (d.outstanding.includes(c.id) && (!op.debt || d.kind === op.debt) &&
            !(d.kind === "deferred" && c.migrating)) payments.add(d);
    }
    if (op.debt && !refactor) saving += Math.floor(implementation / 4);
  }
  saving = Math.min(saving, implementation - 1);
  cost.implementation -= saving;
  const amounts = [...charges].map(d => debtCharge(d)), interest = sum(amounts);
  cost.remediation += interest + sum([...payments].map(d => {
    const unpaid = d.outstanding.filter(id => !operations.some((o, i) => outcomes[i] === "completed" &&
      o.component === id && o.type === "repay" && (!o.debt || o.debt === d.kind)));
    return balance(d) - balance(d, unpaid.length);
  }));
  const handoffs = missingContacts(teams, config, actor);
  cost.coordination = Math.max(0, touched.length - 1) * 2 + teams.size * 3 + handoffs * 6 +
    Math.max(0, units.size - 1) * 5 + Math.max(0, repositories.size - 1) * 5;
  cost.verification = Math.ceil((informed.tests.length * 4 + informed.documentation.length * 2 + adapted.length * 3 +
    (profile.verification > 1 ? minutes / 5 : 0)) * profile.verification);
  const plan = { ...impact, operations, outcomes, target: request.target, actor: actor.id, generated: actor.agent,
    basedOn: g.revision, at: now, activities: steps, approach: request.approach ?? "direct", initial: initial.predicted,
    predicted, adapted, discovered, detections: [], missed, escaped: [], assumptions: [...assumptions],
    teams: [...teams], handoffs, cost, implementation, interest, saving, intervention, generatedMaintenance,
    charges: [...charges].map(d => index.debts.get(d)), amounts, payments: [...payments].map(d => index.debts.get(d)),
    reviewersRequired: profile.reviewers, coverage: steps.includes("tests") ? .5 : 0 };
  return { ...plan, violations: fitness(g, plan, config, now) };
}
