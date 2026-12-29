import { createProvenance } from "./provenance.js";
import { fail } from "./util.js";

// Names are scoped by layer. A new version gets a new immutable material;
// deployments can independently replace their bindings without losing history.
export function technologyGraph() {
  const log = createProvenance(), ids = new Map(), installed = new Map();
  function material(at, name, inputs = []) {
    const key = JSON.stringify([name, inputs]);
    if (!ids.has(key)) ids.set(key, log.append({ at, type: "technology", subject: name, materials: inputs }));
    return ids.get(key);
  }
  function deploy(at, site, role, bill, cost) {
    const nodes = new Map(), inherited = new Set();
    function visit(layer) {
      if (nodes.has(layer)) return nodes.get(layer);
      const parents = {
        version: ["model"], model: ["provider", "training"], provider: ["inference"],
        implementation: ["engine", "harness", "instructions", "skills"], workflow: ["implementation", "campaign"],
        evidence: ["context", "connector"], connector: ["mcp"], knowledge: ["policy", "rubric"],
        rubric: ["grader"], infrastructure: ["pool", "environment", "artifact"],
      }[layer] ?? [];
      const inputs = parents.filter(k => Object.hasOwn(bill, k)).map(visit);
      for (const input of inputs) inherited.add(input);
      const id = material(at, `${layer}:${bill[layer]}`, inputs);
      nodes.set(layer, id);
      return id;
    }
    const leaves = Object.keys(bill).map(visit).filter(id => !inherited.has(id));
    const deployment = `${site.repo}/${role}`, fingerprint = JSON.stringify([leaves, site.criticality, cost]);
    if (installed.get(deployment) === fingerprint) return;
    installed.set(deployment, fingerprint);
    log.append({ at, type: "deployment", subject: deployment, repo: site.repo, org: site.org,
      role, criticality: site.criticality, cost, materials: [...leaves] });
  }
  return { deploy, events: log.events };
}

// Also accepts Agent Arms Race session bills and Shared Build execution
// receipts, including restored caches and their transitive producers.
export function technologyAt(events, at) {
  const current = new Map(), materials = new Map();
  for (const e of events) {
    if (e.at > at) break;
    const ancestors = new Set();
    for (const id of e.materials ?? []) {
      if (!materials.has(id)) fail("Missing technology material");
      for (const k of materials.get(id)) ancestors.add(k);
    }
    if (e.type === "technology" || e.type === "consumed") ancestors.add(e.subject);
    for (const [k, v] of Object.entries(e.dependencies ?? {})) ancestors.add(`${k}:${v}`);
    for (const k of e.resources ?? []) ancestors.add(k);
    materials.set(e.id, ancestors);
    if (e.type === "deployment" || e.dependencies || e.type === "execution") {
      const key = e.type === "deployment" ? e.subject : `execution:${e.id}`;
      current.set(key, { ...e, ancestors: [...ancestors] });
    }
  }
  return [...current.values()];
}

export function concentration(rows, key, weight = _row => 1) {
  const mass = new Map();
  let total = 0, squares = 0;
  for (const row of rows) {
    const w = weight(row), id = key(row);
    if (!Number.isFinite(w) || w <= 0 || id == null) fail("Invalid technology exposure");
    mass.set(id, (mass.get(id) ?? 0) + w);
    total += w;
    squares += w * w;
  }
  if (!total) fail("No technology observations");
  const shares = [...mass.values()].map(n => n / total);
  const hhi = shares.reduce((s, p) => s + p * p, 0);
  const entropy = shares.reduce((s, p) => s - p * Math.log(p), 0);
  return { hhi, entropy, diversity: Math.exp(entropy), exposure: Math.max(...shares),
    overlap: rows.length > 1 ? (hhi * total ** 2 - squares) / (total ** 2 - squares) : null };
}

export const dimensions = ["model", "provider", "version", "implementation", "infrastructure", "evidence", "knowledge"];
export function concentrationProfile(rows) {
  return Object.fromEntries(dimensions.map(k => [k, {
    ...concentration(rows, r => r[k]), critical: concentration(rows, r => r[k], r => r.criticality).hhi,
  }]));
}

export function independence(a, b) {
  const common = a.ancestors.filter(k => b.ancestors.includes(k));
  const distinct = keys => !common.some(id => keys.includes(id.split(":")[0]));
  return { deployment: a.subject !== b.subject,
    implementation: distinct(["model", "implementation", "harness", "instructions", "workflow", "engine", "skills"]),
    evidence: distinct(["evidence", "context", "knowledge", "mcp", "training", "rubric", "grader"]),
    operational: distinct(["pool", "environment", "artifact", "infrastructure", "provider", "inference"]),
    common };
}

export function verificationPanel(size) {
  const first = Array(size).fill(0);
  let probes = 0, misses = 0, pairs = 0, triples = 0, wrong = 0, unanimous = 0, squares = 0;
  function add(votes) {
    if (votes.length !== size || !votes.every(v => typeof v === "boolean")) fail("Invalid review panel");
    const n = votes.filter(Boolean).length;
    probes++;
    misses += n;
    pairs += n * (n - 1);
    triples += n * (n - 1) * (n - 2);
    squares += (n / size) ** 2;
    if (n === size) wrong++;
    else first[votes.indexOf(false)]++;
    if (!n || n === size) unanimous++;
  }
  function read() {
    const miss = probes ? misses / probes / size : -1;
    const variance = squares / probes - miss ** 2;
    const pair = probes && size > 1 ? pairs / probes / size / (size - 1) : -1;
    return { probes, miss, pair, conditional: miss > 0 && pair >= 0 ? pair / miss : -1,
      triple: probes && size > 2 ? triples / probes / size / (size - 1) / (size - 2) : -1,
      effective: variance > 0 ? miss * (1 - miss) / variance : -1,
      joint: probes ? wrong / probes : -1, agreement: probes ? unanimous / probes : -1,
      disagreement: probes ? 1 - unanimous / probes : -1,
      marginal: first.map(n => probes ? n / probes : -1) };
  }
  return { add, read };
}
