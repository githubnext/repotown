import { posix } from "node:path";
import { parseArgs } from "node:util";
import ts from "typescript";
import { packageName } from "../src/engine/ecosystem/resolver.js";
import { architectureSettings, edgeKey } from "../src/engine/software/graph.js";
import { isObject } from "../src/engine/util.js";
import { localHistory } from "./architecture-git.mjs";
import { addHistory, validateArchitecture } from "./architecture-validation.mjs";

const source = /\.[cm]?[jt]sx?$/i;
const test = /(?:^|\/)(?:tests?|specs?|__tests__)\/|(?:^|[./])(?:test|spec)\.[cm]?[jt]sx?$/i;
const extensions = [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".cts", ".cjs"];
const stem = path => posix.basename(path, posix.extname(path)).replace(/\.(?:test|spec)$/i, "");

// Restrict repository-supplied patterns to a small glob subset. Prefix segments
// so '*' includes dotfiles, as in CODEOWNERS. Never traverse the filesystem.
function pattern(raw, ownership = false) {
  if (typeof raw !== "string" || raw.length > 200 || !/^[-\w@./*?]+$/.test(raw) ||
      raw.split("*").length > 7 || raw.split("/").includes("..")) return null;
  let body = raw.replace(/^\.\//, "").replace(/\/$/, "");
  if (ownership && !body.includes("/")) body = `**/${body}`;
  if (ownership && raw.endsWith("/")) body += "/**";
  const glob = body.replace(/^\//, "").split("/").map(s => s === "**" ? s : `_${s}`).join("/");
  return path => posix.matchesGlob(`_${path.replaceAll("/", "/_")}`, glob);
}

function ownership(files, tracked, stats) {
  const name = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"].find(path => tracked.has(path));
  stats.present = Boolean(name);
  stats.unreadable = stats.present && !files.has(name);
  const rules = [], aliases = new Map();
  for (const line of files.get(name)?.text.split(/\r?\n/) ?? []) {
    const code = line.split("#", 1)[0].trim();
    if (!code) continue;
    const [raw, ...names] = code.split(/\s+/), matches = pattern(raw, true);
    if (!matches || names.length > 32 || names.some(n => !/^(?:@[\w.-]+(?:\/[\w.-]+)?|[^@/]+@[^@/]+)$/.test(n))) {
      stats.unsupported++;
      continue;
    }
    if (rules.length >= 256) throw Error("Too many CODEOWNERS rules");
    const owners = names.map(n => {
      const key = n.toLowerCase();
      if (!aliases.has(key)) aliases.set(key, `${key.includes("/") ? "team" : "owner"}-${aliases.size + 1}`);
      return aliases.get(key);
    });
    rules.push({ matches, owners: [...new Set(owners)] });
  }
  return path => rules.findLast(r => r.matches(path))?.owners;
}

function manifests(files, ids, link, stats) {
  const dirs = new Map(), names = new Map();
  for (const [path, { text }] of files) {
    if (posix.basename(path) !== "package.json") continue;
    let data;
    try { data = JSON.parse(text); } catch {}
    if (!isObject(data)) { stats.invalid++; continue; }
    const id = ids.get(path);
    dirs.set(posix.dirname(path), { data, id });
    if (data.name !== undefined) {
      try { packageName(data.name); } catch { stats.unsupported++; continue; }
      names.set(data.name, names.has(data.name) ? null : id);
    }
  }
  let checks = 0;
  for (const [dir, { data, id }] of dirs) {
    const workspaces = data.workspaces?.packages ?? data.workspaces;
    for (const raw of Array.isArray(workspaces) ? workspaces : []) {
      const matches = pattern(raw);
      if (!matches) { stats.unsupported++; continue; }
      for (const [child, pkg] of dirs) {
        if (++checks > 250000) throw Error("Too many workspace matches");
        const relative = posix.relative(dir, child);
        if (relative && relative !== ".." && !relative.startsWith("../") && matches(relative))
          link(id, pkg.id, "compose", "observed:workspace");
      }
    }
    for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      if (!isObject(data[key])) continue;
      for (const [name, range] of Object.entries(data[key])) {
        if (++stats.declarations > 100000) throw Error("Too many package declarations");
        if (typeof range !== "string") { stats.unsupported++; continue; }
        const file = range.startsWith("file:"), target = file ?
          !posix.isAbsolute(range.slice(5)) && dirs.get(posix.join(dir, range.slice(5)))?.id : names.get(name);
        if (!target) { stats.unresolved++; continue; }
        if (file || range.startsWith("workspace:")) link(id, target, "build", "observed:manifest");
        else link(id, target, "build", "inferred:manifest-name", .6);
      }
    }
  }
  return { dirs, names };
}

// Parse syntax only. No Program, compiler host, tsconfig, plugins or module loader.
function references(path, text) {
  const tree = ts.createSourceFile(`input${posix.extname(path)}`, text, ts.ScriptTarget.Latest);
  if ("parseDiagnostics" in tree && Array.isArray(tree.parseDiagnostics) && tree.parseDiagnostics.length)
    return null;
  /** @type {ts.Node[]} */
  const stack = [tree];
  const refs = [];
  while (stack.length) {
    const node = stack.pop();
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
      specifier = node.moduleReference.expression;
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) specifier = node.argument.literal;
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        ts.isIdentifier(node.expression) && node.expression.text === "require")) specifier = node.arguments[0];
    if (specifier) refs.push({ name: ts.isStringLiteralLike(specifier) ? specifier.text : null,
      reexport: ts.isExportDeclaration(node) });
    ts.forEachChild(node, child => { stack.push(child); });
  }
  return refs;
}

function resolveImport(path, name, ids, packages) {
  if (name.length > 512 || /[\p{Cc}\\]/u.test(name)) return null;
  if (!/^\.{1,2}\//.test(name)) {
    const pkg = name.split("/", name.startsWith("@") ? 2 : 1).join("/");
    return { target: packages.names.get(pkg), source: "inferred:package-import", confidence: .7 };
  }
  const base = posix.join(posix.dirname(path), name);
  if (ids.has(base)) return { target: ids.get(base), source: "observed:literal-import", confidence: 1 };
  const candidates = extensions.flatMap(ext => [base + ext, `${base}/index${ext}`]);
  if (/\.[cm]?js$/.test(base)) candidates.push(base.replace(/js$/, "ts"), base.replace(/js$/, "tsx"));
  const targets = candidates.filter(candidate => ids.has(candidate));
  return targets.length === 1 ? { target: ids.get(targets[0]), source: "inferred:extension", confidence: .8 } : null;
}

function extract({ files, skipped, tracked }) {
  const ids = new Map([...files.keys()].map((path, i) => [path, `c${i + 1}`]));
  const observations = {
    runtime: "unobserved", skipped, files: [], codeowners: { present: false, unreadable: false, unsupported: 0 },
    directory: { source: "observed:git-tree", confidence: 1 },
    packageMembership: { source: "inferred:nearest-manifest", confidence: .8 },
    manifests: { invalid: 0, unsupported: 0, declarations: 0, unresolved: 0 },
    imports: { literals: 0, dynamic: 0, unresolved: 0, parseFailures: 0 },
  };
  const components = [], edges = new Map(), folders = new Map(), modules = new Map();
  function link(from, to, kind, source, confidence = 1, reexport = false) {
    if (from === to) return;
    const edge = { from, to, kind, source, confidence, ...(confidence < 1 && { implicit: true }) };
    const key = edgeKey(edge), old = edges.get(key);
    if (!old || old.confidence < confidence) edges.set(key, edge);
    if (reexport || old?.propagate) edges.get(key).propagate = true;
    if (edges.size > 50000) throw Error("Too many structural relationships");
  }
  const packages = manifests(files, ids, link, observations.manifests);
  const ownersOf = ownership(files, tracked, observations.codeowners);
  function directory(dir) {
    if (!folders.has(dir)) folders.set(dir, `d${folders.size + 1}`);
    return dir === "." ? [folders.get(dir)] : [...directory(posix.dirname(dir)), folders.get(dir)];
  }
  for (const [path, { text, bytes }] of files) {
    const id = ids.get(path), dirs = directory(posix.dirname(path));
    const isTest = source.test(path) && test.test(path);
    const kind = isTest ? "test" : posix.basename(path) === "package.json" ? "package" :
      /\.(?:md|mdx|txt|rst)$/i.test(path) ? "documentation" : /\.(?:ya?ml|json)$/i.test(path) ? "config" : "module";
    let dir = posix.dirname(path);
    while (dir !== "." && !packages.dirs.has(dir)) dir = posix.dirname(dir);
    const pkg = packages.dirs.get(dir)?.id;
    const owners = ownersOf(path), teams = owners?.filter(owner => owner.startsWith("team-"));
    const size = (text.match(/\n/g)?.length ?? 0) + Number(!!text && !text.endsWith("\n"));
    const component = { id, kind, size, paths: [[...dirs, id].join("/")], region: dirs.at(-1),
      ...(isTest && { domain: "test" }), ...(pkg && { package: pkg }), ...(owners && { owners }),
      ...(teams?.length === 1 && { team: teams[0] }) };
    components.push(component);
    observations.files.push({ id, bytes, ...(owners && { ownership: { source: "observed:CODEOWNERS", confidence: 1 } }) });
    if (!source.test(path)) continue;
    if (!isTest) {
      const key = `${pkg}:${stem(path)}`;
      modules.set(key, modules.has(key) ? null : id);
    }
    let refs;
    try { refs = references(path, text); } catch {}
    if (!refs) { observations.imports.parseFailures++; continue; }
    for (const { name, reexport } of refs) {
      if (name === null) { observations.imports.dynamic++; continue; }
      if (++observations.imports.literals > 100000) throw Error("Too many import declarations");
      const resolved = resolveImport(path, name, ids, packages);
      if (resolved?.target) link(id, resolved.target, isTest ? "test" : "import", resolved.source, resolved.confidence, reexport);
      else observations.imports.unresolved++;
    }
  }
  for (const [i, path] of [...files.keys()].entries()) {
    const c = components[i];
    if (c.kind !== "test") continue;
    const target = modules.get(`${c.package}:${stem(path)}`);
    if (target) link(c.id, target, "test", "inferred:test-name", .35);
  }
  const snapshot = { version: 1, components, structural: [...edges.values()], behavioral: [], evolution: [] };
  return { snapshot, observations, ids };
}

/** Import a local tree or freeze at the end of training when holding out later changes. */
export function importArchitecture(directory, options = {}) {
  const { training, holdout } = localHistory(directory, options);
  const data = extract(training);
  const history = addHistory(data, training.commits);
  const snapshot = architectureSettings(data.snapshot);
  return { snapshot, observations: data.observations, ...(holdout && {
    validation: validateArchitecture(data, history, holdout.commits, extract(holdout)),
  }) };
}

if (import.meta.main) {
  const usage = "node scripts/architecture-import.mjs [--rev HEAD|HEX] [--limit 1..500] [--report] [--holdout N] LOCAL_REPOSITORY";
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      rev: { type: "string" }, limit: { type: "string" }, report: { type: "boolean" }, holdout: { type: "string" },
      help: { type: "boolean", short: "h" },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 1) throw Error(usage);
      const result = importArchitecture(positionals[0], { rev: values.rev, limit: Number(values.limit ?? 240),
        holdout: Number(values.holdout ?? 0) });
      process.stdout.write(JSON.stringify(values.report || result.validation ? result : result.snapshot) + "\n");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
