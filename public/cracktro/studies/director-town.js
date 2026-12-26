import { random } from "../../engine/modules/util.js";
import { createLevels, levels } from "../../levels.js";
import { estimate, observeDirector } from "../../gameplay-director.js";
import { startGrowing } from "../../growing.js";
import population from "./organizational-leverage.json" with { type: "json" };
import { startOrganizationPolicy } from "./organization-town.js";

const [level] = createLevels(levels.filter(l => l.id === "growing-organization"), {
  localStorage: { getItem: () => null, setItem() { throw new Error("No personal progress in studies"); } },
});
const players = ["Automation enthusiast", "Novice", "Reactive maintainer", "Quality specialist",
  "Cost optimizer", "Reliability specialist", "Engineering manager", "Expert"];
const treatments = { fixed: {}, adaptive: {}, assigned: {}, constant: { paced: false }, linear: { linear: true },
  static: {}, control: {}, fast: { rate: 0.35 }, recovery: { recoveryDays: 1 }, cooldown: { cooldown: 5 } };

export function directorTown(seed) {
  const { data, game } = level.config;
  return { data, game: { ...game, seed }, playbooks: [] };
}

export function startDirectorRound(world, policy, mastery = undefined, experiment = undefined, study = undefined) {
  if (!Object.hasOwn(treatments, policy)) throw new Error("Unknown director treatment");
  return startGrowing(world, { ...level.challenge.config,
    ...experiment?.scenario, mode: policy === "fixed" ? "fixed" : "adaptive",
    pacing: experiment?.pacing ?? treatments[policy] }, mastery, study);
}

export function startDirectorPolicy(world, { policy }) {
  const seed = world.game.seed, player = players[(seed + 3) % players.length];
  const profile = population.arms[player];
  const round = startDirectorRound(world, policy);
  let competence = profile.competence, support = false;
  const pressures = [];
  function respond() {
    const { organization, estimates, evidence, director } = round.snapshot();
    const { day, offer } = director;
    const observations = observeDirector(world, organization, estimates);
    pressures.push(estimate(observations).pressure);
    const successes = evidence.filter(e => e.actor === "player" && e.success);
    if (policy !== "control") competence = Math.min(100, profile.competence + 2 * successes.length);
    support = policy === "static" || successes.filter(e => !e.assistance).length < 2;
    if (support && organization.intakeGap?.endsWith("needs a label")) round.mentor("hint");
    if (offer) {
      const accept = random(JSON.stringify(["contract-response", seed, day]))() < (100 - profile.risk / 2) / 100;
      round.mentor(`contracts ${policy === "assigned" || accept ? "accept" : "decline"}`);
    }
    if (day === 8 || director.contracts.some(c => c.day === day && ["governance", "autonomous"].includes(c.id)))
      round.mentor("audit");
  }
  respond();
  const off = world.onStep(() => {
    if (world.frame === 8400) off();
    else if (world.frame % 600 === 0) respond();
  });
  startOrganizationPolicy(world, profile, { round, competence: () => Math.min(100, competence + (support ? 10 : 0)) });
  return { round, state: () => grade(round, player, pressures, competence) };
}

function grade(round, player, pressures, competence) {
  const { organization: s, director } = round.snapshot();
  const { contracts, decisions } = director;
  const offers = decisions.filter(d => d.selected);
  const terms = offers.map(d => d.candidates.find(c => c.id === d.selected).terms);
  const changes = decisions.map((d,i) => Math.sign(d.pace.target - (i ? decisions[i-1].pace.target : d.input.pace.target))).filter(Boolean);
  const variation = pressures.slice(1).reduce((n, p, i) => n + Math.abs(p - pressures[i]), 0);
  const won = round.metrics().won;
  return {
    measurementVersion: s.measurementVersion,
    arrived: s.arrived, qualified: s.qualified, remaining: s.remaining, spent: s.spent, operations: s.interventions,
    offers: offers.length, applied: contracts.length, won, competence,
    fit: offers.length ? terms.reduce((n,t) => n + t.alignment, 0) / offers.length : -1,
    progression: [s.completed, s.delegated, s.roles.label.workflow, s.qualified, s.automated, round.metrics().audited, won].filter(Boolean).length,
    learning: terms.filter(t => t.learning >= 0.5).length,
    stability: 1 - variation / Math.max(1, pressures.length - 1),
    recoveryDays: decisions.filter(d => d.pace.phase === "recovery").length,
    oscillation: changes.slice(1).filter((v,i) => v !== changes[i]).length,
    frequency: contracts.length / pressures.length,
    novelty: offers.length ? new Set(offers.map(d => d.selected)).size / offers.length : -1,
    diversity: [s.manual, s.delegated - s.automated, s.automated].filter(Boolean).length,
    leverage: s.interventions ? s.automated / s.interventions : -1,
    sustainable: Number(s.completed >= s.arrived * 0.8 && s.qualified > 0 && s.wallet > 0 && !s.stalledDays),
    irrecoverable: contracts.filter(c => c.status === "missed").length + s.completed - s.qualified,
    player, workload: round.workload, trace: JSON.stringify(director),
  };
}
