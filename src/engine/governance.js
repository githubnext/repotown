import { fields, whole } from "./playbooks/manifest.js";
import { oneOf } from "./util.js";

export const scopes = ["enterprise", "organization", "repository", "workflow", "agent"];

// Controllers own their memory, not the plant or the enforcement clock.
// A higher scope can constrain a lower one even while its change is in flight.
export function governance({ initial, actuators, controllers, objective, shadow = false }) {
  const active = { ...initial }, pending = new Map(), committed = new Map();
  const history = [], memory = new Map();
  let last = 0;
  for (const [key, rule] of Object.entries(actuators)) {
    whole(initial[key], rule.min, rule.max, key);
    whole(rule.delay, 1, 365, "implementation delay");
    whole(rule.minimum, 0, 365, "commitment");
    whole(rule.cost, 0, 1000000, "switching cost");
  }
  for (const { id, scope, interval } of controllers) {
    oneOf(scope, scopes, "authority");
    whole(interval, 1, 365, "interval");
    if (memory.has(id)) throw new Error("Duplicate controller");
    memory.set(id, {});
  }
  const ordered = controllers.slice().sort((a, b) => scopes.indexOf(a.scope) - scopes.indexOf(b.scope));
  function step(day, observation, credits) {
    if (day !== last + 1) throw new Error("Nonconsecutive governance tick");
    last = day;
    const claimed = new Map(), applied = [];
    let cost = 0;
    for (const [key, decision] of pending) {
      if (decision.due !== day) continue;
      pending.delete(key);
      active[key] = decision.value;
      decision.applied = day;
      applied.push(decision);
      committed.set(key, day + actuators[key].minimum);
    }
    for (const controller of ordered) {
      const { interval, id, scope, rights } = controller;
      if ((day - 1) % interval) continue;
      const state = memory.get(id);
      const input = structuredClone({ day, observation, objective, active });
      const proposals = controller.propose(input, state);
      for (const proposal of proposals) {
        fields(proposal, ["key", "value", "reason", "expected"], "proposal");
        const { key, value } = proposal;
        if (!Object.hasOwn(actuators, key)) throw new Error("Unknown actuator");
        const rule = actuators[key], previous = pending.get(key);
        const authority = claimed.get(key) ?? previous?.id ?? id;
        const decision = { day, id, scope, authority, ...proposal, from: active[key],
          ...structuredClone({ objective, observation, state }), outcome: "allow" };
        if (!rights.includes(key) || !Number.isInteger(value) || value < rule.min || value > rule.max ||
            claimed.has(key)) decision.outcome = "deny";
        else if (rule.needsEvidence && (!observation || observation.stale)) decision.outcome = "unknown";
        else if (!previous && active[key] === value) {
          claimed.set(key, id);
          continue;
        } else if (previous || day < committed.get(key) || cost + rule.cost > credits) {
          claimed.set(key, authority);
          decision.outcome = "defer";
        } else {
          claimed.set(key, id);
          decision.due = day + rule.delay;
          if (shadow) decision.shadow = true;
          else {
            cost += rule.cost;
            decision.cost = rule.cost;
            pending.set(key, decision);
          }
        }
        history.push(decision);
      }
    }
    return { active: { ...active }, cost, applied };
  }
  function measure(day, result) {
    for (const decision of history) {
      if (decision.applied === day) decision.result = structuredClone(result);
    }
  }
  return { step, measure, history };
}
