import RepoTown from "./engine/city.js";
import { lotAt } from "./engine/modules/layout.js";

const pages = {
  id: "pages", name: "Publish poems to Pages", status: "success",
  workflow: {
    on: ["push", "workflow_dispatch"],
    jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }],
    permissions: ["contents:read", "pages:write", "id-token:write"],
  },
};
const poet = {
  id: "poet", name: "Improve the poem generator", engine: "copilot",
  workflow: {
    on: "workflow_dispatch", outputs: ["create-pull-request"],
    prompt: "Compare sample poems. Propose a pull request that replaces repeated lines with fresh imagery and preserves the chosen theme.",
  },
};

/** @param {"village" | "city" | "capital"} [townHall] */
function town(grid, townHall) {
  return {
    data: { name: "octo/poem-generator", host: false },
    game: { seed: "poetry", maxRepos: 1, economy: false, map: { grid, ring: 0, townHall } },
    links: false, islands: false,
  };
}

/**
 * @typedef {"task" | "merge" | "issues" | "sessions" | "editor" | "npcEditor" | "minimap" | "clover"} Feature
 * @typedef {"tile" | "task" | "review" | "mona-merge"} LevelEvent
 * @typedef {ReturnType<typeof town> & {
 *   data: {people?: {id: string, avatar: string, label?: string, script?: string, visits?: string[]}[]},
 *   game: {features?: {clover?: boolean}},
 *   playbookState?: ReturnType<ReturnType<typeof RepoTown.createWorld>["playbooks"]["save"]>
 * }} LevelConfig
 * @typedef {{id: string, goal: string, icon: keyof import("./engine/modules/octicons.js").OCTICONS,
 *   requires?: string[], features: Feature[], events?: LevelEvent[], brief: string, changes: string,
 *   reviewCriteria?: string[], adds?: {runs?: object[], agents?: object[]},
 *   metric: {name: "pullsMerged", target: number}, config: LevelConfig}} Level
 */
/** @type {LevelEvent[]} */
const guided = ["tile", "task", "mona-merge"];
const mona = { id: "mona", avatar: "mona", label: "Mona", script: "guide" };

function validateEvents(id, events) {
  const task = events?.[0] === "tile" ? 1 : 0;
  if (!Array.isArray(events) || events.length !== task + 2 || events[task] !== "task" || !["review", "mona-merge"].includes(events[task + 1])) {
    throw new Error(`Invalid event sequence for level ${id}`);
  }
}

/** @type {Level[]} */
export const levels = [
  {
    id: "poem-generator", icon: "browser", goal: "Build a poem generator", features: ["task", "merge"],
    brief: "Build a web page where readers choose a theme and press Generate to get a new four-line poem.",
    changes: "The new page has a theme picker and a Generate button. Each click builds four lines from the selected theme.",
    reviewCriteria: [
      "The pull request closes the issue you assigned to Copilot.",
      "Readers can choose a theme and generate a four-line poem.",
    ],
    events: ["tile", "task", "review"], metric: { name: "pullsMerged", target: 1 }, config: town("Hi"),
  },
  {
    id: "pages-action", icon: "workflow", goal: "Add an Action for Pages", requires: ["poem-generator"], features: ["task", "merge"],
    brief: "Add an Action that publishes the poem generator to Pages on push or manual dispatch.",
    changes: "The Action builds the site, uploads it as an artifact and deploys it after the build succeeds.",
    adds: { runs: [pages] },
    events: guided, metric: { name: "pullsMerged", target: 1 }, config: town("Hir"),
  },
  {
    id: "poem-workflow", icon: "agent", goal: "Add an Agentic Workflow", requires: ["pages-action"], features: ["task", "merge"],
    brief: "Add an Agentic Workflow that samples poems and proposes a pull request to improve repetitive lines.",
    changes: "The new workflow compares poems and proposes fresh lines when it spots repetition.", adds: { agents: [poet] },
    events: guided, metric: { name: "pullsMerged", target: 1 }, config: town("aHi"),
  },
];

/** Run one attempt independently of the saved completion count, including on replays.
 * @param {ReturnType<typeof createLevels>[number]} level
 */
export function playLevel(level, world, refresh) {
  let index = -1, lot, issue, pull;
  const step = () => level.events[index];
  const canBuild = tile => (step() === "tile" || step() === "task") && tile?.district === "issue";
  world.on("level:briefed", ({ from }) => {
    if (from !== mona.id || index !== -1) return;
    index = 0;
    refresh();
  });
  world.emit("level:start", {
    goal: `Can you ${level.goal[0].toLowerCase()}${level.goal.slice(1)}?`,
    hint: level.events[0] === "tile" ? "You can build on any outlined tile." : "Check the task details before assigning it.",
  });
  world.on("pull:ready", ({ id }) => {
    const pr = world.model.byId.get(id);
    if (!issue || pull || pr?.closes !== issue || pr.author !== "copilot" || pr.state !== "open") return;
    pull = id;
    if (step() === "mona-merge") world.emit("level:review", { id, issue });
    refresh();
  });
  world.on("pull:merged", ({ id, by }) => {
    if (!pull || id !== pull || by !== (step() === "mona-merge" ? mona.label : "You")) return;
    const pr = world.model.byId.get(id);
    if (pr?.state !== "merged" || pr.closes !== issue || pr.author !== "copilot") return;
    if (level.adds) world.update({ ...RepoTown.toState(world.model), ...level.adds });
    level.record("pullsMerged");
    index = level.complete ? level.events.length : 0;
    lot = issue = pull = null;
    refresh();
  });
  function action() {
    if (index < 0) return { label: "Meet Mona" };
    if (!step()) return null;
    if (step() === "tile") return { label: "Choose a tile" };
    if (step() === "task") return {
      label: "Create agent task", title: level.goal, text: level.brief, submit: "Assign to Copilot",
      run() {
        if (step() !== "task") throw new Error("This task has already been assigned.");
        if (lot && !canBuild(lotAt(world.plan, lot.x, lot.z))) throw new Error("Choose another empty issue tile.");
        issue = world.fileIssue({ title: level.goal, body: level.brief, assignee: "copilot" }, "You", { lot });
        index++;
      },
    };
    if (!pull) return { label: "Copilot is working…" };
    if (step() === "mona-merge") return { label: "Mona is reviewing…" };
    return {
      label: "Review pull request", title: world.model.byId.get(pull).label, text: level.changes,
      criteria: level.reviewCriteria, submit: "Approve and merge",
      run() {
        if (!world.approve(pull, "You") || !world.merge(pull, "You")) throw new Error("This pull request is not ready to merge.");
      },
    };
  }
  return {
    action, canBuild,
    get index() { return index; },
    get busy() { return index < 0 || !!issue && (!pull || step() === "mona-merge"); },
    choose(tile) {
      const free = lotAt(world.plan, tile.x, tile.z);
      if (!canBuild(free)) return false;
      lot = free;
      if (step() === "tile") index++;
      refresh();
      return true;
    },
    selects(id) { return step() === "review" && !!pull && id === pull; },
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
    validateEvents(id, events);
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
    const { data } = definition.config;
    const people = (data.people ?? []).filter(person => person.id !== mona.id);
    const featureCount = new Set(definition.features).size;
    const townHall = map?.townHall ?? (featureCount <= 2 ? "village" : featureCount <= 4 ? "city" : "capital");
    const level = {
      ...definition, events, number: index + 1, enabled,
      config: {
        ...definition.config, issues: enabled("issues"), editor: enabled("editor") || enabled("npcEditor"),
        data: { ...data, people: [mona, ...people] },
        sessions: enabled("sessions"), minimap: enabled("minimap"),
        game: {
          ...definition.config.game,
          map: { ...map, townHall },
          features: {
            ...Object.fromEntries(Object.keys(RepoTown.features).map(key => [key, false])),
            issues: enabled("task") || enabled("issues"), pulls: enabled("merge"),
            runs: !!definition.adds?.runs, agents: !!definition.adds?.agents || enabled("sessions"),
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
