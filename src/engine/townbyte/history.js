import { MAX_MEMORY_FILE, MAX_MEMORY_FILES } from "../catalog.js";
import { fail } from "../util.js";
import { changedLines, mergeText } from "./merge.js";

export const gameSource = item => item?.files?.find(f => f.path === "main.tb")?.content;
const revisionId = index => `tb${String(index + 1).padStart(6, "0")}`;

function append(revisions, source, parents) {
  const id = revisionId(revisions.length);
  revisions.push(Object.freeze({ id, source, parents: Object.freeze(parents) }));
  return id;
}

function readHistory(saved) {
  if (!Array.isArray(saved.revisions) || !Array.isArray(saved.pulls)) fail("Invalid TownByte history");
  const revisions = new Map(), pulls = new Map();
  for (const row of saved.revisions) {
    if (row?.id !== revisionId(revisions.size) || !Array.isArray(row.parents) || row.parents.length > 2 ||
        row.parents.some(id => !revisions.has(id)) || row.source !== null &&
        (typeof row.source !== "string" || row.source.includes("\r") || row.source.length > MAX_MEMORY_FILE)) fail("Invalid TownByte revision");
    revisions.set(row.id, Object.freeze({ id: row.id, parents: Object.freeze([...row.parents]), source: row.source }));
  }
  if (!revisions.has(saved.main)) fail("Unknown TownByte main");
  for (const ref of saved.pulls) {
    if (typeof ref?.id !== "string" || pulls.has(ref.id) || !revisions.has(ref.base) || !revisions.has(ref.head)) fail("Invalid TownByte ref");
    pulls.set(ref.id, ref);
  }
  return { revisions, pulls };
}

// Snapshot imports and ordinary world edits use the same path. Only a changed file advances a ref.
export function trackSources(branch, entities, saved, previous) {
  if (saved == null && !entities.some(e => (e === branch || e.kind === "pull") && gameSource(e) != null)) return;
  const old = saved == null ? null : readHistory(saved);
  const current = previous?.branch.townbyte;
  if (current && saved !== current) {
    for (const row of current.revisions) {
      const next = old.revisions.get(row.id);
      if (!next || next.source !== row.source || next.parents.join() !== row.parents.join()) fail("STALE TownByte history");
    }
    if (saved.main !== current.main && !old.revisions.get(saved.main).parents.includes(current.main)) fail("STALE TownByte main");
    for (const ref of current.pulls) {
      const next = old.pulls.get(ref.id);
      if (!next || next.head === ref.head && next.base === ref.base) continue;
      const parents = old.revisions.get(next.head).parents;
      if (!parents.includes(ref.head) || next.base !== ref.base && !(next.base === current.main && parents.includes(current.main))) {
        fail("STALE TownByte head");
      }
    }
  }
  const revisions = old ? [...old.revisions.values()] : [], pulls = [];
  const source = gameSource(branch) ?? null;
  const main = old && old.revisions.get(saved.main).source === source ? saved.main :
    append(revisions, source, old ? [saved.main] : []);
  branch.sourceRevision = main;
  for (const pull of entities) {
    if (pull.kind !== "pull" || !pull.files) continue;
    const prior = old?.pulls.get(pull.id);
    const base = prior?.base ?? main, text = gameSource(pull) ?? null;
    const parent = prior?.head ?? main;
    const unchanged = prior ? old.revisions.get(parent).source === text : text === source;
    const head = unchanged ? parent : append(revisions, text, [parent]);
    pulls.push(Object.freeze({ id: pull.id, base, head }));
    pull.sourceRevision = head;
    const original = prior ? old.revisions.get(base).source : source;
    // Compare with the fork point, not today's main (which may already contain this PR).
    pull.size += changedLines(original, text);
    if (pull.state !== "open" && pull.state !== "draft") continue;
    const cached = previous?.byId.get(pull.id)?.sourceMerge;
    if (saved === current && sameRefs(cached, { main, base, head }) &&
        previous.branch.files?.length === branch.files?.length) {
      pull.sourceMerge = cached;
      continue;
    }
    const parts = mergeText(original, source, text);
    const conflicts = parts.filter(part => part != null && typeof part !== "string");
    const problem = conflicts.length ? "Resolve conflicts in main.tb" :
      parts.join("").length > MAX_MEMORY_FILE ? `Merged main.tb exceeds ${MAX_MEMORY_FILE} characters` :
      parts[0] != null && source == null && branch.files?.length >= MAX_MEMORY_FILES ? "No room for main.tb" : "";
    for (const conflict of conflicts) Object.freeze(conflict);
    pull.sourceMerge = Object.freeze({ main, base, head, parts: Object.freeze(parts), conflicts: Object.freeze(conflicts), problem });
  }
  branch.townbyte = Object.freeze({ main, pulls: Object.freeze(pulls), revisions: Object.freeze(revisions) });
}

export function sameRefs(review, expected) {
  return review && review.main === expected?.main && review.head === expected?.head && review.base === expected?.base;
}

// Called inside an atomic workflow edit. No parsing: a conflict-free merge can break the game.
export function publishSource(state, id, review, choices = null) {
  const history = state.branch.townbyte, ref = history.pulls.find(p => p.id === id);
  if (!ref || !sameRefs(review, { ...ref, main: history.main })) fail("STALE TownByte review");
  let index = 0;
  const chunks = review.parts.map(part => part == null || typeof part === "string" ? part : part[choices[index++]]);
  const source = chunks.length === 1 ? chunks[0] : chunks.join("");
  if (source?.length > MAX_MEMORY_FILE) fail(`Merged main.tb exceeds ${MAX_MEMORY_FILE} characters`);
  const target = choices ? state.pulls.find(p => p.id === id) : state.branch;
  target.files = (target.files ?? []).filter(file => file.path !== "main.tb");
  if (source != null) target.files.push({ path: "main.tb", content: source });
  const revisions = [...history.revisions];
  const revision = append(revisions, source, [history.main, ref.head]);
  if (choices) {
    const pulls = history.pulls.map(p => p === ref ? { id, head: revision, base: history.main } : p);
    state.branch.townbyte = { ...history, revisions, pulls };
    target.review = "pending";
  } else state.branch.townbyte = { ...history, revisions, main: revision };
}
