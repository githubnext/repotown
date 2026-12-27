import { DOMAINS, draw } from "../../engine/modules/playbooks/manifest.js";
import recipe from "./price-of-success.json" with { type: "json" };

const staff = ["ada", "bea", "cam"];
const regions = ["search", "editor", "forms", "menu"];

function roadmap(seed, day, pressure = 2) {
  if (!pressure || pressure > 12) throw new Error("Invalid daily roadmap pressure");
  if (day % 7 >= 5) return [];
  return Array.from({ length: pressure }, (_, i) => {
    const id = `roadmap-${day}-${i}`, region = regions[draw(regions.length, "success", seed, id)];
    return { id, title: `${i ? "Fix" : "Extend"} ${region} · ${day + 1}`, work: { domain: "ui", regions: [region], priority: "ux" } };
  });
}

export function successTown(seed, config) {
  // The simulator decodes omitted numeric and string fields as zero and "".
  const adoption = {
    mode: config.external ? "exogenous" : "endogenous", priority: config.priority || "balanced",
    population: 10000, initialActive: config.mature ? 7500 : 500,
    organic: config.mature ? 20 : 150, imitation: config.mature ? 400 : config.imitation || 2200,
    competition: config.competition || 10, quality: config.mature ? 40 : config.quality || 93,
    documentation: 40, onboarding: 50, reporting: config.reporting || 10, contribution: config.contribution || 15,
    capacity: config.capacity || 10000, cadenceDays: config.cadence || 7,
    changes: Array.from({ length: recipe.steps }, (_, day) => roadmap(seed, day, config.pressure).map(({ id }, i) => ({
      target: id, effect: i ? "bug" : "feature", capability: i ? "core" : day % 2 ? "api" : "export",
    }))).flat(),
  };
  return {
    data: { name: "demo/success", host: false, issues: roadmap(seed, 0, config.pressure),
      people: staff.map((id, i) => ({ id, avatar: i % 2 ? "mona" : "ducky", script: "idle" })),
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
      ...(config.production && { deployments: [{ id: "site" }] }) },
    game: { game: "town", seed, step: .25,
      ...(config.production && { production: { weather: "clear", betaStress: 3, order: staff,
        ...(config.hazard !== undefined && { baseline: config.hazard }),
        ...(config.nightPaging !== undefined && { nightPaging: config.nightPaging }) } }),
      simulation: {
        adoption, community: { issuesPerWeek: 12, pullsPerWeek: 2 }, meetings: [], weeklyCoins: 400, flakePercent: 0,
        developers: Object.fromEntries(staff.map((id, i) => [id, {
          skills: Object.fromEntries(DOMAINS.map(domain => [domain, 58 + 9 * i + draw(20, seed, id, domain)])),
        }])),
      } },
    playbooks: [
      ...["review", "repair", "code"].map(name => ({ manifest: `town.${name}`, developers: staff })),
      ...(config.delegate ? [{ manifest: "town.delegate", developers: staff.map(id => ({ id, priority: 12 })) }] : []),
    ],
  };
}

export function startSuccessDay(town, world, seed, config, index) {
  const issues = roadmap(seed, index, config.pressure);
  if (index && issues.length) {
    const data = town.toState(world.model);
    data.issues.push(...issues);
    world.update(data);
  }
  if (config.stormDay) {
    if (index === config.stormDay - 1) world.setWeather("storm");
    if (index === config.stormDay + 1) world.setWeather("clear");
  }
  const board = world.playbooks;
  if (config.recover && index === 7) board.product("reliability", staff[0]);
  if (index % 7 === 0 && (config.docs || (config.recover && index >= 7)))
    board.product(config.docs ? "documentation" : "support", staff[0]);
  return issues.map(issue => issue.work.regions[0]);
}

export function checkSuccessDay(world, day) {
  if (world.errors.length) throw new Error(world.errors[0].message);
  if (world.playbooks.room().now !== 32400 + day * 86400 || (world.game.production && world.production?.at !== day * 24))
    throw new Error(`Missed day ${day} cutoff`);
}

// The browser processes production samples in a separate worker, unlike the study worker.
export async function advanceSuccessTown(town, world, seed, config, index) {
  async function wait(hours) {
    for (let i = 0; i < 500 && !world.errors.length && world.production?.at !== hours; i++)
      await new Promise(resolve => setTimeout(resolve, 10));
    if (world.production?.at !== hours) throw new Error(world.errors[0]?.message ?? `Production missed hour ${hours}`);
  }
  if (!index && config.production) await wait(0);
  startSuccessDay(town, world, seed, config, index);
  town.advanceTime("town", { game: 20 });
  if (config.production) await wait((index + 1) * 24);
  checkSuccessDay(world, index + 1);
}
