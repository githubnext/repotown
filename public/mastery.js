import manifest from "./engine/modules/mastery.contributes.json" with { type: "json" };
import { fields, whole } from "./engine/modules/playbooks/manifest.js";

export const dimensions = ["knowledge", "execution", "recovery", "delegation", "automation", "supervision", "transfer"];
const domains = ["software-development", "quality-verification", "delivery-operations", "collaboration-management",
  "automation-governance", "architecture-systems"];
const slug = /^[a-z][a-z0-9-]{0,63}$/;
const text = value => typeof value === "string" && value.trim() && value.length <= 256;

export function masteryRegistry(...extensions) {
  const skills = new Map(), activities = new Map();
  for (const input of [manifest, ...extensions]) {
    fields(input, ["version", "contributes"], "mastery");
    if (input.version !== 1 || !Array.isArray(input.contributes)) throw new Error("Invalid mastery manifest");
    for (const item of input.contributes) {
      const { point, id, requires } = item;
      if (!text(id) || !slug.test(id)) throw new Error("Invalid mastery id");
      if (point === "mastery.skills") {
        const keys = ["objective", "opportunity", "positive", "negative", "difficulty", "transfer", "automation"];
        fields(item, ["point", "id", "domain", "requires", ...keys], id);
        if (skills.has(id) || !domains.includes(item.domain) || !keys.every(k => text(item[k])) ||
            !Array.isArray(requires) || requires.some(key => !skills.has(key)) || new Set(requires).size !== requires.length)
          throw new Error(`Invalid mastery skill or prerequisite: ${id}`);
        skills.set(id, structuredClone(item));
      } else if (point === "mastery.evidence") {
        fields(item, ["point", "id", "skill", "dimension", "actor", "source", "quality"], id);
        if (activities.has(id) || !skills.has(item.skill) || !dimensions.includes(item.dimension) ||
            !["player", "npc", "workflow", "system"].includes(item.actor) ||
            !["proxy", "direct"].includes(item.quality) || !text(item.source))
          throw new Error(`Invalid mastery evidence: ${id}`);
        activities.set(id, structuredClone(item));
      } else throw new Error(`Unknown mastery contribution: ${point}`);
    }
  }
  return { skills, activities };
}
export const registry = masteryRegistry();

function measure() {
  return { estimate: null, confidence: 0, observations: 0, successes: 0, failures: 0, independent: 0,
    assisted: 0, independentSuccesses: 0, assistedSuccesses: 0, transfer: 0, recovery: 0,
    recent: [], domains: [], independentDomains: [], activities: [], stage: "Unobserved" };
}

function stage(m) {
  if (!m.independentSuccesses) return m.assistedSuccesses ? "Assisted" : "Discovering";
  if (m.estimate >= 0.85 && m.independentDomains.length >= 4 && m.transfer >= 3 && m.independentSuccesses >= 5) return "Expert";
  if (m.estimate >= 0.7 && m.independentDomains.length >= 2 && m.independentSuccesses >= 3) return "Proficient";
  return m.estimate >= 0.5 ? "Independent" : "Discovering";
}

export function weightedUpdate(previous, event) {
  const weight = event.difficulty * 0.1 + 0.1;
  const gain = weight * (event.assistance ? 0.5 : 1) * (event.quality === "proxy" ? 0.5 : 1);
  return (previous ?? 0.5) * (1 - gain) + Number(event.success) * gain;
}

const inputs = ["activity", "target", "tick", "domain", "difficulty", "attempt", "assistance", "success", "consequence"];

/** Pure observation boundary. No storage, clock, RNG or simulation controls. */
export function createMastery({ catalog = registry, update = weightedUpdate, onRecord = undefined } = {}) {
  const evidence = [], seen = new Map(), exposures = new Set(), contexts = new Set(), demonstrated = new Set();
  const estimates = Object.fromEntries([...catalog.skills.keys()].map(id => [id, {
    dimensions: Object.fromEntries(dimensions.map(key => [key, measure()])), system: measure(),
  }]));
  function observe(m, event) {
    const { activity, success, domain, actor, assistance, transfer, recovery } = event;
    m.estimate = update(m.estimate, event);
    m.observations++;
    m[success ? "successes" : "failures"]++;
    if (actor === "player") {
      m[assistance ? "assisted" : "independent"]++;
      if (success) m[assistance ? "assistedSuccesses" : "independentSuccesses"]++;
      if (success && !assistance && !m.independentDomains.includes(domain)) m.independentDomains.push(domain);
    }
    if (transfer) m.transfer++;
    if (recovery) m.recovery++;
    if (!m.domains.includes(domain)) m.domains.push(domain);
    if (!m.activities.includes(activity)) m.activities.push(activity);
    m.recent = [...m.recent.slice(-4), Number(success)];
    m.confidence = m.observations / (m.observations + 3);
    m.stage = actor === "player" ? stage(m) : null;
  }
  function record(input) {
    fields(input, inputs, "observation");
    const { activity, target, tick, domain, difficulty, attempt, assistance, success, consequence } = input;
    const rule = catalog.activities.get(activity);
    if (!rule || !text(target) || !text(domain) || !slug.test(domain) || !text(consequence) ||
        typeof success !== "boolean" || ![null, "hint", "recipe", "guide"].includes(assistance) ||
        (rule.actor !== "player" && assistance !== null)) throw new Error("Invalid mastery observation");
    whole(tick, 0, Number.MAX_SAFE_INTEGER, "tick");
    whole(attempt, 0, Number.MAX_SAFE_INTEGER, "attempt");
    whole(difficulty, 1, 3, "difficulty");
    const { actor, skill, dimension, source, quality } = rule;
    const opportunity = JSON.stringify([attempt, activity, target]);
    const previous = seen.get(opportunity);
    const exposure = JSON.stringify([activity, domain, difficulty, !!assistance, success]);
    if (previous && (previous.success || !success) || exposures.has(exposure)) return false;
    if (previous && (previous.domain !== domain || previous.difficulty !== difficulty || previous.tick > tick ||
        previous.assistance && !assistance)) throw new Error("Inconsistent mastery opportunity");
    const recovery = !!previous;
    const independent = actor === "player" && !assistance;
    const context = `${activity}:${domain}`;
    const novel = !contexts.has(context);
    const transfer = independent && success && novel && demonstrated.has(activity);
    const mode = actor === "player" ? assistance ? "assisted" : "independent" :
      actor === "npc" ? "delegated" : actor === "system" ? "supervised" : "automated";
    const event = { ...input, opportunity, skill, dimension, actor, mode, source, quality, novel, transfer, recovery };
    seen.set(opportunity, event);
    exposures.add(exposure);
    contexts.add(context);
    if (independent && success) demonstrated.add(activity);
    const item = estimates[skill];
    if (actor === "player") {
      observe(item.dimensions[dimension], event);
      if (transfer && dimension !== "transfer") observe(item.dimensions.transfer, event);
      if (recovery && dimension !== "recovery") observe(item.dimensions.recovery, event);
    } else observe(item.system, event);
    evidence.push(event);
    onRecord?.({ ...input });
    return true;
  }
  function snapshot() {
    const skills = Object.entries(estimates).map(([id, item]) => [id, { ...item.dimensions.execution, ...item }]);
    return structuredClone({ estimates: Object.fromEntries(skills), evidence });
  }
  return { record, snapshot };
}
