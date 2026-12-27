import { hash } from "../util.js";
import { satisfies } from "../ecosystem/resolver.js";
import { edgeKey, indexOfGraph } from "./graph.js";

export const chance = (p, ...key) => hash(JSON.stringify(["architecture", 1, ...key])) < p;
const surfaces = ["input", "output", "behavior"];
const boundary = ["interface", "schema", "behavior", "adapter", "configuration"];
const major = version => `${Number(version.split(".")[0]) + 1}.0.0`;
export function changedContract(c, op) {
  const next = { ...c.contract };
  if (op.type === "package") next.version = op.version;
  if (op.type === "stabilize" || op.type === "encapsulate") next.encapsulated = true;
  if (op.type === "deprecate") next.deprecated = [...new Set([...(next.deprecated ?? []), op.capability])];
  if (op.type === "removeCapability" && next.deprecated) next.deprecated = next.deprecated.filter(x => x !== op.capability);
  if (op.type === "schema" && next.encapsulated) next.representation = op.output ?? op.input ?? op.version ?? next.version;
  else if (boundary.includes(op.type) || op.type === "removeCapability") {
    next.version = op.version ?? (op.compatible ? next.version : major(next.version));
    for (const k of surfaces) if (op[k] != null) next[k] = op[k];
  }
  return next;
}

// Edges point from a consumer to a provider. Impact walks *against* them.
// A dependency records an assumption, not a promise to change or fail.
function requiresEdit(edge, provider, next, op, uncertain) {
  const { type, capability } = op;
  if (type === "package") return edge.range && !satisfies(next.version, edge.range) ||
    edge.requires?.some(name => !op.capabilities.includes(name) || op.changed?.includes(name));
  if (["retire", "merge"].includes(type)) return true;
  if (type === "replace") return !op.compatible;
  if (type === "removeCapability" || type === "extract" && capability || type === "split" && capability)
    return edge.requires?.includes(capability) && provider.capabilities.includes(capability);
  if (["addCapability", "deprecate", "tests", "document"].includes(type)) return false;
  if (edge.private || edge.shared) return true;
  if (type === "adapter" || op.compatible || type === "schema" && provider.contract.encapsulated) return false;
  if (!boundary.includes(type)) return edge.implicit && uncertain();
  const accepts = contract => (!edge.range || satisfies(contract.version, edge.range)) &&
    surfaces.every(k => edge[k] == null || edge[k] === contract[k]);
  if (provider.compatibility?.some(accepts) && (edge.range || surfaces.some(k => edge[k] != null))) return false;
  if (edge.range && !satisfies(next.version, edge.range)) return true;
  for (const key of surfaces) if (edge[key] != null && edge[key] !== next[key] && provider.contract[key] !== next[key]) return true;
  if (edge.range || surfaces.some(k => edge[k] != null)) return false;
  if (edge.implicit) return uncertain();
  if (type === "configuration") return ["config", "build", "deploy"].includes(edge.kind);
  if (type === "behavior") return ["call", "interface", "inherit"].includes(edge.kind);
  return ["interface", "data", "schema", "inherit"].includes(edge.kind);
}

export function changeImpact(graph, ops, options = {}) {
  const { limit = 512, depth = 32, seed = "", uncertainty = .25, visible = null } = options;
  const index = indexOfGraph(graph);
  const intended = new Set(ops.map(op => op.component)), required = new Set(), potential = new Set(), tests = new Set();
  const documentation = new Set(), deployments = new Set(), reviewers = new Set(), causes = [], diagnostics = [];
  const queue = [], seen = new Map(), contracts = new Map();
  const account = c => {
    if (c.unit) deployments.add(c.unit);
    for (const id of c.reviewers?.length ? c.reviewers : c.owners ?? []) reviewers.add(id);
  };
  for (const [root, op] of ops.entries()) {
    if (options.outcomes && options.outcomes[root] !== "completed") continue;
    const c = index.components.get(op.component);
    if (!c || c.retired) continue;
    account(c);
    if (["adapt", "transfer", "relocate", "migrate"].includes(op.type) ||
        op.type === "repay" && (!c.compatibility?.length || op.debt && op.debt !== "obsolete")) continue;
    const provider = contracts.get(c.id) ?? c;
    const next = changedContract(provider, op);
    contracts.set(c.id, { ...provider, contract: next });
    // Retiring an adapter is itself a migration, not a free cleanup.
    queue.push(op.type === "repay" ? { provider: { ...provider, contract: c.compatibility[0], compatibility: [] },
      next, op: { type: "interface" }, root, distance: 0 } : { provider, next, op, root, distance: 0 });
    seen.set(JSON.stringify([root, c.id]), true);
  }
  let visited = 0, examined = 0;
  trace: while (visited < queue.length) {
    const { provider, op, root, distance, next } = queue[visited++];
    const edges = index.incoming.get(provider.id) ?? [];
    if (distance >= depth && edges.length) {
      if (!diagnostics.includes("depth")) diagnostics.push("depth");
      continue;
    }
    for (const e of edges) {
      if (++examined > limit) {
        diagnostics.push("edges");
        break trace;
      }
      const c = index.components.get(e.from);
      if (!c || c.retired || visible && !visible(e, c)) continue;
      const test = e.kind === "test" || c.kind === "test", doc = e.kind === "documentation" || c.kind === "documentation";
      if (test) tests.add(c.id);
      if (doc) documentation.add(c.id);
      if (e.kind === "deploy") deployments.add(c.unit ?? c.id);
      potential.add(c.id);
      const edit = !!requiresEdit(e, provider, next, op, () =>
        visible ? (e.confidence ?? .5) >= .5 : chance(uncertainty, seed, root, edgeKey(e), "implicit"));
      causes.push({ from: provider.id, to: c.id, kind: e.kind, root, distance: distance + 1, required: edit });
      // A simultaneous edit to a consumer is not proof it met this
      // obligation. Only the origin of this particular ripple is exempt.
      if (!edit || c.id === ops[root].component) continue;
      required.add(c.id);
      account(c);
      const key = JSON.stringify([root, c.id]);
      if (!seen.has(key) || e.propagate && !seen.get(key)) {
        seen.set(key, !!e.propagate);
        // A consumer can absorb the edit. Only an explicit re-export changes
        // its public contract; private clients can still depend on its code.
        const effect = e.propagate ? { type: "interface", output: next.output } : { type: "implementation" };
        queue.push({ provider: c, next: changedContract(c, effect), op: effect, root, distance: distance + 1 });
      }
    }
  }
  return { intended: [...intended], potential: [...potential], required: [...required], causes, tests: [...tests],
    documentation: [...documentation], deployments: [...deployments], reviewers: [...reviewers], diagnostics, truncated: !!diagnostics.length };
}

// Overlay the proposed edge writes, not a copy of the repository. The depth
// bound is checked along simple paths; reaching the work cap is inconclusive.
export function fitness(graph, ops, config, actor, now, adapted = []) {
  const rules = config.rules ?? [];
  if (!rules.length) return [];
  const index = indexOfGraph(graph), changed = new Map(), results = [];
  const outgoing = id => changed.get(id) ?? index.outgoing.get(id) ?? [];
  const touched = new Set([...ops.map(op => op.component), ...adapted]);
  const newNodes = new Map(ops.filter(o => o.node).map(o => [o.node.id, o.node]));
  const lookup = id => index.components.get(id) ?? newNodes.get(id);
  const incompatible = new Set(), encapsulated = new Set();
  for (const op of ops) {
    const id = op.component;
    if (op.node) touched.add(op.node.id);
    if (op.type === "encapsulate" || op.type === "stabilize") encapsulated.add(id);
    if (!op.compatible && (["interface", "behavior", "removeCapability", "retire", "replace", "merge"].includes(op.type) ||
        op.type === "schema" && !encapsulated.has(id) && !lookup(id)?.contract?.encapsulated)) incompatible.add(id);
    if (op.type === "merge") {
      touched.add(op.other);
      changed.set(op.other, [...outgoing(op.other).filter(e => e.to !== id),
        ...outgoing(id).filter(e => e.to !== op.other && e.to !== id).map(e => ({ ...e, from: op.other }))]);
    }
    if (op.type === "merge" || op.type === "retire") changed.set(id, []);
    if (op.type === "repay") {
      const obligations = (index.liabilities.get(id) ?? []).filter(d => d.outstanding.includes(id) && (!op.debt || op.debt === d.kind));
      const edges = new Map(obligations.filter(d => d.edge).map(d => [d.edge, d.kind]));
      if (obligations.some(d => d.kind === "obsolete") && lookup(id)?.compatibility?.length) incompatible.add(id);
      if (edges.size) changed.set(id, outgoing(id).flatMap(e => {
        const kind = edges.get(edgeKey(e));
        if (kind === "bypass") return [{ ...e, private: false }];
        if (kind === "shared") return [{ ...e, shared: false }];
        return ["dependency", "cycle"].includes(kind) ? [] : [e];
      }));
    }
    if (["split", "extract", "deduplicate"].includes(op.type))
      changed.set(id, [...outgoing(id), { from: id, to: op.node?.id ?? op.other, kind: "interface" }]);
    if (op.type === "migrate")
      changed.set(id, outgoing(id).map(e => lookup(e.to)?.successor === op.other ?
        { ...e, to: op.other, private: false, shared: false } : e));
    if (!op.edge || op.graph === "behavioral") continue;
    const { from, to } = op.edge;
    const remaining = outgoing(from).filter(e => edgeKey(e) !== edgeKey(op.edge));
    if (op.type === "dependency") remaining.push(op.edge);
    changed.set(from, remaining);
    if (op.type === "invert") {
      touched.add(to);
      changed.set(to, [...outgoing(to), { ...op.edge, from: to, to: from }]);
    }
  }
  for (const id of adapted) if (encapsulated.size) {
    changed.set(id, outgoing(id).map(e => encapsulated.has(e.to) ? { ...e, private: false, shared: false } : e));
  }
  const max = config.limit ?? 512;
  function traverse(start, rule) {
    const stack = [{ id: start, at: 0 }], path = new Set([start]);
    for (let i = 0; stack.length; i++) {
      if (i >= max) return "truncated";
      const last = stack.at(-1), e = outgoing(last.id)[last.at++];
      if (!e) path.delete(stack.pop().id);
      else if (path.has(e.to)) {
        if (rule.kind === "cycles") return "cycle";
      } else {
        if (rule.kind === "depth" && stack.length > rule.max) return "depth";
        path.add(e.to);
        stack.push({ id: e.to, at: 0 });
      }
    }
    return "";
  }
  for (const id of touched) {
    const c = lookup(id);
    if (!c) continue;
    for (const rule of rules) {
      if (rule.except?.includes(id) || rule.from && ![id, c.district].includes(rule.from)) continue;
      const edges = outgoing(id);
      let reason = "";
      if (["cycles", "depth"].includes(rule.kind)) reason = traverse(id, rule);
      if (rule.kind === "owners" && c.owners?.length && !c.owners.includes(actor)) reason = "owner";
      if (rule.kind === "compatible" && incompatible.has(id)) reason = "incompatible";
      if (["forbid", "directions", "layers", "public", "isolate"].includes(rule.kind)) {
        for (const e of edges.slice(0, max)) {
          const other = lookup(e.to);
          const target = [e.to, other?.district].includes(rule.to);
          if (rule.kind === "forbid" && target || rule.kind === "directions" && !target ||
              rule.kind === "layers" && c.layer < other?.layer ||
              rule.kind === "public" && (e.private || e.shared) ||
              rule.kind === "isolate" && (c.critical || other?.critical) && c.district !== other?.district) {
            reason = rule.kind;
            break;
          }
        }
        if (!reason && edges.length > max) reason = "truncated";
      }
      if (!reason) continue;
      const waiver = config.waivers?.find(w => w.rule === rule.id && w.component === id && w.until > now);
      results.push({ rule: rule.id, component: id, reason, mode: rule.mode, ...(rule.workflow && { workflow: rule.workflow }),
        ...(waiver && { waivedUntil: waiver.until, exception: waiver.reason }) });
    }
  }
  return results;
}
