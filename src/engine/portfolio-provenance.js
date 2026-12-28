import { createProvenance } from "./provenance.js";

// Attach only during research replay. Resolve team inheritance, employment
// and app installations through the same governance index as the scheduler.
export function portfolioObserver() {
  const log = createProvenance(), grants = new Map(), people = new Set();
  const heads = new Map(), notified = new Map(), documents = new Map();
  const releaseWaits = new Map();
  const pair = (a, b) => JSON.stringify([a, b]);
  function flush(work, at) {
    const wait = releaseWaits.get(work);
    if (!wait) return;
    const id = log.append({ at, type: "release-wait", subject: work, repo: wait.repo, org: wait.org,
      stage: "deployment", temporal: { start: wait.start, end: wait.end, category: "change-restriction" },
      parents: heads.has(work) ? [heads.get(work)] : [] });
    heads.set(work, id);
    releaseWaits.delete(work);
  }
  function access(at, index, parents = []) {
    for (const [subject, actor] of index.actors) {
      if (!people.has(subject)) {
        log.append({ at, type: "identity", subject, actor: actor.label ?? subject, kind: actor.kind, parents });
        people.add(subject);
      }
      for (const [repo, { org }] of index.repos) {
        const key = pair(subject, repo), allowed = index.access.canWrite(subject, repo);
        if (allowed === grants.has(key)) continue;
        const id = log.append({ at, type: allowed ? "granted" : "revoked", subject, repo, org, right: "write",
          role: index.access.role(subject, repo), parents, witnesses: [subject] });
        if (allowed) grants.set(key, id);
        else grants.delete(key);
      }
    }
  }
  function event(e, index) {
    const { type, actor, repo, time: at, work, channel, target } = e;
    const subject = work ?? e.objective ?? e.proposal ?? e.contract ?? e.id;
    if (type === "release-wait") {
      const previous = releaseWaits.get(work);
      if (previous && previous.end !== at) flush(work, at);
      if (!releaseWaits.has(work))
        releaseWaits.set(work, { start: at, end: at + 1, repo, org: index.repos.get(repo)?.org });
      else releaseWaits.get(work).end = at + 1;
      return;
    }
    if (work) flush(work, at);
    const parents = [], inferred = [];
    if (work && heads.has(work)) parents.push(heads.get(work));
    if (["ready", "complete", "deliver"].includes(type)) parents.push(...notified.get(subject) ?? []);
    if (["work", "approve", "complete"].includes(type) && grants.has(pair(actor, repo))) parents.push(grants.get(pair(actor, repo)));
    // A channel read attests to access, not to the exact document revision.
    const message = documents.get(pair(e.from, channel));
    if (type === "read" && message) inferred.push(message);
    const id = log.append({ at, type, subject, actor, repo, channel, target, workflow: e.workflow,
      org: e.org ?? index.repos.get(repo)?.org, exemption: e.exemption, parents, inferred,
      witnesses: target && index.actors.has(target) && type !== "notify" ? [target] : [] });
    if (type === "publish") documents.set(pair(repo, channel), id);
    if (type === "notify") {
      if (!notified.has(target)) notified.set(target, []);
      notified.get(target).push(id);
    // An after-hours record is a cost of the last step, not a cause of the next.
    } else if (work && type !== "publish" && type !== "after-hours") {
      heads.set(work, id);
      if (type === "invalidate") notified.delete(work);
    }
    if (type === "change") access(at, index, [id]);
  }
  return { access, event, events: at => { for (const work of releaseWaits.keys()) flush(work, at); return log.events(); } };
}
