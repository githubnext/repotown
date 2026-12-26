import { fail, oneOf } from "../util.js";
import { fields, whole } from "./manifest.js";

export const investments = ["documentation", "onboarding", "support", "infrastructure"];
export const priorities = ["balanced", "features", "reliability"];
export const productActions = [...investments, ...priorities, "rapid", "conservative"];
export const effects = ["feature", "bug", "documentation", "support", "compatibility", "regression", "deprecate", "breaking"];

// Percentages except weight and requests per 100 users per quarter hour.
const profiles = [
  ["occasional", "core", 35, 25, 20, 65, 10, 20, 2],
  ["active", "core", 35, 45, 90, 50, 25, 45, 8],
  ["power", "export", 15, 75, 200, 65, 50, 80, 40],
  ["enterprise", "export", 10, 60, 160, 15, 85, 60, 15],
  ["downstream", "api", 5, 95, 350, 25, 70, 90, 90],
].map(([id, need, weight, ability, intensity, tolerance, switching, report, contribute]) =>
  ({ id, need, weight, ability, intensity, tolerance, switching, report, contribute, activation: 75, churn: 10, return: 5,
    route: id === "enterprise" || id === "downstream" ? "batch" : "standard" }));
const defaults = {
  population: 10000, organic: 150, imitation: 2200, competition: 10, quality: 93, documentation: 50,
  usability: 80, onboarding: 50, support: 20, price: 10, reporting: 10, contribution: 15,
  capacity: 10000, cadenceDays: 3, announcements: 60, ecosystem: 40, organizations: 40,
};
const bounds = { population: [1, 100000000], organic: [0, 10000], imitation: [0, 10000],
  capacity: [1, 1000000000], cadenceDays: [1, 30], weight: [1, 10000], intensity: [1, 1000] };

function list(rows, max, at) {
  if (!Array.isArray(rows) || !rows.length || rows.length > max ||
      new Set(rows.map(row => row?.id)).size !== rows.length ||
      rows.some(row => typeof row?.id !== "string" || !/^[a-z][a-z0-9-]{0,30}$/.test(row.id)))
    fail(`${at} needs 1-${max} distinct identifiers`);
  return rows;
}

function numbers(input, values, at) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    const [lo, hi] = bounds[key] ?? [0, 100];
    return [key, whole(key in input ? input[key] : value, lo, hi, `${at}.${key}`)];
  }));
}

export function adoptionSettings(input) {
  const at = "game.simulation.adoption";
  fields(input, [...Object.keys(defaults), "initialActive", "mode", "mechanism", "priority", "cohorts", "capabilities", "changes"], at);
  const values = numbers(input, defaults, at);
  const { mode = "endogenous", mechanism = "network", priority = "balanced", initialActive = Math.floor(values.population / 20),
    cohorts = profiles, capabilities = [{ id: "core", availability: 100 }, { id: "export" }, { id: "api", availability: 50 }],
    changes = [] } = input;
  whole(initialActive, 0, values.population, `${at}.initialActive`);
  oneOf(mode, ["endogenous", "hybrid", "exogenous"], `${at}.mode`);
  oneOf(mechanism, ["bass", "network", "independent"], `${at}.mechanism`);
  oneOf(priority, priorities, `${at}.priority`);
  const products = list(capabilities, 32, "capabilities").map(row => {
    fields(row, ["id", "availability", "compatibility"], "capability");
    return { id: row.id, ...numbers(row, { availability: 0, compatibility: 100 }, row.id) };
  });
  const ids = products.map(p => p.id);
  const groups = list(cohorts, 16, "cohorts").map(row => {
    const { id, need, route = "standard" } = row;
    fields(row, Object.keys(profiles[0]), `cohort ${id}`);
    oneOf(need, ids, `${id}.need`);
    oneOf(route, ["standard", "batch"], `${id}.route`);
    return { id, need, route, ...numbers(row, { weight: 1, ability: 50, intensity: 100, tolerance: 50,
      switching: 25, report: 50, contribute: 20, activation: 75, churn: 10, return: 5 }, id) };
  });
  if (!Array.isArray(changes) || changes.length > 128) fail("Expected up to 128 adoption changes");
  for (const row of changes) {
    fields(row, ["target", "capability", "effect"], "adoption change");
    if (typeof row.target !== "string" || !row.target || row.target.length > 128) fail("Invalid adoption target");
    oneOf(row.capability, ids, "change.capability");
    oneOf(row.effect, effects, "change.effect");
  }
  return { ...values, initialActive, mode, mechanism, priority, cohorts: groups, capabilities: products, changes };
}
