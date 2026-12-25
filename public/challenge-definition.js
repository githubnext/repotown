import { controllerConfigValidators, controllers, metrics } from "./challenge-registry.js";

/** @typedef {import("./levels.js").Level} Level */
/** @typedef {import("./levels.js").World} World */
/** @typedef {import("./levels.js").PlayableLevel} PlayableLevel */
/** @typedef {string | number | boolean} Scalar */
/** @typedef {{event: string, field?: string, where?: Record<string, Scalar>} |
 *   {economy: string} | {weighted: Record<string, number>}} Observation */
/** @typedef {{label: string, metric: string, per?: string, decimals?: number, zero?: string, prefix?: string}} Stat */
/** @typedef {{days?: number, rate?: number, controller?: string, constraints?: import("./levels.js").Goal[],
 *   config?: Record<string, unknown>, observations?: Record<string, Observation>, results?: Stat[],
 *   action?: {label: string, hint?: string, when?: {metric: string, atLeast: number, hint: string}}}} Challenge */

// Observations are read-only. Each event exposes only the fields supported by this contract.
const events = new Map([
  ["pull:merged", { filter: ["by"] }],
  ["issue:filed", { filter: ["by", "assignee"] }],
  ["actions:completed", { filter: ["conclusion", "failed"] }],
  ["economy:value", { filter: ["adopted", "output", "outcome"], sum: ["value"] }],
]);
const ledgerFields = new Set(["spent", "value", "runs", "failures", "stalledDays", "exhaustedDay"]);
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.trim() !== "";
const slug = value => typeof value === "string" && /^[a-z][a-zA-Z0-9-]*$/.test(value);

/** @param {Level} level */
export function validateChallenge(level) {
  const fail = (path, message) => { throw new Error(`Level ${level.id}: level.${path} ${message}`); };
  const fields = (value, path, allowed) => {
    if (!record(value)) fail(path, "must be an object");
    for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${path}.${key}`, "is not supported");
  };
  const requireText = (value, path) => { if (!text(value)) fail(path, "must be non-empty text"); };
  const { challenge, config } = level;
  fields(level, "level", ["id", "kind", "goal", "icon", "features", "events", "requires", "brief", "changes",
    "reviewCriteria", "adds", "townbyte", "inherits", "metric", "playerMerge", "challenge", "config"]);
  for (const key of ["goal", "brief", "changes"]) requireText(level[key], key);
  if (!record(config) || !record(config.game) || !record(config.data)) fail("config", "must provide data and game objects");
  if (config.data.host !== false) fail("config.data.host", "must be false for a synthetic challenge");
  if (!text(config.game.seed) && !Number.isFinite(config.game.seed)) fail("config.game.seed", "must be a non-empty string or finite number");
  if (!Array.isArray(level.features) || level.features.some(feature => !["task", "merge", "issues", "sessions",
    "editor", "npcEditor", "minimap", "clover"].includes(feature))) fail("features", "must list supported campaign features");
  if (level.playerMerge !== undefined && typeof level.playerMerge !== "boolean") fail("playerMerge", "must be boolean");
  if (level.events !== undefined) fail("events", "is for tutorials; use challenge.observations for challenges");
  fields(challenge, "challenge", ["days", "controller", "config", "rate", "constraints", "observations", "results", "action"]);
  const { days, controller, config: controllerConfig, rate, constraints = [], observations = {}, results = [], action } = challenge;
  if (days === undefined && controller === undefined ||
      days !== undefined && (!Number.isSafeInteger(days) || days < 1)) fail("challenge.days", "must be a positive integer (required without a controller)");
  if (controller !== undefined && !controllers.has(controller)) fail("challenge.controller", `references unknown controller ${JSON.stringify(controller)}`);
  if (controllerConfig !== undefined && !record(controllerConfig)) fail("challenge.config", "must be an object");
  if (controllerConfig !== undefined && controller === undefined) fail("challenge.config", "requires a registered controller");
  if (controller !== undefined) {
    const validateConfig = controllerConfigValidators.get(controller);
    if (validateConfig) {
      try { validateConfig(controllerConfig ?? {}, level); }
      catch (error) { fail("challenge.config", error instanceof Error ? error.message : String(error)); }
    } else if (controllerConfig !== undefined) {
      fail("challenge.config", `controller ${JSON.stringify(controller)} does not accept configuration`);
    }
  }
  if (rate !== undefined && (!Number.isFinite(rate) || rate <= 0 || rate > 8)) fail("challenge.rate", "must be greater than 0 and at most 8");
  if (!record(observations)) fail("challenge.observations", "must map names to observation objects");
  const hasEconomy = config.game.features?.economy === true && config.game.economy !== false;
  for (const [name, observation] of Object.entries(observations)) {
    const path = `challenge.observations.${name}`;
    if (!slug(name) || metrics.has(name)) fail(path, "must have a unique name starting with a letter and not shadow a registered metric");
    if (!record(observation)) fail(path, "must be an object");
    if ("weighted" in observation) {
      fields(observation, path, ["weighted"]);
      if (!record(observation.weighted) || !Object.keys(observation.weighted).length)
        fail(`${path}.weighted`, "must map one or more observation or registered metric names to finite weights");
      for (const [key, weight] of Object.entries(observation.weighted)) {
        if (!Number.isFinite(weight) || !metrics.has(key) &&
            (!Object.hasOwn(observations, key) || !record(observations[key]) || "weighted" in observations[key]))
          fail(`${path}.weighted.${key}`, "must give a finite weight to a registered metric or a non-weighted observation");
      }
      continue;
    }
    if ("economy" in observation) {
      fields(observation, path, ["economy"]);
      if (!ledgerFields.has(observation.economy)) fail(`${path}.economy`, `must be one of ${[...ledgerFields].join(", ")}`);
      if (!hasEconomy) fail(path, "requires config.game.features.economy enabled and game.economy not false");
      continue;
    }
    fields(observation, path, ["event", "field", "where"]);
    const event = events.get(observation.event);
    if (!event) fail(`${path}.event`, `must be one of ${[...events.keys()].join(", ")}`);
    if (observation.field !== undefined && !event.sum?.includes(observation.field)) fail(`${path}.field`, "is not a supported numeric field for this event");
    if (observation.where !== undefined) {
      if (!record(observation.where)) fail(`${path}.where`, "must be an object of exact field matches");
      for (const [key, value] of Object.entries(observation.where)) {
        if (!event.filter.includes(key) || !(typeof value === "string" || typeof value === "boolean" || Number.isFinite(value)))
          fail(`${path}.where.${key}`, "must match a supported event field to a string, boolean or finite number");
      }
    }
    if (observation.event === "economy:value" && !hasEconomy) fail(path, "requires the AI Credits economy");
  }
  const metric = (name, path) => {
    if (!text(name) || !Object.hasOwn(observations, name) && !metrics.has(name)) fail(path, `references unknown metric ${JSON.stringify(name)}`);
  };
  if (!Array.isArray(constraints)) fail("challenge.constraints", "must be an array");
  const goals = [level.metric, ...constraints], used = new Set();
  goals.forEach((goal, index) => {
    const path = index ? `challenge.constraints[${index - 1}]` : "metric";
    fields(goal, path, ["name", "target", "label"]);
    metric(goal.name, `${path}.name`);
    if (used.has(goal.name)) fail(`${path}.name`, "must not repeat another goal metric");
    used.add(goal.name);
    if (!Number.isFinite(goal.target)) fail(`${path}.target`, "must be a finite number");
    if (goal.label !== undefined) requireText(goal.label, `${path}.label`);
  });
  if (!Array.isArray(results)) fail("challenge.results", "must be an array");
  results.forEach((stat, index) => {
    const path = `challenge.results[${index}]`;
    fields(stat, path, ["label", "metric", "per", "decimals", "zero", "prefix"]);
    requireText(stat.label, `${path}.label`);
    metric(stat.metric, `${path}.metric`);
    if (stat.per !== undefined) metric(stat.per, `${path}.per`);
    if (stat.decimals !== undefined && (!Number.isInteger(stat.decimals) || stat.decimals < 0 || stat.decimals > 6))
      fail(`${path}.decimals`, "must be an integer from 0 through 6");
    for (const key of ["prefix", "zero"]) if (stat[key] !== undefined) requireText(stat[key], `${path}.${key}`);
  });
  if (action !== undefined) {
    fields(action, "challenge.action", ["label", "hint", "when"]);
    requireText(action.label, "challenge.action.label");
    if (action.hint !== undefined) requireText(action.hint, "challenge.action.hint");
    if (action.when !== undefined) {
      fields(action.when, "challenge.action.when", ["metric", "atLeast", "hint"]);
      metric(action.when.metric, "challenge.action.when.metric");
      if (!Number.isFinite(action.when.atLeast)) fail("challenge.action.when.atLeast", "must be a finite number");
      requireText(action.when.hint, "challenge.action.when.hint");
    }
  }
}

/** @param {World} world @param {PlayableLevel} level */
export function observeChallenge(world, level) {
  const { observations = {}, results = [], action } = level.challenge;
  /** @type {Map<string, () => number>} */
  const reads = new Map();
  const listeners = [];
  function reader(name) {
    if (!reads.has(name)) {
      const observation = Object.hasOwn(observations, name) ? observations[name] : undefined;
      if (!observation) reads.set(name, metrics.get(name)(world, level));
      else if ("weighted" in observation) {
        const terms = Object.entries(observation.weighted).map(([metric, weight]) => ({ read: reader(metric), weight }));
        reads.set(name, () => terms.reduce((sum, { read, weight }) => sum + read() * weight, 0));
      }
      else if ("economy" in observation) reads.set(name, () => {
        const economy = world.economy();
        if (!economy) throw new Error(`Level ${level.id}: metric ${name} requires an active economy`);
        return economy[observation.economy];
      });
      else {
        let total = 0;
        const matches = Object.entries(observation.where ?? {});
        listeners.push(world.on(observation.event, event => {
          if (matches.every(([key, value]) => event[key] === value))
            total += observation.field === undefined ? 1 : event[observation.field];
        }));
        reads.set(name, () => total);
      }
    }
    return () => {
      const value = reads.get(name)();
      if (!Number.isFinite(value)) throw new Error(`Level ${level.id}: invalid value for campaign metric ${name}`);
      return value;
    };
  }
  const goals = [level.metric, ...(level.challenge.constraints ?? [])].map(goal => ({ goal, read: reader(goal.name) }));
  const rows = results.map(stat => ({ stat, read: reader(stat.metric), per: stat.per === undefined ? null : reader(stat.per) }));
  const when = action?.when && reader(action.when.metric);
  /** @type {() => import("./levels.js").ChallengeAction} */
  const guidance = action && (() => ({
    label: action.label, directions: level.changes,
    hint: when && when() >= action.when.atLeast ? action.when.hint : action.hint,
  }));
  return {
    progress: () => goals.map(({ goal, read }) => ({ ...goal, value: read() })),
    action: guidance,
    stats: () => rows.map(({ stat, read, per }) => {
      const divisor = per ? per() : 1, value = read() / divisor;
      return { label: stat.label, value: divisor === 0 || value === 0 && stat.zero !== undefined ? stat.zero ?? "Not applicable"
        : stat.prefix !== undefined ? stat.prefix + (stat.decimals === undefined ? value : value.toFixed(stat.decimals))
        : stat.decimals === undefined ? value : value.toFixed(stat.decimals) };
    }),
    stop: () => listeners.forEach(off => off()),
  };
}
