import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { devNull } from "node:os";
import { resolve } from "node:path";
import { whole } from "../src/engine/playbooks/manifest.js";

const MiB = 1024 ** 2;
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const requireGit = ok => {
  if (!ok) throw Error("Cannot read bounded local Git data; check the revision, objects and import limits");
};

// No shell, repository discovery, index, worktree, user config or network. Keep Git
// diagnostics private too: they can include paths, author names and source text.
function reader(directory) {
  const dot = resolve(directory, ".git"), gitdir = existsSync(dot) ? dot : resolve(directory);
  const flags = ["--no-pager", "--no-lazy-fetch", "--no-replace-objects", "--bare", `--git-dir=${gitdir}`,
    "-c", "core.bare=true", "-c", `core.hooksPath=${devNull}`, "-c", "core.fsmonitor=false",
    "-c", `core.attributesFile=${devNull}`, "-c", "core.bigFileThreshold=1m", "-c", "log.showSignature=false",
    "-c", `diff.orderFile=${devNull}`, "-c", "diff.algorithm=myers"];
  const env = { PATH: process.env.PATH, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull,
    GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0", GIT_ATTR_NOSYSTEM: "1", GIT_OPTIONAL_LOCKS: "0" };
  function git(args, input = "", maxBuffer = 8 * MiB) {
    const result = spawnSync("git", [...flags, ...args], { env, input, maxBuffer, timeout: 30000, killSignal: "SIGKILL" });
    requireGit(!result.error && result.status === 0);
    return result.stdout;
  }
  function objects(type, ids, maxBuffer) {
    if (!ids.length) return [];
    requireGit(ids.every(id => oid.test(id)));
    const batch = git(["cat-file", "--batch"], ids.join("\n") + "\n", maxBuffer);
    let start = 0;
    return ids.map(id => {
      const header = batch.indexOf(10, start);
      requireGit(header > start && header - start < 100);
      const [name, kind, length] = batch.toString("ascii", start, header).split(" ");
      const end = header + 1 + Number(length);
      requireGit(name === id && kind === type && /^\d+$/.test(length) && end - header <= MiB + 1 && batch[end] === 10);
      start = end + 1;
      return batch.subarray(header + 1, end);
    });
  }
  return { git, objects };
}

function readTree({ git, objects }, tip) {
  const listing = git(["ls-tree", "-rlz", "--full-tree", tip]).toString().split("\0", 4098);
  requireGit(listing.length <= 4097 && listing.pop() === "");
  const skipped = { nonRegular: 0, path: 0, oversized: 0, binary: 0, encoding: 0 };
  const entries = [], tracked = new Set();
  let total = 0;
  for (const row of listing) {
    const tab = row.indexOf("\t"), path = row.slice(tab + 1);
    const [mode, type, id, size] = row.slice(0, tab).split(/ +/);
    tracked.add(path);
    if (type !== "blob" || !["100644", "100755"].includes(mode)) { skipped.nonRegular++; continue; }
    if (path.length > 512 || /[\p{Cc}\\\uFFFD]/u.test(path) || path.split("/").length > 32 ||
        path.split("/").some(p => !p || p === "." || p === ".." || p.toLowerCase() === ".git")) {
      skipped.path++;
      continue;
    }
    if (Number(size) > MiB) { skipped.oversized++; continue; }
    total += Number(size);
    requireGit(total <= 64 * MiB);
    entries.push({ id, path });
  }
  const files = new Map(), decoder = new TextDecoder("utf-8", { fatal: true });
  const blobs = objects("blob", entries.map(e => e.id), 65 * MiB);
  for (const [i, blob] of blobs.entries()) {
    if (blob.includes(0)) { skipped.binary++; continue; }
    try { files.set(entries[i].path, { text: decoder.decode(blob), bytes: blob.length }); }
    catch { skipped.encoding++; }
  }
  return { files, skipped, tracked };
}

function readChanges({ git, objects }, revisions) {
  // Compare explicit first-parent pairs, including merges. The oldest tree
  // supplies context, never a fictitious whole-repository change in a shallow clone.
  const ids = revisions.slice(1).map(r => r.id);
  if (!ids.length) return [];
  const commits = objects("commit", ids, 8 * MiB).map(raw => {
    const text = raw.toString(), at = text.indexOf("\n\n");
    const author = /^author .* <([^<>\n]{1,320})> /m.exec(text.slice(0, at))?.[1].toLowerCase();
    const subject = text.slice(at + 2).split("\n", 1)[0];
    return { author, changes: [],
      defect: /\b(fix(?:ed|es|ing)?|bugs?|repairs?|regressions?|revert)\b/i.test(subject),
      maintenance: /\b(chore|maintenance|cleanup|clean up|deps|bump|upgrade|refactor(?:ing)?)\b/i.test(subject),
      refactor: /\b(refactor(?:ed|ing)?|restructure|reorganize)\b/i.test(subject) };
  });
  const pairs = ids.map((id, i) => `${id} ${revisions[i].id}\n`).join("");
  const rows = git([`--attr-source=${ids.at(-1)}`, "diff-tree", "--stdin", "-r", "-z", "--numstat", "--no-color",
    "--no-ext-diff", "--no-textconv", "--no-renames", "--ignore-submodules=all"], pairs).toString().split("\0", 50002);
  requireGit(rows.length <= 50001 && rows.pop() === "");
  const byId = new Map(ids.map((id, i) => [id, commits[i]]));
  let current;
  for (const row of rows) {
    if (byId.has(row)) { current = byId.get(row); continue; }
    const fields = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(row);
    requireGit(current && fields);
    const [, added, removed, path] = fields;
    current.changes.push({ path, added: added === "-" ? null : Number(added), removed: removed === "-" ? null : Number(removed) });
  }
  return commits;
}

// Only the importer sees these raw paths, blob contents and author identities.
export function localHistory(directory, { rev = "HEAD", limit = 240, holdout = 0 } = {}) {
  whole(limit, 1, 500, "architecture import limit");
  whole(holdout, 0, limit - 1, "architecture holdout");
  if (typeof directory !== "string" || !directory) throw Error("Expected a local repository directory");
  if (typeof rev !== "string" || !/^(?:HEAD|[0-9a-f]{8,64})$/.test(rev)) throw Error("Expected HEAD or a hexadecimal commit ID");
  const repo = reader(directory);
  const rows = repo.git(["rev-list", "--first-parent", "--timestamp", `--max-count=${limit + 1}`,
    "--end-of-options", rev, "--"]).toString().trim().split("\n").reverse().map(row => {
    const [time, id] = row.split(" ");
    requireGit(oid.test(id) && /^\d+$/.test(time));
    return { time: Number(time), id };
  });
  requireGit(rev === "HEAD" || rows.at(-1).id.startsWith(rev));
  const split = rows.length - holdout;
  if (holdout && (split < 2 || Math.max(...rows.slice(0, split).map(r => r.time)) >= Math.min(...rows.slice(split).map(r => r.time))))
    throw Error("Expected training changes followed by a strictly later holdout");
  const sample = revisions => ({ ...readTree(repo, revisions.at(-1).id), commits: readChanges(repo, revisions) });
  return { training: sample(rows.slice(0, split)), holdout: holdout ? sample(rows.slice(split - 1)) : null };
}
