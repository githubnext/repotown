// Private simulation cuts, not replica projections or Study result files.
import { canonical, fail, hash, isObject } from "./util.js";

// Same wire representation for structured storage and JSON transport. Optional
// object fields are omitted; don't silently coerce invalid counters to null.
export function portable(value) {
  return JSON.parse(JSON.stringify(value, function (key, v) {
    if (typeof v === "number" && !Number.isFinite(v) || typeof v === "function" ||
        typeof v === "symbol" || v === undefined && Array.isArray(this) ||
        isObject(this[key]) && ![Object.prototype, null].includes(Object.getPrototypeOf(this[key])))
      fail(`Non-portable checkpoint field: ${key}`);
    return v;
  }));
}

// Corruption check, not authentication. Only restore private, trusted saves.
const digest = text => (hash(text) * 4294967296).toString(16).padStart(8, "0");
export const fingerprint = value => digest(canonical(value));

function identity(cut) {
  const wire = canonical(cut);
  // Refuse oversized cuts rather than dropping commands or settlement IDs.
  if (new TextEncoder().encode(wire).length > 16 * 1024 * 1024) fail("Checkpoint payload exceeds 16 MiB");
  return `${cut.model}:${digest(wire)}`;
}

export function checkpoint(model, config, clock, domains, {
  commands = 0, observations = 0, parent = null, intervention = null, randomPolicy = "preserve",
} = {}) {
  const cut = portable({ schema: 1, model, configuration: fingerprint(portable(config)), clock, domains,
    commands, observations, parent, intervention, randomPolicy, migrations: [] });
  validate(cut);
  return { ...cut, id: identity(cut) };
}

function validate(cut) {
  if (cut.schema !== 1 || typeof cut.model !== "string" || !/^[a-z-]+\/[1-9]\d*$/.test(cut.model) ||
      !isObject(cut.domains) || !isObject(cut.clock) || typeof cut.clock.unit !== "string" || !cut.clock.unit ||
      ![cut.clock.position, cut.commands, cut.observations].every(n => Number.isSafeInteger(n) && n >= 0) ||
      cut.randomPolicy !== "preserve" || !Array.isArray(cut.migrations) || cut.migrations.length ||
      (cut.parent === null ? cut.intervention !== null :
        typeof cut.parent !== "string" || !cut.parent.startsWith(`${cut.model}:`) || !isObject(cut.intervention)))
    fail("Invalid or unsupported checkpoint");
}

export function openCheckpoint(saved, model, config, required) {
  if (!isObject(saved)) fail("Missing checkpoint");
  const { id, ...cut } = portable(saved);
  validate(cut);
  if (cut.model !== model || cut.configuration !== fingerprint(portable(config)) ||
      id !== identity(cut) || required.some(key => cut.domains[key] == null))
    fail(`Incompatible or corrupt ${model} checkpoint`);
  return cut;
}

// Reduced models have bounded horizons and deterministic input journals.
// Rebuild privately and verify the cut before exposing the resumed model.
export function journalCheckpoint(model, origin, unit, position, commands, streams, evidence, lineage = {}) {
  return checkpoint(model, origin, { unit, position }, {
    origin, commands, streams, evidence: fingerprint(portable(evidence)),
  }, { commands: commands.length, observations: position, ...lineage });
}

export function openJournal(saved, model, unit, maximum) {
  const cut = openCheckpoint(saved, model, saved?.domains?.origin ?? null, ["origin", "commands", "streams", "evidence"]);
  if (cut.clock.unit !== unit || cut.clock.position > maximum || !Array.isArray(cut.domains.commands) ||
      cut.domains.commands.length !== cut.commands || cut.observations !== cut.clock.position)
    fail(`Invalid ${model} journal`);
  return cut;
}

export function verifyReplay(saved, restored) {
  if (restored.checkpoint().id !== saved.id) fail(`Divergent ${saved.model} replay`);
  return restored;
}
