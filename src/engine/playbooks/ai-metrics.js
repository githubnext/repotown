import { fail } from "../util.js";
import { checksAllowMerge } from "../actions.js";
import { needsRepair } from "./board.js";
import { ENGINES, MAX_PEOPLE } from "../catalog.js";
import { DOMAINS, draw, whole } from "./manifest.js";
import { DAY, HOUR, competency, developer, responsible } from "./settings.js";
import { belief, createTrust, learn } from "./ai-trust.js";
import { connect, rapport } from "./relationships.js";
import { reviewRequirements } from "./review-requirements.js";

const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
const rate = (n, total) => total ? n / total : null;
const mean = (rows, key) => rate(sum(rows, key), rows.length);
const cells = ["acceptedCorrect", "acceptedIncorrect", "rejectedCorrect", "rejectedIncorrect"];
const isUse = row => row.action === "delegate";
const voluntary = row => isUse(row) && !row.mandatory;

export function adoption(choices, start, now, failure, days = 90) {
  const recent = choices.filter(c => c.at > now - days * DAY && c.at <= now && c.eligible);
  const uses = recent.filter(isUse), verified = uses.filter(c => c.verified).length;
  const voluntaryUses = uses.filter(voluntary);
  const first = choices.find(voluntary), recovery = failure != null && choices.find(c => c.at > failure && voluntary(c));
  let gap = 0, returned = 0, tried = false;
  for (const c of choices) {
    if (!c.eligible || c.mandatory) continue;
    if (isUse(c)) {
      if (gap >= 3) returned++;
      tried = true;
      gap = 0;
    } else if (tried) gap++;
  }
  const retention = {};
  for (const day of [7, 30, 90]) {
    const end = first?.at + day * DAY;
    const window = choices.filter(c => c.eligible && !c.mandatory && c.at > end - DAY && c.at <= end);
    retention[day] = now < end || !window.length ? null : window.some(isUse);
  }
  return { opportunities: recent.length, delegations: uses.length, verified, unverified: uses.length - verified,
    verifiedRate: rate(verified, uses.length), unverifiedRate: rate(uses.length - verified, uses.length),
    voluntary: voluntaryUses.length, mandatory: uses.length - voluntaryUses.length, repeated: voluntaryUses.length > 1,
    delegatedFraction: rate(uses.length, recent.length), scope: [...new Set(uses.map(c => c.task))],
    firstSeconds: first ? first.at - start : null, recoverySeconds: recovery ? recovery.at - failure : null,
    recoveryCensored: failure != null && !recovery, retention, readoptions: returned, discontinued: gap >= 3,
    stage: !recent.length ? "no opportunity" : gap >= 3 ? "discontinued" : voluntaryUses.length > 1 ? "repeated" :
      voluntaryUses.length ? "trial" : uses.length ? "mandated only" : "no recent use" };
}

export function reliance(rows) {
  const counts = Object.fromEntries(cells.map(k => [k, 0]));
  let missing = 0, unknown = 0, ra = 0, rs = 0, advice = 0, self = 0;
  for (const { accepted, correct, initialCorrect, conflict } of rows) {
    if (accepted == null) { missing++; continue; }
    if (correct == null) { unknown++; continue; }
    counts[(accepted ? "accepted" : "rejected") + (correct ? "Correct" : "Incorrect")]++;
    if (conflict && initialCorrect === false && correct) { advice++; ra += Number(accepted); }
    if (conflict && initialCorrect === true && !correct) { self++; rs += Number(!accepted); }
  }
  const correct = counts.acceptedCorrect + counts.rejectedCorrect, incorrect = counts.acceptedIncorrect + counts.rejectedIncorrect;
  return { ...counts, correct, incorrect, unknown, missing,
    appropriateAcceptance: rate(counts.acceptedCorrect, correct), underreliance: rate(counts.rejectedCorrect, correct),
    appropriateRejection: rate(counts.rejectedIncorrect, incorrect), overreliance: rate(counts.acceptedIncorrect, incorrect),
    advice, self, relativeAI: rate(ra, advice), relativeSelf: rate(rs, self) };
}

export function initializeAI(ctx, saved) {
  const config = ctx.config.aiTrust;
  if (!config) return;
  ctx.ai = { people: new Map(), timeline: [], outcomes: [], cursor: 0, humanSeconds: 0, verificationPayroll: 0, reworkPayroll: 0 };
  if (saved) {
    if (!Array.isArray(saved.people) || saved.people.length > MAX_PEOPLE || !Array.isArray(saved.timeline) ||
      saved.timeline.length > 91 || !Array.isArray(saved.outcomes)) fail("Invalid AI save");
    whole(saved.cursor, 0, config.observations.length, "AI observation cursor");
    for (const key of ["humanSeconds", "verificationPayroll", "reworkPayroll"]) whole(saved[key], 0, Number.MAX_SAFE_INTEGER, key);
    Object.assign(ctx.ai, saved, { people: new Map() });
    for (const row of saved.people) {
      const valid = x => Number.isFinite(x) && x >= 0 && x <= 1;
      if (typeof row.id !== "string" || ctx.ai.people.has(row.id) || !Array.isArray(row.seen) ||
        new Set(row.seen).size !== row.seen.length || !Array.isArray(row.beliefs) ||
        row.beliefs.some(b => !ENGINES.includes(b.agent) || ![...DOMAINS, "general"].includes(b.task) ||
          ![b.trust, b.distrust, b.reliability, b.usefulness, b.verification].every(valid) ||
          !Number.isSafeInteger(b.lastInteraction) || b.lastInteraction > ctx.now || b.lastInteraction < ctx.observingSince ||
          b.verificationMinutes !== config.verificationMinutes || ![b.count, b.passed, b.failed].every(v => Number.isSafeInteger(v) && v >= 0) ||
          b.reliability !== (1 + b.passed) / (2 + b.passed + b.failed)) ||
        [row.events, row.decisions, row.choices].some(list => !Array.isArray(list) || list.some(e => !(e.at <= ctx.now))))
        fail("Invalid saved AI resident");
      ctx.ai.people.set(row.id, { ...row, seen: new Set(row.seen),
        disposition: createTrust(config, row.id, ctx.seed, developer(ctx.config, row.id).aiTrust).disposition });
    }
  }
  syncAI(ctx);
}

export function syncAI(ctx) {
  if (!ctx.ai) return;
  const roster = new Set(ctx.roster());
  for (const id of ctx.ai.people.keys()) if (!roster.has(id)) ctx.ai.people.delete(id);
  for (const id of roster) {
    const d = developer(ctx.config, id);
    if (responsible(d, "engineering") && !ctx.ai.people.has(id)) ctx.ai.people.set(id, createTrust(ctx.config.aiTrust, id, ctx.seed, d.aiTrust));
  }
}

export const saveAI = ai => ({ ...ai, people: [...ai.people.values()].map(p => ({ ...p, seen: [...p.seen] })) });

function witness(ctx, event, observers) {
  const config = ctx.config.aiTrust, people = ctx.ai.people;
  const direct = new Set(observers.filter(id => people.has(id)));
  for (const observer of direct) {
    const e = { ...event, at: ctx.now, observer, direct: true };
    if (!learn(people.get(observer), config, e, ctx.now) || config.model !== "M4") continue;
    const source = developer(ctx.config, observer);
    for (const [id, person] of people) {
      if (direct.has(id)) continue;
      const peer = developer(ctx.config, id);
      const buddy = peer.buddies.includes(observer) || rapport(ctx, id, observer, e.task, 0) >= 2;
      if (!buddy && (!source.team || source.team !== peer.team)) continue;
      const chance = config.sharing * source.communicationPercent;
      if (draw(10000, ctx.seed, "ai-contact-v1", observer, id, e.work, e.revision, e.finding ?? e.outcome) >= 100 * chance) continue;
      const expertise = (competency(source, e.task) ?? 0) / 100;
      const credibility = e.credibility * person.disposition.social * (.4 + .4 * expertise) * (buddy ? 1 : .7);
      learn(person, config, { ...e, observer: id, source: observer, direct: false, credibility }, ctx.now);
    }
  }
}

export function nextAI(ctx) {
  const config = ctx.config.aiTrust, e = config.observations[ctx.ai.cursor];
  const end = ctx.observingSince + config.mandatoryDays * DAY;
  return Math.min(e ? ctx.observingSince + e.hour * HOUR : Infinity, end > ctx.now ? end : Infinity);
}

export function deliverAI(ctx) {
  const { observations } = ctx.config.aiTrust;
  while (ctx.ai.cursor < observations.length) {
    const { hour, observers, ...event } = observations[ctx.ai.cursor];
    if (ctx.observingSince + hour * HOUR > ctx.now) break;
    ctx.ai.cursor++;
    witness(ctx, event, observers);
    if (ctx.org) for (const id of observers)
      connect(ctx, id, event.agent, event.task, event.outcome === "remediation" ? "recovery" : event.outcome);
    ctx.dirty = true;
  }
}

export function recordChoice(ctx, id, pick, comparisons, describe) {
  const person = ctx.ai.people.get(id);
  if (!person || !comparisons?.length || pick && !["code", "delegate"].includes(pick.action)) return;
  const target = pick?.target ?? comparisons.find(o => o.action === "delegate")?.target;
  if (!target) return;
  const offers = comparisons.filter(o => o.target === target);
  const eligible = offers.some(o => o.action === "delegate");
  const item = ctx.items.get(target);
  if (!eligible && !pick || !pick && person.choices.some(c => c.key === item.key)) return;
  const mandatory = ctx.now - ctx.observingSince < ctx.config.aiTrust.mandatoryDays * DAY && eligible;
  const row = { at: ctx.now, target, task: item.domain, action: pick?.action ?? "postpone", mandatory, eligible, key: item.key };
  const prior = person.choices.findIndex(c => c.key === item.key && c.action === "postpone");
  if (prior >= 0) person.choices.splice(prior, 1);
  person.choices.push(row);
  if (isUse(row)) person.history.delegations++;
  person.decisions.push({ ...row, offers: offers.map(describe), selected: pick ? describe(pick) : null });
  if (person.decisions.length > 12) person.decisions.shift();
}

export function recordSubmission(ctx, p, job) {
  if (job.action === "code") { ctx.ai.humanSeconds += job.productiveSeconds; return; }
  const choice = ctx.ai.people.get(job.owner)?.choices.findLast(c => isUse(c) && c.target === job.target);
  if (choice) choice.pull = p.key;
  ctx.ai.outcomes.push({ key: p.key, accepted: null, correct: null });
}

// This evaluation-only join never supplies a feature, an observation or a score.
export function evaluateOutput(ctx, p, accepted, source) {
  if (!ctx.ai || p.revision || !p.identity?.engine) return;
  const row = ctx.ai.outcomes.findLast(o => o.key === p.key);
  if (row && row.accepted == null) Object.assign(row, { accepted, source, correct: p.repair ? !p.bugs.length : null });
}

export function observeHead(ctx, p, reviewer = null, changes = false) {
  const agent = p.identity?.engine;
  if (!ctx.ai || !agent || !p.sponsor) return;
  const person = ctx.ai.people.get(p.sponsor);
  if (reviewer) {
    evaluateOutput(ctx, p, !changes, "review");
    const use = person?.choices.findLast(c => c.pull === p.key);
    if (use && !use.verified) { use.verified = true; person.history.verified++; }
  }
  const observers = [p.sponsor, reviewer];
  const base = { agent, task: p.domain, work: p.id, revision: p.head, attribution: ctx.config.aiTrust.visibility };
  const findings = p.bugs.filter(b => b.found && !b.origin);
  for (const b of findings) {
    witness(ctx, { ...base, revision: p.key, finding: b.id, severity: b.severity / 3, outcome: b.found,
      credibility: b.found === "review" ? .9 : .85 }, [p.sponsor, b.detectedBy]);
  }
  if (reviewer && !changes && !findings.length && (!p.revision || p.agentRevision === p.revision)) {
    witness(ctx, { ...base, outcome: p.revision ? "remediation" : "verified", credibility: .8, severity: 1 }, observers);
  }
}

function population(ctx) {
  const config = ctx.config.aiTrust;
  return [...ctx.ai.people.values()].map(person => {
    const { id, history, choices, decisions, events } = person;
    const beliefs = person.beliefs.map(b => belief(person, config, b.agent, b.task, ctx.now));
    const scores = (config.domains.length ? config.domains : DOMAINS).map(task => belief(person, config, "copilot", task, ctx.now));
    return { id, team: developer(ctx.config, id).team, trust: mean(scores, "trust"), distrust: mean(scores, "distrust"),
      beliefs, decisions, events, history, choices, ...adoption(choices, ctx.observingSince, ctx.now, history.lastFailure) };
  });
}

function point(ctx, rows) {
  const uses = sum(rows, "delegations");
  const open = [...ctx.items.values()].filter(p => {
    if (p.kind !== "pull" || !p.H || !reviewRequirements(p).needed || p.ci || ctx.jobs.has(`pull:${p.id}`)) return false;
    const pull = ctx.model.byId.get(p.id);
    return pull.state === "open" && checksAllowMerge(pull) && !needsRepair(p, pull);
  }).length;
  return { time: ctx.now, active: rows.filter(r => r.delegations).length, trust: mean(rows, "trust"), distrust: mean(rows, "distrust"),
    delegationRate: rate(uses, sum(rows, "opportunities")), verificationRate: rate(sum(rows, "verified"), uses),
    failures: sum(rows.map(r => r.history), "failures"), escaped: sum(Object.values(ctx.ledger), "escaped"), backlog: open };
}

export function sampleAI(ctx) {
  const timeline = ctx.ai.timeline;
  if (timeline.length && Math.floor(timeline.at(-1).time / DAY) === Math.floor(ctx.now / DAY)) return;
  timeline.push(point(ctx, population(ctx)));
  if (timeline.length > 91) timeline.shift();
}

export function aiSummary(ctx, value) {
  if (!ctx?.ai) return null;
  const { verificationPayroll, reworkPayroll, humanSeconds, outcomes } = ctx.ai;
  const residents = population(ctx), current = point(ctx, residents);
  const timeline = ctx.ai.timeline.filter(row => row.time < ctx.now).concat(current);
  const tokens = ctx.stats.tokenCost, debt = ctx.model.debt?.principal ?? 0;
  const incidentCost = ctx.stats.defectiveMerges * 10;
  const net = value - ctx.payroll.paid - tokens / 100000 - incidentCost;
  const work = [...ctx.ai.people.values()].flatMap(p => p.choices).filter(c => c.action !== "postpone");
  return structuredClone({ residents, timeline, reliance: reliance(outcomes), workFraction: rate(work.filter(isUse).length, work.length),
    economy: { tokens, verificationPayroll, reworkPayroll, humanMinutes: humanSeconds / 60, value, debt, incidentCost, net } });
}
