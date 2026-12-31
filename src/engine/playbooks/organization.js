import { fail } from "../util.js";
import { draw } from "./manifest.js";
import { DAY, HOUR, competency, developer } from "./settings.js";
import { accessible, component, knowledge, remember, restoreKnowledge, retained, sources, studyPath } from "./knowledge.js";
import { reviewPaths } from "./decision.js";
import { connect, relationship, validateRelationships } from "./relationships.js";
import { estimate, evidence, standingScore, validateEvidence } from "./reputation.js";
import { organizationMetrics } from "./organization-metrics.js";
import { supervisionMetrics } from "./supervision.js";
import { actorFor, actorKey } from "./actor-identity.js";
import { investments, priorities, productActions } from "./adoption-settings.js";
import {
  createDeveloperProfile,
  developerMeasurements,
  normalizeDeveloperBeliefs,
  recordCompletedDeveloperTask,
  recordDeveloperBeliefEvidence,
  recordDeveloperConfidenceEvidence,
  validateDeveloperProfile,
} from "../developer-model.js";

const stages = ["observer", "user", "reporter", "first-time", "recurring", "core", "maintainer", "dormant", "departed"];
const limit = 4352;
const unit = x => Math.max(0, Math.min(1, x));
const chance = (ctx, a, event, probability) =>
  draw(1000000, ctx.seed, ctx.model.name, "organization", a.id, event, ctx.now) < unit(probability) * 1000000;

export function initializeOrganization(ctx, saved = undefined, items = ctx.items?.values() ?? []) {
  if (!ctx.config.organization || ctx.history) return;
  if (saved !== undefined) {
    const time = n => Number.isSafeInteger(n) && n >= 0 && n <= ctx.now;
    if (!Array.isArray(saved?.actors) || saved.actors.length > limit || !Number.isSafeInteger(saved.day) || !time(saved.day * DAY) ||
        saved.actors.some(a => typeof a?.id !== "string" || !a.id || !stages.includes(a.stage) ||
          !["resident", "outside", "agent"].includes(a.origin) || !time(a.joined) || !time(a.last) ||
          ![a.employed, a.maintainer, a.invited].every(x => typeof x === "boolean") || !["read", "write"].includes(a.access) ||
          (a.left != null) !== (a.stage === "departed") || a.joined > a.last ||
          a.nextInvestment != null && (!Number.isSafeInteger(a.nextInvestment) || a.nextInvestment > ctx.now + 365 * DAY) ||
          ![a.first, a.firstMerge, a.left].every(t => t === null || time(t)) ||
          ![a.motivation, a.commitments, a.burnout, a.learning].every(x => Number.isFinite(x) && unit(x) === x) ||
          ![a.pulls, a.merges, a.reports, a.promotions, a.returns, a.seconds].every(x => Number.isSafeInteger(x) && x >= 0) ||
          !Array.isArray(a.career) || a.career.length > 24 || a.career.some(r => !time(r.at) || typeof r.event !== "string")))
      fail("Invalid organization save");
    const legacy = saved.sharedSkills === undefined;
    const engines = new Set(["copilot", ...[...items].map(p => p.identity?.engine).filter(Boolean)]);
    if (legacy) {
      saved.sharedSkills = [];
      for (const actor of saved.actors) {
        const collision = actor.origin === "agent" ? actor.employed :
          actor.origin === "resident" && engines.has(actor.id);
        if (!collision || !ctx.roster().includes(actor.id)) continue;
        if (Array.isArray(actor.skills) && actor.skills.length) {
          saved.sharedSkills.push({ id: actor.id, skills: structuredClone(actor.skills) });
          actor.skills = [];
        }
        if (actor.origin === "agent") actor.employed = false;
      }
    }
    const nonAgentIds = new Set(saved.actors.filter(a => a.origin !== "agent").map(a => a.id));
    for (const actor of saved.actors) if (actor.origin === "agent" && !actor.employed &&
        ctx.roster().includes(actor.id) && !nonAgentIds.has(actor.id))
      for (const source of saved.actors) for (const edge of Array.isArray(source.edges) ? source.edges : [])
        if (edge.to === actor.id && edge.toOrigin == null) edge.toOrigin = "agent";
    const actors = new Map();
    const identityCtx = { ...ctx, org: { actors } };
    for (const actor of saved.actors) {
      const key = actorKey(identityCtx, actor.id, actor.origin, nonAgentIds.has(actor.id), true);
      if (actors.has(key)) fail("Invalid contributor identity");
      actors.set(key, actor);
    }
    if (saved.actors.some(a => a.mentor && (!actors.has(a.mentor.id) || typeof a.mentor.path !== "string")))
      fail("Invalid contributor identity");
    ctx.org = { ...saved, actors };
    for (const id of ctx.roster()) {
      if (!actors.has(id) && !register(ctx, id, "resident")) fail("Contributor limit reached");
    }
    if (ctx.roster().some(id => !actors.get(id)?.employed))
      fail("Invalid contributor identity");
    for (const actor of actors.values()) {
      if (actor.origin === "agent") continue;
      if (!ctx.config.developerModel) {
        delete actor.developerProfile;
        continue;
      }
      const profile = actor.developerProfile;
      if (profile && !profile.supervision && Array.isArray(profile.history)) {
        // Version 8 only retained the last 64 rows: do not invent earlier exposure.
        profile.supervision = createDeveloperProfile(ctx.seed, actor.id, ctx.now).supervision;
        profile.humanActivityHours = profile.cognitiveHours = 0;
        profile.activityHours = {};
        for (const row of profile.history) {
          profile.humanActivityHours += row.effortHours * row.humanParticipation;
          profile.cognitiveHours += row.effortHours * row.humanParticipation * row.cognitiveEngagement;
          profile.activityHours[row.activity] = (profile.activityHours[row.activity] ?? 0) + row.effortHours;
        }
      }
      if (profile) normalizeDeveloperBeliefs(profile, ctx.seed, actor.id);
      validateDeveloperProfile(profile, ctx.now);
    }
    restoreKnowledge(ctx.org, ctx.now);
    validateRelationships(ctx.org, ctx.now);
    validateEvidence(ctx.org, ctx.now);
    if (!Array.isArray(saved.history) || saved.history.length > 260 || saved.history.some(r => !time(r.at)) ||
        !Number.isSafeInteger(saved.invested) || saved.invested < 0 ||
        !Array.isArray(saved.projects) || saved.projects.length > 64 ||
        saved.projects.some(j => !actors.has(j.owner) ||
          !(activities.includes(j.action) && ctx.org.components.has(j.path) ||
            ctx.adoption && investments.includes(j.action) && j.path === null) ||
          !Number.isSafeInteger(j.left) || j.left < 0 || j.left > 28800 ||
          (j.minutes !== undefined && (!Number.isSafeInteger(j.minutes) || j.minutes <= 0 || j.minutes > 480)) ||
          (j.action === "mentor" ? !actors.has(j.recipient) || j.recipient === j.owner : j.recipient !== null)))
      fail("Invalid community work");
    if (!register(ctx, "copilot", "agent")) fail("Contributor limit reached");
    for (const p of items) if (p.identity?.engine && !register(ctx, p.identity.engine, "agent"))
      fail("Contributor limit reached");
    return;
  }
  ctx.org = { actors: new Map(), components: new Map(), sharedSkills: [], practicedKeys: [], day: Math.floor(ctx.now / DAY),
    projects: [], invested: 0, history: [] };
  syncResidents(ctx);
  register(ctx, "copilot", "agent");
  for (const p of items) {
    trackPaths(ctx, p);
    if (p.identity?.engine) register(ctx, p.identity.engine, "agent");
    else if (p.kind === "pull" && p.author) register(ctx, p.author);
  }
}

export function trackPaths(ctx, p) {
  if (ctx.org && p.kind !== "hall") for (const path of reviewPaths(ctx, p)) component(ctx, path);
}

export function syncResidents(ctx, previous = []) {
  if (!ctx.org) return;
  for (const { id } of previous) {
    const a = ctx.org.actors.get(id);
    if (a?.employed && ctx.model.byId.get(id)?.kind !== "person") a.employed = false;
  }
  for (const id of ctx.roster()) {
    const a = register(ctx, id, "resident");
    if (!a) fail("Contributor limit reached");
    a.employed = true;
  }
}

export function register(ctx, id, origin = "outside") {
  if (!ctx.org || !id) return;
  const { actors } = ctx.org;
  if (origin !== "agent" && actors.get(id)?.origin === "agent") {
    const agent = actors.get(id);
    actors.delete(id);
    actors.set(actorKey(ctx, id, "agent", true, true), agent);
    for (const actor of actors.values()) for (const edge of actor.edges)
      if (edge.to === id && edge.toOrigin == null) edge.toOrigin = "agent";
  }
  const key = actorKey(ctx, id, origin);
  if (actors.has(key)) return actors.get(key);
  if (actors.size >= limit) return;
  const trait = key => draw(1001, ctx.seed, ctx.model.name, id, key) / 1000;
  const employed = origin === "resident", maintainer = employed && ctx.config.organization.maintainers.includes(id);
  const stage = maintainer ? "maintainer" : employed || origin === "agent" ? "user" : "observer";
  const a = { id, origin, employed, maintainer, invited: false, access: employed ? "write" : "read", skills: [],
    stage, edges: [], evidence: [], joined: ctx.now, last: ctx.now, first: null, firstMerge: null, left: null,
    reports: 0, pulls: 0, merges: 0, promotions: 0, returns: 0, seconds: 0,
    motivation: .4 + .6 * trait("motivation"), commitments: trait("commitments"), burnout: 0,
    learning: .5 + .5 * trait("learning"), career: [{ at: ctx.now, event: stage }] };
  if (ctx.config.developerModel && origin !== "agent") {
    const profile = developer(ctx.config, id);
    a.developerProfile = createDeveloperProfile(ctx.seed, id, ctx.now, profile.learningAlternative, {
      learningRate: profile.learningRate,
      forgettingRateDaily: profile.forgettingRateDaily,
    });
  }
  actors.set(actorKey(ctx, id, origin, false, true), a);
  return a;
}

export function availableActor(ctx, id, origin = "resident") {
  const a = actorFor(ctx, id, origin);
  return !a || a.stage !== "departed" && a.stage !== "dormant";
}

function transition(ctx, a, stage, event = stage) {
  if (a.stage === stage && event === stage) return;
  a.stage = stage;
  a.career.push({ at: ctx.now, event });
  if (a.career.length > 24) a.career.shift();
  ctx.dirty = true;
}

function standing(ctx, a) {
  return a.maintainer ? "maintainer" : a.merges >= ctx.config.organization.coreMerges ? "core" :
    a.pulls > 1 ? "recurring" : a.pulls ? "first-time" : a.reports ? "reporter" : "user";
}

export function changeRole(ctx, id, action) {
  const a = ctx.org?.actors.get(id);
  if (!a || !ctx.config.organization.lifecycle || a.origin === "agent" || a.stage === "departed") return false;
  if (action === "depart") {
    a.left ??= ctx.now;
    a.maintainer = a.invited = false;
    a.access = "read";
    transition(ctx, a, "departed");
    return true;
  }
  if (action === "reengage" && a.stage === "dormant") {
    a.returns++;
    a.last = ctx.now;
  } else if (action === "invite" && !a.invited && !a.maintainer && a.pulls >= 2 && a.merges && availableActor(ctx, id)) {
    a.invited = true;
  } else if (action === "promote" && a.invited && availableActor(ctx, id)) {
    a.invited = false;
    a.maintainer = true;
    a.promotions++;
  } else if (action === "resign" && a.maintainer) {
    a.maintainer = false;
    if (a.stage === "dormant") {
      transition(ctx, a, "dormant", action);
      return true;
    }
  } else return false;
  transition(ctx, a, standing(ctx, a), action);
  return true;
}

export function admit(ctx, id, n) {
  if (!ctx.org) return true;
  const a = register(ctx, id);
  if (!a) return false;
  if (!ctx.config.organization.lifecycle) return true;
  if (a.stage === "observer") transition(ctx, a, "user");
  const guides = [...ctx.org.components.values()];
  const guide = guides[draw(guides.length || 1, ctx.seed, id, n, "orientation")];
  return availableActor(ctx, id) && (a.first !== null || chance(ctx, a, `onboard:${n}`,
    ctx.config.organization.onboardingPercent / 100 * (.65 + .5 * a.motivation) - .1 * a.commitments + .4 * accessible(ctx, id, guide)));
}

export function participate(ctx, id, event, seconds = 0, origin = "resident") {
  const a = actorFor(ctx, id, origin);
  if (!a) return;
  // A maintainer can merge an old PR after its author has stopped participating.
  if (event === "merged") {
    a.merges++;
    a.firstMerge ??= ctx.now;
  }
  if (!availableActor(ctx, id, origin)) return;
  a.last = ctx.now;
  a.seconds += seconds;
  if (event === "issue") a.reports++;
  if (event === "pull") a.pulls++;
  a.first ??= ctx.now;
  if (ctx.config.organization.lifecycle) transition(ctx, a, standing(ctx, a));
}

export function outcome(ctx, t, success, baseline) {
  const a = ctx.org?.actors.get(t.author);
  if (!a || !ctx.config.organization.lifecycle || !availableActor(ctx, a.id)) return;
  const delay = Math.min(1, ((t.responded ?? ctx.now) - t.opened) / (7 * DAY));
  const support = a.edges.reduce((n, e) => n + relationship(ctx, a, e).affinity, 0);
  a.motivation = unit(a.motivation + (success ? .12 : -.1) - delay * .15 + .1 * unit(support));
  if (!chance(ctx, a, `stay:${t.id}`, baseline / 100 + .3 * (a.motivation - .5) - .15 * delay -
      .1 * a.commitments + (a.invited || a.maintainer ? .2 : 0))) transition(ctx, a, "dormant");
}

export function advanceOrganization(ctx) {
  const org = ctx.org, day = Math.floor(ctx.now / DAY);
  if (!org || day <= org.day) return;
  org.day = day;
  if (day % 7 === 0) {
    const { coverage, redundancy, active, retention, reputation, density, documentation } = organizationSnapshot(ctx).metrics;
    const row = { at: ctx.now, coverage, redundancy, active, retention, reputation, density, documentation, invested: org.invested };
    org.history.push(row);
    if (org.history.length > 260) org.history.shift();
    ctx.emit("playbook:community-health", { ...row });
  }
  const c = ctx.config.organization;
  if (!c.lifecycle) return;
  for (const a of org.actors.values()) {
    if (a.stage === "departed" || a.origin === "agent") continue;
    a.burnout = unit(.85 * a.burnout + (a.seconds / (8 * HOUR) - .55) * .3);
    a.seconds = 0;
    const idle = (ctx.now - a.last) / DAY;
    const hazard = c.exitPerTenThousand / 10000 * (.5 + a.commitments + 3 * a.burnout +
      (1 - a.motivation) + Math.min(4, idle / c.dormantDays)) / (a.maintainer ? 1.5 : 1);
    if (chance(ctx, a, "exit", hazard)) changeRole(ctx, a.id, "depart");
    else if (a.stage === "dormant") {
      if (chance(ctx, a, "return", c.returnPercent / 100 * a.motivation)) changeRole(ctx, a.id, "reengage");
    } else if (idle >= c.dormantDays) transition(ctx, a, "dormant");
  }
}

const activities = ["document", "example", "decision", "mentor", "read", "ai-onboard", "investigate"];
export const investing = (ctx, id) => ctx.org?.projects.some(j => j.owner === id || j.recipient === id);

export function preferenceFor(ctx, d, p, prefer) {
  if (!ctx.org || !prefer || p.kind === "hall") return 0;
  if (prefer === "unanswered") return ctx.org.actors.get(p.author)?.origin === "outside" &&
    !p.reviewers.length && !p.revision ? 20 : 0;
  if (prefer === "reputation") return standingScore(ctx, p.author ?? p.identity?.engine, p.domain, "delivery",
    d.riskAversion / 5, p.author ? "resident" : p.identity?.engine ? "agent" : "resident");
  return Math.round(15 * (prefer === "expert" ? 1 : -1) * knowledge(ctx, d.id, p));
}

// A requester can see past reviews and confirmed findings, not another person's latent skill.
export function expertReviewer(ctx, p) {
  const paths = new Set(reviewPaths(ctx, p)), experience = new Map();
  for (const r of ctx.receipts) if (r.paths.some(k => paths.has(k)))
    experience.set(r.owner, 1 + (experience.get(r.owner) ?? 0));
  let best = 0, reviewer = null;
  for (const id of ctx.roster()) {
    if (!availableActor(ctx, id) || p.contributors.includes(id) || competency(developer(ctx.config, id), p.domain) == null) continue;
    const score = (experience.get(id) ?? 0) + standingScore(ctx, id, p.domain, "review", .25);
    if (score > best) {
      best = score;
      reviewer = id;
    }
  }
  return reviewer;
}

// The assigned rule can spend its owner's next seat on stewardship instead of delivery.
export function steward(ctx, pick, record) {
  const plan = pick.stewardship, a = ctx.org?.actors.get(pick.owner);
  if (!a || !plan?.action || plan.action === "request-expert" || ctx.now < a.nextInvestment || investing(ctx, a.id)) return false;
  const p = ctx.items.get(pick.target);
  if (!p || p.kind === "hall") return false;
  const paths = reviewPaths(ctx, p);
  const path = paths.find(k => !ctx.org.components.get(k)?.sources.some(s => s.kind === "documentation" &&
    retained(ctx, s) >= .3)) ?? paths[0];
  const action = plan.action;
  let recipient = null;
  if (productActions.includes(action)) {
    if (!manageProduct(ctx, action, a.id)) return false;
  } else if (["invite", "reengage", "promote"].includes(action)) {
    if (!a.maintainer) return false;
    const candidate = [...ctx.org.actors.values()].find(b => b.id !== a.id && (action === "reengage" ?
      b.stage === "dormant" : availableActor(ctx, b.id) && (action === "invite" ?
        !b.maintainer && !b.invited && b.pulls >= 2 && b.merges : b.invited)));
    if (!candidate || !changeRole(ctx, candidate.id, action)) return false;
    recipient = candidate.id;
  } else {
    if (action === "document" && paths.every(k => ctx.org.components.get(k)?.sources.some(s =>
      s.kind === "documentation" && retained(ctx, s) >= .3))) return false;
    if (action === "mentor") {
      const author = ctx.org.actors.get(p.author);
      if (!author || author.origin !== "outside" || author.pulls > 1 || author.mentor) return false;
      recipient = author.id;
    } else if (action === "succession" || action === "transfer") {
      if (!knowledge(ctx, a.id, p)) return false;
      const owners = new Set(ctx.receipts.filter(r => r.paths.includes(path)).map(r => r.owner));
      recipient = ctx.roster().find(id => id !== a.id && !owners.has(id) && availableActor(ctx, id) && !investing(ctx, id));
      if (!recipient) return false;
    }
    if (!invest(ctx, recipient ? "mentor" : action, a.id, { path, recipient })) return false;
  }
  a.nextInvestment = ctx.now + (plan.everyDays ?? 7) * DAY;
  record("stewardship", { owner: a.id, rule: pick.rule, target: p.id, action, recipient, path });
  return investing(ctx, a.id);
}

function canInvest(ctx, owner, recipient, roster = new Set(ctx.roster())) {
  if (!roster.has(owner) || !availableActor(ctx, owner)) return false;
  if (!recipient) return true;
  const learner = ctx.org.actors.get(recipient);
  return availableActor(ctx, recipient) && (learner?.origin === "outside" || roster.has(recipient));
}

export function manageProduct(ctx, action, owner) {
  const a = ctx.adoption;
  if (!a || !canInvest(ctx, owner, null) || !productActions.includes(action)) return false;
  if (priorities.includes(action)) a.priority = action;
  else if (action === "rapid" || action === "conservative") a.cadenceDays = action === "rapid" ? 1 : 7;
  else {
    if (investing(ctx, owner) || ctx.org.projects.length >= 64 ||
        (action === "infrastructure" ? a.capacity >= 1e9 : a[action] >= 100)) return false;
    ctx.org.projects.push({ owner, recipient: null, path: null, action, left: 2 * HOUR });
  }
  ctx.dirty = true;
  return true;
}

export function invest(ctx, action, owner, { path = null, recipient = null }) {
  const org = ctx.org, c = ctx.config.organization;
  if (!org || !activities.includes(action) || !org.components.has(path) || !org.actors.get(owner)?.employed ||
      !canInvest(ctx, owner, recipient) || investing(ctx, owner) || org.projects.length >= 64) return false;
  if (action === "mentor") {
    if (!c.knowledge || recipient === owner || !org.actors.has(recipient) || investing(ctx, recipient) ||
        org.actors.get(recipient).origin === "agent") return false;
  } else if (recipient !== null) return false;
  const writing = ["document", "example", "decision"].includes(action);
  if (writing ? !c.memory : !c.knowledge || !c.memory && ["read", "ai-onboard"].includes(action)) return false;
  const minutes = writing ? c.documentMinutes : action === "ai-onboard" ? Math.ceil(c.mentorMinutes / 2) : c.mentorMinutes;
  org.projects.push({ owner, recipient, path, action, left: minutes * 60, minutes });
  ctx.dirty = true;
  return true;
}

export function settleProjects(ctx, record) {
  const org = ctx.org, roster = new Set(ctx.roster());
  org.projects = org.projects.filter(j => {
    const { owner, recipient, action, path } = j;
    const a = org.actors.get(owner), c = org.components.get(path);
    const product = investments.includes(action);
    if (!c && !product || !a.employed || !canInvest(ctx, owner, recipient, roster)) {
      record("investment-cancelled", { owner, action, recipient, path });
      return false;
    }
    if (j.left) return true;
    if (product) {
      const state = ctx.adoption;
      if (action === "infrastructure") state.capacity = Math.min(1e9, Math.ceil(state.capacity * 1.5));
      else state[action] = Math.min(100, state[action] + 15);
      state.invested += 2 * HOUR;
      record("investment", { owner, action });
      return false;
    }
    const skill = a.skills.find(s => s.path === path);
    const level = skill ? retained(ctx, skill) : 0;
    if (action === "mentor") {
      const learner = org.actors.get(recipient);
      studyPath(ctx, learner, path, .25 + 2 * level);
      learner.motivation = unit(learner.motivation + .1);
      const domain = JSON.parse(path)[1];
      connect(ctx, owner, recipient, domain, "mentor");
      connect(ctx, recipient, owner, domain, "assist");
      learner.mentor = { id: owner, path };
      participate(ctx, recipient, "mentored");
    } else if (action === "investigate") studyPath(ctx, a, path, .6);
    else if (action === "ai-onboard" || action === "read")
      studyPath(ctx, a, path, 2 * accessible(ctx, action === "read" ? owner : "copilot", c));
    else remember(ctx, path, action === "document" ? sources[0] : action, owner, .35 + .6 * level);
    if (ctx.config.developerModel && a.developerProfile && ["mentor", "document", "example", "decision"].includes(action)) {
      const parsed = JSON.parse(path);
      recordCompletedDeveloperTask(a.developerProfile, {
        task: "explanation",
        strategy: "manual",
        effortSeconds: (j.minutes ?? 30) * 60,
        feedback: 0.7,
        challenge: 0.5,
        at: ctx.now,
        role: "author",
        workKey: `project:${owner}:${action}:${path}:${ctx.now}`,
        context: {
          target: path,
          domain: parsed[1] ?? "unknown",
          components: parsed[2] ? [parsed[2]] : [],
          revision: c.version ?? 0,
        },
        evidence: { action, outcome: "completed", revision: c.version ?? 0 },
      });
    }
    participate(ctx, owner, action);
    record("investment", { owner, action, recipient, path });
    return false;
  });
}

function recovery(history, key) {
  let peak = null, since = null, last = null;
  for (const row of history) {
    if (row[key] == null) continue;
    if (peak === null || row[key] >= peak) {
      if (since != null) last = (row.at - since) / DAY;
      peak = row[key];
      since = null;
    } else since ??= row.at;
  }
  const current = history.at(-1)[key];
  return { loss: current == null ? null : peak - current, recoveryDays: last, belowPeakSince: since };
}

export function organizationSnapshot(ctx) {
  if (!ctx?.org) return null;
  const { projects, invested, components, history } = ctx.org;
  const snapshot = structuredClone({ now: ctx.now, projects, invested, history,
    components: [...components.values()].map(c => ({ ...c, sources: c.sources.map(s => ({ ...s, freshness: retained(ctx, s) })) })),
    actors: [...ctx.org.actors.values()].map(({ developerProfile, ...a }) => ({ ...a,
    identity: { origin: a.origin, id: a.id },
    ...(developerProfile && { developerActivities: {
      hours: { ...developerProfile.activityHours },
      counts: { ...developerProfile.activityCounts },
      history: developerProfile.history.map(({ capabilities: _latent, ...row }) => row),
    } }),
    ...(ctx.config.developerModel && developerProfile && { developerBeliefs: {
      personalConfidence: developerProfile.beliefs.personalConfidence,
      agentReliability: developerProfile.beliefs.agentReliability,
      signalTrust: developerProfile.beliefs.signalTrust,
      verificationConfidence: developerProfile.beliefs.verificationConfidence,
      debuggingConfidence: developerProfile.beliefs.debuggingConfidence,
      workflowExpectations: developerProfile.beliefs.workflowExpectations,
      unresolvedUncertainty: developerProfile.beliefs.unresolvedUncertainty,
      confidenceEvidence: developerProfile.beliefs.confidenceEvidence.map(row => ({ ...row })),
      beliefEvidence: (developerProfile.beliefs.beliefEvidence ?? []).map(row => ({ ...row })),
    } }),
    ...(ctx.config.developerModel && developerProfile && {
      developerMeasurements: developerMeasurements(developerProfile, {
        humanLaborHours: developerProfile.supervision.humanSeconds / 3600,
        reworkHours: developerProfile.supervision.reworkSeconds / 3600,
      }),
      supervision: supervisionMetrics(ctx, a.id, developerProfile.supervision),
      assessments: developerProfile.assessments,
    }),
    edges: a.edges.map(e => relationship(ctx, a, e)),
    evidence: a.evidence.map(r => estimate(ctx, r)),
    skills: [...a.skills, ...(ctx.org.sharedSkills?.find(row => row.id === a.id)?.skills ?? [])
      .filter(s => !a.skills.some(current => current.path === s.path))]
      .map(s => ({ path: s.path, value: retained(ctx, s) })),
    roles: [a.stage, ...(a.reports ? ["reporter"] : []), ...(a.maintainer ? ["maintainer"] : [])]
      .filter((role, i, all) => all.indexOf(role) === i) })) });
  const metrics = organizationMetrics(snapshot);
  const points = [...history, { at: ctx.now, ...metrics }];
  return { ...snapshot, metrics: { ...metrics, expertiseRecovery: recovery(points, "coverage"),
    evidenceRecovery: recovery(points, "reputation") } };
}

export function accepted(ctx, p) {
  if (!ctx.org) return;
  const agent = Boolean(p.identity?.engine), id = p.identity?.engine ?? p.author;
  const origin = agent ? "agent" : "resident";
  const a = actorFor(ctx, id, origin);
  evidence(ctx, id, "delivery", p.domain, true, origin);
  evidence(ctx, id, "reliability", p.domain, true, origin);
  if (ctx.config.developerModel && !p.identity?.engine && a?.developerProfile) {
    recordDeveloperConfidenceEvidence(a.developerProfile, {
      id: `${p.id}:r${p.revision ?? 0}:merged`,
      at: ctx.now,
      outcome: "verified-independent-delivery",
      strength: 0.5,
    });
    recordDeveloperBeliefEvidence(a.developerProfile, {
      id: `${p.id}:r${p.revision ?? 0}:policy-accept`,
      at: ctx.now,
      evidenceType: "policy-acceptance",
      strength: 0.5,
    });
  } else if (ctx.config.developerModel && p.identity?.engine && p.sponsor) {
    const sponsorProfile = actorFor(ctx, p.sponsor, "resident")?.developerProfile;
    if (sponsorProfile) {
      recordDeveloperBeliefEvidence(sponsorProfile, {
        id: `${p.id}:r${p.revision ?? 0}:policy-accept`,
        at: ctx.now,
        evidenceType: "policy-acceptance",
        strength: 0.4,
      });
    }
  }
  if (p.bugs.some(b => b.found)) evidence(ctx, id, "quality", p.domain, false, origin);
  if (a?.mentor && reviewPaths(ctx, p).includes(a.mentor.path)) {
    evidence(ctx, a.mentor.id, "mentoring", p.domain, true);
    delete a.mentor;
  }
  if (p.resolved?.length) {
    for (const fixer of new Set(p.resolved.map(b => b.resolvedBy)))
      evidence(ctx, fixer, "maintenance", p.domain, true);
    for (const reviewer of new Set(p.resolved.filter(b => b.found === "review").map(b => b.detectedBy)))
      evidence(ctx, reviewer, "review", p.domain, true);
  }
}
