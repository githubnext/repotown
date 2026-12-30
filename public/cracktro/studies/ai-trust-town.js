import design from "./ai-trust-design.json" with { type: "json" };
import { draw } from "../../engine/modules/playbooks/manifest.js";
import { saveOf } from "../../engine/modules/picker.js";

const authors = ["ada", "bea", "cam", "dev"];
const domains = ["api", "test", "db"];
const day = 86400, start = 9 * 3600;
const count = (rows, predicate) => rows.filter(predicate).length;
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const fraction = rows => rows.length ? count(rows, c => c.action === "delegate") / rows.length : null;

function parameters({ policy, minutes, failure }) {
  if (!Object.hasOwn(design.arms, policy)) throw new Error(`Unknown AI study arm: ${policy}`);
  return { preset: "cautious", model: "M3", minutes: 30, reviews: 1, load: 1, ...design.arms[policy],
    ...(minutes && { minutes }), ...(failure && { failure }) };
}

function reports(arm) {
  const report = (hour, outcome, work, observers = authors) => ({ hour, outcome, work, observers,
    agent: "copilot", task: "api", revision: 1, severity: 1, attribution: 1, credibility: 1 });
  if (arm.sequence) {
    const early = arm.sequence === "early";
    return [report(0, early ? "benchmarkFail" : "benchmarkPass", "benchmark-A"),
      report(24, "benchmarkPass", "benchmark-B"), report(48, early ? "benchmarkPass" : "benchmarkFail", "benchmark-C")];
  }
  if (arm.onboard) return [report(0, "recommendation", "orientation", ["ada"]), report(48, "incident", "api-rollback", ["ada"])];
  if (!arm.failure) return [];
  return [report(24, "incident", "api-rollback"), ...(arm.recovery ? [report(48, arm.recovery, "api-retest")] : [])];
}

function arrivals(seed, index, load) {
  if (index % 7 >= 5) return [];
  return Array.from({ length: load * authors.length }, (_, i) => {
    const id = `day${index}-${i}`, domain = domains[draw(domains.length, "ai-demand-v1", seed, id)];
    return { id, title: `Update ${domain} component ${index + 1}.${i + 1}`, work: { domain,
      assigneeId: authors[i % authors.length], regions: [id], priority: "maintenance" } };
  });
}

export function aiTrustTown(seed, config) {
  const { adopters = authors.length, reviewers: count = 2 } = config;
  if (adopters > authors.length || count < 1 || count > 4) throw new Error("Invalid AI study staffing");
  const reviewers = ["eli", "fay", "gus", "hal"].slice(0, count);
  const arm = parameters(config), ids = authors.concat(reviewers);
  const developers = Object.fromEntries(ids.map((id, i) => [id, {
    team: i % 2 ? "North" : "South", buddies: arm.bridges && i < 4 && i !== 0 ? ["ada"] : [],
    skills: Object.fromEntries(domains.map(task => [task, 70 + draw(26, config.populationSeed ?? seed, "ai-skill-v1", id, task)])),
    proficiency: i % 2 ? "experienced" : "practiced", riskAversion: i % 3, communicationPercent: 100,
    sessionLimit: arm.sessions ?? 1, minimumScore: i < 4 ? 9 : 0,
    ...(config.developerModel && config.interactionStrategy && i < 4 &&
      { interactionStrategy: config.interactionStrategy }),
    ...(config.developerModel && config.supervisionCapacity && i < 4 &&
      { supervisionCapacity: config.supervisionCapacity }),
    ...(config.developerModel && config.coordinationTooling != null && i < 4 &&
      { coordinationTooling: config.coordinationTooling }),
    ...(arm.onboard && { aiTrust: { preset: i ? "cautious" : "enthusiastic", social: 1, usefulness: i ? .45 : .95 } }),
  }]));
  const disposition = { preset: arm.preset, usefulness: arm.usefulness ?? .65 };
  if (arm.trust != null) disposition.initialTrust = arm.trust;
  if (arm.distrust != null) disposition.initialDistrust = arm.distrust;
  return {
    data: { name: "demo/ai-trust", host: false, people: ids.map((id, i) => ({ id, avatar: i % 2 ? "mona" : "ducky", script: "idle" })),
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
      issues: arrivals(config.workloadSeed ?? seed, 0, arm.load) },
    game: { game: "town", seed, step: .25, quality: { copilot: { mean: arm.quality ?? 70, spread: 10 } },
      simulation: { developers, requiredReviewers: arm.reviews, agentReviewRoute: arm.reviews ? "human" : "none",
        runnerSlots: 2, meetings: [], weeklyCoins: 400, flakePercent: 0,
        delegationSpeedPercent: config.productivity ?? 100,
        repair: { thoroughness: arm.detection ?? 100, defectDensity: config.defectDensity ?? 7 },
        ...(config.developerModel && { developerModel: true, organization: { exitPerTenThousand: 0 } }),
        ...(arm.upgrade && { agentUpgrade: { hour: 48, mean: 98 } }),
        aiTrust: { model: arm.model, disposition, domains, draftOnly: !!arm.draft, control: arm.control ?? .5,
          mandatoryDays: arm.mandatoryDays ?? 0, additionalReview: !!arm.additionalReview, verificationMinutes: arm.minutes,
          sharing: arm.sharing ?? .7, transfer: arm.transfer ?? 0, halfLifeDays: arm.halfLifeDays ?? 0,
          rates: { alphaFailure: arm.alphaFailure ?? .45 }, observations: reports(arm) } } },
    playbooks: [
      { manifest: "town.review", developers: reviewers },
      { manifest: "town.repair", developers: reviewers },
      { manifest: "town.code", developers: authors },
      ...(adopters ? [{ manifest: arm.draft ? "town.delegateDraft" : "town.delegate",
        developers: authors.slice(0, adopters).map(id => ({ id, priority: 12 })) }] : []),
      ...(arm.draft ? [{ manifest: "town.ready", developers: reviewers }] : []),
    ],
  };
}

// Both hosts inject exactly this demand before the next day's first claim.
export function advanceTrust(town, world, seed, config, index, advance = () => {
  for (let i = 0; i < 80; i++) world.step();
}, { addDemand = true } = {}) {
  const issues = index && addDemand ? arrivals(config.workloadSeed ?? seed, index, parameters(config).load) : [];
  if (issues.length) {
    const state = town.toState(world.model);
    state.issues.push(...issues);
    world.update(state);
  }
  advance();
  if (world.playbooks.room().now !== start + (index + 1) * day) throw new Error("AI study missed daily cutoff");
}

export function startUnassistedAssessment(town, world, game) {
  const saved = saveOf(world);
  if (!saved.playbooks?.config?.developers) throw new Error("Assessment needs saved developer configuration");
  const playbookState = structuredClone(saved.playbooks);
  for (const id of authors) {
    if (!playbookState.config.developers[id]) throw new Error(`Missing assessment developer: ${id}`);
    playbookState.config.developers[id].interactionStrategy = "manual";
  }
  const assessment = town.createWorld(saved.data, game, { lots: saved.lots, playbookState });
  const code = town.playbooks.find(book => book.id === "town.code");
  if (!code) throw new Error("Assessment needs the canonical town.code playbook");
  for (const id of authors) assessment.playbooks.setAssignments(id, [{ manifest: code }]);
  return assessment;
}

export function trustObservation(world) {
  const { residents, timeline, economy, reliance } = world.playbooks.aiTrust();
  const { stats, payroll, error } = world.playbooks.snapshot();
  if (error || world.errors?.length) throw new Error(error ?? JSON.stringify(world.errors));
  const population = residents.filter(p => authors.includes(p.id));
  const organization = world.playbooks.organization();
  const developers = organization?.actors.filter(actor => authors.includes(actor.id)) ?? [];
  const activityRows = developers.flatMap(actor => actor.developerActivities?.history ?? []);
  const activityHours = activityRows.reduce((total, row) => total + row.effortHours, 0);
  const cognitiveParticipation = activityHours
    ? activityRows.reduce((total, row) =>
      total + row.effortHours * row.humanParticipation * row.cognitiveEngagement, 0) / activityHours
    : 0;
  const ada = population.find(p => p.id === "ada"), current = timeline.at(-1);
  const choices = population.flatMap(p => p.choices).filter(c => c.eligible);
  const uses = choices.filter(c => c.action === "delegate");
  const after = choices.filter(c => c.at >= start + day && !c.mandatory);
  const recovery = population.flatMap(p => {
    const failure = p.events.find(e => e.direct && ["incident", "benchmarkFail"].includes(e.outcome));
    if (!failure) return [];
    const next = p.choices.find(c => c.at >= failure.at && !c.mandatory && c.action === "delegate");
    return [next ? (next.at - failure.at) / 3600 : null];
  });
  const team = name => mean(population.filter(p => p.team === name).map(p => p.delegations));
  const trust = mean(population.map(p => p.trust)), distrust = mean(population.map(p => p.distrust));
  const metrics = { ...economy, ...reliance, trust, distrust, delegations: uses.length, delegationRate: fraction(choices),
    opportunities: choices.length, mandatory: count(uses, c => c.mandatory), active: count(population, p => p.delegations),
    persistent: count(population, p => p.distrust >= .6 && p.repeated), verified: count(uses, c => c.verified),
    postUse: fraction(after), continuation: fraction(choices.filter(c => !c.mandatory && c.at >= start + 3 * day)),
    testRate: fraction(after.filter(c => c.task === "test")), dbRate: fraction(after.filter(c => c.task === "db")),
    retained: mean(population.flatMap(p => p.retention[7] == null ? [] : [Number(p.retention[7])])),
    retentionCensored: count(population, p => p.retention[7] == null),
    recoveryHours: mean(recovery.filter(t => t !== null)),
    censored: count(recovery, t => t === null), teamGap: Math.abs(team("North") - team("South")),
    spread: count(population, p => p.id !== "ada" && p.voluntary),
    indirectFailures: count(population.flatMap(p => p.events), e => !e.direct && ["incident", "test", "review"].includes(e.outcome)),
    backlog: current.backlog, escaped: current.escaped, defective: stats.defectiveMerges, merges: stats.merges,
    cognitiveParticipation,
    open: count(world.model.entities, e => e.kind === "pull" && ["draft", "open"].includes(e.state)),
    payroll: payroll.paid, reviewHours: stats.reviewSeconds / 3600, steeringHours: stats.steeringSeconds / 3600 };
  return { delegations: uses.length, verified: metrics.verified, trust: Math.round(100 * ada.trust),
    distrust: Math.round(100 * ada.distrust), failures: ada.history.failures, merges: stats.merges, debt: economy.debt,
    value: economy.value, net: economy.net, backlog: metrics.backlog, cognitiveParticipation, metrics: JSON.stringify(metrics) };
}
