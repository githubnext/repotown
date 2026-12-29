import { sum } from "./experiment-statistics.js";
import { createProvenance } from "./provenance.js";
import { fail, random } from "./util.js";

export const roles = ["development", "review", "test", "security", "recovery"];

// Each dependency points to its inputs, never to a particular deployment.
const parents = {
  model: ["family"], family: ["provider"], version: ["model"], harness: ["engine", "skill", "mcp"],
  instructions: ["policy", "knowledge"], workflow: ["library", "image"], infrastructure: ["pool", "store"],
  evidence: ["dataset", "rubric"], tool: ["harness", "workflow", "infrastructure"],
};

export function agentMaterials(variant) {
  return { model: `model-${variant}@1`, harness: `host-${variant}@1`,
    instructions: `guide-${variant}@2`, tool: `check-${variant}@1`, workflow: `pipeline-${variant}@3`,
    infrastructure: `tenant-${variant}` };
}

export function technologyHistory(log = createProvenance()) {
  const nodes = new Map(), heads = new Map();
  function assign(at, repo, org, role, dependencies, materials = []) {
    const key = `${repo}:${role}`;
    const resolve = layer => {
      const value = dependencies[layer];
      if (typeof value !== "string" || !value) fail(`Missing technology ${layer}`);
      const inputs = (parents[layer] ?? []).map(resolve);
      const subject = `${layer}:${value}`;
      const signature = JSON.stringify([subject, inputs]);
      if (!nodes.has(signature)) nodes.set(signature, log.append({ at, type: "consumed", subject, materials: inputs }));
      return nodes.get(signature);
    };
    const inputs = [...["version", "instructions", "tool", "evidence"].map(resolve), ...materials];
    const prior = heads.get(key);
    if (prior && prior.inputs.join() === inputs.join()) return prior.id;
    const id = log.append({ at, repo, org, type: "assignment", subject: role, dependencies,
      materials: inputs, parents: prior ? [prior.id] : [] });
    heads.set(key, { id, inputs });
    return id;
  }
  return { assign, ...log };
}

export function portfolioAt(events, at) {
  const sites = new Map();
  for (const e of events) {
    if (e.at > at) break;
    if (e.type !== "assignment") continue;
    if (!sites.has(e.repo)) sites.set(e.repo, { repo: e.repo, org: e.org, assignments: {} });
    sites.get(e.repo).assignments[e.subject] = e.dependencies;
  }
  return [...sites.values()];
}

export function concentration(weights) {
  if (weights.some(n => !Number.isFinite(n) || n < 0)) fail("Invalid exposure weight");
  const total = sum(weights);
  if (!total) return { hhi: null, entropy: null, diversity: null, maximum: null };
  const shares = weights.filter(Boolean).map(n => n / total);
  const entropy = -sum(shares.map(x => x * Math.log(x)));
  return { hhi: sum(shares.map(x => x * x)), entropy, diversity: Math.exp(entropy), maximum: Math.max(...shares) };
}

export function exposureLedger() {
  const totals = new Map();
  function add(bom, value, critical) {
    for (const [layer, id] of Object.entries(bom)) {
      if (!totals.has(layer)) totals.set(layer, new Map());
      const byId = totals.get(layer);
      if (!byId.has(id)) byId.set(id, { workload: 0, value: 0, critical: 0, ordinary: 0 });
      const w = byId.get(id);
      w.workload++;
      w.value += value;
      w[critical ? "critical" : "ordinary"]++;
    }
  }
  function read(layer, weight = "workload") {
    return concentration(Array.from(totals.get(layer)?.values() ?? [], row => row[weight]));
  }
  function report() {
    return Object.fromEntries(Array.from(totals.keys(), layer => [layer, Object.fromEntries(
      ["workload", "value", "critical", "ordinary"].map(k => [k, read(layer, k)]))]));
  }
  return { add, read, report };
}

// Equal weight per root domain, not per vendor label or per transitive path.
export const domains = ["family", "version", "engine", "instructions", "library", "pool", "store", "knowledge", "dataset", "rubric"];
export function overlap(a, b, layers = domains) {
  return layers.filter(k => a[k] != null && a[k] === b[k]).length / layers.length;
}

export function coverage(bills) {
  const n = bills.length;
  if (!n) return 0;
  let shared = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) shared += overlap(bills[i], bills[j]);
  return n * n / (n + 2 * shared);
}

export function tail(losses, level = .95) {
  if (!losses.length || level < 0 || !(level < 1)) fail("Invalid tail sample");
  const sorted = losses.slice().sort((a, b) => b - a);
  const mass = (1 - level) * sorted.length, whole = Math.floor(mass);
  return { threshold: sorted[Math.ceil(mass) - 1],
    shortfall: (sum(sorted.slice(0, whole)) + (mass - whole) * (sorted[whole] ?? 0)) / mass };
}

export function verificationStats() {
  const counts = new Map();
  function record(results) {
    for (let i = 0; i < results.length; i++) for (let j = i + 1; j < results.length; j++) {
      const key = `${roles[i]}:${roles[j]}`;
      if (!counts.has(key)) counts.set(key, { n: 0, a: 0, b: 0, both: 0 });
      const c = counts.get(key);
      c.n++;
      c.a += Number(results[i]);
      c.b += Number(results[j]);
      c.both += Number(results[i] && results[j]);
    }
  }
  function report() {
    return Object.fromEntries(Array.from(counts, ([key, { n, a, b, both }]) => {
      const disagreement = (a + b - 2 * both) / n;
      const scale = Math.sqrt(a * (n - a) * b * (n - b));
      return [key, { n, disagreement, agreement: 1 - disagreement, joint: both / n,
        conditional: a ? both / a : null, incremental: (a - both) / n,
        correlation: scale ? (n * both - a * b) / scale : null }];
    }));
  }
  return { record, report };
}

// Gaussian threshold copula. Fixed unit variance even when two roles use
// different roots. The cache and all draws stay inside the generator.
export function commonCause(seed, intensity, evidenceShare) {
  if (![intensity, evidenceShare].every(n => n >= 0 && n <= 100)) fail("Invalid variance share");
  const common = intensity / 100, evidence = evidenceShare / 100;
  const factors = new Map();
  function normal(key) {
    const rng = random(JSON.stringify([seed, "factor", ...key]));
    return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  }
  function shared(layer, id, epoch) {
    const key = `${layer}:${id}:${epoch}`;
    if (!factors.has(key)) factors.set(key, normal([layer, id, epoch]));
    return factors.get(key);
  }
  return (bill, org, week, execution, updating = false, pivotal = null) => {
    const epoch = span => Math.floor((week - 1) / span);
    const inputs = pivotal && [];
    const baseWeight = Math.sqrt(common * (1 - evidence) / (updating ? 13 : 9));
    const sourceWeight = Math.sqrt(common * evidence / 2);
    function factor(layer, id, at, weight = baseWeight) {
      const value = shared(layer, id, at);
      if (inputs) inputs.push([`${layer}:${id}:${at}`, weight * value]);
      return value;
    }
    const base = [
      factor("family", bill.family, epoch(4)), factor("version", bill.version, epoch(8)),
      factor("engine", bill.engine, week), factor("instructions", bill.instructions, epoch(4)),
      factor("library", bill.library, week), factor("pool", bill.pool, week),
      factor("store", bill.store, week), factor("knowledge", bill.knowledge, epoch(13)),
      factor("organization", org, week),
    ];
    if (updating) base.push(2 * factor("update", "rollout", week, 2 * baseWeight));
    const source = factor("dataset", bill.dataset, week, sourceWeight) + factor("rubric", bill.rubric, week, sourceWeight);
    const z = Math.sqrt(1 - common) * normal(["individual", execution]) +
      sourceWeight * source + baseWeight * sum(base);
    const cutoff = -.8416212335729143; // 20th percentile of a standard normal.
    // Offline ablation only: hold every other draw fixed, set one factor to its mean.
    if (inputs && z < cutoff) for (const [key, contribution] of inputs) {
      if (z - contribution >= cutoff) pivotal.add(key);
    }
    return z < cutoff;
  };
}
