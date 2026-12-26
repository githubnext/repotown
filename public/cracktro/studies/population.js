import { fields, whole } from "../../engine/modules/playbooks/manifest.js";
import profiles from "./player-profiles.json" with { type: "json" };

export const skills = ["community-management", "code-review", "delegation", "ci-cd", "automation", "agent-governance"];
const traits = ["risk", "trust", "automation", "exploration", "persistence"];
const clamp = n => Math.min(1, Math.max(0, n));
const unit = n => Number.isFinite(n) && n === clamp(n);

export function validateProfile(profile) {
  fields(profile, ["initial", "rates", "attention", ...traits], "player");
  whole(profile.attention, 1, 600, "attention");
  for (const key of ["initial", "rates"]) {
    fields(profile[key], skills, key);
    if (!skills.every(id => unit(profile[key][id]))) throw new Error(`Invalid player ${key}`);
  }
  if (!traits.every(key => unit(profile[key]))) throw new Error("Invalid player traits");
  return profile;
}

/** Stratified sampling: one of each archetype per seed. New columns never shift other draws.
 * @param {Record<string, typeof profiles.Explorer>} [catalog] */
export function population(seed, catalog = profiles) {
  const stats = globalThis.CracktroSim.statistics;
  const names = Object.keys(catalog);
  const bases = Object.values(catalog).map(validateProfile);
  /** @type {{name: string, labels?: string[], values?: number[]}[]} */
  const columns = [{ name: "profile", labels: names }];
  for (const name of [...traits, ...skills.map(id => `initial.${id}`)]) {
    const values = bases.map((base, i) => {
      const center = name.startsWith("initial.") ? base.initial[name.slice(8)] : base[name];
      return clamp(center + 0.1 * (stats.stream(seed, `player:${names[i]}:${name}`)() - 0.5));
    });
    columns.push({ name, values });
  }
  const data = stats.dataset({ size: names.length, data: { columns } });
  return names.map((profile, i) => {
    const value = name => stats.column(data, name)[i];
    return { profile, playerSeed: seed, ...bases[i], rates: { ...bases[i].rates },
      ...Object.fromEntries(traits.map(key => [key, value(key)])),
      initial: Object.fromEntries(skills.map(id => [id, value(`initial.${id}`)])) };
  });
}

const weights = { execution: 1, assisted: 0.5, diagnosis: 0.65, delegation: 0.7, automation: 0.8, supervision: 0.9 };

export function learner(profile, learning) {
  const latent = { ...profile.initial }, updates = [];
  let trust = profile.trust, preference = profile.automation;
  function practice(tick, skill, source, target) {
    if (!learning) return;
    const before = latent[skill];
    const after = before + (1 - before) * profile.rates[skill] * weights[source];
    if (!unit(after)) throw new Error(`Unknown practice ${skill}:${source}`);
    latent[skill] = after;
    updates.push({ tick, skill, source, target, before, after });
  }
  function feedback(success) {
    if (learning) trust += ((success ? 1 : 0) - trust) * (success ? 0.08 : 0.35);
  }
  function observe(event) {
    const { tick, skill, target, actor, success, dimension, assistance } = event;
    if (actor !== "player" || !success) return;
    practice(tick, skill, assistance ? "assisted" : dimension, target);
    if (learning && event.activity === "intake")
      preference += (1 - preference) * profile.exploration * 0.28;
  }
  return { latent, updates, practice, feedback, observe, get trust() { return trust; },
    get preference() { return preference; },
    get gain() { return skills.reduce((n, id) => n + (latent[id] - profile.initial[id]), 0) / skills.length; } };
}
