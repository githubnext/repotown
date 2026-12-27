import { fail, oneOf, random } from "../util.js";
import { DOMAINS, fields, ticket, whole } from "../playbooks/manifest.js";
import { LIMIT } from "./graph.js";

const archetypes = ["modular", "layered", "legacy", "core-periphery", "plugin", "microservices", "event-driven",
  "shared-library", "generated", "mixed"];

// As in ecosystem/network.js, each trait gets an independent empirical draw.
// A coverage intervention must not redraw the architecture or its workload.
function samplers(seed, count, archetype, distributions) {
  const defaults = {
    count, size: [80, 200, 500, 1200], fanIn: LIMIT, fanOut: archetype === "legacy" ? [4, 6, 8] : [1, 2, 2, 3],
    coupling: archetype === "legacy" ? .85 : archetype === "modular" || archetype === "generated" ? .1 : .5,
    cycles: archetype === "legacy" ? .3 : 0, cohesion: [.5, .75, 1], stability: [.5, .75, .95],
    coverage: [.25, .5, .75, 1], documentation: [.25, .5, .75], debt: 0, frequency: [1, 1, 2, 5],
    concentration: 0, overlap: .25, duplication: archetype === "generated" ? .5 : 0, abstraction: .5, migration: .5,
  };
  fields(distributions, Object.keys(defaults), "architecture distributions");
  const integers = { count: LIMIT, size: 1e9, fanIn: LIMIT, fanOut: 32, debt: 10080 };
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const spec = Object.hasOwn(distributions, key) ? distributions[key] : fallback;
    const values = Array.isArray(spec) ? spec : [spec];
    whole(values.length, 1, 1024, key);
    for (const value of values) {
      if (Object.hasOwn(integers, key)) whole(value, key === "count" ? 1 : 0, integers[key], key);
      else if (!Number.isFinite(value) || value < 0 || value > (key === "frequency" ? 1e9 : 1))
        fail(`Invalid architecture ${key}`);
    }
    const draw = random(`${seed}:architecture:${key}`);
    return [key, () => values[ticket(values.length, draw)]];
  }));
}

function componentKind(type, i, width, migrated) {
  if (type === "microservices" || type === "mixed" && migrated) return "service";
  if (type === "core-periphery" && i < width) return "api";
  if (type === "plugin") return i ? "package" : "interface";
  if (type === "shared-library") return i < width ? "library" : "package";
  if (type === "event-driven") return i < width ? "schema" : "service";
  return "module";
}

// Regions are interleaved columns. A layer is one row. Probe a bounded
// number of candidates even if every eligible provider has exhausted fan-in.
function provider(i, first, end, width, cross, incoming, selected, draw) {
  const column = i % width, start = cross ? first : first + column, stride = cross ? 1 : width;
  const count = Math.ceil((end - start) / stride);
  if (count < 1) return -1;
  const offset = ticket(count, draw);
  for (let k = 0; k < Math.min(count, 64); k++) {
    const j = start + (offset + k) % count * stride;
    if (incoming[j] && !selected.has(j) && (!cross || j % width !== column)) return j;
  }
  return -1;
}

function connect(components, type, width, sample, seed) {
  const structural = [], behavioral = [], publishers = new Map();
  const incoming = Uint32Array.from(components, sample.fanIn), outgoing = Uint8Array.from(components, sample.fanOut);
  const draw = random(`${seed}:providers`), boundary = random(`${seed}:boundaries`), reverse = random(`${seed}:cycles`);
  const duplicate = random(`${seed}:copies`);
  function link(i, j) {
    if (structural.length === 1_000_000) fail("Architecture exceeds one million dependencies");
    incoming[j]--;
    outgoing[i]--;
    const a = components[i], b = components[j];
    const remote = a.kind === "service" || b.kind === "service";
    const kind = b.kind === "schema" ? "schema" : b.kind === "interface" ? "interface" :
      remote ? a.kind === b.kind ? "call" : "interface" : "import";
    structural.push({ from: a.id, to: b.id, kind, range: "^1.0.0", requires: [b.capabilities[0]],
      input: b.contract.input, output: b.contract.output, behavior: b.contract.behavior,
      propagate: a.kind === "library" && b.kind === "library" || type === "generated" && kind === "interface" });
    if (type === "event-driven") return;
    const [caller, callee] = type === "plugin" ? [b, a] : [a, b];
    behavioral.push({ from: caller.id, to: callee.id, kind: remote ? "request" : "flow", probability: .5 });
  }
  // Descending order reserves room for reciprocal edges in both degree budgets.
  for (let i = components.length - 1; i > 0; i--) {
    const row = i - i % width;
    let first = 0, end = i;
    if (type === "layered") {
      first = Math.max(0, row - width);
      end = row;
    } else if (type === "plugin") end = 1;
    else if (type === "core-periphery" || type === "shared-library") end = Math.min(i, width);
    else if (type === "event-driven") end = i < width ? 0 : width;
    const coupling = sample.coupling(), cycles = sample.cycles(), selected = new Set(), emitters = new Set();
    const choose = cross => provider(i, first, end, width, cross, incoming, selected, draw);
    const facade = type === "generated" && row && components[i % width].kind === "interface" && coupling < 1;
    while (outgoing[i] && end) {
      let j;
      if (facade && !selected.size && incoming[i % width]) {
        j = i % width;
      } else {
        const cross = boundary() < coupling;
        j = choose(cross);
        if (j < 0 && coupling > 0 && coupling < 1) j = choose(!cross);
        if (j < 0) break;
      }
      if (type === "shared-library") end = i;
      selected.add(j);
      if (selected.size === 1 && duplicate() < sample.duplication()) {
        // Inline one implementation instead of acquiring a dependency on it.
        components[i].responsibilities.push(components[j].capabilities[0]);
        outgoing[i]--;
        continue;
      }
      link(i, j);
      if (reverse() < cycles && outgoing[j] && incoming[i]) link(j, i);
      if (type === "event-driven") {
        // Schemas are static dependencies; events go between their users.
        const caller = publishers.get(j);
        if (!caller) publishers.set(j, components[i].id);
        else if (!emitters.has(caller)) {
          emitters.add(caller);
          behavioral.push({ from: caller, to: components[i].id, kind: "event", probability: .5 });
        }
      }
    }
  }
  return { structural, behavioral };
}

export function generateArchitecture({ seed = 1, count = 100, archetype = "modular", distributions = {} } = {}) {
  whole(seed, 0, 0xffffffff, "architecture seed");
  oneOf(archetype, archetypes, "architecture archetype");
  const sample = samplers(seed, count, archetype, distributions);
  const n = sample.count(), width = Math.floor(Math.sqrt(n)), components = [], debt = [];
  const overlap = random(`${seed}:owners`), concentrate = random(`${seed}:responsibilities`);
  const abstract = random(`${seed}:interfaces`), migrate = random(`${seed}:migration`);
  for (let i = 0; i < n; i++) {
    const id = `c-${i}`, feature = `feature-${i}`, column = i % width, layer = Math.floor(i / width);
    const facade = archetype === "generated" && i < width && abstract() < sample.abstraction();
    const kind = facade ? "interface" : componentKind(archetype, i, width, migrate() < sample.migration());
    const owners = [`owner-${i}`], size = sample.size();
    if (n > 1 && overlap() < sample.overlap()) owners.push(`owner-${(i + 1) % n}`);
    const separate = kind === "service" || kind === "package" || kind === "library";
    components.push({
      id, kind, layer, region: `region-${column}`, domain: DOMAINS[column % DOMAINS.length], paths: [`src/${id}.js`],
      repo: `synthetic/${separate ? id : "app"}`, unit: separate && archetype !== "plugin" ? id : "app",
      team: `team-${column}`, owners, reviewers: [...owners], size, complexity: Math.ceil(size / 50),
      coverage: sample.coverage(), cohesion: sample.cohesion(), documentation: sample.documentation(),
      frequency: sample.frequency(), stability: sample.stability(), generated: archetype === "generated",
      responsibilities: [], capabilities: [feature],
      contract: { version: "1.0.0", input: "request", output: "response", behavior: feature },
    });
    // Move implementation responsibilities, never the public feature contract.
    const implementer = concentrate() < sample.concentration() ? i - layer % 16 * width : i;
    components[implementer].responsibilities.push(feature);
    const principal = sample.debt();
    if (principal) debt.push({ kind: "deferred", components: [id], principal });
  }
  return { version: 1, components, ...connect(components, archetype, width, sample, seed), debt, evolution: [] };
}
