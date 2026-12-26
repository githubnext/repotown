import { fail } from "./util.js";

// Git forbids '*', '..', leading/trailing dots and the '.lock' suffix in refs.
export const gitRefPart = id => encodeURIComponent(id).replaceAll("*", "%2A").replaceAll(".", "%2E");

// TownByte versions main.tb. Other source and repo-memory files are snapshots:
// put them on the tips, never retroactively into historical revisions.
function sourceGraph(model) {
  const { label: branch, townbyte, files = [] } = model.branch;
  const commits = [], refs = [];
  function commit(id, parents, changes, message, by, at) {
    commits.push({ id, parents, changes, message, by, at });
    return id;
  }
  for (const { id, parents, source } of townbyte?.revisions ?? []) {
    commit(id, parents, [{ path: "main.tb", content: source }], `TownByte ${id}`, "RepoTown", commits.length);
  }
  function snapshot(name, id, base, files, by = "RepoTown") {
    const changes = files.filter(f => !base || f.path !== "main.tb").map(({ path, content }) => ({ path, content }));
    const tip = base && !changes.length ? base : commit(id, base ? [base] : [], changes, `Snapshot ${name}`, by,
      base ? Number(base.slice(2)) : 0);
    refs.push([name, tip]);
  }
  snapshot(branch, "default", townbyte?.main, files);
  const pulls = new Map(townbyte?.pulls.map(p => [p.id, p.head]));
  for (const e of model.entities) {
    if (e.kind === "pull" && e.files) {
      const name = e.branch || `pull/${gitRefPart(e.id)}`;
      snapshot(name, `pull:${e.id}`, pulls.get(e.id), e.files, e.author || "RepoTown");
    }
    if (e.kind === "memory") snapshot(e.branch, `memory:${e.id}`, null, e.files);
  }
  return { branch, refs, commits };
}

export async function gitRepository(model, playbooks, kind = playbooks?.active ? "simulation" : "source") {
  if (kind !== "simulation" && kind !== "source") fail("Git repository kind must be simulation or source");
  if (kind === "simulation" && !playbooks?.active) fail("Git simulation history requires an active playbook board");
  const graph = kind === "simulation" ? playbooks.gitGraph() : sourceGraph(model);
  const url = new URL("../../public/engine/pages/git.js", import.meta.url);
  /** @type {typeof import("../../scripts/git.js")} */
  const git = await import(url.href).catch(cause => {
    throw new Error(`RepoTown: Git tools unavailable: ${cause.message}. From source, run npm ci and npm run build.`, { cause });
  });
  return git.createRepository(graph);
}
