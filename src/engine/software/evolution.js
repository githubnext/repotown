import { clamp, fail } from "../util.js";
import { EDGE_LIMIT, edgeKey, indexOfGraph, interventions, node, reindex } from "./graph.js";
import { changedContract, changeImpact } from "./impact.js";
import { balance, checkOperations, costOfAdaptation, debtCharge, sum, total } from "./planning.js";

const add = (list, value) => { if (value && !list.includes(value)) list.push(value); };
const drop = (list, value) => list.filter(x => x !== value);
const ring = (rows, value, limit = 256) => {
  if (rows.length >= limit) rows.shift();
  rows.push(value);
};
function put(g, graph, edge, remove = false) {
  const index = indexOfGraph(g);
  const [forward, reverse] = graph === "structural" ? [index.outgoing, index.incoming] : [index.calls, index.runtime];
  const old = forward.get(edge.from)?.find(e => e.to === edge.to && e.kind === (edge.kind ?? "import"));
  if (old) {
    for (const rows of [g[graph], forward.get(old.from), reverse.get(old.to)]) rows.splice(rows.indexOf(old), 1);
  }
  if (!remove) {
    if (g[graph].length >= EDGE_LIMIT) fail(`Architecture ${graph} capacity exceeded`);
    const value = { kind: "import", ...structuredClone(edge) };
    g[graph].push(value);
    index.append(forward, edge.from, value);
    index.append(reverse, edge.to, value);
  }
}

// Reserve headroom before publishing any writes. An extraction can retain a
// subset of the old edge's requirements as well as adding the new route.
export function capacityBlocker(g, plan) {
  const index = indexOfGraph(g);
  let structural = g.structural.length, behavioral = g.behavioral.length;
  for (const [i, op] of plan.operations.entries()) {
    if (plan.outcomes[i] !== "completed") continue;
    if (op.type === "dependency") {
      const runtime = op.graph === "behavioral";
      const rows = (runtime ? index.calls : index.outgoing).get(op.component);
      if (!rows?.some(e => e.to === op.edge.to && e.kind === (op.edge.kind ?? "import"))) {
        if (runtime) behavioral++;
        else structural++;
      }
    }
    if (op.type === "deduplicate") structural++;
    if (op.type === "split" || op.type === "extract") {
      structural++;
      if (op.capability) {
        structural += index.incoming.get(op.component)?.length ?? 0;
        behavioral += index.runtime.get(op.component)?.length ?? 0;
      }
    }
  }
  for (const i of plan.payments) if (g.debt[i].kind === "duplicate") structural += g.debt[i].components.length;
  if (plan.adapted.length && (structural + g.faults.length > EDGE_LIMIT || behavioral + 6 * g.faults.length > EDGE_LIMIT)) {
    const paid = new Set(plan.adapted);
    for (const f of g.faults) if (!f.fixed && f.destination && paid.has(f.component)) {
      structural++;
      behavioral += index.calls.get(f.component)?.length ?? 0;
    }
  }
  if (structural > EDGE_LIMIT || behavioral > EDGE_LIMIT) return "Architecture edge capacity exceeded";
  return null;
}

function introduced(g, spec, generated) {
  const c = node(spec, g.revision);
  c.added = c.size;
  g.totals.added += c.size;
  if (c.size && generated && spec.generated !== false) {
    c.generated = true;
    c.generatedLines = c.size;
  }
  return c;
}

function lineage(g, c, op, other, generated) {
  if (op.node && op.type !== "add") {
    const child = op.type === "replace" ? introduced(g, op.node, generated) : node(op.node, g.revision);
    g.components.push(child);
    child.origin = c.id;
    if (op.type === "replace") {
      child.migrating = c.migrating = true;
      c.successor = child.id;
      if (!child.capabilities.length) child.capabilities = [...c.capabilities];
    } else {
      const extracted = Math.min(c.size, op.node.size ?? Math.floor(c.size / 2));
      child.size = extracted;
      c.size -= extracted;
      child.generatedLines = Math.min(extracted, c.generatedLines);
      child.generated = child.generatedLines > 0;
      c.generatedLines -= child.generatedLines;
      if (op.capability) {
        add(child.capabilities, op.capability);
        c.capabilities = drop(c.capabilities, op.capability);
      }
      c.complexity = Math.max(1, c.complexity * .65);
      put(g, "structural", { from: c.id, to: child.id, kind: "interface" });
    }
    reindex(g);
  }
  if (op.type === "merge") {
    for (const key of ["capabilities", "responsibilities"]) for (const value of c[key]) add(other[key], value);
    other.size += c.size;
    other.generatedLines += c.generatedLines;
    if (c.generatedLines) other.generated = true;
    other.complexity += c.complexity;
    other.modified = g.revision;
    c.successor = other.id;
    c.retired = g.revision;
    const index = indexOfGraph(g);
    for (const [graph, map] of [["structural", index.outgoing], ["behavioral", index.calls]]) {
      for (const e of [...map.get(c.id) ?? []]) {
        put(g, graph, e, true);
        if (e.to !== other.id && e.to !== c.id) put(g, graph, { ...e, from: other.id });
      }
    }
    reindex(g);
  }
  if (op.type === "retire") {
    c.retired = g.revision;
    c.migrating = false;
    const next = indexOfGraph(g).components.get(c.successor);
    if (next) next.migrating = false;
    reindex(g);
  }
}

function bindContract(edge, provider) {
  if (edge.range) edge.range = `^${provider.contract.version}`;
  if (edge.requires) edge.requires = edge.requires.filter(cap => provider.capabilities.includes(cap));
  for (const k of ["input", "output", "behavior"]) if (edge[k] && provider.contract[k]) edge[k] = provider.contract[k];
  if (provider.contract.encapsulated) edge.private = edge.shared = false;
  return edge;
}

function modify(g, c, op, other, generated) {
  const before = c.contract;
  c.contract = changedContract(c, op);
  if (op.type === "package") c.capabilities = [...op.capabilities];
  if (op.type === "adapter" || op.compatible && ["schema", "interface", "behavior"].includes(op.type)) {
    c.compatibility ??= [];
    c.compatibility.push(before);
  }
  if (op.type === "stabilize" || op.type === "encapsulate") c.stability = 1;
  if (op.type === "addCapability" && !c.capabilities.includes(op.capability)) {
    c.capabilities.push(op.capability);
    g.totals.capabilities++;
  }
  if (op.type === "removeCapability") c.capabilities = drop(c.capabilities, op.capability);
  if (op.responsibility) add(c.responsibilities, op.responsibility);
  if (op.type === "transfer") {
    if (op.owners) c.owners = [...op.owners];
    if (op.team) c.team = op.team;
  }
  if (op.type === "relocate") {
    c.repo = op.repo;
    if (op.unit) c.unit = op.unit;
    reindex(g);
  }
  if (op.edge) {
    const graph = op.graph ?? "structural";
    put(g, graph, op.edge, op.type !== "dependency");
    if (op.type === "invert") put(g, graph, { ...op.edge, from: op.edge.to, to: c.id });
  }
  if (op.type === "duplicate") {
    add(c.capabilities, op.capability ?? other.capabilities[0]);
    c.duplicates ??= [];
    add(c.duplicates, other.id);
    g.totals.duplicated++;
  }
  if (op.type === "deduplicate") {
    c.duplicates = drop(c.duplicates ?? [], other.id);
    put(g, "structural", { from: c.id, to: other.id, kind: "interface" });
  }
  if (op.type === "migrate") {
    for (const e of [...indexOfGraph(g).outgoing.get(c.id) ?? []]) {
      const original = indexOfGraph(g).components.get(e.to);
      if (original.successor === other.id) {
        put(g, "structural", e, true);
        put(g, "structural", bindContract({ ...e, to: other.id, private: false, shared: false }, other));
      }
    }
    for (const e of [...indexOfGraph(g).calls.get(c.id) ?? []]) {
      if (indexOfGraph(g).components.get(e.to).successor !== other.id) continue;
      put(g, "behavioral", e, true);
      put(g, "behavioral", { ...e, to: other.id });
    }
  }
  if (op.type === "tests") c.coverage += .4 * (1 - c.coverage);
  if (op.type === "document") c.documentation += .5 * (1 - c.documentation);
  if (op.type === "simplify") c.complexity = Math.max(1, c.complexity * .7);
  const added = op.added ?? (op.type === "duplicate" ? Math.ceil(other.size / 2) :
    op.type === "adapter" ? 20 : op.type === "implementation" || op.type === "addCapability" ? 10 : 0);
  const removed = Math.min(c.size, op.removed ?? (op.type === "simplify" || op.type === "deduplicate" ?
    Math.ceil(c.size / 4) : op.type === "retire" ? c.size : 0));
  c.size += added - removed;
  c.generatedLines = Math.max(0, c.generatedLines - removed) + (generated ? added : 0);
  c.generated ||= !!generated && !!added;
  c.added += added;
  c.removed += removed;
  c.complexity = Math.max(0, c.complexity + (added - removed) / 100);
  g.totals.added += added;
  g.totals.removed += removed;
  lineage(g, c, op, other, generated);
}

function adaptations(g, plan, touched) {
  const index = indexOfGraph(g), paid = new Set(plan.adapted), obligations = new Map();
  const key = cause => edgeKey({ from: cause.to, to: cause.from, kind: cause.kind });
  for (const cause of plan.causes) if (cause.required && plan.outcomes[cause.root] === "completed" && paid.has(cause.to)) {
    const op = plan.operations[cause.root];
    const moved = ["split", "extract"].includes(op?.type) && op.component === cause.from && op.capability;
    obligations.set(key(cause), moved ? { ...cause, destination: op.node.id, capability: moved } : cause);
  }
  for (const f of g.faults) if (!f.fixed && paid.has(f.component)) {
    const explicit = plan.operations.some((op, i) => plan.outcomes[i] === "completed" && op.type === "adapt" &&
      op.component === f.component && (!op.other || op.other === f.provider));
    const cause = { from: f.provider, to: f.component, kind: f.kind, destination: f.destination, capability: f.capability };
    const rebase = plan.rebased?.includes(f.component) && f.revision > plan.basedOn && f.revision <= plan.refreshed &&
      plan.assumptions.some(([provider]) => provider === f.provider);
    if (explicit || f.kind !== "local" && (rebase || obligations.has(key(cause)))) {
      if (f.kind !== "local" && !obligations.has(key(cause))) obligations.set(key(cause), cause);
      f.fixed = g.revision;
    }
  }
  // Publish re-exports before binding ranges. Otherwise a diamond or cycle
  // can leave an already paid consumer on the provider's previous version.
  const changed = new Set(), links = [];
  for (const cause of obligations.values()) {
    const { to: id, from, kind } = cause;
    const consumer = index.components.get(id), provider = index.components.get(from);
    const edge = index.outgoing.get(id)?.find(e => e.to === from && e.kind === kind);
    if (!edge || consumer.retired) continue;
    const next = index.components.get(cause.destination ?? provider.successor) ?? provider;
    if (edge.propagate && !changed.has(id)) {
      changed.add(id);
      consumer.contract = changedContract(consumer, { type: "interface", output: next.contract.output });
    }
    links.push({ edge, next, provider, capability: cause.capability });
  }
  for (const { edge, next, provider, capability } of links) {
    const id = edge.from;
    if (next === provider && !provider.retired) {
      bindContract(edge, next);
      continue;
    }
    const retained = capability && edge.requires?.filter(cap => cap !== capability);
    if (retained?.length) edge.requires = retained;
    else put(g, "structural", edge, true);
    if (next !== provider && id !== next.id) put(g, "structural", bindContract({
      ...edge, to: next.id, ...(capability && { requires: [capability] }),
    }, next));
    for (const e of [...index.calls.get(id) ?? []]) {
      if (e.to !== provider.id) continue;
      if (!retained?.length) put(g, "behavioral", e, true);
      if (next !== provider && id !== next.id) put(g, "behavioral", { ...e, to: next.id });
    }
  }
  for (const id of paid) {
    const component = index.components.get(id);
    if (component && !component.retired) touched.add(id);
  }
  return paid;
}

function cochange(g, touched, repair, migration) {
  const index = indexOfGraph(g);
  if (touched.length > 64) ring(g.diagnostics, { revision: g.revision, reason: "co-change footprint", omitted: touched.length - 64 });
  const sample = touched.slice(0, 64);
  for (const from of sample) for (const to of sample) if (from !== to) {
    const key = edgeKey({ from, to });
    let e = index.pairs.get(key);
    if (!e) {
      if (g.evolution.length >= EDGE_LIMIT) {
        ring(g.diagnostics, { revision: g.revision, reason: "co-change limit" });
        return;
      }
      e = { from, to, count: 0, source: "git", confidence: 1 };
      g.evolution.push(e);
      index.pairs.set(key, e);
      index.append(index.history, from, e);
    }
    e.count++;
    if (repair) e.repairs = (e.repairs ?? 0) + 1;
    if (migration) e.migrations = (e.migrations ?? 0) + 1;
  }
}

function remediate(g, d, id) {
  const index = indexOfGraph(g), c = index.components.get(id);
  if (d.kind === "obsolete") c.compatibility = [];
  if (d.kind === "duplicate" && c.duplicates) for (const other of d.components) {
    if (!c.duplicates.includes(other)) continue;
    c.duplicates = drop(c.duplicates, other);
    put(g, "structural", { from: id, to: other, kind: "interface" });
  }
  for (const edge of [...index.outgoing.get(id) ?? []]) {
    if (!d.edge || d.edge !== edgeKey(edge)) continue;
    if (d.kind === "bypass") edge.private = false;
    if (d.kind === "shared") edge.shared = false;
    if (["dependency", "cycle"].includes(d.kind)) put(g, "structural", edge, true);
  }
}

function cycle(g, edge, limit) {
  const { outgoing } = indexOfGraph(g), seen = new Set([edge.to]);
  let visits = 0;
  for (const id of seen) {
    if (id === edge.from) return true;
    for (const e of outgoing.get(id) ?? []) {
      if (++visits > limit) {
        ring(g.diagnostics, { revision: g.revision, reason: "cycle search limit", component: edge.from });
        return false;
      }
      seen.add(e.to);
    }
  }
  return false;
}

function liabilities(g, plan, touched, at, limit) {
  const paid = [];
  const payments = new Set(plan.payments);
  for (const [i, index] of plan.charges.entries()) {
    const d = g.debt[index];
    // The work was priced before another branch could retire this debt.
    d.interest += plan.amounts[i];
    d.exposure++;
    if (d.paid) continue;
    const before = balance(d);
    d.outstanding = d.outstanding.filter(id => !plan.operations.some((op, i) => {
      if (plan.outcomes[i] !== "completed" || op.component !== id) return false;
      if (op.type === "repay" && (!op.debt || op.debt === d.kind) && payments.has(index)) {
        remediate(g, d, id);
        return true;
      }
      if (d.edge && op.edge && d.edge !== edgeKey(op.edge)) return false;
      return op.type === "deduplicate" && d.kind === "duplicate" && d.components.includes(op.other) ||
        op.type === "simplify" && ["dead", "mixed"].includes(d.kind) ||
        op.type === "stabilize" && d.kind === "unstable" ||
        op.type === "encapsulate" && !d.edge && ["shared", "bypass"].includes(d.kind) ||
        d.edge && ["removeDependency", "invert", "breakCycle"].includes(op.type) && ["cycle", "dependency", "bypass", "shared"].includes(d.kind) ||
        op.type === "retire" && ["obsolete", "deferred"].includes(d.kind);
    }));
    if (before !== balance(d)) {
      g.totals.principal -= before - balance(d);
      reindex(g);
    }
    if (!d.outstanding.length) {
      d.paid = g.revision;
      paid.push(index);
    }
  }
  // Only actual subsequent touches earn avoided interest; no forecast credit.
  for (const inv of g.investments) {
    if (inv.revision > plan.basedOn) continue;
    for (const i of inv.paid) if (g.debt[i].components.some(id => touched.includes(id)))
      inv.savings += debtCharge(g.debt[i], g.debt[i].principal);
    if (inv.savings >= inv.cost) inv.payback ??= at - inv.at;
  }
  if (plan.intervention) g.investments.push({ at, revision: g.revision, cost: total(plan.cost), savings: 0, paid });
  const decisions = plan.operations.filter((op, i) => op.debt && !interventions.includes(op.type) && plan.outcomes[i] === "completed");
  let remainder = plan.saving;
  for (const [i, op] of plan.operations.entries()) {
    if (plan.outcomes[i] !== "completed") continue;
    const c = indexOfGraph(g).components.get(op.component);
    const kind = op.type === "repay" ? null : op.debt ?? (op.type === "adapter" ? "obsolete" :
      op.type === "duplicate" ? "duplicate" : op.type === "replace" ? "deferred" :
        op.type === "addCapability" && ["api", "interface"].includes(c.kind) && c.stability < .5 ? "unstable" :
          op.type === "dependency" && op.edge.shared ? "shared" : op.type === "dependency" && op.edge.private ? "bypass" :
            op.type === "dependency" && op.graph !== "behavioral" && cycle(g, op.edge, limit) ? "cycle" : null);
    if (!kind) continue;
    const index = indexOfGraph(g);
    if (op.edge && index.liabilities.get(c.id)?.some(d => d.edge === edgeKey(op.edge) && d.kind === kind)) continue;
    const components = [...new Set([c.id, op.other, op.edge?.to].filter(Boolean))];
    const saved = decisions.includes(op) ? Math.min(remainder, Math.ceil(plan.saving / decisions.length)) : 0;
    remainder -= saved;
    const principal = Math.min(10080, Math.max(1, costOfAdaptation(c) + saved));
    const d = { origin: plan.head, decision: op.type, kind, components, saved, principal, ...(op.edge && { edge: edgeKey(op.edge) }),
      revision: g.revision, interest: 0, exposure: 0, outstanding: [c.id] };
    index.debts.set(d, g.debt.length);
    g.debt.push(d);
    g.totals.principal += principal;
    for (const id of components) index.append(index.liabilities, id, d);
  }
}

function refresh(g, plan, config, seed) {
  const { operations } = plan;
  const { outcomes } = checkOperations(indexOfGraph(g), operations, (_, i) => plan.outcomes[i]);
  // A new consumer was not in the quote. It can become a miss, never a free edit.
  const actual = changeImpact(g, operations, { ...config, outcomes, seed });
  if (outcomes.some((v, i) => v !== plan.outcomes[i])) {
    const cancelled = new Set(plan.causes.filter(e => outcomes[e.root] !== "completed").map(e => e.to));
    for (const e of actual.causes) if (e.required) cancelled.delete(e.to);
    for (const [i, op] of operations.entries()) if (op.type === "adapt" && outcomes[i] === "completed") cancelled.delete(op.component);
    plan.adapted = outcomes.includes("completed") ? plan.adapted.filter(id => !cancelled.has(id)) : [];
  }
  const diagnostics = [...new Set([...plan.diagnostics, ...actual.diagnostics])];
  Object.assign(plan, actual, { outcomes, diagnostics, truncated: !!diagnostics.length });
}

// Settlement is the only writer. A preview, push, check, closed PR or stale
// completion can never publish a component, pay a principal or earn savings.
export function landChange(g, plan, { head, pull, at, repair = false, config = null, seed = [], defects = [] }) {
  if (!head || g.history.some(h => h.head === head)) fail("Invalid or repeated architecture merge");
  if (g.revision !== plan.basedOn) refresh(g, plan, config, seed);
  const blocker = capacityBlocker(g, plan);
  if (blocker) fail(blocker);
  const revision = ++g.revision;
  plan.head = head;
  const writes = new Set();
  for (const [i, op] of plan.operations.entries()) {
    if (plan.outcomes[i] !== "completed") continue;
    const { components } = indexOfGraph(g);
    const c = op.type === "add" ? introduced(g, op.node, plan.generated) : components.get(op.component);
    if (op.type === "add") {
      g.components.push(c);
      reindex(g);
    }
    modify(g, c, op, components.get(op.other), plan.generated);
    writes.add(c.id);
    if (op.node) writes.add(op.node.id);
    if (op.type === "merge") writes.add(op.other);
    if (op.type === "invert") writes.add(op.edge.to);
  }
  const paid = adaptations(g, plan, writes), touched = [...writes];
  const t = g.totals;
  for (const id of touched) {
    const c = indexOfGraph(g).components.get(id);
    c.modified = revision;
    c.touches++;
    c.effort += total(plan.cost) / touched.length;
  }
  const required = new Set(plan.required), unresolved = new Set();
  plan.escaped = plan.required.filter(id => !paid.has(id));
  for (const cause of plan.causes) {
    const { from: provider, to: component, kind } = cause;
    const key = edgeKey(cause);
    if (!cause.required || plan.outcomes[cause.root] !== "completed" || !required.has(component) ||
        paid.has(component) || unresolved.has(key)) continue;
    unresolved.add(key);
    const op = plan.operations[cause.root];
    const moved = ["split", "extract"].includes(op.type) && op.component === provider && op.capability;
    g.faults.push({ component, provider, revision, head, pull, kind, introduced: at, exposed: 0,
      ...(moved && { capability: moved, destination: op.node.id }) });
  }
  for (const { id, localComponent, severity } of defects) {
    g.faults.push({ component: localComponent, provider: localComponent, defect: id, revision, head, pull,
      kind: "local", probability: severity * .08, introduced: at, exposed: 0 });
    t.localEscapes++;
  }
  const migration = plan.operations.some(o => ["migrate", "replace", "adapter"].includes(o.type));
  cochange(g, touched, repair, migration);
  liabilities(g, plan, touched, at, config?.limit ?? 512);
  for (const k of Object.keys(plan.cost)) t[k] += plan.cost[k];
  t.intendedCost += plan.implementation;
  t.generation += plan.generated ? plan.cost.implementation : 0;
  t.generatedMaintenance += plan.generatedMaintenance;
  t.interest += plan.interest;
  t.componentsTouched += touched.length;
  t.maintenance += repair || plan.operations.every(o => interventions.includes(o.type)) ?
    total(plan.cost) : plan.cost.remediation;
  t.intended += plan.intended.length;
  t.required += plan.required.length;
  t.adapted += plan.adapted.length;
  t.missed += plan.escaped.length;
  t.predicted += plan.predicted.length;
  t.correct += plan.predicted.filter(id => required.has(id)).length;
  t.unnecessary += plan.adapted.filter(id => !required.has(id) && !plan.intended.includes(id)).length;
  t.estimationError += Math.abs(plan.initial.length - plan.required.length);
  t.discoverySeconds += sum(plan.detections.map(d => d.at - plan.at));
  t.discoveries += plan.detections.length;
  t.crossTeam += Number(plan.teams.length > 0);
  t.handoffs += plan.handoffs;
  t.violations += plan.violations.filter(v => !v.waivedUntil).length;
  t.waivers += plan.violations.filter(v => v.waivedUntil).length;
  if (plan.truncated || plan.outcomes.some(v => v !== "completed")) {
    t.truncated += Number(plan.truncated);
    ring(g.diagnostics, { revision, target: plan.target, limits: plan.diagnostics, outcomes: plan.outcomes });
  }
  ring(g.history, { ...structuredClone(plan), revision, pull, at, started: plan.at, touched, repair,
    principal: t.principal, dependencies: g.structural.length, effort: total(plan.cost) });
  return touched;
}

export function economicMetrics(g) {
  const t = g.totals, cost = t.implementation + t.comprehension + t.coordination + t.verification + t.remediation;
  const ratio = (n, d) => d ? n / d : null;
  const active = g.components.reduce((n, c) => n + Number(!c.retired), 0);
  const invested = sum(g.investments.map(i => i.cost)), saved = sum(g.investments.map(i => i.savings));
  return { ...t, revision: g.revision, cost, active, amplification: ratio(cost - t.intendedCost, t.intendedCost),
    costPerCapability: ratio(cost, t.capabilities), componentsPerCapability: ratio(t.componentsTouched, t.capabilities),
    precision: ratio(t.correct, t.predicted), recall: ratio(t.correct, t.required), scopeError: ratio(t.estimationError, g.revision),
    discoveryLatency: ratio(t.discoverySeconds, t.discoveries), dependencyGrowth: g.structural.length - t.initialDependencies,
    deletionRate: ratio(t.removed, t.added + t.removed), duplicationRate: ratio(t.duplicated, g.revision),
    crossTeamFrequency: ratio(t.crossTeam, g.revision), maintenancePerComponent: ratio(t.maintenance, active),
    investment: invested, savings: saved, roi: ratio(saved - invested, invested),
    lifetimeGeneratedCost: t.generation + t.generatedMaintenance,
    changeFrequency: g.evolution.slice(0, 256).map(e => ({ from: e.from, to: e.to, count: e.count,
      probability: e.source === "git" ? clamp(e.count / Math.max(1, indexOfGraph(g).components.get(e.from).touches), 0, 1) : null })),
  };
}
