import { freeze, whole } from "../playbooks/manifest.js";

const analyses = new WeakMap();

function distribution(rows, value) {
  const histogram = {};
  let sum = 0, min = Infinity, max = 0;
  for (const row of rows) {
    const n = value(row);
    histogram[n] = (histogram[n] ?? 0) + 1;
    sum += n;
    min = Math.min(min, n);
    max = Math.max(max, n);
  }
  return { min: rows.length ? min : 0, max, mean: sum / Math.max(1, rows.length), histogram };
}

// Iterative Kosaraju as in ecosystem/network.js. Keep the condensation DAG
// and SCC weights: all members of a group have the same visibility row.
function condense(nodes, outgoing, incoming, previous, changed) {
  if (previous && !changed.size) return previous;
  // A path affected by an insertion or deletion has an unchanged prefix
  // ending at a changed consumer. Only these reverse ancestors need new rows.
  for (const i of changed) for (const parent of incoming[i]) changed.add(parent);
  const seen = new Uint8Array(nodes.length), finished = [];
  for (const start of outgoing.keys()) {
    if (seen[start]) continue;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (i < 0) finished.push(~i);
      else if (!seen[i]) {
        seen[i] = 1;
        stack.push(~i);
        for (const next of outgoing[i]) if (!seen[next]) stack.push(next);
      }
    }
  }
  const group = new Int32Array(nodes.length).fill(-1), dag = [], weights = [], depths = [];
  const reach = [], work = [];
  let depth = 0, cyclicCore = 0;
  for (const start of finished.reverse()) {
    if (group[start] !== -1) continue;
    const id = dag.length, queue = [start];
    group[start] = id;
    let distance = 0;
    for (const i of queue) {
      for (const parent of incoming[i]) {
        const from = group[parent];
        if (from === -1) {
          group[parent] = id;
          queue.push(parent);
        } else if (from !== id && dag[from].at(-1) !== id) {
          // Groups arrive in topological order, so the last edge suffices for deduplication.
          dag[from].push(id);
          distance = Math.max(distance, depths[from] + 1);
        }
      }
    }
    dag.push([]);
    weights.push(queue.length);
    depths.push(distance);
    depth = Math.max(depth, distance);
    if (queue.length > 1 || outgoing[start].has(start)) cyclicCore = Math.max(cyclicCore, queue.length);
    const reuse = previous && !changed.has(start);
    reach.push(reuse ? previous.reach[previous.group[start]] : 0);
    work.push(reuse ? previous.work[previous.group[start]] : 0);
  }
  const cycles = new Map();
  for (const [i, id] of group.entries()) {
    if (weights[id] === 1 && !outgoing[i].has(i)) continue;
    if (!cycles.has(id)) cycles.set(id, []);
    cycles.get(id).push(nodes[i].id);
  }
  return { group, dag, weights, reach, work, depth, cyclicCore, cycles: [...cycles.values()] };
}

function analyze(graph, previous) {
  const nodes = graph.components.filter(c => c.retired == null);
  const ids = new Map(), regions = new Map();
  let cohesion = 0, interfaceSurface = 0;
  const membership = nodes.map((c, i) => {
    ids.set(c.id, i);
    cohesion += c.cohesion ?? 1;
    interfaceSurface += c.capabilities?.length ?? 0;
    const region = c.region ?? c.id;
    if (!regions.has(region)) regions.set(region, { incoming: 0, outgoing: 0 });
    return regions.get(region);
  });
  const sameIds = previous?.ids.size === ids.size && nodes.every((c, i) => previous.ids.get(c.id) === i);
  const outgoing = nodes.map(() => new Set()), incoming = nodes.map(() => []), changed = new Set();
  let edges = 0, cross = 0;
  for (const edge of graph.structural ?? []) {
    const i = ids.get(edge.from), j = ids.get(edge.to);
    if (i === undefined || j === undefined || outgoing[i].has(j)) continue;
    outgoing[i].add(j);
    incoming[j].push(i);
    if (sameIds && !previous.outgoing[i].has(j)) changed.add(i);
    edges++;
    membership[i].outgoing++;
    membership[j].incoming++;
    if (membership[i] !== membership[j]) cross++;
  }
  if (sameIds) for (const [i, row] of outgoing.entries()) if (row.size !== previous.outgoing[i].size) changed.add(i);
  const topology = condense(nodes, outgoing, incoming, sameIds && previous.topology, changed);
  let expected = 0;
  for (const region of regions.values()) expected += region.incoming * region.outgoing;
  const metrics = freeze({
    components: nodes.length, edges, size: distribution(nodes, c => c.size ?? 0),
    fanIn: distribution(incoming, row => row.length), fanOut: distribution(outgoing, row => row.size),
    coupling: cross / Math.max(1, edges), cohesion: cohesion / Math.max(1, nodes.length),
    modularity: edges ? (edges - cross) / edges - expected / (edges * edges) : 0, interfaceSurface,
    depth: topology.depth, stronglyConnectedComponents: topology.dag.length,
    cycles: topology.cycles, cyclicCore: topology.cyclicCore,
  });
  return { revision: graph.revision, ids, outgoing, topology, metrics };
}

function visibility({ dag, weights, reach, work }, maxVisits) {
  const marked = new Uint32Array(dag.length), queue = new Uint32Array(dag.length);
  let visits = 0, pairs = 0;
  for (let i = dag.length - 1; i >= 0; i--) {
    if (!reach[i]) {
      let count = weights[i], cost = 0;
      if (dag[i].length === 1) {
        // A chain needs one addition per link, not one traversal per source.
        count += reach[dag[i][0]];
        cost = 1;
      } else if (dag[i].length > 1) {
        queue[0] = i;
        let length = 1;
        for (let p = 0; p < length; p++) {
          for (const next of dag[queue[p]]) {
            if (cost === maxVisits - visits) return null;
            cost++;
            if (marked[next] === i + 1) continue;
            marked[next] = i + 1;
            count += weights[next];
            queue[length++] = next;
          }
        }
      }
      reach[i] = count;
      work[i] = cost;
    }
    // Charge logical visits even for cached rows; the cap must replay identically.
    if (work[i] > maxVisits - visits) return null;
    visits += work[i];
    pairs += weights[i] * reach[i];
  }
  return { pairs, visits };
}

export function architectureMetrics(graph, { maxVisits = 1_000_000 } = {}) {
  whole(maxVisits, 0, Number.MAX_SAFE_INTEGER, "architecture maxVisits");
  let entry = analyses.get(graph);
  if (!entry || entry.revision !== graph.revision) {
    entry = analyze(graph, entry);
    analyses.set(graph, entry);
  }
  if (entry.result?.diagnostics.maxVisits === maxVisits) return entry.result;
  const pc = visibility(entry.topology, maxVisits);
  entry.result = Object.freeze({
    ...entry.metrics, reachablePairs: pc?.pairs ?? null,
    propagationCost: pc ? pc.pairs / Math.max(1, entry.metrics.components ** 2) : null,
    diagnostics: Object.freeze({ truncated: !pc, visits: pc?.visits ?? maxVisits, maxVisits }),
  });
  return entry.result;
}
