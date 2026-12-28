import { fail } from "./util.js";
import { parseRef } from "./refs.js";
import { freeze } from "./playbooks/manifest.js";
import { MAX_FLOWS } from "./catalog.js";

export const EPISODE_RUN_LIMIT = 20;

// Imports draw a completed floor even when the source has no merge-gate evidence.
export const MERGED_PLACEHOLDER = Object.freeze({ checks: "success", review: "approved", mergePlaceholder: true });

// Keep the run pairs behind each wire, but never expose raw episode identifiers.
export function groupEpisodes(runs, edges, model = null) {
  const groups = new Map(), traits = new Map(), seen = new Set();
  for (const { episode, source, target, from, to, trait } of edges) {
    if (!from || !to || from === to || seen.has(`${source}:${target}`)) continue;
    seen.add(`${source}:${target}`);
    if (!groups.has(episode)) groups.set(episode, []);
    groups.get(episode).push({ from, to, source, target, trait });
    const key = JSON.stringify([from, to, trait]);
    if (!traits.has(key)) traits.set(key, { from, to, trait, count: 0 });
    traits.get(key).count++;
  }
  const report = { runs, traits: [...traits.values()], episodes: [...groups.values()] };
  if (model) mineWork(model, report);
  return freeze(report);
}

export const EMPTY_EPISODES = groupEpisodes(0, []);

// A work component describes the current town, not a sequence of workflow calls.
// Traverse both ends to keep forks and cycles together, but retain each arrow's direction.
function mineWork({ entities, byId, flows }, report) {
  const incident = new Map(), seen = new Set();
  function add(from, to, trait, label = "") {
    if (!to || from === to || !byId.has(from) || !byId.has(to) || byId.get(from).kind === "person" || byId.get(to).kind === "person") return;
    const key = JSON.stringify([from, to, trait, label]);
    if (seen.has(key)) return;
    if (report.traits.length >= MAX_FLOWS) { report.limited = true; return; }
    seen.add(key);
    const edge = { from, to, trait, ...(label && { label }) };
    report.traits.push({ ...edge, count: 1 });
    for (const id of [from, to]) {
      if (!incident.has(id)) incident.set(id, []);
      incident.get(id).push(edge);
    }
  }
  for (const { from, to, label } of flows) {
    if (["about", "dispatch-workflow", "gh-aw-episode"].includes(label)) add(from, to, label);
    else add(from, to, "flow", label);
  }
  for (const item of entities) {
    if (report.limited) break;
    if (item.for) add(item.id, item.for, "for");
    if (item.feature) add(item.id, item.feature, "feature");
    if (item.kind === "queue" && item.items.length) {
      if (item.agent) add(item.id, item.agent, "worker");
      for (const { target } of item.items) {
        add(item.id, target, "queued");
        if (report.limited) break;
      }
    }
    // linkWork already resolved aliases and inverses. Only take the canonical direction.
    for (const { id, relation } of item.related ?? []) {
      if (["closes", "blocks", "parent", "mentions"].includes(relation)) add(item.id, id, relation);
      if (report.limited) break;
    }
  }
  for (const start of incident.keys()) {
    const pending = [start], component = [];
    while (pending.length) {
      const id = pending.pop(), links = incident.get(id);
      if (!links) continue;
      incident.delete(id);
      for (const edge of links) {
        if (edge.from === id) component.push(edge);
        pending.push(edge.from === id ? edge.to : edge.from);
      }
    }
    report.episodes.push(component);
  }
}

const inverse = {
  closes: "closedBy", closedBy: "closes", blocks: "blockedBy", blockedBy: "blocks",
  parent: "subIssue", subIssue: "parent", mentions: "mentionedBy", mentionedBy: "mentions",
};
export const relationLabels = {
  closes: "Closes", closedBy: "Closing PR", blocks: "Blocks", blockedBy: "Blocked by",
  parent: "Parent", subIssue: "Sub-issue", mentions: "Mentions", mentionedBy: "Mentioned by",
};

export function issueRef(issue, repo) {
  const owner = issue.repository;
  const name = owner?.nameWithOwner ?? (owner && `${owner.owner.login}/${owner.name}`);
  return `${repo && name && name.toLowerCase() !== repo.toLowerCase() ? name : ""}#${issue.number}`;
}

// REST lists lack structured closing links. Only infer them for PRs targeting the default branch.
export function bodyLinks(body, host, inferCloses = false) {
  const links = new Map();
  const prose = String(body ?? "").replace(/<!--[\s\S]*?-->|```[\s\S]*?```|`[^`\n]*`|^>.*$/gm, " ");
  const pattern = /(?:^|[\s([{,:<])(?:(close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+)?((?:[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100})?#[1-9]\d{0,14}|https?:\/\/[^/\s]+\/[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100}\/(?:issues|pull)\/[1-9]\d{0,14})\b/gi;
  for (const [, keyword, ref] of prose.matchAll(pattern)) {
    if (ref.includes("://") && (!host || !ref.toLowerCase().startsWith(`${host.toLowerCase()}/`))) continue;
    if (/\/\.{1,2}[#/]/.test(ref)) continue;
    const relation = keyword && inferCloses && !ref.includes("/pull/") ? "closes" : "mentions";
    if (!links.has(ref) || relation === "closes") links.set(ref, { relation, ref });
    if (links.size === 100) break;
  }
  return [...links.values()];
}

export function pullLinks(related, issueIds, repo, reviewers) {
  let closes;
  for (const link of related) {
    if (link.relation !== "closes") continue;
    const ref = parseRef(link.ref);
    if (ref.repo && ref.repo !== repo.toLowerCase()) continue;
    const id = `issue-${ref.number}`;
    if (issueIds.has(id)) { closes = id; break; }
  }
  return { ...(closes && { closes }), ...(related.length && { related }),
    ...(reviewers.length && { reviewers: [...new Set(reviewers)] }) };
}

/** Build both directions from the current snapshot, never retaining entity objects across refreshes. */
export function linkWork({ entities, byId, repo, host }) {
  const work = entities.filter(e => e.kind === "issue" || e.kind === "pull");
  const numbers = new Map(), graph = new Map();
  for (const item of work) {
    if (item.number) numbers.set(`${(item.repo || repo).toLowerCase()}#${item.number}`, item);
    graph.set(item.id, new Map());
  }
  function add(item, relation, id, ref, url = "") {
    const edges = graph.get(item.id);
    edges.set(JSON.stringify([relation, id, ref]), { relation, id, ref, url });
  }
  for (const item of work) {
    if (!Array.isArray(item.related) || item.related.length > 512) fail(`${item.id} related must be an array of at most 512 links`);
    function connect(link, explicit = false) {
      const { relation, ref } = link ?? {};
      if (typeof relation !== "string" || !Object.hasOwn(inverse, relation) || typeof ref !== "string" || !ref || ref.length > 256) fail(`${item.id} invalid related link`);
      const parsed = parseRef(ref);
      const owner = parsed.repo || (item.repo || repo).toLowerCase();
      const key = `${owner}#${parsed.number}`;
      const target = byId.get(ref) || numbers.get(key);
      if (target === item) return;
      // Edits round-trip through toState. Rebuild inverse, body and stack edges rather than pinning them.
      if (explicit) (item.explicitRelated ??= []).push({ relation, ref: target?.id ?? ref });
      if (target) {
        if (!graph.has(target.id)) fail(`${item.id} related target ${ref} is not an issue or pull request`);
        const type = relation === "closes" && target.kind === "pull" ? "mentions" : relation;
        add(item, type, target.id, target.ref || target.id);
        add(target, inverse[type], item.id, item.ref || item.id);
      } else {
        if (!parsed.kinds?.some(k => k === "issue" || k === "pull") || !Number.isSafeInteger(parsed.number) || parsed.number < 1)
          fail(`${item.id} unknown related work ${ref}`);
        const path = relation === "closedBy" || parsed.kinds[0] === "pull" ? "pull" : "issues";
        add(item, relation, "", key, host && owner ? `${host}/${owner}/${path}/${parsed.number}` : "");
      }
    }
    if (item.closes) connect({ relation: "closes", ref: item.closes });
    for (const link of item.related) connect(link, true);
    for (const link of bodyLinks(item.body, host)) connect(link);
    if (item.stack?.blockingPR) connect({ relation: "blockedBy", ref: item.stack.blockingPR });
  }
  for (const item of work) {
    const edges = [...graph.get(item.id).values()];
    const closing = new Set(edges.filter(e => e.relation === "closes").map(e => e.ref));
    const closedBy = new Set(edges.filter(e => e.relation === "closedBy").map(e => e.ref));
    item.related = edges.filter(e => !(e.relation === "mentions" && closing.has(e.ref)) && !(e.relation === "mentionedBy" && closedBy.has(e.ref)));
  }
}
