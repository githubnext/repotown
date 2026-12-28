import { fail, random } from "../util.js";
import { fields } from "../playbooks/manifest.js";
import { boundedUpdate } from "../playbooks/ai-trust.js";
import { advanceDiscussion, communicate, createDiscussion, opinion } from "../playbooks/deliberation.js";
import { securityReview } from "./policy.js";

const day = 1440;
const prior = { familiarity: 0, competence: .5, assurance: .5, reputation: .5, contributions: 0 };
const credibility = b => (b.familiarity + b.competence + b.assurance + b.reputation) / 4;
const identity = id => typeof id === "string" && id.trim() && id.length <= 120;

export function reviewLoad(r, now) {
  const available = r.policy.reviewReserve ? r.reviewAvailable : r.available;
  return Math.min(1, Math.max(0, (available ?? 0) - now) / day);
}

// Beliefs are directed, scoped and replayable. A shared record is evidence
// for a successor, not a copy of the previous maintainer's private beliefs.
function relationship(rows, repo, observer, subject, context) {
  return rows.findLast(e => e.repo === repo && e.type === "trust" && e.actor === observer &&
    e.subject === subject && e.context === context);
}

export function revise(before, change) {
  const after = { ...before };
  for (const [key, amount] of Object.entries(change)) {
    if (key === "contributions") { after.contributions += amount; continue; }
    const { trust } = boundedUpdate({ trust: before[key], distrust: 0, verification: 0, usefulness: 0 },
      { successSensitivity: 1, failureSensitivity: 1 }, { positive: Math.max(0, amount), negative: Math.max(0, -amount) },
      { alphaSuccess: .35, alphaFailure: .7, betaFailure: 0, betaRecovery: 0 });
    after[key] = trust;
  }
  return after;
}

// Only the ecosystem calendar owns time and work. Discussion time is in
// seconds; delivery, intake and completed inspections are separate events.
export function securityInteractions({ state, audit, work, schedule, publish, hosts }) {
  const observed = actor => audit.observe("npc", state.now, actor);
  const latency = state.provenance.observe?.npc?.latency ?? 0;
  function learn(r, observer, subject, context, change, cause, recent) {
    const delivered = relationship(observed(observer), r.name, observer, subject, context);
    const old = recent && recent.id > (delivered?.id ?? 0) ? recent : delivered;
    const before = old?.after ?? prior;
    const after = revise(before, change);
    const id = audit.add("trust", r.name, observer, { subject, context, before, after,
      parents: old ? [old.id, cause] : [cause], witnesses: observer === "organization" ? [...r.maintainers] : [] });
    return { id, after };
  }

  function request(r, name, release, input) {
    fields(input, ["contributor", "direct", "pressure", "endorser", "objection", "succession"], "security request");
    const { contributor, direct, pressure, endorser, objection, succession } = input;
    if (!state.provenance.enforceAuthority || !r.policy.securityReview || !r.maintainers?.length)
      fail("Security requests require maintainers, authority enforcement and a review profile");
    for (const flag of [direct, pressure, succession])
      if (flag !== undefined && typeof flag !== "boolean") fail("Invalid request flag");
    if (!identity(contributor) || [endorser, objection].some(a => a !== undefined && (!identity(a) || a === contributor)))
      fail("Invalid request participant");
    const owners = r.maintainers.filter(a => a !== contributor);
    const reviewer = owners.length ? owners[(r.requests ?? 0) % owners.length] : "organization";
    const subject = `${name}@${release.version}`;
    const people = new Set([reviewer, contributor, endorser, objection].filter(Boolean));
    const d = createDiscussion({ id: "intake", target: name, objective: "Review a contribution",
      actors: [...people].map(id => ({ id, role: id === reviewer ? "maintainer" : "community" })),
      claims: [{ id: "ready", text: "Ready for release", domain: "release" }] }, `${state.seed}:${subject}`, state.now * 60);
    communicate(d, { author: contributor, channel: direct ? "direct" : "submission", kind: "question",
      ...(direct && { audience: [reviewer] }) });
    if (pressure) communicate(d, { author: contributor, kind: "argument", channel: "direct", audience: [reviewer] });
    if (endorser) communicate(d, { author: endorser, kind: "recommendation", channel: "discussion", claim: "ready", position: 1 });
    if (objection) communicate(d, { author: objection, kind: "objection", channel: "direct",
      audience: [reviewer], claim: "ready", position: 0 });
    r.requests = (r.requests ?? 0) + 1;
    const delay = Math.ceil(d.pending.at(-1).at / 60) - state.now;
    return schedule("message", delay, { repo: r.name, d, task: {
      contributor, reviewer, subject, name, release, succession: !!succession, submitted: state.now,
    } });
  }

  function deliver(r, { d, task }) {
    for (const pending of d.pending) {
      const e = d.events.find(e => e.id === pending.id);
      pending.receipt = audit.add("message", r.name, e.author, { subject: task.subject, channel: e.channel, kind: e.kind,
        public: e.visibility === "repository", witnesses: e.audience, sent: Math.floor(e.created / 60),
        ...(e.kind === "question" && { succession: task.succession }) });
    }
    schedule("read-request", latency, { repo: r.name, task, d });
  }

  function receive(r, { task, d }) {
    const { reviewer, contributor, subject, name } = task;
    const rows = observed(reviewer), seen = new Set(rows.map(e => e.id));
    const visible = rows.filter(e => e.actor && d.pending.some(p => p.receipt === e.id));
    const causes = visible.map(e => e.id);
    const question = visible.find(e => e.kind === "question");
    if (!question) {
      audit.add("unread", r.name, reviewer, { subject, parents: causes });
      return;
    }
    if (!r.maintainers.includes(reviewer) || reviewer === contributor)
      return close(r, task, question.id, "abstained");
    // Reading costs and interpretation draws belong to the delivered transcript.
    d.pending = d.pending.filter(p => causes.includes(p.receipt));
    d.events = d.events.filter(e => d.pending.some(p => p.id === e.id));
    for (const [i, e] of d.events.entries()) {
      const pending = d.pending.find(p => p.id === e.id);
      pending.id = e.id = `m${i + 1}`;
    }
    const minutes = Math.ceil(d.pending.flatMap(m => m.work).filter(w => w.actor === reviewer)
      .reduce((total, w) => total + w.seconds, 0) / 60);
    const host = hosts.get(r.name);
    advanceDiscussion(d, state.now * 60, { relationship: (from, to) => host?.reviewContext?.(from, to) });
    const sponsor = visible.find(e => e.kind === "recommendation");
    const local = learn(r, reviewer, contributor, name, { familiarity: .6, ...(sponsor && { reputation: .6 }) },
      sponsor?.id ?? question.id);
    const memory = relationship(rows, r.name, "organization", contributor, name);
    const belief = local.after;
    const agent = relationship(rows, r.name, reviewer, "review agent", name);
    const p = r.policy, profile = p.securityReview;
    const resident = host?.reviewContext?.(reviewer, contributor);
    const load = Math.max(reviewLoad(r, state.now), resident?.busy ? .5 : 0);
    const ordinary = Math.max(0, r.available - state.now);
    const elapsed = (state.now - (r.lastIntake ?? 0)) / day;
    r.strain = Math.min(1, (r.strain ?? 0) * .65 ** elapsed +
      (p.burnout ?? 0) * (load + Math.min(1, ordinary / day)));
    r.lastIntake = state.now;
    const fatigue = profile.fatigue + (1 - profile.fatigue) * r.strain;
    const pressure = Number(visible.some(e => e.kind === "argument"));
    const support = opinion(d, reviewer, "ready").strength;
    const localTrust = (2 * credibility(belief) + credibility(memory?.after ?? prior) + support) / 4;
    const trust = resident?.trust == null ? localTrust : (localTrust + resident.trust) / 2;
    const draw = random(JSON.stringify([state.seed, subject, "response"]));
    const delegate = !!p.delegateReview && !p.independentReview &&
      draw() < (profile.automationBias + credibility(agent?.after ?? prior)) / 2;
    const context = { subject, trust, automated: delegate, load, fatigue, pressure };
    const { verify, report } = securityReview(r, task.release, reviewer, state.now, state.seed, context);
    const conflict = visible.some(e => e.kind === "objection");
    const suspicion = conflict && draw() < profile.vigilance * (1 - fatigue) * (1 - trust);
    const independent = !!p.independentReview || suspicion && report;
    const verifier = independent ? [p.verifier, ...r.maintainers].find(a => a && a !== reviewer && a !== contributor && a !== "review agent")
      : delegate ? "review agent" : reviewer;
    const check = independent || verify || suspicion;
    const decision = { ...context, profile, ordinary, capacity: p.capacity ?? 240, reserve: p.reviewReserve ?? 0,
      ...(resident && { resident }),
      belief, memory: memory?.after ?? prior, support, conflict, independent, verify: check, report,
      verifier: check ? verifier ?? null : null, delegate: check && !independent && delegate };
    const competing = state.queue.filter(e => e.repo === r.name && seen.has(e.commitment)).map(e => e.commitment);
    for (const { data } of r.residentWork ?? []) if (seen.has(data.commitment)) competing.push(data.commitment);
    const id = audit.add("security-decision", r.name, reviewer, { subject, decision, minutes: minutes + 20,
      parents: [...causes, local.id, ...[memory, agent].filter(Boolean).map(e => e.id), ...competing.slice(0, 128)] });
    if (resident && !resident.available) return close(r, task, id, "abstained");
    work(r, minutes + 20, "screen", { task: { ...task, decision, contact: local, sponsor: !!sponsor }, cause: id }, null);
  }

  function close(r, task, cause, reason) {
    const { subject, contributor, reviewer, name } = task;
    const id = audit.add(reason, r.name, reviewer, { subject, parents: [cause], witnesses: [contributor],
      delay: state.now - task.submitted });
    hosts.get(r.name)?.reviewed?.(reviewer, contributor, reason === "accepted" ? "accepted" : "discussion");
    learn(r, contributor, reviewer, name, { familiarity: .5, reputation: reason === "accepted" ? .4 : -.4 }, id);
    return id;
  }

  function accept(r, task, cause, revision = task.contact) {
    const { name, subject, reviewer, contributor, release, decision } = task;
    if (!r.maintainers.includes(reviewer) || !audit.authorized(r.name, reviewer, "publish") ||
        hosts.get(r.name)?.reviewContext?.(reviewer, contributor)?.available === false)
      return close(r, task, cause, "abstained");
    const policy = r.policy.succession ?? "fixed";
    if (task.succession && policy !== "fixed" && task.sponsor && !r.maintainers.includes(contributor) &&
        decision.belief.contributions + decision.memory.contributions > 0 && decision.trust >= .45) {
      const sponsor = audit.add("sponsored", r.name, reviewer, { subject: contributor, parents: [cause], witnesses: ["organization"] });
      const replaceDelegation = policy === "replace" && r.policy.autoDeploy &&
        audit.authority("deployment workflow", r.name, "deploy").allowed;
      const grants = [];
      for (const right of ["publish", "verify", "deploy"]) {
        grants.push(audit.permission("granted", r.name, contributor, right, "organization", [sponsor]));
        if (policy === "replace") grants.push(audit.permission("revoked", r.name, reviewer, right, "organization", [sponsor]));
      }
      r.maintainers = [...r.maintainers.filter(a => policy !== "replace" || a !== reviewer), contributor];
      cause = audit.add("succession", r.name, "organization", { subject, policy, parents: grants, witnesses: r.maintainers });
      if (replaceDelegation && !audit.authority("deployment workflow", r.name, "deploy").allowed)
        audit.permission("delegated", r.name, "deployment workflow", "deploy", contributor, [cause]);
      const latest = new Map();
      for (const row of observed("organization")) if (row.repo === r.name && row.type === "trust" && row.actor === "organization")
        latest.set(JSON.stringify([row.context, row.subject]), row);
      for (const row of latest.values()) audit.add("trust", r.name, "organization", {
        subject: row.subject, context: row.context, before: row.after, after: row.after,
        parents: [row.id, cause], witnesses: r.maintainers,
      });
    }
    const publisher = r.maintainers.includes(reviewer) ? reviewer : contributor;
    if (!publish(name, release, publisher, null, [cause])) return close(r, task, cause, "abstained");
    const id = close(r, task, cause, "accepted");
    learn(r, reviewer, contributor, name, { contributions: 1 }, id, revision);
    learn(r, "organization", contributor, name, { contributions: 1, familiarity: .4, reputation: .2 }, id);
  }

  function handle(r, event) {
    const { task, commitment: cause, type } = event;
    if (type === "message") return deliver(r, event);
    if (type === "read-request") return receive(r, event);
    const { reviewer, contributor, decision, subject, name } = task;
    const { verifier, independent, delegate } = decision;
    const canInspect = () => verifier && verifier !== contributor && audit.authorized(r.name, verifier, "verify") &&
      hosts.get(r.name)?.reviewContext?.(verifier, contributor)?.available !== false;
    if (type === "escalate") {
      const id = audit.add("escalated", r.name, reviewer, { subject, channel: "incident", parents: [cause],
        witnesses: ["organization", ...r.maintainers] });
      learn(r, "organization", contributor, name, { reputation: -.8 }, id);
      return;
    }
    if (type === "screen") {
      if (!decision.verify) return accept(r, task, cause);
      if (delegate && audit.authorized(r.name, reviewer, "verify"))
        audit.permission("delegated", r.name, verifier, "verify", reviewer, [cause]);
      if (!canInspect()) return close(r, task, cause, "abstained");
      const id = audit.add("verification-requested", r.name, reviewer, { subject, independent, parents: [cause],
        witnesses: [verifier], minutes: delegate ? 8 : 35 });
      if (verifier !== reviewer) return schedule("read-assignment", latency, { repo: r.name, task, assignment: id });
      return work(r, 35, "inspect", { task, cause: id }, null);
    }
    if (type === "read-assignment") {
      const assignment = observed(verifier).find(e => e.id === event.assignment);
      if (!assignment || !canInspect()) return close(r, task, event.assignment, "abstained");
      return work(r, assignment.minutes, "inspect", { task, cause: assignment.id }, null);
    }
    if (type === "inspect") {
      if (!canInspect()) return close(r, task, cause, "abstained");
      const signal = audit.inspect(subject, verifier, delegate ? .6 : decision.profile.literacy);
      const inspection = audit.add("inspected", r.name, verifier, { subject, ...signal, independent,
        parents: [cause, ...audit.authority(verifier, r.name, "verify").chain], witnesses: [reviewer] });
      return schedule("read-inspection", latency, { repo: r.name, task, inspection, commitment: cause });
    }
    const evidence = observed(reviewer).find(e => e.id === event.inspection);
    if (!evidence) return close(r, task, cause, "abstained");
    const finding = evidence.mismatch || evidence.anomaly;
    const revision = learn(r, reviewer, contributor, name, { assurance: evidence.mismatch ? -1 : .8,
      competence: evidence.anomaly ? -1 : .6 }, evidence.id, task.contact);
    if (verifier !== reviewer && evidence.actor) learn(r, reviewer, verifier, name, { familiarity: .5 }, evidence.id);
    if (!finding) return accept(r, task, revision.id, revision);
    const held = close(r, task, revision.id, "suspected");
    if (decision.report) work(r, 15, "escalate", { task, cause: held }, null);
  }
  return { request, handle };
}
