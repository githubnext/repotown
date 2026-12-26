import RepoTown from "./engine/city.js";
import { keyLabel } from "./engine/modules/dom.js";
import { lotAt } from "./engine/modules/layout.js";
import { deploysPages } from "./engine/modules/actions.js";
import { OCTICONS } from "./engine/modules/octicons.js";
import { DAY } from "./engine/modules/economy.js";
import { normalize } from "./engine/modules/model.js";
import { controllers, registerChallenge, registerMetric } from "./challenge-registry.js";
import { observeChallenge, validateChallenge } from "./challenge-definition.js";
import { crewChallenge, crewMetrics, validateCrewConfig } from "./crew-chief.js";
import "./storm-season.js";
import catalog from "./engine/modules/levels.contributes.json" with { type: "json" };
import {
  reviewGauntletChallenge, reviewGauntletMetrics, validateReviewGauntletConfig,
} from "./engine/modules/review-gauntlet.js";
import "./greenfield.js";
import "./orchestrator.js";
import "./dividend.js";
import "./growing.js";
import { createMastery } from "./mastery.js";

export { registerChallenge, registerMetric };

/**
 * @typedef {"task" | "merge" | "issues" | "sessions" | "editor" | "npcEditor" | "minimap" | "clover"} Feature
 * @typedef {"tile" | "task" | "review" | "guide-merge" | "play-main" | "play-pages"} LevelEvent
 * @typedef {{
 *   data: {name: string, host: boolean, branch?: {files: {path: string, content: string}[]},
 *     agents?: {id: string, workflow?: {on: string, outputs: string[]}}[],
 *     people?: {id: string, avatar: string, label?: string, script?: string, visits?: string[]}[]},
 *   game: {seed: string | number, maxRepos: number, playerActions?: boolean, economy?: boolean | {budget?: number, maxAic?: number, maxDailyAic?: number, build?: number}, map: {grid: string, ring: number,
 *     townHall?: "village" | "city" | "capital", growTownHall?: boolean}, features?: Partial<Record<keyof typeof RepoTown.features, boolean>>,
 *     simulation?: {meetings?: object[], [option: string]: unknown}, debt?: boolean | object, production?: object, weather?: boolean | object},
 *   links: boolean, islands: boolean,
 *   playbookState?: ReturnType<ReturnType<typeof RepoTown.createWorld>["playbooks"]["save"]>
 * }} LevelConfig
 * @typedef {{name: string, target: number, label?: string}} Goal
 * @typedef {{stats?: {label: string, value: string | number}[], explanations?: string[]}} Report
 * @typedef {{label: string, progress?: string, title?: string, text?: string, hint?: string, directions?: string, criteria?: string[]}} ChallengeAction
 * @typedef {{id: string, goal: string, icon: keyof import("./engine/modules/octicons.js").OCTICONS,
 *   kind?: "tutorial" | "challenge", playerMerge?: boolean,
 *   challenge?: import("./challenge-definition.js").Challenge,
 *   requires?: string[], features: Feature[], events?: LevelEvent[], brief: string, changes: string,
 *   reviewCriteria?: string[], adds?: {runs?: {id: string, workflow: object, status: string}[], agents?: object[]},
 *   townbyte?: {head: string}, inherits?: string,
 *   metric: Goal, config: LevelConfig}} Level
 * @typedef {ReturnType<typeof RepoTown.createWorld>} World
 * @typedef {ReturnType<typeof createLevels>[number]} PlayableLevel
 * @typedef {{action?: () => ChallengeAction, snapshot?: () => object, end?: () => void, report?: () => Report, mentor?: (input: string) => string}} ChallengeController
 */
export const guide = catalog.guide;

registerMetric("pullsMerged", world => {
  let count = 0;
  world.on("pull:merged", ({ by }) => { if (by === "You") count++; });
  return () => count;
});
registerChallenge("review-gauntlet", reviewGauntletChallenge, validateReviewGauntletConfig);
for (const [name, read] of Object.entries(reviewGauntletMetrics)) registerMetric(name, read);
registerChallenge("crew", crewChallenge, validateCrewConfig);
for (const [name, read] of Object.entries(crewMetrics)) registerMetric(name, read);

/** Read a campaign manifest or an individual contribution draft without launching a world. */
export function readCampaign(input) {
  if (input?.version !== 1) throw new Error(`Unsupported campaign version: ${input?.version}; expected 1`);
  if (!Array.isArray(input.contributes)) throw new Error("Campaign contributes must be an array");
  return input.contributes.map((entry, index) => {
    const { id, point, level } = entry ?? {};
    if (typeof id !== "string" || !/^[a-z][a-z0-9-]*$/.test(id))
      throw new Error(`Campaign contributes[${index}].id must be a lowercase slug starting with a letter`);
    if (point !== "campaign.levels") throw new Error(`Level ${id}: point must be campaign.levels`);
    if (!level || typeof level !== "object" || Array.isArray(level)) throw new Error(`Level ${id}: level must be an object`);
    if (!Object.hasOwn(OCTICONS, level.icon)) throw new Error(`Level ${id}: level.icon must be a supported Octicon`);
    const { townbyte, config, ...fields } = level;
    const definition = /** @type {Level} */ ({ ...fields, id, config });
    if (townbyte !== undefined) {
      function source(key) {
        const name = townbyte?.[key], sources = input.sources ?? {};
        const lines = typeof name === "string" && Object.hasOwn(sources, name) ? sources[name] : null;
        if (!Array.isArray(lines) || !lines.every(line => typeof line === "string"))
          throw new Error(`Level ${id}: level.townbyte.${key} must name a source in the manifest`);
        return lines.join("\n");
      }
      const branch = { files: [{ path: "main.tb", content: source("base") }] };
      definition.config = { ...config, data: { ...config?.data, branch } };
      definition.townbyte = { head: source("head") };
    }
    return definition;
  });
}

export const levels = readCampaign(catalog);

// Keep the running world's configuration and attempt intact. Validate the entire
// edit before changing any lesson, including those reached via hash navigation.
export function updateTutorialCopy(campaign, next) {
  const structure = data => JSON.stringify(data, (key, value) => key === "level"
    ? { ...value, goal: undefined, brief: undefined, changes: undefined, reviewCriteria: undefined } : value);
  if (structure(next) !== structure(catalog)) throw new Error("Campaign structure changed; use a page reload.");
  const text = value => typeof value === "string" && value.trim().length > 0;
  const copy = next.contributes.map(({ id, level: { goal, brief, changes, reviewCriteria } }) => {
    if (![goal, brief, changes].every(text) || reviewCriteria !== undefined &&
        !(Array.isArray(reviewCriteria) && reviewCriteria.every(text))) throw new Error(`Invalid lesson text for ${id}`);
    return { goal, brief, changes, reviewCriteria };
  });
  campaign.forEach((level, index) => Object.assign(level, copy[index]));
}

/** Run one attempt independently of the saved completion count, including on replays.
 * @param {ReturnType<typeof createLevels>[number]} level
 * @param {{ keyboardHints?: () => boolean, onEvidence?: (input: object) => void }} [options]
 */
export function playLevel(level, world, refresh, options = {}) {
  const mastery = createMastery({ onRecord: world.replay ? undefined : options.onEvidence });
  if (level.kind === "challenge") return playChallenge(level, world, refresh, mastery);
  return playTutorial(level, world, refresh, options, mastery);
}

/** @param {PlayableLevel} level @param {World} world @param {() => void} refresh */
function playChallenge(level, world, refresh, mastery) {
  const { days, controller } = level.challenge;
  const start = world.time;
  let requested = false, result;
  const custom = controllers.get(controller)?.({ world, level, refresh, mastery, finish: () => { requested = true; } });
  const observations = observeChallenge(world, level);
  const { progress } = observations;
  const day = () => Math.min(days ?? Infinity, Math.floor((world.time - start + 1e-8) / DAY) + 1);
  let lastDay = day(), lastGoals = progress(), lastHint = observations.action?.()?.hint;
  const off = world.onStep(() => {
    if (requested || days !== undefined && world.time - start + 1e-8 >= days * DAY) {
      off();
      world.stopClock();
      custom?.end?.();
      const goals = progress(), { value: score } = goals[0];
      const qualifies = goals.slice(1).every(goal => goal.value >= goal.target);
      const met = qualifies && score >= goals[0].target;
      const report = structuredClone(custom?.report?.() ?? {});
      const stats = observations.stats();
      if (stats.length) report.stats = [...(report.stats ?? []), ...stats];
      observations.stop();
      const { best, record } = level.saveResult(score, met, qualifies);
      result = { goals, score, met, qualifies, best, record, ...report };
      refresh();
      return;
    }
    if (world.frame % Math.ceil(1 / world.game.step) !== 0) return;
    const nextDay = day(), goals = progress(), hint = observations.action?.()?.hint;
    if (nextDay === lastDay && goals.every((goal, index) => goal.value === lastGoals[index].value) && hint === lastHint) return;
    lastDay = nextDay;
    lastGoals = goals;
    lastHint = hint;
    refresh();
  });
  const action = () => result ? null : observations.action?.() ?? custom?.action?.() ??
    { label: "Challenge in progress", directions: level.changes };
  return {
    action, mentor: custom?.mentor, index: 0, busy: false, canBuild: () => false, choose: () => false, played() {},
    get result() { return result; },
    get day() { return day(); },
    get score() { return result?.score ?? lastGoals[0].value; },
    get goals() { return result?.goals ?? lastGoals; },
    snapshot() {
      return { ...custom?.snapshot?.(), id: level.id, index: 0, step: result ? "complete" : "challenge",
        action: action()?.label ?? null, day: day(), score: result?.score ?? progress()[0].value, result };
    },
  };
}

/** @param {PlayableLevel} level */
function playTutorial(level, world, refresh, options, mastery) {
  const { keyboardHints = () => false } = options;
  let index = -1, lot, issue, agentId, pull, reviewing = false;
  const enter = keyLabel("Enter");
  const press = (pointer, keys) => keyboardHints() ? keys : pointer;
  const step = () => level.events[index];
  const pages = level.pages;
  const canBuild = tile => !issue && (step() === "tile" || step() === "task") && tile?.district === "issue";
  world.on("level:briefed", ({ from }) => {
    if (from !== guide.id || index !== -1) return;
    index = 0;
    refresh();
  });
  world.emit("level:start", {
    goal: `Can you ${level.goal[0].toLowerCase()}${level.goal.slice(1)}?`,
    hint: press("Choose an outlined tile to draft an issue.", "Choose an outlined tile or press B to draft an issue."),
  });
  world.on("issue:filed", ({ id, by }) => {
    if (step() !== "task" || issue || !lot || by !== "You") return;
    const placed = world.plan.lots.get(id);
    if (placed?.x !== lot.x || placed.z !== lot.z) return;
    issue = id;
    if (world.model.byId.get(id)?.body?.trim()) mastery.record({ activity: "file", target: id, domain: "tutorial",
      tick: world.frame, difficulty: 1, attempt: 0, assistance: "guide", success: true, consequence: "guided-issue-filed" });
    refresh();
  });
  world.on("issue:edited", ({ id }) => {
    if (step() === "task" && issue === id) refresh();
  });
  world.on("entity:removed", ({ id }) => {
    if (id !== issue || pull) return;
    issue = null;
    refresh();
  });
  world.on("agent:assigned", ({ id, issue: source, engine }) => {
    if (step() !== "task" || source !== issue || engine !== "copilot") return;
    agentId = id;
    index++;
    refresh();
    if (!level.townbyte) return;
    const agent = world.npc(id);
    if (agent) agent.memory.files = [
      { path: "main.tb", content: level.townbyte.head },
      ...(world.model.branch.files ?? []).filter(file => file.path !== "main.tb"),
    ];
  });
  world.on("agent:left", ({ id }) => {
    if (id !== agentId || pull) return;
    // Closing or reassigning the issue can send Copilot home before a PR is ready.
    agentId = null;
    index = level.events.indexOf("task");
    refresh();
  });
  world.on("pull:ready", ({ id }) => {
    const pr = world.model.byId.get(id);
    if (!issue || pull || pr?.closes !== issue || pr.author !== "copilot" || pr.state !== "open") return;
    pull = id;
    if (step() === "guide-merge") world.emit("level:review", { id, issue });
    refresh();
  });
  world.on("pull:reviewed", ({ id, by, verdict }) => {
    if (id !== pull || by !== "You" || !["review", "guide-merge"].includes(step())) return;
    const pr = world.model.byId.get(id);
    if (pr?.state !== "open" || pr.review !== verdict) return;
    if (verdict === "approved" && !reviewing) {
      reviewing = true;
      world.emit("level:review", { id, issue });
    } else if (verdict === "changes") reviewing = false;
    refresh();
  });
  function finish() {
    level.record("pullsMerged");
    index = level.complete ? level.events.length : 0;
    lot = issue = agentId = pull = null;
    reviewing = false;
    refresh();
  }
  world.on("pull:merged", ({ id, by }) => {
    if (!pull || id !== pull || by !== guide.label || !(reviewing || step() === "guide-merge")) return;
    const pr = world.model.byId.get(id);
    if (pr?.state !== "merged" || pr.closes !== issue || pr.author !== "copilot") return;
    if (level.adds) {
      const state = RepoTown.toState(world.model);
      for (const kind of ["runs", "agents"]) if (level.adds[kind]) state[kind].push(...level.adds[kind]);
      world.update(state);
    }
    index++;
    reviewing = false;
    if (step()) refresh();
    else finish();
  });
  for (const event of ["actions:dispatched", "actions:completed"]) world.on(event, ({ id }) => {
    if (step() === "play-pages" && id === pages.id) refresh();
  });
  function action() {
    if (index < 0) return { label: `Meet ${guide.label}`, mona: { say: `Hi, I'm ${guide.label}! I'm on my way to Town Hall…` } };
    if (!step()) return null;
    if (step() === "tile" || step() === "task") {
      const item = world.model.byId.get(issue);
      const draft = press("Choose an outlined tile to open the issue draft.", "Choose an outlined tile or press B to open the issue draft.");
      const edit = press("Open the issue plot.", `Select the issue plot and press ${enter}.`);
      if (item?.state === "closed") return {
        label: "Reopen the issue", title: item.label, text: level.brief, hint: edit,
        directions: "Choose Reopen issue. If Copilot is still assigned, reopening starts the task again.",
      };
      return {
        label: step() === "tile" ? "Choose a tile" : "Assign work to Copilot",
        canDraft: !item,
        title: item?.label ?? level.goal, text: level.brief, hint: item ? edit : draft,
        directions: `Under Assignee, choose Copilot. Check the description, then choose ${item ? "Save issue" : "File issue"}.`,
        ...(step() === "task" && lot && !item && { mona: { say: "Great spot! Under Assignee, choose Copilot, then choose File issue." } }),
      };
    }
    if (!pull) return { label: "Copilot is working…", mona: { say: "Copilot is working on your issue. I'll tell you when its pull request is ready." } };
    // The Buildings and PRs pickers open below the top-left counters, so the guide steps aside while the player uses them.
    if (step() === "play-main") return {
      label: "Play main in Town Hall", title: level.goal, text: `${guide.label} merged the pull request.`,
      hint: `Open ${world.plan.lots.get(RepoTown.HALL).hall.name} in the center of town.`,
      directions: "Check the merged game on main in the Simulator tab.", mona: { at: "bottom-left" },
    };
    if (step() === "play-pages") {
      const run = world.model.byId.get(pages.id);
      if (run.state === "failure") return {
        label: "Retry Pages deployment", title: run.label, text: "The Pages workflow failed.",
        hint: press("Open the Actions factory.", `Select the Actions factory and press ${enter}.`), directions: "Choose Run workflow to try publishing again.",
      };
      if (!world.model.entities.some(e => e.kind === "deployment" && e.run === run.id && e.files)) {
        return { label: "Deploying to GitHub Pages…", mona: { say: "The Pages workflow is deploying the game…" } };
      }
      return {
        label: "Play on GitHub Pages", title: run.label, text: "The Pages workflow published the game.",
        hint: `Open the GitHub Pages airport, or select the Actions factory, press ${enter} and choose its deployment.`,
        directions: "Check the published game in the Simulator tab.",
      };
    }
    if (reviewing) return { label: `${guide.label} is merging…`, mona: { say: "Thanks for reviewing! I'm merging it now…" } };
    if (step() === "guide-merge" && world.model.byId.get(pull).review !== "changes") {
      return { label: `${guide.label} is reviewing…`, mona: { say: "Copilot's pull request is ready. I'm reviewing it now…" } };
    }
    return {
      label: "Review pull request", title: world.model.byId.get(pull).label, text: level.changes,
      criteria: level.reviewCriteria,
      hint: press("Open the PR building beside the issue plot.",
        `Open the PR building beside the issue plot, or choose it from PRs and press ${enter} if needed.`),
      directions: `${level.townbyte ? "Try Simulator and inspect Files. " : ""}Choose Review changes. If the change meets the goal, select Approve, then Submit review. ${guide.label} will merge it.`,
      mona: { at: "bottom-left" },
    };
  }
  return {
    action, canBuild,
    result: null, day: null, score: null,
    snapshot() {
      return { id: level.id, index, ...mastery.snapshot(), step: index < 0 ? "briefing" : step() ?? "complete",
        action: action()?.label ?? null, issue: issue ?? null, pull: pull ?? null };
    },
    get index() { return index; },
    get chosenLot() { return lot; },
    get busy() {
      const current = action();
      return !!current && !current.directions;
    },
    discardDraft() {
      if (step() !== "task" || issue || !lot) return;
      lot = null;
      if (level.events[index - 1] === "tile") index--;
      refresh();
    },
    choose(tile) {
      const free = lotAt(world.plan, tile.x, tile.z);
      if (!canBuild(free)) return false;
      lot = free;
      if (step() === "tile") index++;
      refresh();
      return { title: level.goal, body: level.brief };
    },
    played(item) {
      if (step() === "play-main" && item.id === RepoTown.HALL && item.sourceRevision === world.model.branch.sourceRevision ||
          step() === "play-pages" && item.kind === "deployment" && item.run === pages.id) finish();
    },
  };
}

/**
 * @param {Level[]} definitions
 * @param {{localStorage: Pick<Storage, "getItem" | "setItem">}} host
 */
export function createLevels(definitions, host = window) {
  const byId = new Map();
  return definitions.map((definition, index) => {
    const { id, requires = [], metric, events = ["task", "review"] } = definition;
    if (!id || byId.has(id)) throw new Error(`Missing or duplicate level id: ${id}`);
    const challenge = definition.kind === "challenge";
    if (challenge) {
      validateChallenge(definition);
    } else if ((definition.kind !== undefined && definition.kind !== "tutorial") || metric.name !== "pullsMerged") {
      throw new Error(`Invalid tutorial metric for level ${id}`);
    } else if (!Number.isSafeInteger(metric.target) || metric.target < 1) {
      throw new Error(`Invalid target for level ${id}`);
    }
    const task = events?.[0] === "tile" ? 1 : 0;
    const preview = events?.[task + 2];
    const pages = definition.adds?.runs?.find(run => deploysPages(RepoTown.defineActions(run.workflow)));
    if (!challenge && (!Array.isArray(events) || events.length !== task + (preview ? 3 : 2) || events[task] !== "task" ||
        !["review", "guide-merge"].includes(events[task + 1]) ||
        preview && (!definition.townbyte || !["play-main", "play-pages"].includes(preview)))) {
      throw new Error(`Invalid event sequence for level ${id}`);
    }
    if (preview === "play-pages") {
      const triggers = pages && RepoTown.defineActions(pages.workflow).on;
      if (!triggers?.includes("push") || !triggers.includes("workflow_dispatch")) {
        throw new Error(`Level ${id} needs a Pages workflow with push and manual dispatch`);
      }
    }
    // Only earlier levels can be prerequisites, so a chain can never lock itself.
    if (!Array.isArray(requires)) throw new Error(`Level ${id}: level.requires must be an array of earlier level IDs`);
    const prerequisites = requires.map(required => {
      if (!byId.has(required)) throw new Error(`Level ${id} requires an earlier level: ${required}`);
      return byId.get(required);
    });
    const key = `repotown-level:${id}`;
    const resultKey = challenge ? challengeStorageKey(definition) : null;
    let count = 0;
    let best = null, cleared = false;
    try {
      if (challenge) {
        const saved = JSON.parse(host.localStorage.getItem(resultKey));
        if (Number.isFinite(saved?.best)) best = saved.best;
        cleared = saved?.cleared === true;
      } else {
        const saved = Number(host.localStorage.getItem(key));
        if (Number.isSafeInteger(saved) && saved > 0) count = Math.min(saved, metric.target);
      }
    } catch (error) {
      console.warn("Could not load RepoTown level progress", error);
    }
    /** @param {Feature} feature */
    const enabled = feature => feature === "clover"
      ? definition.config.game.features?.clover ?? true
      : definition.features.includes(feature);
    if (!challenge && (!enabled("task") || !enabled("merge"))) {
      throw new Error(`Level ${id} requires task and merge features`);
    }
    const { map } = definition.config.game;
    const inherited = definition.inherits && byId.get(definition.inherits);
    if (definition.inherits && !inherited) throw new Error(`Level ${id} inherits an earlier level: ${definition.inherits}`);
    const { data } = definition.config;
    const seeded = {};
    for (const kind of ["runs", "agents"]) {
      const entries = [...(inherited?.config.data[kind] ?? []), ...(inherited?.adds?.[kind] ?? []), ...(data[kind] ?? [])];
      if (entries.length) seeded[kind] = entries;
    }
    const published = seeded.runs?.find(run => run.status === "success" && deploysPages(RepoTown.defineActions(run.workflow)));
    if (published) seeded.deployments = [{ id: "deployment-github-pages", environment: "github-pages", status: "success", run: published.id }];
    const people = (data.people ?? []).filter(person => person.id !== guide.id);
    const featureCount = new Set(definition.features).size;
    const townHall = map?.townHall ?? (featureCount <= 2 ? "village" : featureCount <= 4 ? "city" : "capital");
    const switches = definition.config.game.features;
    const level = {
      ...definition, events: challenge ? [] : events, pages, number: index + 1, enabled,
      config: {
        ...definition.config, issues: (challenge ? switches?.issues : undefined) ?? enabled("issues"),
        editor: (challenge ? switches?.editor ?? enabled("editor") : enabled("editor")) ||
          ((challenge ? switches?.npcEditor : undefined) ?? enabled("npcEditor")),
        data: { ...data, ...seeded, people: challenge ? people : [guide, ...people] },
        sessions: (challenge ? switches?.sessions : undefined) ?? enabled("sessions"),
        minimap: (challenge ? switches?.minimap : undefined) ?? enabled("minimap"),
        merge: challenge && definition.playerMerge === true,
        // Tutorials teach assigning work to Copilot: the issue permit omits labels, the debt strategy and absent residents.
        ...(!challenge && {
          issueFields: { labels: false, strategy: false },
          issueAssignees: [["copilot", "Copilot"], ...people.map(person => [person.id, person.label ?? person.id])],
        }),
        game: {
          ...definition.config.game,
          ...(!challenge && { simulation: { ...definition.config.game.simulation, meetings: [], cafeteria: false } }),
          map: { ...map, ...(!map?.growTownHall && { townHall }) },
          features: {
            ...Object.fromEntries(Object.keys(RepoTown.features).map(key => [key, false])),
            issues: enabled("task") || enabled("issues"), pulls: enabled("merge"),
            runs: !!definition.adds?.runs || !!seeded.runs, agents: !!definition.adds?.agents || !!seeded.agents || enabled("sessions"),
            deployments: !!pages || !!published,
            people: enabled("task"),
            editor: enabled("editor"), npcEditor: enabled("npcEditor"), sessions: enabled("sessions"), minimap: enabled("minimap"),
            clover: enabled("clover"), sound: true, motion: true,
            ...(challenge && switches),
          },
        },
      },
      get blockedBy() { return prerequisites.find(level => !level.complete); },
      get count() { return challenge ? best ?? 0 : count; },
      get best() { return best; },
      get complete() { return (challenge ? cleared : count >= metric.target) && !this.blockedBy; },
      saveResult(score, met, qualifies) {
        const record = best === null || score > best;
        if (!challenge || this.blockedBy || !qualifies) return { best, record: false };
        if (record) best = score;
        cleared ||= met;
        try {
          host.localStorage.setItem(resultKey, JSON.stringify({ best, cleared }));
        } catch (error) {
          console.warn("Could not save RepoTown challenge result", error);
        }
        return { best, record };
      },
      record(name) {
        if (challenge || this.blockedBy || this.complete || name !== metric.name) return false;
        count++;
        try {
          host.localStorage.setItem(key, String(count));
        } catch (error) {
          console.warn("Could not save RepoTown level progress", error);
        }

        return true;
      },
    };
    if (challenge) {
      try {
        RepoTown.defineGame(level.config.game);
      } catch (error) {
        throw new Error(`Level ${id}: level.config.${error.message.replace(/^RepoTown: /, "")}`, { cause: error });
      }
      try {
        normalize(level.config.data);
      } catch (error) {
        throw new Error(`Level ${id}: level.config.data: ${error.message.replace(/^RepoTown: /, "")}`, { cause: error });
      }
    }
    byId.set(id, level);
    return level;
  });
}

/** @param {Level} level */
export function challengeStorageKey(level) {
  return `repotown-challenge:${JSON.stringify([level.id, level.config.game.seed])}`;
}
