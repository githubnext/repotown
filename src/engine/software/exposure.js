import { indexOfGraph } from "./graph.js";

// Freeze exposure at build, not when the release lands. The strongest
// executable path wins at a join: aliases of a shared failure are correlated.
export function exposure(g, config) {
  if (!g || !config.routes?.length) return null;
  const limit = config.limit ?? 512, depth = config.depth ?? 32;
  const { runtime, components, calls } = indexOfGraph(g);
  const best = new Map(), queue = [];
  let visits = 0, truncated = false;
  function reach(id, probability, fault, distance) {
    if (probability <= (best.get(id)?.probability ?? 0) || components.get(id)?.retired) return;
    const row = { id, probability, fault, distance };
    best.set(id, row);
    queue.push(row);
  }
  for (const [i, f] of g.faults.entries()) if (!f.fixed) {
    if (queue.length >= limit) { truncated = true; break; }
    reach(f.component, f.probability ?? 1, i, 0);
  }
  walk: for (const row of queue) {
    // A stronger but longer route may run out of depth before reaching a caller.
    const strongest = best.get(row.id);
    if (strongest !== row && strongest.distance <= row.distance) continue;
    for (const edge of runtime.get(row.id) ?? []) {
      if (++visits > limit) { truncated = true; break walk; }
      if (row.distance === depth) { truncated = true; break; }
      const probability = edge.probability ?? Number(edge.kind === "failure");
      reach(edge.from, row.probability * probability, row.fault, row.distance + 1);
    }
  }
  function paths(cohort) {
    const risks = new Map();
    for (const route of config.routes) if (route.cohort === cohort || route.cohort === "all") {
      const hit = best.get(route.component);
      if (hit) risks.set(hit.fault, (risks.get(hit.fault) ?? 0) + (route.share ?? 1) * hit.probability);
    }
    return [...risks].map(([fault, share]) => ({ fault, share }));
  }
  // Freeze the executed route graph alongside the private attribution table.
  const routes = config.routes.slice(0, 32).map(({ component, share = 1, cohort }) => ({ component, share, cohort }));
  const reached = new Set(routes.map(r => r.component)), edges = [];
  for (const from of reached) {
    for (const { to, kind } of calls.get(from) ?? []) {
      if (edges.length === 32) break;
      if (!components.get(to)?.retired && ["request", "flow", "event", "failure"].includes(kind)) {
        edges.push({ from, to, kind });
        reached.add(to);
      }
    }
  }
  const standard = paths("standard"), batch = paths("batch");
  const sources = Object.fromEntries([...standard, ...batch].map(p => [p.fault, g.faults[p.fault].component]));
  return { revision: g.revision, standard, batch, truncated, routes, edges, sources };
}

// Attribution stays on the private usage stream. A rollout may stop or roll
// back in the very interval in which the candidate first served a request.
export function observeExposure(ctx, sample) {
  const g = ctx.architecture;
  function detect(fault, row) {
    if (fault.detected != null) return;
    fault.detected = ctx.now;
    const h = g.history.find(change => change.revision === fault.revision);
    h?.detections.push({ component: fault.component, source: "production", at: ctx.now, version: row.version });
    g.totals.discoverySeconds += ctx.now - fault.introduced;
    g.totals.discoveries++;
    ctx.emit("architecture:exposed", { target: fault.pull, component: fault.component, cohort: row.cohort, version: row.version });
  }
  for (const row of sample.exposure ?? []) {
    if (!row.requests) continue;
    const version = sample.candidate?.id === row.version ? sample.candidate : sample.version;
    const model = version.architecture;
    if (!model) continue;
    if (g.lastRelease !== row.version && sample.version.id === row.version) {
      g.lastRelease = row.version;
      g.totals.deployments++;
      if (model.truncated) g.totals.truncated++;
      for (const fault of g.faults) if (fault.revision <= model.revision && (!fault.fixed || fault.fixed > model.revision))
        fault.deployed ??= ctx.now;
    }
    for (const [i, path] of model[row.cohort].entries()) {
      const fault = g.faults[path.fault];
      fault.deployed ??= ctx.now;
      const count = row.hits[i];
      if (!count) continue;
      fault.activated ??= ctx.now;
      fault.exposed += count;
      g.totals.affectedRequests += count;
      if (row.observed) detect(fault, row);
    }
  }
  for (const row of sample.detections ?? []) detect(g.faults[row.fault], row);
}
