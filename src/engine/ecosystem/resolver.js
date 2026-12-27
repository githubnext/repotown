import { fail, isObject } from "../util.js";

const order = (a, b) => a === b ? 0 : a < b ? -1 : 1;
const numeric = /^\d+$/;
const versionPattern = /^([\d.*xX]+)(?:-([a-zA-Z\d-]+(?:\.[a-zA-Z\d-]+)*))?(?:\+([a-zA-Z\d-]+(?:\.[a-zA-Z\d-]+)*))?$/;

function parseVersion(value, partial = false) {
  const invalid = () => fail(partial ? "Invalid dependency range" : "Invalid package version");
  if (typeof value !== "string" || value.length > 256) invalid();
  const match = versionPattern.exec(value);
  if (!match) invalid();
  const parts = match[1].split("."), pre = match[2]?.split(".") ?? [];
  const core = [0, 0, 0];
  let width = 0;
  if (parts.length > 3) invalid();
  for (const [i, part] of parts.entries()) {
    if (/^[*xX]$/.test(part)) continue;
    if (i !== width || !/^(0|[1-9]\d*)$/.test(part) || !Number.isSafeInteger(Number(part))) invalid();
    core[width++] = Number(part);
  }
  if (width < 3 && (!partial || match[2] || match[3])) invalid();
  if (pre.some(id => /^0\d+$/.test(id))) invalid();
  return { core, pre, width };
}

function compareCore(a, b) {
  return order(a[0], b[0]) || order(a[1], b[1]) || order(a[2], b[2]);
}

function compare(a, b) {
  const core = compareCore(a.core, b.core);
  if (core) return core;
  if (!a.pre.length || !b.pre.length) return order(b.pre.length, a.pre.length);
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === y) continue;
    const nx = numeric.test(x), ny = numeric.test(y);
    if (nx !== ny) return nx ? -1 : 1;
    if (nx && x.length !== y.length) return order(x.length, y.length);
    return order(x, y);
  }
  return order(a.pre.length, b.pre.length);
}

export function compareVersions(a, b) {
  return compare(parseVersion(a), parseVersion(b));
}

export function validateVersion(version) {
  parseVersion(version);
  return version;
}

// A generated exclusive upper bound must also exclude prereleases of that tuple.
function next({ core }, index) {
  return { core: core.map((n, i) => i < index ? n : i === index ? n + 1 : 0), pre: ["0"] };
}

function comparator(op, base) {
  const { width, core } = base;
  if (!width) return () => op !== ">" && op !== "<";
  const atLeast = !base.pre.length && core.every(n => n === 0) ? () => true : v => compare(v, base) >= 0;
  if (op === "^" || op === "~") {
    let index = 0;
    if (op === "~") index = Math.min(1, width - 1);
    else while (index < width - 1 && !core[index]) index++;
    const upper = next(base, index);
    return v => atLeast(v) && compare(v, upper) < 0;
  }
  if (op === ">=") return atLeast;
  if (op === "<") return width < 3 ? v => compareCore(v.core, core) < 0 : v => compare(v, base) < 0;
  if (width < 3) {
    const upper = next(base, width - 1);
    if (op === "<=") return v => compare(v, upper) < 0;
    if (op === ">") {
      const lower = { core: upper.core, pre: [] };
      return v => compare(v, lower) >= 0;
    }
    return v => atLeast(v) && compare(v, upper) < 0;
  }
  if (op === "<=") return v => compare(v, base) <= 0;
  if (op === ">") return v => compare(v, base) > 0;
  return v => compare(v, base) === 0;
}

function parseBranch(branch) {
  const words = branch.trim().split(/\s+/), tests = [], prereleases = [];
  function add(op, value) {
    const base = parseVersion(value, true);
    if (base.pre.length) prereleases.push(base.core);
    tests.push(comparator(op, base));
  }
  if (words.length === 3 && words[1] === "-") {
    add(">=", words[0]);
    add("<=", words[2]);
  } else {
    for (let i = 0; i < words.length; i++) {
      const word = words[i], op = /^(?:[<>]=?|[=~^])/.exec(word)?.[0] ?? "";
      add(op, word.slice(op.length) || words[++i]);
    }
  }
  return (version, preview) => tests.every(test => test(version)) &&
    (!version.pre.length || preview || prereleases.some(core => !compareCore(version.core, core)));
}

function parseRange(range) {
  if (typeof range !== "string" || range.length > 512) fail("Invalid dependency range");
  const branches = range.split("||").map(parseBranch);
  return (version, preview = false) => branches.some(match => match(version, preview));
}

export function validateRange(range) {
  parseRange(range);
  return range;
}

export function satisfies(version, range, preview = false) {
  return parseRange(range)(parseVersion(version), preview);
}

const MAX_LIMIT = 4096;
const MAX_CANDIDATES = 65536;

export function packageName(name) {
  if (typeof name !== "string" || name.length > 214 || !/^(?:@[a-z0-9-][a-z0-9._-]*\/)?[a-z0-9-][a-z0-9._-]*$/.test(name))
    fail("Invalid package name");
  return name;
}

export function channel(value = "stable") {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value)) fail("Invalid package channel");
  return value === "latest" ? "stable" : value;
}

function dependencyKind(kind = "runtime") {
  if (!["runtime", "optional", "build", "development"].includes(kind)) fail("Invalid dependency kind");
  return kind;
}

function lockIndex(lock) {
  if (!Array.isArray(lock) || lock.length > MAX_LIMIT) fail("Invalid dependency lock");
  const pins = new Map();
  for (const edge of lock) {
    if (!isObject(edge)) fail("Invalid dependency lock edge");
    const { from, name, version } = edge;
    if (from !== null) {
      if (typeof from !== "string" || from.length > 471) fail("Invalid dependency lock source");
      const at = from.lastIndexOf("@");
      if (at < 1) fail("Invalid dependency lock source");
      packageName(from.slice(0, at));
      validateVersion(from.slice(at + 1));
    }
    const key = `${from}:${packageName(name)}:${dependencyKind(edge.kind)}`;
    if (!pins.has(key)) pins.set(key, new Set());
    pins.get(key).add(validateVersion(version));
  }
  return pins;
}

function select(releases, matches, tag, pins) {
  let best;
  const seen = new Set();
  for (const release of releases) {
    if (!isObject(release) || (release.withdrawn !== undefined && typeof release.withdrawn !== "boolean") ||
        (release.dependencies !== undefined && !Array.isArray(release.dependencies))) fail("Invalid package release");
    const { version } = release, parsed = parseVersion(version);
    if (seen.has(version)) fail(`Duplicate package version ${version}`);
    seen.add(version);
    if (channel(release.channel) !== tag || release.withdrawn || !matches(parsed, tag !== "stable")) continue;
    const pinned = pins?.has(version) ?? false;
    if (!best || (order(pinned, best.pinned) || compare(parsed, best.parsed) || order(version, best.release.version)) > 0)
      best = { release, parsed, pinned };
  }
  return best?.release;
}

// Compute reachability separately: a shorter build path can precede a runtime path.
function markRuntime(outgoing) {
  const reachable = new Set([null]);
  for (const from of reachable) {
    for (const edge of outgoing.get(from)?.values() ?? []) {
      if (edge.kind === "runtime" || edge.kind === "optional") {
        edge.runtime = true;
        reachable.add(`${edge.name}@${edge.version}`);
      }
    }
  }
}

export function resolveDependencies(packages, declarations, { lock = [], update = [], limit = 512, rules = [], advisories = [] } = {}) {
  if (!(packages instanceof Map) || !Array.isArray(declarations)) fail("Invalid package map or dependencies");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) fail("Invalid dependency resolution limit");
  if (!Array.isArray(update) || update.length > MAX_LIMIT) fail("Invalid dependency update list");
  const updates = new Set(), pins = lockIndex(lock), blocked = new Set();
  for (const name of update) updates.add(packageName(name));
  const edges = [], conflicts = [], outgoing = new Map(), expanded = new Set();
  const queue = [{ from: null, declarations, depth: 1 }];
  let work = 0, candidates = 0;
  traversal: for (const { from, declarations, depth } of queue) {
    const unique = new Map();
    outgoing.set(from, unique);
    for (const declaration of declarations) {
      if (++work > limit) {
        conflicts.push(`Dependency resolution limit of ${limit} declarations exceeded`);
        break traversal;
      }
      if (!isObject(declaration)) fail("Invalid dependency declaration");
      const { name, range, requires = [] } = declaration, kind = dependencyKind(declaration.kind);
      packageName(name);
      if (!Array.isArray(requires) || requires.length > 64) fail("Invalid dependency requirements");
      for (const item of requires)
        if (typeof item !== "string" || item.length > 128 || !item.trim()) fail("Invalid dependency requirement");
      const matches = parseRange(range), tag = channel(declaration.channel);
      const pkg = packages.get(name);
      if (packages.has(name) && (pkg?.name !== name || !Array.isArray(pkg.versions))) fail(`Invalid package ${name}`);
      const ignored = updates.has(name) ? rules.filter(rule => rule.name === name) : [];
      let releases = ignored.length ? (pkg?.versions ?? []).filter(v =>
        !ignored.some(rule => satisfies(v.version, rule.ignore ?? "*"))) : pkg?.versions ?? [];
      const affected = advisories.filter(a => a.name === name);
      if (affected.length) releases = releases.filter(v =>
        !updates.has(name) && lock.some(e => e.name === name && e.version === v.version) ||
        !affected.some(a => satisfies(v.version, a.range)));
      candidates += releases.length;
      if (candidates > MAX_CANDIDATES) {
        conflicts.push(`Dependency resolution candidate limit exceeded at ${name}`);
        break traversal;
      }
      const release = select(releases, matches, tag, updates.has(name) ? undefined : pins.get(`${from}:${name}:${kind}`));
      if (!release) {
        if (kind !== "optional") {
          if (affected.length) blocked.add(name);
          conflicts.push(`${from ?? "root"}: no ${tag} release satisfies ${name}@${range}`);
        }
        continue;
      }
      const { version } = release, id = `${name}@${version}`, key = `${id}:${kind}`;
      if (!unique.has(key)) {
        const edge = { from, name, version, kind, depth, requires: new Set(), runtime: false };
        unique.set(key, edge);
        edges.push(edge);
      }
      for (const item of requires) unique.get(key).requires.add(item);
      if (!expanded.has(id)) {
        expanded.add(id);
        queue.push({ from: id, declarations: release.dependencies ?? [], depth: depth + 1 });
      }
    }
  }
  markRuntime(outgoing);
  return { edges: edges.map(edge => ({ ...edge, requires: [...edge.requires].sort() })), conflicts,
    ...(blocked.size && { blocked: [...blocked] }) };
}
