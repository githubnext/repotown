import catalog from "./gameplay.contributes.json" with { type: "json" };
import { automationSettings } from "./automation-economics.js";
import { validateQuality } from "./gameplay-delivery.js";
import { gameplayGraders } from "./gameplay-graders.js";
import { fields, freeze, whole } from "./playbooks/manifest.js";
import { fail, oneOf } from "./util.js";

const metrics = ["product", "accepted", "manual", "outstanding", "debt", "cost", "maintenance", "workflows",
  "incidents", "deliveryQueue", "reviews", "runners", "vendorCost", "credits", "exposure",
  "uptime", "featureVelocity", "features", "escapes", "outageHours", "openOutages", "unfinishedFeatures",
  "mainBlocked", "mainFailures", "mainBlockedHours", "mainDeveloperHours", "profit", "cash", "insolvent", "savings", "net"];
const pressures = ["customers", "workforce", "changes", "revenue", "enterpriseCustomers", "contracts", "exposure", "repositories"];
export const developerCounts = [1, 2, 4];
export const developers = ["mona", "ducky", "tusk", "patch"];
export const staffingModes = ["manual", ...developers, "vendor", "assist"];
export const templates = ["actions", "shared", "agentic"];
const actions = [...staffingModes, ...templates, "campaign", "dispatch", "shadow", "canary", "production",
  "maintain", "refactor", "delegate", "disable", "retire", "prTests", "hire", "simplify"];
const policies = ["human", "llm", "manual", "random", "heuristic", "agentic", "shared", "optimize", "tests", "selectiveTests",
  "conservative", "growth", "enthusiast", "disciplined", "reliability", "flow", "adaptive", "adversarial", "hybrid", "focused", "focusedAgent"];
function list(items, name, max = 32) {
  if (!Array.isArray(items) || !items.length || items.length > max) fail(`Expected 1-${max} ${name}`);
  return items;
}
function choices(items, allowed, name) {
  for (const item of list(items, name)) oneOf(item, allowed, name);
  if (new Set(items).size !== items.length) fail(`Duplicate ${name}`);
}
function label(value, name) {
  if (typeof value !== "string" || !value.trim() || value.length > 240) fail(`Expected ${name}`);
}
function bounds(rule, name) {
  if (!Number.isFinite(rule.min ?? rule.max) || Object.hasOwn(rule, "min") === Object.hasOwn(rule, "max"))
    fail(`Expected one finite min or max for ${name}`);
}
export function satisfies(value, rule) {
  return Number.isFinite(value) && (rule.min != null ? value >= rule.min : value <= rule.max);
}
export function gameSettings(game, config) {
  return {
    developers: oneOf(config.developers ?? game.scenario.developers, developerCounts, "developers"),
    growth: whole(config.growth ?? game.scenario.growth, 0, 1000, "growth"),
    decisions: whole(config.decisions ?? game.pacing.decisions, 1, 8, "decisions"),
    repetition: whole(config.repetition ?? game.pacing.repetition, 1, 52, "repetition"),
  };
}
function objective(rule) {
  fields(rule, ["metric", "min", "max"], "objective");
  oneOf(rule.metric, metrics, "objective metric");
  bounds(rule, rule.metric);
}

export function defineGame(contribution) {
  fields(contribution, ["point", "id", "game"], "game contribution");
  const { point, id, game } = contribution;
  if (point !== "campaign.games" || typeof id !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(id)) fail("Invalid campaign.games ID");
  fields(game, ["version", "title", "simulator", "scenario", "capabilities", "actions", "pacing", "chapters",
    "objectives", "crisis", "scoring", "ui", "policies", "graders"], id);
  whole(game.version, 1, 65535, "game version");
  oneOf(game.simulator, ["automation-economics@2"], "simulator");
  label(game.title, "game title");
  const { scenario, pacing, crisis, ui } = game;
  fields(scenario, ["customers", "growth", "developers", "runners", "credits", "automation", "quality", "features",
    "market", "repositories", "opening", "technology"], "scenario");
  if (scenario.repositories != null) whole(scenario.repositories, 1, 2, "repositories");
  if (scenario.market !== undefined) {
    const market = scenario.market;
    fields(market, ["capital", "price", "demand", "turn", "competition"], "market");
    whole(market.capital, 0, 10000000, "capital");
    whole(market.price, 0, 1000, "subscription price");
    oneOf(market.demand, ["linear", "seasonal", "declining", "viral"], "demand");
    whole(market.turn, 1, 52, "demand turn");
    whole(market.competition, 0, 1000, "competition");
  }
  if (scenario.technology !== undefined) {
    fields(scenario.technology, ["practices", "infrastructure", "actions", "agents"], "technology");
    let previous = 0;
    for (const stage of ["practices", "infrastructure", "actions", "agents"])
      previous = whole(scenario.technology[stage], previous, 10000, stage);
  }
  if (scenario.opening !== undefined) {
    fields(scenario.opening, ["notes", "triage", "digest", "links", "archive"], "opening");
    for (const mode of Object.values(scenario.opening)) {
      oneOf(mode, ["assist", ...templates], "opening mode");
      if (!game.actions.includes(mode) || mode !== "assist" && !game.actions.includes("production"))
        fail("Opening assignments require available technology and rollout");
    }
  }
  if (scenario.repositories === 1 && (game.actions.includes("shared") || game.capabilities.some(c => c.repo === "platform") ||
      Object.values(scenario.opening ?? {}).includes("shared"))) fail("Shared workflows and platform duties require two repositories");
  oneOf(scenario.developers, developerCounts, "developers");
  validateQuality(scenario.quality);
  const { features } = scenario;
  fields(features, ["slots", "arrivalPercent", "perHundredCustomers", "minHours", "maxHours"], "scenario.features");
  whole(features.slots, 1, 8, "feature slots");
  whole(features.arrivalPercent, 0, 100, "feature arrivalPercent");
  whole(features.perHundredCustomers, 0, 100, "feature perHundredCustomers");
  whole(features.minHours, 1, 160, "feature minHours");
  whole(features.maxHours, features.minHours, 160, "feature maxHours");
  whole(scenario.customers, 0, 100000, "customers");
  whole(scenario.growth, 0, 1000, "growth");
  whole(scenario.runners, 1, 8, "runners");
  whole(scenario.credits, 0, 1000000, "credits");
  fields(scenario.automation, ["frequency", "evolution", "churn", "complexity", "price", "capability", "supervision"], "scenario.automation");
  automationSettings(scenario.automation);
  fields(pacing, ["weeks", "minutes", "decisions", "repetition"], "pacing");
  whole(pacing.weeks, 1, 52, "weeks");
  whole(pacing.minutes, 1, 1440, "minutes");
  whole(pacing.decisions, 1, 8, "decisions");
  whole(pacing.repetition, 1, 52, "repetition");
  choices(game.actions, actions, "action");
  if (game.actions.some(a => templates.includes(a)) && !game.actions.some(a => ["shadow", "canary", "production"].includes(a)))
    fail("Workflow templates require a rollout mode");
  if (game.actions.includes("campaign") && !game.actions.includes("shared")) fail("Campaigns require shared workflows");
  choices(game.policies, policies, "policy");
  fields(ui, ["inspectors", "mentor"], "ui");
  choices(ui.inspectors, ["city", "queues", "assets", "capabilities"], "inspector");
  if (ui.mentor != null) label(ui.mentor, "mentor message");
  const ids = new Set(["triage", "notes", "digest", "links", "archive", "template", "tests"]);
  if (!Array.isArray(game.capabilities) || game.capabilities.length > 16) fail("Expected up to 16 capabilities");
  for (const c of game.capabilities) {
    fields(c, ["id", "pressure", "at", "title", "hours", "frequency", "repo"], "capability");
    if (typeof c.id !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(c.id) || ids.has(c.id)) fail("Invalid or duplicate capability");
    ids.add(c.id);
    label(c.title, "capability title");
    oneOf(c.pressure, pressures, "pressure");
    oneOf(c.repo, ["parcel", "platform"], "repository");
    whole(c.at, 1, 1000000, "pressure threshold");
    whole(c.hours, 1, 40, "duty hours");
    whole(c.frequency, 0, 100, "duty frequency");
  }
  let end = 0;
  for (const chapter of list(game.chapters, "chapters")) {
    fields(chapter, ["title", "until", "objective"], "chapter");
    label(chapter.title, "chapter title");
    end = whole(chapter.until, end + 1, pacing.weeks, "chapter cutoff");
    objective(chapter.objective);
  }
  if (end !== pacing.weeks) fail("Last chapter must end at the horizon");
  list(game.objectives, "objectives").forEach(objective);
  fields(crisis, ["metric", "warn", "fail", "recover", "leadWeeks", "message", "pacing"], "crisis");
  if (crisis.pacing != null) oneOf(crisis.pacing, ["predictable", "stochastic", "adaptive"], "crisis pacing");
  oneOf(crisis.metric, metrics, "crisis metric");
  label(crisis.message, "crisis message");
  whole(crisis.recover, 0, 1000000, "recovery threshold");
  whole(crisis.warn, crisis.recover + 1, 1000000, "warning threshold");
  whole(crisis.fail, crisis.warn + 1, 1000000, "crisis threshold");
  whole(crisis.leadWeeks, 1, 52, "intervention lead");
  fields(game.scoring, metrics, "scoring");
  for (const weight of list(Object.values(game.scoring), "weights"))
    if (!Number.isFinite(weight) || Math.abs(weight) > 10000) fail("Invalid score weight");
  fields(game.graders, Object.keys(gameplayGraders).filter(k => gameplayGraders[k].scope === "attempt"), "graders");
  for (const [name, rule] of Object.entries(game.graders)) {
    fields(rule, ["min", "max"], name);
    bounds(rule, name);
  }
  return freeze(structuredClone({ id, ...game }));
}

export function defineGames(manifest) {
  fields(manifest, ["id", "version", "contributes"], "game catalog");
  label(manifest.id, "catalog ID");
  whole(manifest.version, 1, 1, "catalog version");
  const games = list(manifest.contributes, "game contributions").map(defineGame);
  if (new Set(games.map(g => g.id)).size !== games.length) fail("Duplicate game ID");
  return freeze(games);
}

export const games = defineGames(catalog);
export const goingViral = games.find(game => game.id === "going-viral");
export function gameDefinition(id = "going-viral") {
  const contribution = catalog.contributes.find(c => c.id === id);
  if (!contribution) fail(`Unknown game: ${id}`);
  return JSON.stringify(contribution);
}
export const goingViralDefinition = gameDefinition();
