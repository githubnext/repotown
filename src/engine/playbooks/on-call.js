import { fail, oneOf } from "../util.js";
import { fields, freeze, whole } from "./manifest.js";
import { absentDuring, HOUR, localSecond, onDuty } from "./calendar.js";
import { defineRollout } from "./rollout.js";
import { defineObservability } from "../otel-policy.js";

export const weatherTypes = ["clear", "rain", "storm"];
const defaults = {
  baseline: .006, betaDebt: 1.4, betaQuality: 1.4, betaStress: 1, betaInteraction: 1.5,
  betaChange: 1.5, decayHours: 12, recovery: .12, mitigation: .65, weather: null,
  weatherSteps: 24, rainChance: .25, stormChance: .1,
  traffic: 900, sample: .1, delay: 1, window: 672, aggregate: 1, slo: .99, burn: 10,
  errors: .05, latency: 500, throughput: .8, major: .25, critical: .8,
  intervention: true, criticalFreeze: true, budgetFreeze: false, stableSteps: 4,
  rollback: true, allowFix: true, emergencyFirst: true, nightPaging: true,
  fatigueCost: .04, restRate: .08, wakeCost: .22, monitoring: .1, switchHours: .5,
  order: [], randomResponder: false, rollout: null, observability: false,
};
const bounds = {
  baseline: 1, decayHours: 168, recovery: 10, mitigation: 10, burn: 1000, latency: 60000,
  switchHours: 8, betaDebt: 6, betaQuality: 6, betaStress: 6, betaInteraction: 6, betaChange: 6,
};

// A town-wide responsibility, not an assignable issue/PR rule. Only the game can grant it.
export function defineProduction(input = {}) {
  if (input === false) return false;
  if (input === true) input = {};
  if (input?.contributes) {
    fields(input, ["version", "contributes"], "production");
    const row = input.contributes[0];
    if (input.version !== 1 || !Array.isArray(input.contributes) || input.contributes.length !== 1 || row?.point !== "simulation.onCall")
      fail("Expected one simulation.onCall contribution");
    fields(row, ["point", "policy"], "simulation.onCall");
    input = row.policy;
  }
  fields(input, Object.keys(defaults), "game.production");
  const c = { ...defaults, ...input };
  if (c.rollout !== null) c.rollout = defineRollout(c.rollout);
  if (c.observability !== false) c.observability = defineObservability(c.observability);
  if (c.weather !== null) oneOf(c.weather, weatherTypes, "weather");
  if (!Array.isArray(c.order) || new Set(c.order).size !== c.order.length ||
      c.order.some(id => typeof id !== "string" || !id)) fail("Expected distinct on-call developer IDs");
  c.order = [...c.order];
  for (const [key, value] of Object.entries(c)) {
    if (["order", "weather", "rollout", "observability"].includes(key)) continue;
    if (typeof defaults[key] === "boolean") {
      if (typeof value !== "boolean") fail(`Expected boolean ${key}`);
    } else if (["traffic", "weatherSteps", "delay", "window", "aggregate", "stableSteps"].includes(key)) {
      whole(value, ["traffic", "delay"].includes(key) ? 0 : 1, key === "traffic" ? 1000000 : 2880, key);
    } else if (!Number.isFinite(value) || value < 0 || value > (bounds[key] ?? 1)) fail(`Invalid ${key}`);
  }
  if (!c.decayHours || !c.slo || c.slo >= 1 || c.rainChance + c.stormChance > 1 ||
      !c.errors || c.errors > c.major || c.major > c.critical) fail("Invalid production thresholds");
  return freeze(c);
}

// Deliberately no access to the simulator, fault journal or random streams.
export function decideResponse({ stage, symptoms, weather, version, at, affected, rollback, allowFix }) {
  if (stage === "detected") return { stage: "acknowledged" };
  if (stage === "acknowledged") {
    const suspect = weather === "storm" ? "external stress" :
      affected === version.id && at - version.at <= 6 && version.previous ? "regression" :
      symptoms.includes("latency") ? "fragility" : "unknown";
    return { stage: "investigating", suspect };
  }
  if (stage === "investigating") {
    const action = !symptoms.length ? "verify" :
      rollback && version.previous && affected === version.id && at - version.at <= 6 ? "rollback" :
      allowFix ? "fix" : "mitigate";
    return { stage: "mitigating", action };
  }
  return { stage: symptoms.length ? "mitigating" : "resolved" };
}

export function staff(engineers, owner, incident, now, c, calendars = {}) {
  for (const e of engineers) {
    const profile = calendars[e.id], hour = localSecond(now, profile) / HOUR, night = hour >= 22 || hour < 7;
    const shift = onDuty(now, profile);
    const assigned = e.id === owner;
    const respond = assigned && incident && c.intervention && !absentDuring(profile, now) &&
      (!night || c.nightPaging || incident.stage !== "detected");
    e.efficiency = 0;
    if (respond) {
      if (e.activity !== "responding") {
        e.contextSwitches++;
        e.interrupted = e.activity;
        e.switchLeft = c.switchHours;
        if (night) {
          e.nightPages++;
          e.sleepInterruptions++;
          e.fatigue += c.wakeCost;
        }
      }
      e.activity = "responding";
      e.operationalHours += .25;
      incident.engineeringHours += .25;
      e.fatigue = Math.min(1, e.fatigue + c.fatigueCost / 4);
    } else if (!shift || e.fatigue >= .7 || e.restHours > 0) {
      e.activity = night ? "sleeping" : "resting";
      if (e.fatigue > 0) e.recoveryHours += .25;
      e.fatigue = Math.max(0, e.fatigue - c.restRate / 4);
      e.restHours = Math.max(0, e.restHours - .25);
    } else if (e.switchLeft > 0) {
      e.activity = "resuming";
      e.switchLeft = Math.max(0, e.switchLeft - .25);
    } else {
      e.interrupted = null;
      e.activity = assigned ? "monitoring" : "developing";
      const monitoring = assigned ? c.monitoring : 0;
      e.operationalHours += monitoring / 4;
      e.efficiency = (1 - monitoring) * (1 - .6 * e.fatigue);
      e.featureHours += e.efficiency / 4;
    }
    if (respond && e.fatigue >= .7) e.restHours = 2;
  }
}
