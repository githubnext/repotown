// Ambient town weather. It never changes repository state; production reads its own seeded weather as external stress.
import { fail, isObject, random } from "./util.js";
import { DAY } from "./economy.js";
import { weatherTypes } from "./playbooks/on-call.js";

export { weatherTypes };
const DEFAULTS = Object.freeze({ hours: 12, rainChance: .25, stormChance: .1 });

/** Validates game.weather: false turns it off; true or omitted uses the defaults. */
export function defineWeather(input) {
  if (input === false) return false;
  if (input === undefined || input === true) input = {};
  if (!isObject(input)) fail("game.weather must be true, false or an object of weather options");
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(DEFAULTS, key)) fail(`game.weather.${key} is not a weather option (${Object.keys(DEFAULTS).join(", ")})`);
  }
  const c = { ...DEFAULTS, ...input };
  if (!Number.isSafeInteger(c.hours) || c.hours < 1 || c.hours > 168) fail("game.weather.hours must be a whole number from 1 to 168");
  for (const key of ["rainChance", "stormChance"]) {
    if (typeof c[key] !== "number" || !(c[key] >= 0 && c[key] <= 1)) fail(`game.weather.${key} must be a number from 0 to 1`);
  }
  if (c.rainChance + c.stormChance > 1) fail("game.weather.rainChance plus stormChance must be at most 1");
  return Object.freeze(c);
}

/** Each period depends only on the seed and its index, so restarts and time travel see the same sky. */
export function weatherAt(seed, config, time) {
  const period = Math.floor(time * 24 / DAY / config.hours + 1e-9);
  const u = random(`${seed}:weather:${period}`)();
  return u < config.stormChance ? "storm" : u < config.stormChance + config.rainChance ? "rain" : "clear";
}
