// Private simulation cuts, not replica projections or Study result files.
import { canonical, fail, hash, isObject } from "./util.js";

// Same wire representation for structured storage and JSON transport. Optional
// object fields are omitted; don't silently coerce invalid counters to null.
export function portable(value) {
  return JSON.parse(JSON.stringify(value, function (key, v) {
    if (typeof v === "number" && !Number.isFinite(v) || typeof v === "function" ||
        typeof v === "symbol" || v === undefined && Array.isArray(this) ||
        isObject(v) && ![Object.prototype, null].includes(Object.getPrototypeOf(v)))
      fail(`Non-portable checkpoint field: ${key}`);
    return v;
  }));
}

// Corruption check, not authentication. Only restore private, trusted saves.
export const fingerprint = value => (hash(canonical(value)) * 4294967296).toString(16).padStart(8, "0");

export function checkpoint(model, config, clock, domains, {
  commands = 0, observations = 0, parent = null, intervention = null, randomPolicy = "preserve",
} = {}) {
  const cut = portable({ schema: 1, model, configuration: fingerprint(portable(config)), clock, domains,
    commands, observations, parent, intervention, randomPolicy, migrations: [] });
  validate(cut);
  return { ...cut, id: `${model}:${fingerprint(cut)}` };
}

function validate(cut) {
  if (cut.schema !== 1 || !/^[a-z-]+\/[1-9]\d*$/.test(cut.model) ||
      !isObject(cut.domains) || !isObject(cut.clock) || !cut.clock.unit ||
      ![cut.clock.position, cut.commands, cut.observations].every(n => Number.isSafeInteger(n) && n >= 0) ||
      cut.randomPolicy !== "preserve" || !Array.isArray(cut.migrations) || cut.migrations.length ||
      (cut.parent !== null && typeof cut.parent !== "string") || (cut.intervention && !cut.parent))
    fail("Invalid or unsupported checkpoint");
}

export function openCheckpoint(saved, model, config, required) {
  if (!isObject(saved)) fail("Missing checkpoint");
  const { id, ...cut } = portable(saved);
  validate(cut);
  if (cut.model !== model || cut.configuration !== fingerprint(portable(config)) ||
      id !== `${model}:${fingerprint(cut)}` || required.some(key => cut.domains[key] == null))
    fail(`Incompatible or corrupt ${model} checkpoint`);
  return cut;
}
