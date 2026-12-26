import manifest from "./engine/modules/growing-organization.json" with { type: "json" };
import { fields, freeze, whole } from "./engine/modules/playbooks/manifest.js";
import { registry } from "./mastery.js";

export const axes = ["demand", "scarcity", "complexity", "concurrency", "uncertainty", "reliability",
  "coordination", "autonomy", "trust", "debt", "time", "diagnosis", "severity", "governance",
  "novelty", "scale", "dependencies", "automation"];

export function difficulty(profiles, name, overrides = {}) {
  const result = Object.fromEntries(axes.map(key => [key, 0]));
  function apply(layer, path) {
    fields(layer, [...axes, "extends"], "difficulty");
    const { extends: bases = [], ...values } = layer;
    if (!Array.isArray(bases)) throw new Error("Expected difficulty bases");
    for (const id of bases) {
      if (typeof id !== "string" || !Object.hasOwn(profiles, id) || path.includes(id))
        throw new Error(`Unknown or cyclic difficulty profile: ${id}`);
      apply(profiles[id], [...path, id]);
    }
    for (const [key, value] of Object.entries(values)) result[key] = whole(value, 0, 3, key);
  }
  apply({ extends: [name] }, []);
  apply(overrides, []);
  return result;
}

const text = value => typeof value === "string" && value.trim().length > 0;
export function challengeRegistry(input) {
  fields(input, ["version", "profiles", "challenges"], "director");
  if (input.version !== 1 || !Array.isArray(input.challenges) || !input.challenges.length)
    throw new Error("Expected a v1 challenge catalog");
  for (const name of Object.keys(input.profiles)) difficulty(input.profiles, name);
  const ids = new Set();
  const entries = input.challenges.map(c => {
    fields(c, ["id", "version", "title", "skill", "objective", "profile", "difficulty", "requires", "after",
      "mastery", "solutions", "handoff", "risk", "recovery", "cooldown", "next"], "candidate");
    if (!text(c.id) || !/^[a-z][a-z0-9-]*$/.test(c.id) || ids.has(c.id) || !registry.skills.has(c.skill) ||
        ![c.title, c.objective, c.handoff, c.risk, c.recovery].every(text) ||
        !Array.isArray(c.solutions) || new Set(c.solutions).size < 2 || !c.solutions.every(text) ||
        !Array.isArray(c.requires) || !c.requires.every(k => ["issues","pulls","npcEditor","agents","runs"].includes(k)) ||
        !Array.isArray(c.next) || !Number.isFinite(c.mastery) || c.mastery < 0 || c.mastery > 1)
      throw new Error(`Invalid director challenge: ${c.id}`);
    ids.add(c.id);
    whole(c.version, 1, 999, "version");
    whole(c.cooldown, 1, 30, "cooldown");
    fields(c.after, ["completed", "qualified", "delegated", "automated"], "after");
    for (const value of Object.values(c.after)) whole(value, 0, 100, "after");
    const vector = difficulty(input.profiles, c.profile, c.difficulty);
    const workload = whole(vector.demand, 1, 3, "demand");
    const load = Object.values(vector).reduce((sum, n) => sum + n, 0) / (3 * axes.length);
    const reply = !!(vector.uncertainty || vector.governance || vector.dependencies >= 2);
    return freeze({ ...structuredClone(c), vector, load, workload, reply, reward: 1 + vector.severity, days: 5 - vector.time });
  });
  for (const c of entries) if (c.next.some(id => !ids.has(id))) throw new Error(`Unknown follow-up for ${c.id}`);
  return freeze(entries);
}

export const challenges = challengeRegistry(manifest);
