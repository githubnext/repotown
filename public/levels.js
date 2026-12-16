import RepoTown from "./engine/city.js";
import { keyLabel } from "./engine/modules/dom.js";
import { lotAt } from "./engine/modules/layout.js";
import { deploysPages } from "./engine/modules/actions.js";
import { OCTICONS } from "./engine/modules/octicons.js";
import catalog from "./engine/modules/levels.contributes.json" with { type: "json" };

/**
 * @typedef {"task" | "merge" | "issues" | "sessions" | "editor" | "npcEditor" | "minimap" | "clover"} Feature
 * @typedef {"tile" | "task" | "review" | "guide-merge" | "play-main" | "play-pages"} LevelEvent
 * @typedef {{
 *   data: {name: string, host: boolean, branch?: {files: {path: string, content: string}[]},
 *     people?: {id: string, avatar: string, label?: string, script?: string, visits?: string[]}[]},
 *   game: {seed: string, maxRepos: number, economy: boolean, map: {grid: string, ring: number,
 *     townHall?: "village" | "city" | "capital"}, features?: {clover?: boolean},
 *     simulation?: {meetings?: object[]}},
 *   links: boolean, islands: boolean,
 *   playbookState?: ReturnType<ReturnType<typeof RepoTown.createWorld>["playbooks"]["save"]>
 * }} LevelConfig
 * @typedef {{id: string, goal: string, icon: keyof import("./engine/modules/octicons.js").OCTICONS,
 *   requires?: string[], features: Feature[], events?: LevelEvent[], brief: string, changes: string,
 *   reviewCriteria?: string[], adds?: {runs?: {id: string, workflow: object, status: string}[], agents?: object[]},
 *   townbyte?: {head: string}, inherits?: string,
 *   metric: {name: "pullsMerged", target: number}, config: LevelConfig}} Level
 */
export const guide = catalog.guide;

const sources = new Map(Object.entries(catalog.sources).map(([name, lines]) => [name, lines.join("\n")]));
function source(name) {
  if (!sources.has(name)) throw new Error(`Unknown TownByte source: ${name}`);
  return sources.get(name);
}

if (catalog.version !== 1) throw new Error(`Unsupported campaign version: ${catalog.version}`);
export const levels = catalog.contributes.map(({ id, point, level }) => {
  if (point !== "campaign.levels" || !Object.hasOwn(OCTICONS, level.icon) || level.metric.name !== "pullsMerged") {
    throw new Error(`Invalid campaign contribution: ${id}`);
  }
  const { townbyte, config, ...fields } = level;
  const definition = /** @type {Level} */ ({ ...fields, id, config });
  if (townbyte) {
    const branch = { files: [{ path: "main.tb", content: source(townbyte.base) }] };
    definition.config = { ...config, data: { ...config.data, branch } };
    definition.townbyte = { head: source(townbyte.head) };
  }
  return definition;
});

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
 * @param {{ keyboardHints?: () => boolean }} [options] Mention keyboard shortcuts in hints when this returns true.
 */
export function playLevel(level, world, refresh, options = {}) {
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
        title: item?.label ?? level.goal, text: level.brief, hint: item ? edit : draft,
        directions: `Under Assignee, choose Copilot. Check the description, then choose ${item ? "Save issue" : "File issue"}.`,
        ...(step() === "task" && !item && { mona: { say: "Great spot! Under Assignee, choose Copilot, then choose File issue." } }),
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
    snapshot() {
      return { id: level.id, index, step: index < 0 ? "briefing" : step() ?? "complete",
        action: action()?.label ?? null, issue: issue ?? null, pull: pull ?? null };
    },
    get index() { return index; },
    get busy() {
      const current = action();
      return !!current && !current.directions;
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
    if (!Number.isSafeInteger(metric.target) || metric.target < 1) throw new Error(`Invalid target for level ${id}`);
    const task = events?.[0] === "tile" ? 1 : 0;
    const preview = events?.[task + 2];
    const pages = definition.adds?.runs?.find(run => deploysPages(RepoTown.defineActions(run.workflow)));
    if (!Array.isArray(events) || events.length !== task + (preview ? 3 : 2) || events[task] !== "task" ||
        !["review", "guide-merge"].includes(events[task + 1]) ||
        preview && (!definition.townbyte || !["play-main", "play-pages"].includes(preview))) {
      throw new Error(`Invalid event sequence for level ${id}`);
    }
    if (preview === "play-pages") {
      const triggers = pages && RepoTown.defineActions(pages.workflow).on;
      if (!triggers?.includes("push") || !triggers.includes("workflow_dispatch")) {
        throw new Error(`Level ${id} needs a Pages workflow with push and manual dispatch`);
      }
    }
    // Only earlier levels can be prerequisites, so a chain can never lock itself.
    const prerequisites = requires.map(required => {
      if (!byId.has(required)) throw new Error(`Level ${id} requires an earlier level: ${required}`);
      return byId.get(required);
    });
    const key = `repotown-level:${id}`;
    let count = 0;
    try {
      const saved = Number(host.localStorage.getItem(key));
      if (Number.isSafeInteger(saved) && saved > 0) count = Math.min(saved, metric.target);
    } catch (error) {
      console.warn("Could not load RepoTown level progress", error);
    }
    /** @param {Feature} feature */
    const enabled = feature => feature === "clover"
      ? definition.config.game.features?.clover ?? true
      : definition.features.includes(feature);
    if (metric.name === "pullsMerged" && (!enabled("task") || !enabled("merge"))) {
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
    const level = {
      ...definition, events, pages, number: index + 1, enabled,
      config: {
        ...definition.config, issues: enabled("issues"), editor: enabled("editor") || enabled("npcEditor"),
        data: { ...data, ...seeded, people: [guide, ...people] },
        sessions: enabled("sessions"), minimap: enabled("minimap"),
        // The guide reviews and merges lesson pull requests, so players approve but never merge them.
        merge: false,
        game: {
          ...definition.config.game,
          simulation: { ...definition.config.game.simulation, meetings: [] },
          map: { ...map, townHall },
          features: {
            ...Object.fromEntries(Object.keys(RepoTown.features).map(key => [key, false])),
            issues: enabled("task") || enabled("issues"), pulls: enabled("merge"),
            runs: !!definition.adds?.runs || !!seeded.runs, agents: !!definition.adds?.agents || !!seeded.agents || enabled("sessions"),
            deployments: !!pages || !!published,
            people: enabled("task"),
            editor: enabled("editor"), npcEditor: enabled("npcEditor"), sessions: enabled("sessions"), minimap: enabled("minimap"),
            clover: enabled("clover"), sound: true, motion: true,
          },
        },
      },
      get blockedBy() { return prerequisites.find(level => !level.complete); },
      get count() { return count; },
      get complete() { return count >= metric.target && !this.blockedBy; },
      record(name) {
        if (this.blockedBy || this.complete || name !== metric.name) return false;
        count++;
        try {
          host.localStorage.setItem(key, String(count));
        } catch (error) {
          console.warn("Could not save RepoTown level progress", error);
        }
        return true;
      },
    };
    byId.set(id, level);
    return level;
  });
}
