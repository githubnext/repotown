import { listFiles, log, packObjects, readBlob, TREE, walk, writeBlob, writeCommit, writeRef, writeTree } from "isomorphic-git";

// Only loose objects and refs. No checkout, browser storage, Node filesystem or
// shared locks: separate towns and concurrent snapshots never share a store.
function objectStore() {
  const files = new Map();
  function get(path) {
    if (!files.has(path)) throw Object.assign(new Error(`Missing ${path}`), { code: "ENOENT" });
    return files.get(path);
  }
  const stat = async path => ({ size: get(path).length, isFile: () => true, isDirectory: () => false });
  const unsupported = async () => { throw new Error("Unsupported Git object store operation"); };
  return { promises: {
    async readFile(path) { return get(path); },
    async writeFile(path, content) {
      for (let i = path.indexOf("/", 1); i >= 0; i = path.indexOf("/", i + 1))
        if (files.has(path.slice(0, i))) throw new Error(`Conflicting Git ref: ${path}`);
      files.set(path, content);
    },
    async readdir(path) {
      const entries = new Set();
      for (const key of files.keys()) if (key.startsWith(`${path}/`)) entries.add(key.slice(path.length + 1).split("/")[0]);
      return [...entries];
    },
    stat, lstat: stat, mkdir: unsupported, rmdir: unsupported,
    unlink: unsupported, symlink: unsupported, readlink: unsupported,
  } };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

function parts(path) {
  const names = path.split("/");
  if (names.some(name => !name || name === "." || name === ".." || /^\.git$/i.test(name) ||
      /[\\\0]/.test(name) || !name.isWellFormed())) throw new Error(`Invalid Git path: ${path}`);
  return names;
}

export async function createRepository({ branch, refs, commits }) {
  const repo = { fs: objectStore(), gitdir: "/git" };
  const objects = new Set(), revisions = new Map(), branches = new Map(), trees = new Map();
  function keep(oid) {
    objects.add(oid);
    return oid;
  }
  async function treeOf(files) {
    const root = new Map();
    for (const [path, oid] of files) {
      const names = parts(path), file = names.pop();
      let dir = root;
      for (const name of names) {
        if (!dir.has(name)) dir.set(name, new Map());
        dir = dir.get(name);
        if (!(dir instanceof Map)) throw new Error(`Conflicting Git path: ${path}`);
      }
      if (dir.has(file)) throw new Error(`Conflicting Git path: ${path}`);
      dir.set(file, oid);
    }
    async function write(dir) {
      /** @type {import("isomorphic-git").TreeObject} */
      const tree = [];
      for (const [path, value] of dir) tree.push(value instanceof Map ?
        { path, type: "tree", mode: "040000", oid: await write(value) } :
        { path, type: "blob", mode: "100644", oid: value });
      return keep(await writeTree({ ...repo, tree }));
    }
    return write(root);
  }
  // A commit carries changes relative to its first parent. The engine has
  // already resolved conflicts and selected the exact merge result.
  const uses = new Map();
  for (const { parents: [base] } of commits) if (base) uses.set(base, (uses.get(base) ?? 0) + 1);
  for (const { id, parents, changes, by, at, message } of commits) {
    const parent = [...new Set(parents.map(p => revisions.get(p)))];
    if (revisions.has(id) || parent.includes(undefined)) throw new Error(`Invalid Git ancestry: ${id}`);
    const base = parents[0], files = new Map(trees.get(base)), paths = new Set();
    if (base && uses.get(base) === 1) trees.delete(base);
    else if (base) uses.set(base, uses.get(base) - 1);
    for (const { path, content } of changes) {
      if (paths.has(path)) throw new Error(`Duplicate Git path: ${path}`);
      paths.add(path);
      if (content === null) files.delete(path);
      else files.set(path, keep(await writeBlob({ ...repo, blob: encoder.encode(content) })));
    }
    const author = { name: by.replace(/[<>\r\n\0]/g, "").trim() || "RepoTown", email: "town@repotown.invalid",
      timestamp: at, timezoneOffset: 0 };
    const tree = await treeOf(files);
    const oid = keep(await writeCommit({ ...repo, commit: { tree, parent, author, committer: author, message: message.replaceAll("\0", "") } }));
    revisions.set(id, oid);
    if (uses.has(id)) trees.set(id, files);
  }
  for (const [name, id] of refs) {
    const oid = revisions.get(id);
    if (!oid || name === "HEAD" || !name.isWellFormed() || branches.has(name))
      throw new Error(`Invalid or duplicate Git branch: ${name}`);
    await writeRef({ ...repo, ref: `refs/heads/${name}`, value: oid });
    branches.set(name, oid);
  }
  const head = branches.get(branch);
  const ids = new Map([...revisions].map(([id, oid]) => [oid, id]));
  function resolve(ref = "HEAD") {
    if (ref === "HEAD") return head;
    const tip = branches.get(ref);
    const revision = revisions.get(ref) ?? (ids.has(ref) ? ref : undefined);
    if (tip && revision && tip !== revision) throw new Error(`Ambiguous Git revision: ${ref}. Use a commit OID.`);
    const oid = tip ?? revision;
    if (!oid) throw new Error(`Unknown Git revision: ${ref}`);
    return oid;
  }
  return {
    branch, head, branches: Object.fromEntries(branches), revisions: Object.fromEntries(revisions),
    async log(ref = "HEAD") {
      const rows = await log({ ...repo, ref: resolve(ref) });
      return rows.map(({ oid, commit }) => ({ id: ids.get(oid), oid, tree: commit.tree, parents: commit.parent,
        by: commit.author.name, at: commit.author.timestamp, message: commit.message.trimEnd() }));
    },
    files: (ref = "HEAD") => listFiles({ ...repo, ref: resolve(ref) }),
    async read(path, ref = "HEAD") {
      parts(path);
      return decoder.decode((await readBlob({ ...repo, oid: resolve(ref), filepath: path })).blob);
    },
    async diff(from, to = "HEAD") {
      return walk({ ...repo, trees: [TREE({ ref: resolve(from) }), TREE({ ref: resolve(to) })],
        async map(path, [a, b]) {
          const before = await a?.type() === "blob" ? await a.oid() : null;
          const after = await b?.type() === "blob" ? await b.oid() : null;
          if (before !== after) return { path, before, after };
        },
      });
    },
    async bundle() {
      const { packfile } = await packObjects({ ...repo, oids: [...objects] });
      const lines = [...branches].map(([name, oid]) => `${oid} refs/heads/${name}`);
      const header = encoder.encode(["# v2 git bundle", ...lines, `${head} HEAD`, "", ""].join("\n"));
      const bytes = new Uint8Array(header.length + packfile.length);
      bytes.set(header);
      bytes.set(packfile, header.length);
      return bytes;
    },
  };
}
