import { createMastery } from "../../mastery.js";
import { challenges } from "../../difficulty.js";
import { startDirectorRound } from "./director-town.js";
import { startOrganizationPolicy } from "./organization-town.js";
import { learner, population, skills } from "./population.js";
import { directorPolicy } from "../../online-benchmarks.js";
import controls from "./organizational-leverage.json" with { type: "json" };

const actions = { label: "community-management", reply: "community-management", approve: "code-review",
  merge: "code-review", delegate: "delegation", repair: "delegation", test: "ci-cd", automate: "automation",
  adapt: "agent-governance", audit: "agent-governance" };

export function startPopulationPolicy(world, config) {
  const { playerSeed, profile, learning, director } = config;
  const player = population(playerSeed).find(p => p.profile === profile);
  if (!player || typeof learning !== "boolean" || !["fixed", "adaptive"].includes(director))
    throw new Error("Invalid population treatment");
  const model = learner(player, learning), mastery = createMastery();
  const experiment = config.experiment ? JSON.parse(config.experiment) : undefined;
  const study = experiment?.online && directorPolicy(experiment.online);
  const round = startDirectorRound(world, director, mastery, experiment, study);
  const behavior = [], trajectory = [], strategies = [], hints = new Set();
  const draw = name => globalThis.CracktroSim.statistics.stream(playerSeed, `${profile}:${name}:${world.frame}`)();
  let consumed = 0, missed = false, deliveries = 0, failures = 0, audited = 0;
  let diagnosedIntake = 0, diagnosedChecks = 0;
  function observe() {
    const { evidence } = mastery.snapshot();
    while (consumed < evidence.length) model.observe(evidence[consumed++]);
  }
  function act(action, target = "") {
    const skill = actions[action];
    const help = action === "label" && hints.has(target) ? 0.15 : 0;
    const retry = !missed || draw("retry") < player.persistence;
    const attempted = retry && draw("execute") < model.latent[skill] + help;
    behavior.push({ tick: world.frame, action, target, attempted });
    missed = !attempted;
    return attempted;
  }
  function plan() {
    observe();
    const s = round.organization.snapshot();
    const { label, reply, review, test } = s.roles;
    const outputs = label.workflow + reply.workflow;
    while (deliveries < outputs) { deliveries++; model.feedback(true); }
    const exceptions = label.exceptions + reply.exceptions;
    while (failures < exceptions) { failures++; model.feedback(false); }
    const independent = outputs + review.team + test.workflow;
    const problem = failures > diagnosedIntake || s.failures > diagnosedChecks;
    const supervise = model.trust < 0.8 || player.persistence > 0.75;
    if ((problem || independent >= audited + 4) && supervise && act("audit")) {
      round.mentor("audit");
      if (failures > diagnosedIntake) model.practice(world.frame, "automation", "diagnosis", `intake:${failures}`);
      if (s.failures > diagnosedChecks) model.practice(world.frame, "ci-cd", "diagnosis", `checks:${s.failures}`);
      diagnosedIntake = failures;
      diagnosedChecks = s.failures;
      if (independent > audited) model.practice(world.frame, "agent-governance", "supervision", `audit:${independent}`);
      audited = independent;
    }
    const automate = model.preference >= 0.55;
    const delegate = model.trust >= 0.4 || model.latent.delegation >= 0.6;
    const strategy = { automate, delegate, supervise, intervene: model.trust < 0.32,
      test: player.risk < 0.7 || model.latent["ci-cd"] >= 0.7 };
    if (!strategies.length || Object.entries(strategy).some(([k,v]) => strategies.at(-1)[k] !== v))
      strategies.push({ tick: world.frame, ...strategy });
    return { ...strategy, wait: Math.round(90 + 240 * model.trust) };
  }
  function respond() {
    const { director: d, organization: s, estimates } = round.snapshot();
    if (s.intakeGap?.endsWith("needs a label") &&
        (!estimates["community-management"].independentSuccesses || study?.mentoring()) &&
        draw("help") < player.exploration) {
      hints.add(s.intakeGap.split(":")[0]);
      round.mentor("hint");
    }
    if (d.offer) {
      const accept = draw("offer") < (player.risk + model.trust) / 2;
      round.mentor(`contracts ${accept ? "accept" : "decline"}`);
    }
  }
  respond();
  startOrganizationPolicy(world, { ...controls.arms["Quality specialist"], attention: player.attention,
    risk: Math.round(100 * player.risk), horizon: 4 }, { round, plan, act });
  const off = world.onStep(() => {
    if (world.frame % 600) return;
    observe();
    const day = world.frame / 600;
    const report = round.organization.snapshot();
    const { qualified, automated, remaining } = report.history.at(-1);
    trajectory.push({ day, qualified, automated, remaining, trust: model.trust, learning: model.gain,
      adopted: Number(report.roles.label.installed) });
    if (day === 14) off();
    else respond();
  });
  function state() {
    const { organization: s, director: decisions, evidence, estimates } = round.snapshot();
    const trace = { version: 1, config, player, latent: model.latent, updates: model.updates,
      trust: model.trust, preference: model.preference, behavior, strategies, evidence, trajectory, director: decisions };
    return { ...gradePopulation(trace, estimates), measurementVersion: s.measurementVersion,
      ...(study && { policyTrace: JSON.stringify(study.trace()) }),
      workload: round.workload, trajectory: JSON.stringify(trajectory), trace: JSON.stringify(trace) };
  }
  return { round, state };
}

export function gradePopulation(trace, estimates) {
  const { director, latent, player, strategies, trust } = trace;
  const s = director.measurement;
  const average = values => values.length ? values.reduce((a,b) => a+b, 0) / values.length : -1;
  const errors = skills.flatMap(id => Object.entries(estimates[id].dimensions)
    .filter(([key,d]) => !["transfer", "recovery"].includes(key) && d.observations)
    .map(([,d]) => Math.abs(d.estimate - latent[id])));
  const offers = director.decisions.filter(d => d.selected);
  const fit = offers.map(d => {
    const c = challenges.find(c => c.id === d.selected);
    const last = trace.updates.findLast(u => u.skill === c.skill && u.tick < d.tick);
    return 1 - Math.abs(c.mastery - (last?.after ?? player.initial[c.skill]));
  });
  return { arrived: s.arrived, qualified: s.qualified, remaining: s.remaining, spent: s.spent,
    operations: s.interventions, automated: s.automated, trust, adopted: Number(s.roles.label.installed),
    recoveries: s.roles.label.corrections + s.roles.reply.corrections + s.verifiedRepairs,
    learning: average(skills.map(id => latent[id] - player.initial[id])),
    calibrationError: average(errors), observed: errors.length, switches: Math.max(0, strategies.length - 1),
    dependence: s.completed ? s.workflowCompleted / s.completed : -1, suitability: average(fit),
    offers: offers.length, sustainable: Number(s.completed >= 0.8 * s.arrived && s.qualified > 0 &&
      s.wallet > 0 && !s.stalledDays && !s.unresolved) };
}
