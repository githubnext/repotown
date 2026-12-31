import { fail, isObject, oneOf } from "../util.js";
import { actionConfig } from "../action-resources.js";
import { MAX_PEOPLE } from "../catalog.js";
import { ACTIONS, fields, freeze, whole, DOMAINS, STRATEGIES, draw, validateMeeting, validateRoom } from "./manifest.js";
import { checkProfiles, pathsOf, validateFiles } from "./coding.js";
import defects from "./defects.json" with { type: "json" };
import { communitySettings } from "./community.js";
import { adoptionSettings } from "./adoption-settings.js";
import { ecosystemSettings } from "../ecosystem/settings.js";
import { objectiveSettings } from "./objective.js";
import { recoverySettings } from "./recovery.js";
import { specificationSettings } from "./specification.js";
import { trustSettings, validateDisposition } from "./ai-trust.js";
import { architectureSettings, validateOperations } from "../software/graph.js";
import { discussionSettings } from "./deliberation.js";
import { testingSettings } from "./testing.js";
import { normalizeCalendar, utcToSeconds, validateCalendar } from "./calendar.js";
import { DEVELOPER_INTERACTION_STRATEGIES, DEVELOPER_LEARNING_ALTERNATIVES } from "../developer-model.js";

export { HOUR, DAY, WEEK } from "./calendar.js";
export const STEERING = freeze({
  learning: { brief: 12, answering: 9, verify: 12, clarify: 45 },
  practiced: { brief: 7, answering: 6, verify: 10, clarify: 25 },
  experienced: { brief: 4, answering: 4, verify: 8, clarify: 15 },
});
export const URGENCY = { security: 6, maintenance: 2, ux: 0 };
const bounds = {
  weeklyCoins: [200, 0, 100000], reviewCoins: [2, 0, 100], repairCoins: [4, 0, 100], codeCoins: [5, 0, 100],
  bonusCoins: [1, 0, 100], bonusAfterHours: [12, 0, 168], requiredReviewers: [1, 0, MAX_PEOPLE],
  ageStrengthPercent: [50, 0, 100], pairStrengthPercent: [0, 0, 100],
  botDelayMinutes: [2, 1, 1440], botReadSeconds: [60, 0, 3600],
  buildMinutes: [4, 1, 1440], flakePercent: [25, 0, 99], setupMinutes: [15, 0, 480], manualMinutes: [15, 0, 480],
  delegationSpeedPercent: [100, 1, 1000],
  conflictPercent: [30, 0, 100], codingThreshold: [70, 1, 99], reviewThreshold: [55, 1, 99],
  focusMinutes: [12, 1, 240], contextHalfLife: [90, 1, 1440], checkpointPercent: [60, 0, 100],
  reviewStart: [780, 540, 1019], reviewMinutes: [90, 1, 480], wipLimit: [9, 1, 1000],
  retentionHours: [48, 1, 168], sharingPercent: [80, 0, 100], briefPercent: [75, 0, 100],
  claimRadius: [3, 1, 100], claimTtlMinutes: [120, 1, 10080],
  planningLimit: [32, 0, 1000],
  burstStrengthPercent: [50, 0, 100],
};
const routes = ["human", "bot", "mixed", "none"];
const queueBounds = {
  buildConcurrency: [2, 1, 100], minMerge: [1, 1, 100], maxMerge: [1, 1, 100],
  fillMinutes: [0, 0, 1440], timeoutMinutes: [60, 1, 1440], agingMinutes: [120, 1, 1440],
};
function limits(input, bounds, at) {
  return Object.fromEntries(Object.entries(bounds).map(([key, [initial, lo, hi]]) =>
    [key, whole(key in input ? input[key] : initial, lo, hi, `${at}.${key}`)]));
}
function bounded(value, at, lo = 0, hi = 1) {
  if (!Number.isFinite(value) || value < lo || value > hi) fail(`${at} must be from ${lo} to ${hi}`);
  return value;
}
function mergeQueue(input) {
  const at = "game.simulation.mergeQueue";
  fields(input, [...Object.keys(queueBounds), "order", "autoEnter"], at);
  const { order = "fifo", autoEnter = false } = input;
  oneOf(order, ["fifo", "risk"], `${at}.order`);
  if (typeof autoEnter !== "boolean") fail(`${at}.autoEnter must be a boolean`);
  const values = limits(input, queueBounds, at);
  if (values.minMerge > values.maxMerge) fail(`${at}.minMerge exceeds maxMerge`);
  return { ...values, order, autoEnter };
}
const repairBounds = {
  defectDensity: [4, 0, 100], sizeExponent: [.85, .01, 3], qualityExponent: [1, .01, 5],
  sigma: [1, 0, 3], dispersion: [0, 0, 100], blockingPercent: [80, 0, 100],
  componentFactor: [.15, 0, 2], couplingFactor: [.1, 0, 2], debtFactor: [1, 0, 5], scopeFactor: [.1, 0, 2],
  thoroughness: [100, 0, 300], toolingPercent: [0, 0, 100], budgetMinutes: [120, 1, 10080],
  iterationBudget: [3, 1, 100], transferMinutes: [10, 0, 480], agentCoverage: [100, 0, 100],
  agentSpeed: [100, 1, 1000], agentCost: [100, 0, 1000], agentQuality: [75, 0, 100],
};
const categories = [
  ["style", 25, 5], ["documentation", 15, 10], ["maintainability", 20, 25], ["refactoring", 15, 45],
  ["logic", 15, 60], ["integration", 7, 120], ["architecture", 3, 240],
].map(([kind, weight, meanMinutes], i) => ({ kind, weight, meanMinutes, category: i < 4 ? "maintainability" : "functional" }));

function repairSettings(input = {}) {
  const at = "game.simulation.repair";
  fields(input, [...Object.keys(repairBounds), "categories", "repairQuality"], at);
  const values = Object.fromEntries(Object.entries(repairBounds).map(([key, [initial, lo, hi]]) => {
    const n = key in input ? input[key] : initial;
    if (!Number.isFinite(n) || n < lo || n > hi) fail(`${at}.${key} must be from ${lo} to ${hi}`);
    if (["dispersion", "iterationBudget", "transferMinutes", "agentCoverage"].includes(key)) whole(n, lo, hi, `${at}.${key}`);
    return [key, n];
  }));
  if ("repairQuality" in input) values.repairQuality = whole(input.repairQuality, 0, 100, `${at}.repairQuality`);
  const rows = "categories" in input ? input.categories : categories;
  if (!Array.isArray(rows) || !rows.length || rows.length > 16) return fail(`${at}.categories needs 1 to 16 kinds`);
  for (const row of rows) {
    fields(row, ["kind", "weight", "meanMinutes", "category"], `${at}.categories`);
    id(row.kind, "repair kind");
    oneOf(row.category, ["maintainability", "functional"], "repair category");
    whole(row.weight, 1, 100, "repair weight");
    whole(row.meanMinutes, 1, 10080, "repair meanMinutes");
  }
  if (new Set(rows.map(r => r.kind)).size !== rows.length || rows.reduce((n, r) => n + r.weight, 0) !== 100)
    fail(`${at}.categories needs unique kinds with weights totaling 100`);
  return { ...values, categories: rows };
}
const id = (value, at) => {
  if (typeof value !== "string" || !value.trim() || value.length > 120) fail(`${at} needs a nonempty ID of up to 120 characters`);
};
function list(input, max, at) {
  if (!Array.isArray(input) || input.length > max || new Set(input).size !== input.length) fail(`${at} needs up to ${max} distinct IDs`);
  for (const value of input) id(value, at);
}

/** Optional public scenario metadata. Neither latent defects nor samples are repository fields. */
export function workOf(input, at, pull = false) {
  if (input === undefined) return {};
  fields(input, ["domain", "regions", "priority", "strategy", "requireCI", "operations",
    ...(pull ? ["head", "authorId", "sponsor", "requiredReviewers", "files", "initialQuality", "coupling", "reviewRoute", "responsePlan", "closeReason"] : ["alternatives", "assigneeId", "unplaced"])], at);
  for (const key of ["initialQuality", "coupling"]) if (key in input) whole(input[key], 0, 100, `${at}.${key}`);
  if ("assigneeId" in input) id(input.assigneeId, `${at}.assigneeId`);
  if ("unplaced" in input && input.unplaced !== true) fail(`${at}.unplaced must be true when present`);
  if ("requireCI" in input && typeof input.requireCI !== "boolean") fail(`${at}.requireCI must be a boolean`);
  if ("operations" in input) validateOperations(input.operations);
  if ("strategy" in input) oneOf(input.strategy, STRATEGIES, `${at}.strategy`);
  if ("domain" in input) oneOf(input.domain, DOMAINS, `${at}.domain`);
  if ("priority" in input) oneOf(input.priority, Object.keys(URGENCY), `${at}.priority`);
  for (const key of ["head", "authorId", "sponsor"]) if (key in input) id(input[key], `${at}.${key}`);
  if ("requiredReviewers" in input) whole(input.requiredReviewers, 0, MAX_PEOPLE, `${at}.requiredReviewers`);
  if ("reviewRoute" in input) oneOf(input.reviewRoute, routes, `${at}.reviewRoute`);
  if ("closeReason" in input) oneOf(input.closeReason, ["scope", "process", "defect", "unknown"], `${at}.closeReason`);
  if ("responsePlan" in input) {
    if ("reviewRoute" in input) fail(`${at}.responsePlan cannot override reviewRoute`);
    fields(input.responsePlan, ["first", "seconds"], `${at}.responsePlan`);
    oneOf(input.responsePlan.first, ["bot", "human"], `${at}.responsePlan.first`);
    whole(input.responsePlan.seconds, 0, 2592000, `${at}.responsePlan.seconds`);
  }
  if ("regions" in input) {
    list(input.regions, 8, `${at}.regions`);
    if (!input.regions.length) fail(`${at}.regions cannot be empty`);
  }
  if ("files" in input) {
    if (!input.regions) fail(`${at}.files needs regions`);
    validateFiles(input.files, pathsOf(input.domain ?? "ui", input.regions), at);
  }
  if ("alternatives" in input) {
    if (!input.regions || !Array.isArray(input.alternatives) || input.alternatives.length > 4) fail(`${at} needs regions and up to four alternatives`);
    for (const option of input.alternatives) {
      list(option, 8, `${at}.alternatives`);
      if (option.length !== input.regions.length) fail(`${at}.alternatives must cover the same number of regions`);
    }
  }
  return { work: freeze(structuredClone(input)) };
}

function agentUpgrade(input) {
  fields(input, ["hour", "mean"], "game.simulation.agentUpgrade");
  return { hour: whole(input.hour, 0, 87600, "upgrade hour"), mean: whole(input.mean, 0, 100, "upgraded Copilot quality") };
}

function workTransitionSettings(input) {
  const at = "game.simulation.workTransition";
  fields(input, ["version", "mode", "minutes", "physicalActions", "secondsPerTile"], at);
  const version = whole(input.version, 1, 1, `${at}.version`);
  const mode = oneOf(input.mode, ["legacy", "instant", "remote", "coordination", "physical", "hybrid"], `${at}.mode`);
  const result = { version, mode };
  if ("secondsPerTile" in input) {
    if (mode !== "physical" && mode !== "hybrid") fail(`${at}.secondsPerTile requires physical or hybrid mode`);
    result.secondsPerTile = whole(input.secondsPerTile, 1, 86400, `${at}.secondsPerTile`);
  }
  if (mode === "coordination" || mode === "hybrid") {
    fields(input.minutes, ["handoff", "crossRepository", "crossTeam", "crossFunctional", "contextAcquisition",
      "reviewPreparation", "escalation", "incidentEscalation", "interruptionReturn", "authorization", "agentSync", "waiting"], `${at}.minutes`);
    for (const [name, value] of Object.entries(input.minutes)) whole(value, 0, 1440, `${at}.minutes.${name}`);
    result.minutes = input.minutes;
  } else if ("minutes" in input) fail(`${at}.minutes requires coordination or hybrid mode`);
  if ("physicalActions" in input) {
    if (mode !== "hybrid") fail(`${at}.physicalActions requires hybrid mode`);
    const actions = [...Object.keys(ACTIONS), "dinner"];
    list(input.physicalActions, actions.length, `${at}.physicalActions`);
    for (const action of input.physicalActions) oneOf(action, actions, `${at}.physicalActions`);
    result.physicalActions = input.physicalActions;
  }
  return result;
}

export function settings(input = {}) {
  const at = "game.simulation";
  // Version 4 worlds also carry the old random bonus settings in game.simulation.
  fields(input, [...Object.keys(bounds), "coverage", "developers", "meetings", "repair", "community", "flowPercent", "focusPercent", "recoveryMinutes",
    "runnerSlots", "actions", "mergeQueue", "recovery", "conflictModel", "agentReviewRoute", "reviewerPolicy", "explain", "specifications",
    "aiTrust", "agentUpgrade", "objective", "cafeteria", "organization", "adoption", "ecosystem", "architecture", "deliberation", "testing", "developerModel",
    "startSecond", "startDate", "calendar", "teamCalendars", "closures", "workTransition"], at);
  const { conflictModel = "region", agentReviewRoute = "human", reviewerPolicy = "board", explain = false } = input;
  const { cafeteria = true } = input;
  oneOf(conflictModel, ["region", "pair"], `${at}.conflictModel`);
  oneOf(agentReviewRoute, routes, `${at}.agentReviewRoute`);
  oneOf(reviewerPolicy, ["board", "expert", "load", "balanced", "distribute", "reputation", "random"], `${at}.reviewerPolicy`);
  if (typeof explain !== "boolean") fail(`${at}.explain must be a boolean`);
  if (typeof cafeteria !== "boolean") fail(`${at}.cafeteria must be a boolean`);
  const developerModel = input.developerModel ?? false;
  if (typeof developerModel !== "boolean") fail(`${at}.developerModel must be a boolean`);
  const values = limits(input, bounds, at);
  // runnerSlots selects/configures the board's pooled model; Actions owns physical capacity.
  const pool = "runnerSlots" in input || "mergeQueue" in input || "recovery" in input || "actions" in input;
  if ("actions" in input) actionConfig(input.actions);
  const adoption = input.adoption == null ? null : adoptionSettings(input.adoption);
  if ("startDate" in input) {
    if ("startSecond" in input) fail(`${at}.startDate cannot be combined with startSecond`);
    utcToSeconds(input.startDate);
  }
  const closures = "closures" in input ? normalizeCalendar({ absences: input.closures }, `${at}.closures`).absences : [];
  if ("teamCalendars" in input) {
    if (!isObject(input.teamCalendars) || Object.keys(input.teamCalendars).length > MAX_PEOPLE)
      fail(`${at}.teamCalendars must map team IDs to calendars`);
    for (const team of Object.keys(input.teamCalendars)) id(team, `${at}.teamCalendars`);
  }
  const extensions = { conflictModel, agentReviewRoute, reviewerPolicy, explain, developerModel,
    ...("workTransition" in input && { workTransition: workTransitionSettings(input.workTransition) }),
    ...("actions" in input && { actions: structuredClone(input.actions) }),
    ...("startSecond" in input && { startSecond: whole(input.startSecond, 0, Number.MAX_SAFE_INTEGER - 604800, `${at}.startSecond`) }),
    ...("startDate" in input && { startDate: input.startDate }),
    ...(("calendar" in input || closures.length) && {
      calendar: normalizeCalendar("calendar" in input ? input.calendar : {}, `${at}.calendar`, closures) }),
    ...("teamCalendars" in input && { teamCalendars: Object.fromEntries(Object.entries(input.teamCalendars)
      .map(([team, calendar]) => [team, normalizeCalendar(calendar, `${at}.teamCalendars.${team}`, closures)])) }),
    ...("deliberation" in input && input.deliberation !== false && { deliberation: discussionSettings(input.deliberation) }),
    ...("architecture" in input && input.architecture !== false && { architecture: architectureSettings(input.architecture) }),
    ...("testing" in input && input.testing !== false && { testing: testingSettings(input.testing) }),
    ...("ecosystem" in input && { ecosystem: ecosystemSettings(input.ecosystem) }),
    ...(adoption && { adoption }),
    ...("organization" in input || adoption || developerModel ? { organization: organizationSettings("organization" in input ?
      input.organization : { exitPerTenThousand: 0 }) } : {}),
    ...("objective" in input && { objective: objectiveSettings(input.objective) }),
    ...("agentUpgrade" in input && { agentUpgrade: agentUpgrade(input.agentUpgrade) }),
    ...("aiTrust" in input && { aiTrust: trustSettings(input.aiTrust) }),
    ...("recovery" in input && { recovery: recoverySettings(input.recovery) }),
    ...(pool && { runnerSlots: whole("runnerSlots" in input ? input.runnerSlots : 4, 1, 100, `${at}.runnerSlots`) }),
    ...("mergeQueue" in input && { mergeQueue: mergeQueue(input.mergeQueue) }) };
  const { coverage = {}, developers = {}, meetings = [{ start: 600, minutes: 20 }] } = input;
  if (values.reviewStart + values.reviewMinutes > 1020) fail("Review period must finish by 17:00");
  fields(coverage, Object.keys(defects.profiles), `${at}.coverage`);
  for (const [category, entry] of Object.entries(coverage)) {
    fields(entry, ["reach", "assertion"], `${at}.coverage.${category}`);
    for (const [name, percent] of Object.entries(entry)) whole(percent, 0, 100, `${at}.coverage.${category}.${name}`);
  }

  function organizationSettings(input) {
    const at = "game.simulation.organization";
    const switches = ["lifecycle", "knowledge", "memory", "social", "reputation"];
    const ranges = {
      dormantDays: [30, 1, 3650], exitPerTenThousand: [3, 0, 10000], returnPercent: [3, 0, 100],
      onboardingPercent: [80, 0, 100], replyPercent: [75, 0, 100], coreMerges: [4, 1, 1000],
      learningPercent: [40, 0, 100], halfLifeDays: [90, 1, 3650], obsoletePercent: [12, 0, 100],
      documentMinutes: [90, 1, 480], mentorMinutes: [60, 1, 480], humanRetrieval: [65, 0, 100], aiRetrieval: [85, 0, 100],
      relationshipDays: [60, 1, 3650],
      priorSuccess: [2, 1, 100], priorFailure: [2, 1, 100], evidenceDays: [120, 1, 3650],
    };
    fields(input, [...switches, ...Object.keys(ranges), "maintainers"], at);
    const { maintainers = [] } = input;
    if (!Array.isArray(maintainers) || maintainers.length > MAX_PEOPLE ||
        maintainers.some(id => typeof id !== "string" || !id)) fail(`${at}.maintainers needs resident IDs`);
    const flags = Object.fromEntries(switches.map(k => {
      if (k in input && typeof input[k] !== "boolean") fail(`${at}.${k} must be a boolean`);
      return [k, input[k] ?? true];
    }));
    return { ...flags, ...limits(input, ranges, at), maintainers: [...maintainers] };
  }
  if (!isObject(developers) || Object.keys(developers).length > MAX_PEOPLE) fail(`${at}.developers must map resident IDs to profiles`);
  for (const [key, person] of Object.entries(developers)) {
    const where = `${at}.developers.${key}`;
    id(key, where);
    fields(person, ["role", "responsibilities", "skills", "affinity", "team", "buddies", "minimumScore", "riskAversion", "sessionLimit", "proficiency", "switchCost", "localChecks", "communicationPercent", "familiarity", "aiTrust", "calendar", "interactionStrategy", "learningAlternative", "learningRate", "forgettingRateDaily", "supervisionCapacity", "coordinationTooling", "testingParticipation"], where);
    if ("testingParticipation" in person && typeof person.testingParticipation !== "boolean")
      fail(`${where}.testingParticipation must be a boolean`);
    if ("calendar" in person) validateCalendar(person.calendar, `${where}.calendar`);
    if ("responsibilities" in person) {
      list(person.responsibilities, 2, `${where}.responsibilities`);
      for (const task of person.responsibilities) oneOf(task, ["planning", "engineering"], `${where}.responsibilities`);
    }
    if ("aiTrust" in person) validateDisposition(person.aiTrust, `${where}.aiTrust`);
    if ("familiarity" in person) whole(person.familiarity, 0, 100, `${where}.familiarity`);
    if ("role" in person) oneOf(person.role, ["developer", "pm"], `${where}.role`);
    if ("localChecks" in person) {
      oneOf(person.localChecks, checkProfiles, `${where}.localChecks`);
      if (!values.manualMinutes && person.localChecks !== "test") fail(`${where}.localChecks requires positive manualMinutes`);
    }
    for (const name of ["skills", "affinity"]) if (name in person) {
      fields(person[name], DOMAINS, `${where}.${name}`);
      for (const [domain, n] of Object.entries(person[name])) whole(n, name === "skills" ? 0 : -100, 100, `${where}.${name}.${domain}`);
    }
    if ("team" in person) id(person.team, `${where}.team`);
    if ("buddies" in person) list(person.buddies, MAX_PEOPLE, `${where}.buddies`);
    if ("proficiency" in person) oneOf(person.proficiency, Object.keys(STEERING), `${where}.proficiency`);
    if ("interactionStrategy" in person) oneOf(person.interactionStrategy, DEVELOPER_INTERACTION_STRATEGIES, `${where}.interactionStrategy`);
    if ("learningAlternative" in person) oneOf(person.learningAlternative, DEVELOPER_LEARNING_ALTERNATIVES, `${where}.learningAlternative`);
    if ("learningRate" in person) bounded(person.learningRate, `${where}.learningRate`);
    if ("forgettingRateDaily" in person) bounded(person.forgettingRateDaily, `${where}.forgettingRateDaily`, 0, 0.1);
    if ("supervisionCapacity" in person) whole(person.supervisionCapacity, 1, 32, `${where}.supervisionCapacity`);
    if ("coordinationTooling" in person) bounded(person.coordinationTooling, `${where}.coordinationTooling`);
    if ("sessionLimit" in person) whole(person.sessionLimit, 0, 8, `${where}.sessionLimit`);
    if ("minimumScore" in person) whole(person.minimumScore, -100, 100, `${where}.minimumScore`);
    if ("riskAversion" in person) whole(person.riskAversion, 0, 10, `${where}.riskAversion`);
    if ("switchCost" in person) whole(person.switchCost, 0, 100, `${where}.switchCost`);
    if ("communicationPercent" in person) whole(person.communicationPercent, 0, 100, `${where}.communicationPercent`);
  }
  if (!Array.isArray(meetings) || meetings.length > 12) fail(`${at}.meetings needs up to 12 daily briefings`);
  let start = 540;
  for (const meeting of meetings) {
    fields(meeting, ["start", "minutes", "teams", "mandatory", "sharingPercent", "days"], `${at}.meetings`);
    validateMeeting(meeting, "meeting");
    start = whole(meeting.start, start, 1019, "meeting start minute");
    if ("teams" in meeting) list(meeting.teams, MAX_PEOPLE, "meeting teams");
  }
  validateRoom(meetings);
  const profiles = Object.fromEntries(Object.entries(developers).map(([id, person]) => [id, {
    ...person, ...("calendar" in person && { calendar: normalizeCalendar(person.calendar, `${at}.developers.${id}.calendar`, closures) }),
  }]));
  return freeze(structuredClone({ ...values, cafeteria, coverage, developers: profiles, meetings, repair: repairSettings(input.repair),
    community: communitySettings(adoption ? input.community ?? {} : input.community),
    specifications: specificationSettings(input.specifications), ...extensions }));
}

export function developer(config, id) {
  const profile = Object.hasOwn(config.developers, id) ? config.developers[id] : {};
  return { id, role: "developer", team: "", buddies: [], riskAversion: 1, minimumScore: 0, affinity: {}, switchCost: 0,
    sessionLimit: 2, proficiency: "practiced", communicationPercent: 80, familiarity: 50,
    learningAlternative: "engagement", supervisionCapacity: 1, coordinationTooling: 0, ...profile };
}
export const responsible = (person, task) => person?.responsibilities?.includes(task) ??
  (task === "planning" ? person?.role === "pm" : person?.role !== "pm");
export const localChecks = (config, person) => person.localChecks ??
  (config.manualMinutes ? checkProfiles[draw(checkProfiles.length, "localChecks", person.id)] : "test");
export const competency = (person, domain) => person.skills ? person.skills[domain] : 60 + draw(36, "competency", person.id, domain);
export const sizeOf = e => e.size >= 500 ? 4 : e.size >= 100 ? 2 : 1;
export const domainOf = e => e.work?.domain ?? "ui";
export const headOf = e => e.work?.head ?? e.branch ?? "";
export const protectedPull = (model, e) => e?.kind === "pull" && (!e.repo || e.repo === model.name) &&
  (!e.base || e.base === model.branch.label);

export function regionsOf(seed, e, repo) {
  if (e.work?.regions) return e.work.regions;
  const pool = Array.from({ length: 12 }, (_, i) => String(i));
  return Array.from({ length: sizeOf(e) }, (_, i) => pool.splice(draw(pool.length, seed, e.repo || repo, e.id, "region", i), 1)[0]);
}
