/** @typedef {ReturnType<typeof import("./levels.js").createLevels>[number]} PlayableLevel */
/** @typedef {ReturnType<typeof import("./engine/city.js").default.createWorld>} World */

/** @type {Map<string, (world: World, level: PlayableLevel) => () => number>} */
export const metrics = new Map();
/** @type {Map<string, (context: {world: World, level: PlayableLevel, refresh: () => void, finish: () => void, mastery: ReturnType<typeof import("./mastery.js").createMastery>}) => import("./levels.js").ChallengeController>} */
export const controllers = new Map();
/** @type {Map<string, (config: Record<string, unknown>, level: import("./levels.js").Level) => void>} */
export const controllerConfigValidators = new Map();

/** @param {Parameters<typeof metrics.set>[0]} name
 * @param {Parameters<typeof metrics.set>[1]} read */
export function registerMetric(name, read) {
  if (!name || metrics.has(name) || typeof read !== "function") throw new Error(`Invalid or duplicate campaign metric: ${name}`);
  metrics.set(name, read);
}

/** @param {Parameters<typeof controllers.set>[0]} name
 * @param {Parameters<typeof controllers.set>[1]} start
 * @param {(config: Record<string, unknown>, level: import("./levels.js").Level) => void} [validateConfig] */
export function registerChallenge(name, start, validateConfig) {
  if (!name || controllers.has(name) || typeof start !== "function" ||
      validateConfig !== undefined && typeof validateConfig !== "function") {
    throw new Error(`Invalid or duplicate challenge controller: ${name}`);
  }
  controllers.set(name, start);
  if (validateConfig) controllerConfigValidators.set(name, validateConfig);
}
