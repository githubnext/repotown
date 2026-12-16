// The story director: turns world events into stories (one per piece of work, rooted at its issue) and chooses
// which beat the camera follows. It reads events only and never changes the world, so a town it watches stays read only.
import { ENGINE_NAMES } from "./catalog.js";
import { refOf } from "./refs.js";
import { hash } from "./util.js";

export const SHOT = Object.freeze({
  // Hold each beat long enough to read its caption, then follow the story to its next actor.
  min: 4.5,
  // Leave a story that has gone quiet for this long when another story has news.
  linger: 9,
  // Never stay on one beat longer than this when another story has news.
  max: 20,
  // Beats older than this are summarized by the story's latest beat instead.
  stale: 30,
});

const ACTIONS = {
  createIssue: ["is writing a new issue", 2, true], createEpic: ["is planning an epic", 2, true],
  place: ["is triaging {ref}", 1], assign: ["is assigning {ref}", 2], delegate: ["is assigning {ref} to Copilot", 3],
  code: ["is coding {ref}", 2], review: ["is reviewing {ref}", 2], repair: ["is fixing the checks on {ref}", 2],
  investigate: ["is investigating {ref}", 1], closeEpic: ["is closing {ref}", 1],
};

/**
 * Watches world and returns { update(now), shot, stories(), state(), destroy() }. update(now), with now in seconds of
 * wall time, returns the current shot { id, story, title, line, actor, subject, subjects, angle, at } or null for the
 * town overview. Beats of the current story play in order; another story takes over once the current one is quiet.
 */
export function createDirector(world, timing = SHOT) {
  const stories = new Map(), parent = new Map(), drafts = new Map(), inbox = [];
  let shot = null, seq = 0, shown = 0;
  const model = () => world.model;
  const person = id => { const p = model().byId.get(id); return p?.kind === "person" ? p : null; };
  const npc = id => (id && world.npc(id) ? id : null);
  function nameOf(id) {
    const p = person(id);
    if (!p) return id && !/^[A-Z]/.test(id) ? null : id || null;
    return p.name || p.login || ENGINE_NAMES[p.avatar] || p.label || p.id;
  }
  function itemRef(id) {
    const e = model().byId.get(id);
    if (!e) return id;
    const ref = refOf(e, model().repo);
    if (e.kind === "pull") return ref ? `pull request ${ref}` : "the pull request";
    if (e.kind === "issue") return ref ? `issue ${ref}` : "the issue";
    return ref || e.label || e.id;
  }
  function rootOf(id) {
    const seen = new Set();
    while (id && !seen.has(id)) {
      seen.add(id);
      const e = model().byId.get(id);
      const up = parent.get(id) ?? (e?.kind === "pull" && e.closes ? e.closes : null);
      if (!up) return id;
      parent.set(id, up);
      id = up;
    }
    return id;
  }
  function titleOf(root) {
    const e = model().byId.get(root);
    if (!e) return stories.get(root)?.title ?? "";
    const ref = refOf(e, model().repo);
    return ref ? `${ref} · ${e.label}` : e.label || root;
  }
  function story(key, title = titleOf(key)) {
    let s = stories.get(key);
    if (!s) {
      s = { id: key, title, beats: [], next: 0, done: false, shownAt: -Infinity };
      stories.set(key, s);
      if (stories.size > 64) for (const [id, old] of stories) if (old !== shot?.storyRef && stories.size > 48) stories.delete(id);
    }
    if (title) s.title = title;
    return s;
  }
  function beat(key, { actor = null, subject = null, line, weight = 1, opening = false, done = false, claim = false }, now, title) {
    const s = story(key, title), last = s.beats.at(-1), next = { actor: npc(actor), subject, line, weight, opening, claim, at: now };
    // An unseen claim ("is triaging") is replaced by its outcome ("triaged") rather than shown twice.
    if (last?.claim && s.next < s.beats.length && last.actor === next.actor && (!last.subject || last.subject === subject)) {
      s.beats[s.beats.length - 1] = { ...next, weight: Math.max(weight, last.weight), opening: opening || last.opening, at: last.at };
      if (done) s.done = true;
      return;
    }
    s.beats.push(next);
    if (s.beats.length > 24) { s.beats.shift(); s.next = Math.max(0, s.next - 1); if (shot?.storyRef === s) shot.index--; }
    if (done) s.done = true;
  }
  // A playbook claim with no target (writing an issue) becomes its own story until the issue is filed.
  function adoptDraft(owner, id, now) {
    const key = drafts.get(owner);
    if (!key) return;
    drafts.delete(owner);
    const draft = stories.get(key), s = story(id);
    if (!draft) return;
    s.beats.unshift(...draft.beats);
    s.next += draft.next;
    stories.delete(key);
    if (shot?.storyRef === draft) Object.assign(shot, { story: id, storyRef: s, title: s.title });
    s.updated = now;
  }
  function record(e, now) {
    const by = e.by ?? e.owner ?? null, actor = nameOf(by) ?? "Someone";
    switch (e.type) {
      case "playbook:claimed": {
        const [text, weight, opening] = ACTIONS[e.action] ?? [];
        if (!text) return;
        if (opening) {
          // Writing an issue has no item yet: it becomes the owner's draft story until the issue is filed.
          let key = drafts.get(e.owner);
          if (!key || !stories.has(key)) drafts.set(e.owner, key = `draft:${e.owner}:${++seq}`);
          const line = `${actor} ${text}`, last = stories.get(key)?.beats.at(-1);
          if (last?.line !== line) beat(key, { actor: e.owner, line, weight, opening, claim: true }, now, `${actor}'s next issue`);
          return;
        }
        if (!e.target) return;
        beat(rootOf(e.target), { actor: e.owner, subject: e.target, line: `${actor} ${text.replace("{ref}", itemRef(e.target))}`, weight, opening, claim: true }, now);
        return;
      }
      case "issue:filed":
        if (by) adoptDraft(by, e.id, now);
        beat(e.id, { actor: by, subject: e.id, line: `${actor} opened ${itemRef(e.id)}`, weight: 3, opening: true }, now);
        return;
      case "issue:placed":
        beat(rootOf(e.id), { actor: by, subject: e.id, line: `${actor} triaged ${itemRef(e.id)}`, weight: 1 }, now);
        return;
      case "issue:edited": {
        const assignee = e.changed?.includes("assignee") && e.assignee;
        if (assignee) {
          const who = ENGINE_NAMES[assignee] ?? nameOf(assignee) ?? assignee;
          beat(rootOf(e.id), { actor: by, subject: e.id, line: `${actor} assigned ${who} to ${itemRef(e.id)}`, weight: 3 }, now);
        } else if (e.changed?.includes("state") && e.state === "closed") {
          beat(rootOf(e.id), { actor: by, subject: e.id, line: `${actor} closed ${itemRef(e.id)}`, weight: 2, done: true }, now);
        }
        return;
      }
      case "agent:assigned": {
        const who = ENGINE_NAMES[e.engine] ?? e.engine;
        beat(rootOf(e.issue), { actor: e.id, subject: e.issue, line: `${who} coding agent picked up ${itemRef(e.issue)}`, weight: 3 }, now);
        return;
      }
      case "pull:built": {
        if (e.issue) parent.set(e.id, e.issue);
        const producer = ENGINE_NAMES[e.producer];
        const line = producer ? `${producer} opened ${itemRef(e.id)}${e.issue ? ` for ${itemRef(e.issue)}` : ""}` : `${actor} opened ${itemRef(e.id)}`;
        beat(rootOf(e.id), { actor: by, subject: e.id, line, weight: 3 }, now);
        return;
      }
      case "pull:reviewed":
        beat(rootOf(e.id), { actor: by, subject: e.id, line: `${actor} ${e.verdict === "approved" ? "approved" : e.verdict === "changes" || e.verdict === "changes_requested" ? "requested changes on" : "reviewed"} ${itemRef(e.id)}`, weight: 2 }, now);
        return;
      case "pull:repaired": case "pull:revised":
        beat(rootOf(e.id), { actor: by, subject: e.id, line: `${actor} pushed a fix to ${itemRef(e.id)}`, weight: 2 }, now);
        return;
      case "pull:ready":
        beat(rootOf(e.id), { actor: by, subject: e.id, line: `${actor} marked ${itemRef(e.id)} ready for review`, weight: 1 }, now);
        return;
      case "pull:merged":
        beat(rootOf(e.id), { actor: by, subject: e.id, line: `${person(by) ? actor : "The team"} merged ${itemRef(e.id)}`, weight: 3, done: true }, now);
        return;
      case "comment:added":
        if (e.target && by) beat(rootOf(e.target), { actor: by, subject: e.target, line: `${actor} commented on ${itemRef(e.target)}`, weight: 1 }, now);
        return;
    }
  }
  const off = world.on("*", e => inbox.push(e));
  // Unseen, recent beats make a story interesting; one that is just starting earns a bonus so arcs are seen whole.
  function interest(s, now) {
    let score = 0;
    for (const b of s.beats.slice(s.next)) score += b.weight * Math.exp(-(now - b.at) / timing.stale) + (b.opening ? 1.5 : 0);
    return score ? score - (now - s.shownAt < timing.max ? 1 : 0) : 0;
  }
  function best(now, except = null) {
    let pick = null, top = 0;
    for (const s of stories.values()) {
      if (s === except || s.next >= s.beats.length) continue;
      const score = interest(s, now);
      if (score > top) { pick = s; top = score; }
    }
    return pick;
  }
  function film(s, now) {
    // Start at the first beat that is still fresh, or at the latest one.
    let index = s.next;
    while (index < s.beats.length - 1 && now - s.beats[index].at > timing.stale) index++;
    return cue(s, index, now);
  }
  function cue(s, index, now) {
    const b = s.beats[index];
    s.next = index + 1;
    s.shownAt = now;
    shown++;
    shot = {
      id: shown, story: s.id, storyRef: s, index, title: s.title, line: b.line, actor: b.actor, subject: b.subject,
      subjects: [b.actor, b.subject].filter(Boolean), angle: hash(s.id) * 2 - 1, at: now,
    };
    return shot;
  }
  function update(now) {
    for (const e of inbox.splice(0)) record(e, now);
    if (shot && !stories.has(shot.story)) shot = null;
    if (!shot) { const s = best(now); if (s) film(s, now); return view(); }
    const s = shot.storyRef, elapsed = now - shot.at;
    if (elapsed < timing.min) return view();
    if (s.next < s.beats.length) { cue(s, s.next, now); return view(); }
    const other = best(now, s);
    if (other && (elapsed >= timing.linger || s.done)) { film(other, now); return view(); }
    if (!other && elapsed >= (s.done ? timing.linger : timing.max * 2)) shot = null;
    return view();
  }
  const view = () => shot && { id: shot.id, story: shot.story, title: shot.title, line: shot.line, actor: shot.actor,
    subject: shot.subject, subjects: shot.subjects, angle: shot.angle, at: shot.at };
  return {
    update,
    get shot() { return view(); },
    stories: () => [...stories.values()].map(s => ({ id: s.id, title: s.title, beats: s.beats.length, seen: s.next, done: s.done })),
    destroy() { off(); inbox.length = 0; },
  };
}
