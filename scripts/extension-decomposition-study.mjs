import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { draw } from "../src/engine/playbooks/manifest.js";
import { objectiveSettings, paths } from "../src/engine/playbooks/objective.js";
import { horizon, timedCI } from "./extension-design.mjs";
import { mean, ratio, sum } from "./policy/statistics.mjs";

// Draw once per objective, never by issue, PR number, arm or execution order.
export function latentObjective(seed, overrides = {}) {
  const pick = (key, low, high) => draw(2, seed, key) ? high : low;
  const factors = { size: pick("size", 5, 8), parallel: pick("parallel", 50, 100), density: pick("density", 10, 40),
    observable: pick("observable", 30, 90), variance: pick("variance", 0, 60), heterogeneity: pick("skill", 0, 12),
    handoff: pick("handoff", 60, 900), runners: pick("ci", 1, 4), reviewers: pick("review", 1, 4),
    credits: pick("integration", 1, 3), ...overrides };
  const { size, variance, parallel, density, observable } = factors;
  assert(Number.isInteger(size) && size >= 2 && size <= 8 && Number.isInteger(variance) && variance >= 0 && variance < 75);
  for (const n of [parallel, density, observable]) assert(Number.isInteger(n) && n >= 0 && n <= 100);
  assert(Number.isInteger(factors.reviewers) && factors.reviewers >= 1 && factors.reviewers <= 4);
  assert(Number.isInteger(factors.heterogeneity) && factors.heterogeneity >= 0 && factors.heterogeneity <= 40);
  const atoms = Array.from({ length: size }, (_, i) => ({
    id: `a${i}`, region: i && draw(10, seed, "overlap", i) === 0 ? "r0" : `r${i}`,
    owner: `team${Math.floor(i / 3)}`, risk: draw(100, seed, "risk", i),
    effort: 60 * (75 + draw(2 * variance + 1, seed, "effort", i) - variance),
    ticket: draw(100, seed, "defect", i), alternateTicket: draw(100, seed, "alternate-defect", i),
  }));
  const edges = [];
  for (let j = 1; j < size; j++) for (let i = 0; i < j; i++) {
    if (!(i === j - 1 && j <= size * (1 - parallel / 100)) && draw(100, seed, "edge", i, j) >= density) continue;
    const kind = ["ordering", "data", "interface", "shared-artifact", "approval", "information"][draw(6, seed, "kind", i, j)];
    edges.push({ from: atoms[i].id, to: atoms[j].id, kind,
      speculate: kind !== "approval" && draw(100, seed, "visible", i, j) >= observable,
      participants: [...new Set([atoms[i].owner, atoms[j].owner])],
      invalidate: ["ordering", "information"].includes(kind) ? "never" : "change" });
  }
  const owners = [...new Set(atoms.map(a => a.owner))];
  const profiles = ["generalist", ...owners].map(name => ({ name,
    skills: Object.fromEntries(owners.map(owner => [owner, 86 - factors.heterogeneity *
      (name === owner ? 0 : name === "generalist" ? 1 : 2)])) }));
  return { id: `objective-${seed}`, atoms, edges, factors, profiles };
}

// Contract contiguous topological intervals so coalescing never creates a cycle.
export function decompose(latent, { policy, design = "deadline", concurrency = 4, wip = 32,
  specialist = false, routing = false, validate = false, granularity = null, boundary = "merge", equal = false }) {
  const { id, atoms, edges, factors: f, profiles } = latent;
  assert(["compute", "deadline"].includes(design));
  const count = atoms.length, total = sum(atoms.map(a => a.effort));
  const visible = edges.filter(e => !e.speculate);
  const spine = paths(atoms, visible).criticalPath;
  const capacity = Math.min(f.runners, f.reviewers, f.credits);
  const target = granularity ?? ({ monolith: 1, tiny: count, "review-aware": capacity, ownership: count,
    "critical-path": count, module: Math.ceil(count / 2), redundant: Math.ceil(count / 2) }[policy] ?? 2);
  const cuts = atoms.slice(1).map((a, i) => {
    const crosses = visible.filter(e => e.to === a.id && e.from === atoms[i].id);
    const shared = a.region === atoms[i].region;
    const keep = policy === "ownership" ? a.owner !== atoms[i].owner :
      policy === "critical-path" ? !(spine.includes(a.id) && spine.includes(atoms[i].id)) : true;
    return { i: i + 1, keep, cost: equal ? 0 : crosses.length + Number(shared) };
  }).filter(c => c.keep).sort((a, b) => a.cost - b.cost || a.i % 2 - b.i % 2 || a.i - b.i);
  const split = cuts.slice(0, target - 1).map(c => c.i);
  const children = [], links = [];
  function materialize(parts, variant) {
    const mapping = new Map();
    for (const group of parts) {
      const outputs = group.map(a => a.id);
      const high = group.some(a => a.risk >= 70);
      const model = routing && high ? "deliberate" : "standard";
      const skill = p => mean(group.map(a => p.skills[a.owner]));
      const profile = specialist ? profiles.toSorted((a, b) => skill(b) - skill(a))[0] : profiles[0];
      const child = { id: `task${children.length}`, required: true, outputs, inputs: [],
        contract: `Integrate ${outputs.join(",")} after required checks and approvals`, version: 1,
        capabilities: ["ui"], regions: [...new Set(group.map(a => a.region))],
        effort: sum(group.map(a => a.effort)), model, tickets: group.map(a => a.ticket),
        profile: profile.name, quality: Math.min(100, Math.round(skill(profile)) + (model === "deliberate" ? 8 : 0)),
        ...(variant && { variant }) };
      children.push(child);
      for (const a of group) mapping.set(a.id, child);
    }
    for (const e of edges) {
      const from = mapping.get(e.from) ?? children[0], to = mapping.get(e.to);
      if (!to || from === to) continue;
      if (!to.inputs.includes(e.from)) to.inputs.push(e.from);
      const prior = links.find(x => x.from === from.id && x.to === to.id && x.kind === e.kind);
      if (prior) {
        prior.speculate &&= e.speculate;
        prior.participants = [...new Set([...prior.participants, ...e.participants])];
      } else links.push({ ...e, from: from.id, to: to.id });
    }
  }
  if (policy === "dynamic") {
    const pilot = Math.ceil(count / 3);
    materialize([atoms.slice(0, pilot)]);
    materialize([atoms.slice(pilot)], "coarse");
    materialize(atoms.slice(pilot).map(a => [a]), "split");
  } else {
    const starts = [0, ...split.sort((a, b) => a - b)];
    materialize(starts.map((i, j) => atoms.slice(i, starts[j + 1])));
  }
  if (policy === "redundant") {
    const risk = Math.max(...atoms.map(a => a.risk));
    const selected = children.find(c => c.outputs.includes(atoms.find(a => a.risk === risk).id));
    if (risk >= 70) {
      const copy = { ...selected, id: "alternate", required: false, alternative: selected.id,
        tickets: selected.outputs.map(output => atoms.find(a => a.id === output).alternateTicket) };
      children.push(copy);
      links.push(...links.filter(e => e.to === selected.id).map(e => ({ ...e, to: copy.id })));
    }
  }
  return objectiveSettings({ id, version: 1, policy, value: count * 10, risk: Math.max(...atoms.map(a => a.risk)),
    deadline: design === "deadline" ? 3 * 86400 : horizon.seconds,
    budget: design === "compute" ? total + 480 : Number.MAX_SAFE_INTEGER,
    join: "required", boundary, children, edges: links, handoff: f.handoff, concurrency, wip, validate });
}

export function decompositionStudy(seed, workload, options, book) {
  const { factors, finisher, expertise, reviewPriority, weeklyCoins, reviewCoins, bonusCoins, requiredReviewers } = options;
  const latent = latentObjective(seed, factors), f = latent.factors;
  const objective = decompose(latent, options);
  const { people } = workload(false, 0);
  const delegates = people.slice(0, 4).map(p => p.id);
  const reviewers = people.slice(4, 4 + f.reviewers).map(p => p.id);
  const developers = Object.fromEntries(people.map(({ id }, i) => [id, {
    team: "app", skills: { ui: 90 - (i % 3) * f.heterogeneity }, sessionLimit: 1, proficiency: "experienced",
  }]));
  const issues = objective.children.map(c => ({ id: c.id, work: { domain: "ui", regions: c.regions,
    ...(options.policy === "ownership" && { assigneeId: delegates[Math.floor(Number(c.outputs[0].slice(1)) / 3)] }) } }));
  const input = { name: "sample/swarm", host: false, people, pulls: [], issues, runs: timedCI };
  const game = { seed, step: horizon.step, debt: true, simulation: { developers, objective, weeklyCoins, reviewCoins, bonusCoins,
    recovery: { policy: "adaptive", provenance: "synthetic:decomposition-v1", incidentPercent: 5 },
    requiredReviewers, meetings: [], runnerSlots: f.runners, flakePercent: 2, buildMinutes: 20,
    reviewerPolicy: expertise ? "expert" : "board", mergeQueue: { autoEnter: true, buildConcurrency: f.credits, timeoutMinutes: 480 } } };
  const world = RepoTown.createWorld(input, game);
  const board = world.playbooks;
  board.enable(book("delegate"), delegates);
  function service(action, minutes) {
    const b = structuredClone(book(action));
    const model = b.contributes.find(c => c.rule).rule.model;
    delete model.workHours;
    delete model.startDelayHours;
    model.workMinutes = [[minutes, 70], [minutes * 2, 30]];
    model.startDelayMinutes = [[0, 80], [5, 20]];
    return b;
  }
  board.enable(service("review", 30), reviewers.map(id => ({ id, priority: reviewPriority })));
  board.enable(service("repair", 45), finisher ? ["ivy", "jay"] : delegates);
  board.enable(book("triage"), reviewers);
  function metrics(saved, snapshot, debt) {
    const { stats, objective: s, runners, flow } = snapshot;
    const rows = s.children.filter(r => !r.variant || r.variant === s.variant);
    const total = key => sum(rows.map(r => r[key]));
    const completed = rows.filter(r => r.evidence);
    const delivered = Number(s.lead != null && s.lead <= objective.deadline);
    const value = delivered * s.value;
    const services = Object.values(runners);
    assert(s.compute <= objective.budget);
    assert.equal(snapshot.delivery.teamValue, s.value);
    return { ...f, delivered, value, lead: s.lead, cappedLead: Math.min(s.lead ?? horizon.seconds, objective.deadline),
      children: rows.length, completed: completed.length, perChild: ratio(delivered, completed.length),
      span: s.span, depth: s.depth, width: s.width, joinWait: s.joinWait, imbalance: s.imbalance,
      duration: mean(completed.map(c => c.evidence.at - c.started)), planning: total("planning"), handoffs: total("handoff"),
      idle: sum(flow.map(r => r.dutySeconds - r.flowSeconds - r.concentratingSeconds - r.recoverySeconds - r.blockedSeconds)),
      waiting: total("waiting"), rework: total("rework"),
      invalidated: total("invalidated"), invalidatedSeconds: total("invalidatedSeconds"), compute: s.compute,
      calls: stats.calls, tokens: stats.inputTokens + stats.outputTokens, tokenCost: stats.tokenCost,
      aic: s.aic, costPerValue: ratio(s.aic, value), ci: sum(services.map(r => r.requested)),
      runnerWait: sum(services.map(r => r.wait)), ciSeconds: sum(services.map(r => r.service)),
      reviewSeconds: stats.reviewSeconds, reviewWait: sum(snapshot.repairs.map(r => r.reviewWaitMinutes * 60)),
      collisions: stats.collisions, collisionSeconds: stats.collisionSeconds,
      rebuilds: saved.integration.stats.rebuilds, integrationSeconds: runners.group.service,
      debt: debt ?? null, incidents: new Set(snapshot.recovery.episodes.flatMap(e => e.attempts)
        .map(a => a.incident?.id).filter(Boolean)).size,
      interruptions: sum(flow.map(r => r.interruptions)), split: Number(s.variant === "split") };
  }
  return { world, game, input, study: { batch: () => null, metrics }, latent };
}
