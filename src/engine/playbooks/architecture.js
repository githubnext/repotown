import { fail } from "../util.js";
import { workflowTestSteps } from "../actions.js";
import { approaches, architectureSettings, createArchitecture, indexOfGraph, validateApproach, validateContract, validateOperations } from "../software/graph.js";
import { architectureMetrics } from "../software/metrics.js";
import { changeImpact } from "../software/impact.js";
import { balance, costOfAdaptation, estimateImpact, missingContacts, planChange, profileFor, sum, total, visibility } from "../software/planning.js";
import { capacityBlocker, checkChange, economicMetrics, landChange } from "../software/evolution.js";
import { developer } from "./settings.js";
import { accessible, remember, retained, studyPath } from "./knowledge.js";
import { actorFor as organizationActor } from "./actor-identity.js";

export const pathFor = (ctx, c) => JSON.stringify([c.repo ?? ctx.model.name, c.domain, c.region]);

function planningActor(ctx, person, agent = false, agentId = "copilot") {
  const id = agent ? agentId : person.id;
  const origin = agent ? "agent" : "resident";
  const a = organizationActor(ctx, id, origin);
  return { id, team: person.team, agent,
    knowledge(c) {
      if (!a) return 0;
      const path = pathFor(ctx, c), skill = a.skills.find(s => s.path === path);
      const retainedSkill = skill && ctx.config.organization.knowledge ? retained(ctx, skill) : 0;
      const legacySkill = ctx.org.sharedSkills?.find(row => row.id === id)?.skills.find(s => s.path === path);
      const legacy = !skill && legacySkill && ctx.config.organization.knowledge ? retained(ctx, legacySkill) : 0;
      return Math.max(retainedSkill, legacy) +
        (1 - Math.max(retainedSkill, legacy)) * accessible(ctx, id, ctx.org.components.get(path), origin);
    },
    connected: team => a?.edges.some(e => e.collaboration > 0 &&
      organizationActor(ctx, e.to, e.toOrigin ?? "resident")?.origin !== "agent" &&
      developer(ctx.config, e.to).team === team),
  };
}

function requestFor(ctx, p, choice = {}, regions = p.regions) {
  const config = ctx.config.architecture, e = ctx.model.byId.get(p.id), target = e?.closes || p.id;
  const discussion = ctx.discussion;
  if (discussion?.target === target && discussion.choice && ["accepted", "implementing"].includes(discussion.state)) {
    const alternative = config.changes?.find(c => c.target === `${target}:${discussion.choice}`);
    if (alternative) return { ...choice, ...alternative, target };
    const action = discussion.proposals.find(row => row.id === discussion.choice)?.action;
    if (approaches.includes(action)) choice = { ...choice, approach: action };
  }
  const declared = config.changes?.find(row => row.target === p.id || row.target === target);
  if (declared) return { ...declared, ...choice };
  const intent = e?.work?.operations ?? ctx.model.byId.get(target)?.work?.operations;
  if (intent) return { target, operations: intent, ...choice };
  const { components, regions: byRegion, paths } = indexOfGraph(ctx.architecture);
  const operations = [], seen = new Set();
  for (const region of regions) {
    const repo = e?.repo || ctx.model.name;
    const matched = byRegion.get(JSON.stringify([repo, p.domain, region])) ??
      byRegion.get(JSON.stringify(["", p.domain, region])) ?? paths.get(region) ??
      (components.has(region) ? [region] : []);
    for (const id of matched.slice(0, 8)) if (!seen.has(id)) {
      seen.add(id);
      operations.push({ type: "implementation", component: id });
    }
    if (!matched.length) {
      const id = `${p.domain}:${region}`.slice(0, 120);
      operations.push({ type: "add", component: id, node: { id, domain: p.domain, region, repo }, added: 10 });
    }
  }
  return { target, operations, ...choice };
}

const seedFor = (ctx, target, revision = ctx.architecture.revision) => [ctx.seed, ctx.model.name, target, revision];

export function packageChanges(ctx, contracts, initialize) {
  if (!ctx?.architecture) return;
  const { components, packages } = indexOfGraph(ctx.architecture);
  const ops = [];
  for (const [name, release] of contracts) for (const id of packages.get(name) ?? []) {
    const component = components.get(id);
    if (component.kind !== "package") continue;
    if (initialize) {
      component.contract.version = release.version;
      component.capabilities = [...release.capabilities];
    } else ops.push({ type: "package", component: id, ...release });
  }
  if (ops.length) return validateOperations(ops);
}

// The board sees a forecast, never a count computed by filtering the answer.
export function architectureEvidence(ctx, p, person, action = "code", choice = {}) {
  if (!ctx.architecture || !["issue", "pull"].includes(p.kind)) return null;
  const request = requestFor(ctx, p, choice);
  const actor = planningActor(ctx, person, action === "delegate");
  const prediction = estimateImpact(ctx.architecture, ctx.config.architecture, request, actor, seedFor(ctx, request.target));
  const index = indexOfGraph(ctx.architecture);
  const ids = [...new Set([...prediction.intended, ...prediction.predicted])].slice(0, 32);
  const debt = new Set(ids.flatMap(id => index.liabilities.get(id) ?? []));
  // Only use counterparts named in the request, not undiscovered dependencies.
  const partners = new Set();
  for (const op of request.operations) {
    const team = index.components.get(op.other ?? op.edge?.to)?.team;
    if (team && team !== actor.team) partners.add(team);
  }
  return { intended: prediction.intended.slice(0, 8), predicted: prediction.predicted.slice(0, 8),
    breadth: ids.length, tests: prediction.tests.length, reviewers: prediction.reviewers.slice(0, 4),
    contactGaps: missingContacts(partners, ctx.config.architecture, actor),
    principal: sum([...debt].map(d => balance(d))), approach: request.approach ?? "direct",
    minutes: sum(prediction.predicted.map(id => costOfAdaptation(index.components.get(id)))),
    truncated: prediction.truncated || ids.length < prediction.intended.length + prediction.predicted.length };
}

function authorPlan(ctx, request, owner, agent, minutes) {
  const actor = planningActor(ctx, developer(ctx.config, owner), agent);
  return planChange(ctx.architecture, ctx.config.architecture, request, actor, seedFor(ctx, request.target), minutes, ctx.now);
}

export function planArchitecture(ctx, job, minutes) {
  const request = requestFor(ctx, ctx.items.get(job.target), job.design, job.regions);
  const plan = authorPlan(ctx, request, job.owner, job.action === "delegate", minutes);
  job.architecture = plan;
  if (plan.reviewersRequired) job.requiredReviewers = Math.max(job.requiredReviewers ?? 0, plan.reviewersRequired);
  if (plan.activities.includes("expert") || plan.activities.includes("review")) job.requestExpert = true;
  return total(plan.cost);
}

export function factoryQuote(ctx, target, owner, regions) {
  if (!ctx?.architecture) return;
  const issue = ctx.items.get(target);
  if (issue?.kind !== "issue") return;
  const request = requestFor(ctx, issue, {}, regions);
  const plan = authorPlan(ctx, request, owner, true, 60);
  return { minutes: total(plan.cost), plan,
    requiredReviewers: plan.reviewersRequired > ctx.config.requiredReviewers ? plan.reviewersRequired : 0 };
}

export function externalPlan(ctx, p) {
  const agentId = p.identity?.engine ?? "copilot";
  const actor = planningActor(ctx, developer(ctx.config, p.author ?? p.sponsor ?? "external"),
    Boolean(p.identity?.engine), agentId);
  const request = requestFor(ctx, p, { adapt: "none" });
  const plan = planChange(ctx.architecture, ctx.config.architecture, request, { ...actor, external: true },
    seedFor(ctx, request.target), 1, ctx.now);
  // An imported head is evidence of a write, not work by a resident.
  for (const k of Object.keys(plan.cost)) plan.cost[k] = 0;
  plan.implementation = plan.interest = plan.generatedMaintenance = plan.saving = plan.intervention = 0;
  plan.charges = [];
  plan.amounts = [];
  plan.payments = [];
  return plan;
}

export function reviewEffort(p) {
  const a = p.architecture;
  return a ? 2 * (a.adapted.length + Math.max(0, a.intended.length - 1)) + a.teams.length * 3 : 0;
}

export function checkArchitecture(ctx, p, suite) {
  const plan = p.architecture;
  if (!plan || !suite?.test) return false;
  const { rules = [] } = ctx.config.architecture;
  const workflows = new Set();
  workflowTestSteps(suite, p.files, ({ workflow }) => { workflows.add(workflow); return false; });
  const executed = rules.filter(rule => !rule.workflow || workflows.has(rule.workflow));
  const checks = checkChange(ctx.architecture, plan, { ...ctx.config.architecture, rules: executed },
    ctx.now, seedFor(ctx, plan.target, plan.basedOn));
  plan.violations = checks;
  plan.check = { head: p.head, revision: ctx.architecture.revision, at: ctx.now, ran: executed.map(r => r.id), serial: suite.serial ?? null };
  return checks.some(v => !v.waivedUntil && v.mode === "required");
}

export function architectureGate(ctx, p) {
  const plan = p.architecture;
  if (!plan) return null;
  if (plan.stale) return "Architecture input changed";
  for (const rule of ctx.config.architecture.rules ?? []) if (rule.mode === "required") {
    if (plan.check?.head !== p.head || !plan.check.ran.includes(rule.id)) return `Waiting for architecture check: ${rule.id}`;
    const violation = plan.violations.find(v => v.rule === rule.id && !(v.waivedUntil > ctx.now));
    if (violation) return `Architecture ${rule.id}: ${violation.reason}`;
  }
  if (plan.check && plan.check.revision !== ctx.architecture.revision &&
      ctx.config.architecture.rules?.some(r => r.mode === "required")) {
    const conflict = checkChange(ctx.architecture, plan, ctx.config.architecture, ctx.now, seedFor(ctx, plan.target, plan.basedOn))
      .find(v => v.mode === "required" && !v.waivedUntil);
    if (conflict) return `Architecture ${conflict.rule}: ${conflict.reason} after base change`;
  }
  return capacityBlocker(ctx.architecture, plan);
}

export function submitArchitecture(ctx, p, plan) {
  p.architecture = plan;
  // A manual approval is a single vote, not a multi-review quorum.
  if (p.required > 1) p.managed = true;
  for (const id of plan.discovered) plan.detections.push({ component: id, source: "implementation", at: ctx.now });
  if (ctx.org && plan.activities.length) {
    const actor = organizationActor(ctx, plan.generated ? "copilot" : plan.actor,
      plan.generated ? "agent" : "resident");
    const index = indexOfGraph(ctx.architecture);
    for (const id of [...plan.predicted, ...plan.discovered].slice(0, 8)) {
      const c = index.components.get(id);
      if (c) studyPath(ctx, actor, pathFor(ctx, c), .1 * plan.activities.length);
    }
  }
  if (plan.basedOn < ctx.architecture.revision) {
    for (const h of ctx.architecture.history) if (h.revision > plan.basedOn) invalidateInputs(plan, h, h.revision);
  }
}

function invalidateInputs(pending, upstream, revision) {
  if (!pending?.assumptions.length || !upstream.required.length) return;
  // A paid re-export can change an input that was not an intended root.
  // A forecast alone does not change the provider's actual contract.
  const inputs = new Set(pending.assumptions.map(([id]) => id));
  const writes = new Set(upstream.touched);
  const changed = new Set(upstream.causes.filter(e => e.required && writes.has(e.from) && inputs.has(e.from)).map(e => e.to));
  const affected = pending.intended.filter(id => changed.has(id) && upstream.required.includes(id));
  if (!affected.length) return;
  pending.stale = revision;
  pending.invalidated = [...new Set([...(pending.invalidated ?? []), ...affected])];
}

export function mergeArchitecture(ctx, p, head) {
  const plan = p.architecture, g = ctx.architecture;
  if (!plan || !g) return;
  const line = ctx.model.byId.get(p.id);
  plan.reviewMinutes = (p.repair?.reviewSeconds ?? 0) / 60;
  plan.cost.verification += plan.reviewMinutes;
  plan.cost.remediation += (p.repair?.activeMinutes ?? 0);
  const repair = !!line.labels?.includes("bug") || !!ctx.model.byId.get(line.closes)?.labels?.includes("bug");
  const defects = p.bugs.filter(b => b.localComponent);
  const touched = landChange(g, plan, { head, pull: p.id, at: ctx.now, repair, defects, config: ctx.config.architecture,
    seed: seedFor(ctx, plan.target, plan.basedOn) });
  if (ctx.org) for (const [i, op] of plan.operations.entries()) {
    if (plan.outcomes[i] !== "completed" || !["document", "tests"].includes(op.type)) continue;
    const path = pathFor(ctx, indexOfGraph(g).components.get(op.component));
    remember(ctx, path, op.type === "document" ? "documentation" : "tests", plan.actor, .85);
  }
  for (const other of ctx.items.values()) if (other !== p) invalidateInputs(other.architecture, g.history.at(-1), g.revision);
  ctx.emit("architecture:merged", { head, target: p.id, revision: g.revision, components: touched.slice(0, 32),
    adapted: plan.adapted.length, cost: total(plan.cost), truncated: plan.truncated });
}

export function architectureSummary(ctx) {
  const g = ctx?.architecture;
  if (!g) return null;
  const totals = { ...g.totals };
  if (ctx.airport?.otel) for (const key of ["affectedRequests", "missed", "required", "localEscapes", "estimationError", "correct", "unnecessary"])
    delete totals[key];
  return { revision: g.revision, components: g.components.length, dependencies: g.structural.length, ...totals,
    userValue: ctx.adoption?.metrics.realizedValue ?? 0 };
}

export function architectureTelemetry(ctx) {
  const g = ctx?.architecture;
  if (!g) return null;
  const s = architectureMetrics(g);
  const summary = { ...architectureSummary(ctx), active: s.components, depth: s.depth, cyclicCore: s.cyclicCore,
    coupling: s.coupling, cohesion: s.cohesion, fanIn: s.fanIn.mean, fanOut: s.fanOut.mean, modularity: s.modularity,
    interfaceSurface: s.interfaceSurface, propagationCost: s.propagationCost, visibilityLimited: s.diagnostics.truncated };
  const history = g.history.map(h => ({ id: h.pull, target: h.target, head: h.head, revision: h.revision, at: h.at,
    approach: h.approach, effort: h.effort, ...h.cost, principal: h.principal, interest: h.interest,
    intended: h.intended.length, predicted: h.predicted.length, adapted: h.adapted.length,
    ...(!ctx.airport?.otel && { required: h.required.length, escaped: h.escaped.length }),
    discovered: h.discovered.length, touched: h.touched.length, dependencies: h.dependencies,
    handoffs: h.handoffs, generated: h.generated, truncated: h.truncated }));
  return { summary, history };
}

export function architectureReport(ctx) {
  if (!ctx?.architecture) return null;
  const g = ctx.architecture, config = ctx.config.architecture, index = indexOfGraph(g);
  const contacts = new Set((config.communication ?? []).map(pair => JSON.stringify([...pair].sort())));
  const actors = ctx.roster().map(id => planningActor(ctx, developer(ctx.config, id)));
  for (const a of actors) for (const b of actors) if (a.team && b.team && a.team !== b.team && a.connected(b.team))
    contacts.add(JSON.stringify([a.team, b.team].sort()));
  let cross = 0, aligned = 0, owned = 0, expertise = 0, concentrated = 0;
  for (const e of g.structural) {
    const a = index.components.get(e.from), b = index.components.get(e.to);
    if (a.retired || b.retired || !a.team || !b.team || a.team === b.team) continue;
    cross++;
    aligned += Number(contacts.has(JSON.stringify([a.team, b.team].sort())));
  }
  for (const c of g.components) if (!c.retired) {
    if (c.owners.length) {
      owned++;
      concentrated += 1 / c.owners.length;
    }
    if (actors.some(a => a.knowledge(c) > 0)) expertise++;
  }
  const metrics = economicMetrics(g);
  return structuredClone({ ...metrics, structural: architectureMetrics(g), userValue: ctx.adoption?.metrics.realizedValue ?? 0,
    ownershipConcentration: owned ? concentrated / owned : null, knowledgeCoverage: metrics.active ? expertise / metrics.active : null,
    congruence: cross ? aligned / cross : null, crossTeamDependencies: cross, debt: g.debt, investments: g.investments,
    history: g.history, faults: g.faults, diagnostics: g.diagnostics });
}

export function architectureView(ctx, target, actorId) {
  if (!ctx?.architecture) return null;
  const g = ctx.architecture, index = indexOfGraph(g), config = ctx.config.architecture;
  const actors = ctx.roster();
  if (ctx.airport?.otel && actorId == null) {
    actorId = actors.includes(ctx.airport.owner) ? ctx.airport.owner : actors[0];
    if (!actorId) return null;
  }
  if (actorId != null && !actors.includes(actorId)) fail("Unknown architecture observer");
  const person = planningActor(ctx, developer(ctx.config, actorId ?? "observer"));
  const p = ctx.items.get(target);
  const landed = target && g.history.findLast(h => h.pull === target || h.target === target);
  const pending = p?.architecture ?? [...ctx.items.values()].find(q => q.architecture?.target === target)?.architecture;
  const request = p && ["issue", "pull"].includes(p.kind) ? requestFor(ctx, p) : null;
  const seed = seedFor(ctx, request?.target ?? target);
  const submitted = landed ?? pending;
  const plan = submitted ?? (request && actorId == null ? planChange(g, config, request, person, seed, 60, ctx.now) : null);
  const profile = profileFor(config, person);
  const canSee = visibility(person, profile, seed, submitted && submitted.actor === actorId ? submitted.activities : []);
  let impact = submitted ?? (plan && { ...plan, adapted: [], discovered: [], missed: [] });
  if (actorId != null && (submitted || request)) {
    const visible = submitted ? changeImpact(g, submitted.operations, { ...config, seed, visible: canSee }) :
      estimateImpact(g, config, request, person, seed);
    const detections = submitted?.detections.filter(d => d.source !== "implementation" || actorId === submitted.actor) ?? [];
    const learned = detections.map(d => d.component);
    const predicted = actorId === submitted?.actor ? submitted.predicted : visible.required;
    const known = new Set([...predicted, ...learned]);
    impact = { ...visible, predicted, required: [...known], discovered: learned, detections,
      adapted: submitted?.adapted.filter(id => known.has(id)) ?? [],
      missed: [], escaped: [], cost: { implementation: 0, comprehension: 0, coordination: 0, verification: 0, remediation: 0 } };
  }
  const limit = 64, budget = 256;
  let truncated = !!impact?.truncated;
  if (impact) {
    const fields = ["intended", "predicted", "required", "discovered", "adapted", "tests", "reviewers", "missed", "escaped",
      "deployments", "documentation", "causes", "detections"];
    const projection = { cost: impact.cost };
    for (const field of fields) {
      const cap = field === "causes" ? budget : limit;
      const rows = impact[field] ?? [];
      if (rows.length > cap) truncated = true;
      projection[field] = rows.slice(0, cap);
    }
    impact = projection;
  }
  const ids = new Set(impact ? [...impact.intended, ...impact.predicted, ...impact.required, ...impact.tests] : []);
  const components = [], structural = [], behavioral = [], evolution = [];
  truncated ||= ids.size > limit;
  function include(c) {
    if (!c || components.length >= limit) return;
    components.push({ id: c.id, kind: c.kind, domain: c.domain, region: c.region, district: c.district, team: c.team,
      owners: c.owners, reviewers: c.reviewers, capabilities: c.capabilities.slice(0, 32), size: c.size, coverage: c.coverage,
      documentation: c.documentation, modified: c.modified, retired: c.retired, touches: c.touches, migrating: c.migrating,
      principal: sum((index.liabilities.get(c.id) ?? []).map(d => balance(d))), knowledge: person.knowledge(c) });
    if (c.capabilities.length > 32) truncated = true;
  }
  for (const id of ids) include(index.components.get(id));
  for (const c of g.components) {
    if (components.length >= limit) { truncated ||= g.components.length > limit; break; }
    if (ids.has(c.id) || actorId != null && !person.knowledge(c) && !c.owners.includes(actorId)) continue;
    include(c);
  }
  const shown = new Set(components.map(c => c.id));
  for (const id of shown) {
    for (const [rows, table] of [[structural, index.outgoing], [behavioral, index.runtime], [evolution, index.history]]) {
      for (const e of table.get(id) ?? []) {
        if (rows.length >= budget) { truncated = true; break; }
        if (!shown.has(e.to) || !shown.has(e.from) || actorId != null && !canSee(e, index.components.get(e.from))) continue;
        rows.push(e);
      }
    }
  }
  const { cycles } = architectureMetrics({ version: 1, revision: g.revision, components, structural });
  return structuredClone({ revision: g.revision, actors, components, structural, behavioral, evolution, cycles, impact, truncated });
}

export function validatePlan(plan, graph) {
  if (!plan) return;
  if (!graph || !Number.isSafeInteger(plan.basedOn) || plan.basedOn < 0 || plan.basedOn > graph.revision ||
      !Array.isArray(plan.outcomes) || plan.outcomes.length !== plan.operations?.length ||
      plan.outcomes.some(o => !["completed", "incomplete", "unavailable"].includes(o)) ||
      !["intended", "predicted", "required", "adapted", "discovered", "missed", "escaped", "tests", "reviewers"].every(
        k => Array.isArray(plan[k]) && plan[k].every(id => typeof id === "string")) ||
      ![plan.charges, plan.payments].every(ids => Array.isArray(ids) && ids.every(i => Number.isSafeInteger(i) && graph.debt[i])) ||
      !Array.isArray(plan.amounts) || plan.amounts.length !== plan.charges.length ||
      plan.amounts.some(n => !Number.isSafeInteger(n) || n < 0 || n > 30) || sum(plan.amounts) !== plan.interest ||
      !["implementation", "comprehension", "coordination", "verification", "remediation"].every(
        key => Number.isFinite(plan.cost?.[key]) && plan.cost[key] >= 0) || Object.keys(plan.cost).length !== 5 ||
      plan.reviewMinutes != null && !(Number.isFinite(plan.reviewMinutes) && plan.reviewMinutes >= 0 &&
        plan.reviewMinutes <= plan.cost.verification)) fail("Invalid saved architecture plan");
  validateOperations(plan.operations);
  validateApproach({ activities: plan.activities, approach: plan.approach });
  const ids = indexOfGraph(graph).components;
  const known = id => typeof id === "string" && (ids.has(id) || plan.operations.some(o => o.node?.id === id));
  for (const [rev, targets] of [[plan.stale, plan.invalidated], [plan.refreshed, plan.rebased]]) {
    if (rev === undefined && targets === undefined) continue;
    if (!Number.isSafeInteger(rev) || rev <= plan.basedOn || rev > graph.revision ||
        !Array.isArray(targets) || !targets.length || new Set(targets).size !== targets.length ||
        targets.some(id => !known(id) || !plan.intended.includes(id))) fail("Invalid saved architecture reconciliation");
  }
  if (plan.rebased?.some(id => !plan.adapted.includes(id))) fail("Missing paid architecture reconciliation");
  if (!Array.isArray(plan.causes) || plan.causes.some(e => !known(e.to) || !known(e.from) ||
      !Number.isSafeInteger(e.root) || !plan.operations[e.root] || typeof e.required !== "boolean") ||
      !Array.isArray(plan.assumptions) || plan.assumptions.some(pair => !Array.isArray(pair) ||
        !known(pair[0]) || typeof pair[1] !== "string") ||
      !Array.isArray(plan.detections) || plan.detections.some(d => !known(d.component) || !Number.isFinite(d.at)) ||
      !Array.isArray(plan.teams) || !Array.isArray(plan.violations) ||
      !["implementation", "interest", "saving", "intervention", "generatedMaintenance", "handoffs"].every(
        k => Number.isFinite(plan[k]) && plan[k] >= 0) ||
      !["adapted", "required", "missed", "discovered", "escaped", "tests"].every(k => plan[k].every(known)) ||
      plan.payments.some(i => !plan.charges.includes(i))) fail("Invalid saved architecture evidence");
}

export function restoreArchitecture(saved, config, commits) {
  if (!config && !saved) return;
  if (!config || saved?.version !== 1 || !Number.isSafeInteger(saved.revision) || saved.revision < 0 ||
      !Array.isArray(saved.components) || !Array.isArray(saved.history) || saved.history.length !== Math.min(256, saved.revision) ||
      !Array.isArray(saved.faults) || !Array.isArray(saved.investments) || !Array.isArray(saved.diagnostics) ||
      !Array.isArray(saved.debt) || !saved.totals || Object.values(saved.totals).some(n => !Number.isFinite(n) || n < 0))
    fail("Invalid saved architecture");
  const { version, structural, behavioral, evolution } = saved;
  const ids = new Set(saved.components.map(c => c.id));
  const validRevision = r => Number.isSafeInteger(r) && r >= 0 && r <= saved.revision;
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  if (![structural, behavioral, evolution].every(Array.isArray) ||
      Object.keys(createArchitecture({ components: [] }).totals).some(k => !nonnegative(saved.totals[k])))
    fail("Invalid saved architecture metrics");
  const components = saved.components.map(c => {
    const { created, modified, retired, touches, effort, added, removed, generatedLines, migrating: _migrating,
      duplicates: _duplicates, compatibility: _compatibility, successor: _successor, origin: _origin, ...record } = c;
    if (![created, modified, touches, added, removed, generatedLines].every(n => Number.isSafeInteger(n) && n >= 0) ||
        modified < created || modified > saved.revision || !nonnegative(effort) || generatedLines > c.size ||
        ["origin", "successor"].some(k => k in c && (!ids.has(c[k]) || c[k] === c.id)) ||
        c.duplicates && (!Array.isArray(c.duplicates) || c.duplicates.some(id => !ids.has(id))) ||
        c.compatibility && !Array.isArray(c.compatibility) || "migrating" in c && typeof c.migrating !== "boolean" ||
        retired != null && (!Number.isSafeInteger(retired) || retired > saved.revision || retired < created))
      fail("Invalid saved architecture component");
    for (const contract of c.compatibility ?? []) validateContract(contract, true);
    return record;
  });
  const debt = saved.debt.map(({ kind, components, principal }) => ({ kind, components, principal }));
  architectureSettings({ version, components, structural, behavioral, evolution, debt }, true);
  const heads = new Set(commits.map(c => c.id));
  for (const d of saved.debt) {
    if (!validRevision(d.revision) || d.revision && !heads.has(d.origin) ||
        ![d.saved, d.interest, d.exposure].every(nonnegative) || !Array.isArray(d.outstanding) ||
        d.outstanding.some(id => !d.components.includes(id)) || new Set(d.outstanding).size !== d.outstanding.length ||
        !!d.paid !== !d.outstanding.length || d.paid != null && (!validRevision(d.paid) || d.paid < d.revision))
      fail("Invalid saved architecture debt");
  }
  for (const f of saved.faults) if (!ids.has(f.component) || !ids.has(f.provider) || !heads.has(f.head) ||
      !validRevision(f.revision) || !nonnegative(f.introduced) || !nonnegative(f.exposed) ||
      f.destination != null && (!ids.has(f.destination) || typeof f.capability !== "string" || !f.capability) ||
      f.kind === "local" && (f.provider !== f.component || typeof f.defect !== "string" ||
        ![.08, .16, .24].includes(f.probability)) ||
      f.kind !== "local" && f.probability !== undefined ||
      f.deployed != null && !(nonnegative(f.deployed) && f.deployed >= f.introduced) ||
      f.activated != null && !(nonnegative(f.activated) && f.activated >= f.deployed) ||
      f.detected != null && !(nonnegative(f.detected) && f.detected >= f.activated) ||
      f.fixed != null && (!validRevision(f.fixed) || f.fixed < f.revision))
    fail("Invalid saved architecture fault");
  for (const inv of saved.investments) if (!validRevision(inv.revision) || !nonnegative(inv.cost) ||
      !nonnegative(inv.savings) || !nonnegative(inv.at) || !Array.isArray(inv.paid) ||
      inv.paid.some(i => !Number.isSafeInteger(i) || saved.debt[i]?.paid !== inv.revision))
    fail("Invalid saved architecture investment");
  for (const [i, h] of saved.history.entries()) {
    if (h.revision !== saved.revision - saved.history.length + i + 1 || !heads.has(h.head)) fail("Stale architecture history");
    validatePlan(h, saved);
  }
  if (saved.totals.principal !== sum(saved.debt.map(d => balance(d)))) fail("Invalid structural principal");
  return saved;
}
