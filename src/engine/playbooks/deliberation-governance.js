import { fail } from "../util.js";

export const protocols = ["individual", "maintainer", "expert", "owner", "majority", "weighted", "unanimity", "rough",
  "consent", "rfc", "leadership", "deadline", "experiment", "commit"];
export const settled = ["accepted", "rejected", "deferred", "implementing", "evaluated"];

function tally(d) {
  const { config: c } = d;
  const protocol = d.escalated && c.leader ? "leadership" : c.protocol ?? "maintainer";
  const authority = { individual: d.authority, maintainer: d.authority, expert: c.expert, leadership: c.leader,
    commit: d.authority }[protocol];
  const voters = c.eligible ?? d.actors.map(a => a.id);
  const ballots = [], totals = new Map();
  let weight = 0;
  for (const id of voters) {
    const representative = c.delegation?.[id] ?? id;
    const ballot = d.ballots.find(b => b.author === representative);
    if (!ballot || d.absent.includes(representative) || ballot.choice && !d.proposals.some(p =>
      p.id === ballot.choice && !p.withdrawn && !p.superseded && p.delivered && p.visibility === "repository")) continue;
    const w = protocol === "weighted" ? c.weights?.[id] ?? 1 : 1;
    ballots.push({ id, representative, choice: ballot.choice, weight: w });
    if (!ballot.choice) continue;
    totals.set(ballot.choice, (totals.get(ballot.choice) ?? 0) + w);
    weight += w;
  }
  const ordered = [...totals].sort((a, b) => b[1] - a[1]);
  const [first, count] = ordered[0] ?? [null, 0];
  const expired = d.now >= d.deadline;
  const objections = d.open.filter(e => e.visibility === "repository" && (e.kind === "objection" || e.kind === "requestChanges"));
  const designated = protocol === "owner" ? c.owners[0] : authority;
  let choice = designated ? ballots.find(b => b.id === designated)?.choice : first;
  let reason = null;
  if (d.objectionOverflow && (c.veto?.length || ["rough", "consent"].includes(protocol))) reason = "objection limit";
  else if (ballots.length < (c.quorum ?? 1)) reason = "quorum";
  else if (protocol === "rfc" && !expired) reason = "review period";
  else if (protocol === "experiment" && !d.experiments) reason = "experiment required";
  else if (protocol === "deadline" && !expired && ballots.length < voters.length) reason = "voting open";
  else if (!choice) reason = authority ? "authority has not decided" : "no votes";
  else if (objections.some(o => c.veto?.includes(o.author) && (!o.choice || o.choice === choice))) reason = "veto";
  else if (protocol === "owner" && !c.owners.every(id => ballots.some(b => b.id === id && b.choice === choice)))
    reason = "owner approval";
  else if (protocol === "unanimity" && count !== voters.length) reason = "unanimity";
  else if (protocol === "consent" && objections.some(o => !o.choice || o.choice === choice)) reason = "objection";
  else if (protocol === "rough" && (count < weight * 2 / 3 || objections.some(o =>
    ["facts", "requirements"].includes(o.disagreement) && (!o.choice || o.choice === choice)))) reason = "rough consensus";
  else if (!authority && !["owner", "unanimity", "consent", "rough"].includes(protocol) &&
      (protocol === "deadline" ? count === ordered[1]?.[1] : count * 2 <= weight)) reason = "no majority";
  const proposal = d.proposals.find(p => p.id === choice && !p.withdrawn && !p.superseded && p.delivered && p.visibility === "repository");
  if (!proposal) reason ??= "proposal unavailable";
  if (reason) choice = null;
  return { protocol, authority, choice, ballots, reason, expired, proposal };
}

export function decideDiscussion(d) {
  if (settled.includes(d.state)) return { state: d.state, choice: d.choice };
  const { protocol, authority, choice, ballots, reason, expired, proposal } = tally(d);
  if (reason) {
    d.state = expired ? "deferred" : reason === "experiment required" ? "gathering" : "blocked";
    d.reason = reason;
    return { state: d.state, choice: null, reason };
  }
  const previous = d.records.at(-1);
  if (previous?.state === "challenged") {
    previous.state = previous.choice === choice ? "superseded" : "reversed";
    if (previous.state === "reversed") {
      d.metrics.reversals++;
      d.metrics.sunk += previous.actual?.cost ?? previous.spent ?? 0;
      d.metrics.migration += proposal.migration ?? 0;
      if (previous.evidenceCount === d.metrics.independent && previous.revision === d.revision) d.metrics.churn++;
    }
  }
  d.choice = choice;
  d.state = proposal.action === "reject" ? "rejected" : proposal.action === "postpone" ? "deferred" : "accepted";
  d.reason = null;
  const dissent = ballots.filter(b => b.choice && b.choice !== choice).map(b => b.id);
  const context = d.events.filter(e => e.delivered && e.visibility === "repository" && !e.withdrawn);
  const record = { at: d.now, state: d.state, choice, protocol, authority, context: d.objective,
    alternatives: d.proposals.filter(p => p.delivered && p.visibility === "repository").map(p => p.id),
    rationale: context.filter(e => e.choice === choice).map(e => e.id),
    evidence: [...new Set(context.filter(e => e.evidence).map(e => e.provenance.root))],
    evidenceCount: d.metrics.independent, revision: d.revision, assumptions: proposal.assumptions, dissent,
    absent: (d.config.eligible ?? d.actors.map(a => a.id)).filter(id => !ballots.some(b => b.id === id)),
    abstentions: ballots.filter(b => !b.choice).map(b => b.id), ballots,
    open: d.open.filter(e => e.visibility === "repository").map(e => e.id),
    expected: { cost: proposal.cost, maintenance: proposal.maintenance, benefit: proposal.benefit, risk: proposal.risk },
    actual: null, review: d.config.review ?? "new evidence", expires: d.config.ttl ? d.now + d.config.ttl : null,
    documented: d.config.document !== false };
  d.records.push(record);
  if (d.records.length > 16) d.records.shift();
  d.metrics.decisions++;
  d.metrics.decisionSeconds = d.now - d.started;
  d.metrics.dissent += dissent.length;
  if (record.documented) {
    const seconds = Math.ceil(180 * (d.config.costScale ?? 1));
    d.metrics.documentation += seconds;
    d.metrics.effort += seconds;
  }
  return { state: d.state, choice };
}

export function reconsider(d, reason) {
  if (!settled.includes(d.state) || typeof reason !== "string" || !reason.trim() || reason.length > 160)
    fail("Reconsider a settled decision with a reason");
  const record = d.records.at(-1);
  if (record && record.state !== "challenged") {
    record.state = "challenged";
    record.challenge = reason;
  }
  d.state = "challenged";
  d.choice = null;
  d.reason = reason;
  d.ballots = [];
  d.round++;
  d.experiments = 0;
  d.escalated = false;
  d.deadline = d.now + (d.config.deadline ?? 86400);
}

export function evaluateDecision(d, actual) {
  if (!["accepted", "implementing"].includes(d.state) || !actual ||
      !["cost", "escaped", "value"].every(k => Number.isFinite(actual[k])) || actual.cost < 0 || actual.escaped < 0)
    fail("Expected implemented decision outcomes");
  const record = d.records.at(-1);
  record.actual = { cost: actual.cost, value: actual.value, escaped: actual.escaped, at: d.now };
  record.state = d.state = "evaluated";
}
