import { communityResilienceTown, demand } from "./resilience-town.js";
import { localDecisions } from "../../engine/modules/net/cognition-providers.js";

// Illustrative linear choice heads, not trained weights or a Copilot quote.
function classify(name, e) {
  const risk = Number(e.checks === "failure") + Number(e.review === "changes") + Number(e.incident);
  const scores = {
    impact: Number(/blocker/i.test(e.body)),
    npc_prioritize: (e.skill - 75) / 25 + e.knowledge / 100 - .25 * e.workload,
    npc_delegate: (85 - e.skill) / 20 - e.workload,
    npc_postpone: e.workload - .5 - risk,
    npc_architecture: e.debt,
    npc_verify: (e.skill - 80) / 20 + risk,
    npc_mentor: (e.knowledge - 20) / 100,
    npc_risk: risk + 2 - e.rapport,
    npc_interrupt: risk - .2 * e.switchCost,
    npc_abandon: risk - 2,
  };
  return scores[name] == null ? "UNKNOWN" : scores[name] > 0 ? "YES" : "NO";
}

const load = 4;
export function cognitionTown(seed, { policy }, trace = null) {
  const town = communityResilienceTown(seed, { policy: "delivery", load });
  if (policy === "baseline") return town;
  if (policy === "recorded") return { ...town, cognition: { trace } };
  const provider = localDecisions("synthetic-linear-v1", classify,
    { request: 0, question: .00002, inputPerMillion: 0, outputPerMillion: 0 });
  const hybrid = policy === "hybrid";
  const ids = ["issue.impact", "npc.prioritize", "npc.delegate", "npc.postpone", "npc.architecture",
    "npc.verify", "npc.mentor", "npc.risk", "npc.interrupt", "npc.abandon"];
  const decisionIds = ids.filter(id => !(policy === "no-delegation" && id === "npc.delegate") &&
    !(policy === "no-review" && ["npc.verify", "npc.mentor", "npc.risk", "npc.interrupt"].includes(id)));
  return { ...town, cognition: { provider, hybrid, decisionIds, budget: { session: hybrid ? .005 : .1 } } };
}

export async function startCognition(town, seed, config) {
  let trace;
  if (config.policy === "recorded") {
    // Prepare a matched source recording offline; only its replay is metered in this arm.
    const source = await startCognition(town, seed, { policy: "model" });
    for (let day = 0; day < 6; day++) await advanceCognition(source, day);
    trace = source.world.cognition.trace();
    source.world.disposeProduction();
  }
  const { data, game, playbooks, cognition } = cognitionTown(seed, config, trace);
  const world = town.createWorld(data, game, { cognition });
  const state = { town, world, seed, before: 0, tasks: 0, handoffs: 0 };
  world.on("playbook:completed", ({ action }) => {
    state.tasks++;
    if (action === "delegate") state.handoffs++;
  });
  for (const { manifest, developers } of playbooks) world.playbooks.enable(manifest, developers);
  await world.cognition?.idle();
  return state;
}

export async function advanceCognition(state, day) {
  const { town, world, seed } = state;
  if (day === 3) world.playbooks.intervene("depart", "ada");
  // Use the existing matched arrivals and cutoff check. Yield between fixed
  // steps in the experiment host, never inside world.step().
  const issues = demand(seed, day, load);
  if (day && issues.length) {
    const data = town.toState(world.model);
    data.issues.push(...issues);
    world.update(data);
  }
  await world.cognition?.idle();
  for (let tick = 0; tick < 80; tick++) {
    world.step();
    if (world.cognition) await world.cognition.idle();
  }
  if (world.errors.length || world.playbooks.room().now !== 32400 + (day + 1) * 86400)
    throw new Error(world.errors[0]?.message ?? "Missed cognition cutoff");
  if (day === 2) state.before = world.playbooks.snapshot().stats.merges;
}

export function cognitionMeasures({ world, before, tasks, handoffs }) {
  const { organization, stats, error } = world.playbooks.snapshot();
  if (error) throw new Error(error);
  const m = world.cognition?.metrics(), used = m?.budget.used;
  return { merges: stats.merges, completed: stats.issuesDelivered, tasks, handoffs,
    escaped: stats.defectiveMerges, reviews: stats.reviews, collisions: stats.collisions,
    coverage: organization.metrics.coverage ?? -1, redundancy: organization.metrics.redundancy ?? -1,
    postDeparture: world.playbooks.room().now >= 32400 + 3 * 86400 ? stats.merges - before : 0,
    changes: m?.changes ?? 0, flips: m?.flips ?? 0, fallbacks: m?.fallbacks ?? 0,
    questions: used?.questions ?? 0, tokens: used?.tokens ?? 0, cost: used?.session ?? 0 };
}
