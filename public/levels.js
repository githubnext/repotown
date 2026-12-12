import RepoTown from "./engine/city.js";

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
    game: { seed: "poetry", speed: 2, maxRepos: 1, economy: false, map: { grid, ring: 0, townHall } },
    links: false, islands: false,
  };
}

/**
 * @typedef {"task" | "merge" | "issues" | "sessions" | "editor" | "minimap" | "clover"} Feature
 * @typedef {{id: string, goal: string, icon: keyof import("./engine/modules/octicons.js").OCTICONS,
 *   requires?: string[], features: Feature[], brief: string, changes: string, adds?: {runs?: object[], agents?: object[]},
 *   metric: {name: "pullsMerged", target: number}, config: ReturnType<typeof town>}} Level
 */
/** @type {Level[]} */
export const levels = [
  {
    id: "poem-generator", icon: "browser", goal: "Build a poem generator", features: ["task", "merge"],
    brief: "Build a web page where readers choose a theme and press Generate to get a new four-line poem.",
    changes: "The new page has a theme picker and a Generate button. Each click builds four lines from the selected theme.",
    metric: { name: "pullsMerged", target: 1 }, config: town("Hi"),
  },
  {
    id: "pages-action", icon: "workflow", goal: "Add an Action for Pages", requires: ["poem-generator"], features: ["task", "merge"],
    brief: "Add an Action that publishes the poem generator to Pages on push or manual dispatch.",
    changes: "The Action builds the site, uploads it as an artifact and deploys it after the build succeeds.",
    adds: { runs: [pages] },
    metric: { name: "pullsMerged", target: 1 }, config: town("Hir"),
  },
  {
    id: "poem-workflow", icon: "agent", goal: "Add an Agentic Workflow", requires: ["pages-action"], features: ["task", "merge"],
    brief: "Add an Agentic Workflow that samples poems and proposes a pull request to improve repetitive lines.",
    changes: poet.workflow.prompt, adds: { agents: [poet] },
    metric: { name: "pullsMerged", target: 1 }, config: town("aHi"),
  },
];

/** Run one attempt independently of the saved completion count, including on replays.
 * @param {ReturnType<typeof createLevels>[number]} level
 */
export function playLevel(level, world, refresh) {
  let issue, pull, done = false;
  world.on("pull:ready", ({ id }) => {
    const pr = world.model.byId.get(id);
    if (!issue || pull || pr?.closes !== issue || pr.author !== "copilot" || pr.state !== "open") return;
    pull = id;
    refresh();
  });
  function action() {
    if (done) return null;
    if (!issue) return {
      label: "Create agent task", title: level.goal, text: level.brief, submit: "Assign to Copilot",
      run(lot) {
        issue = world.fileIssue({ title: level.goal, body: level.brief, assignee: "copilot" }, "You", { lot });
      },
    };
    if (!pull) return { label: "Copilot is working…" };
    return {
      label: "Review pull request", title: world.model.byId.get(pull).label, text: level.changes, submit: "Approve and merge",
      run() {
        if (!world.approve(pull, "You") || !world.merge(pull, "You")) throw new Error("This pull request is not ready to merge.");
        world.editIssue(issue, { state: "closed", closeReason: "completed" }, "You");
        if (level.adds) world.update({ ...RepoTown.toState(world.model), ...level.adds });
        level.record("pullsMerged");
        done = level.complete;
        issue = pull = null;
      },
    };
  }
  return {
    action,
    get busy() { return !!issue && !pull; },
    canBuild(lot) { return !done && !issue && lot.district === "issue"; },
    selects(id) { return !!pull && id === pull; },
  };
}

/**
 * @param {Level[]} definitions
 * @param {{localStorage: Pick<Storage, "getItem" | "setItem">}} host
 */
export function createLevels(definitions, host = window) {
  const byId = new Map();
  return definitions.map((definition, index) => {
    const { id, requires = [], metric } = definition;
    if (!id || byId.has(id)) throw new Error(`Missing or duplicate level id: ${id}`);
    if (!Number.isSafeInteger(metric.target) || metric.target < 1) throw new Error(`Invalid target for level ${id}`);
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
    const enabled = feature => definition.features.includes(feature);
    if (metric.name === "pullsMerged" && (!enabled("task") || !enabled("merge"))) {
      throw new Error(`Level ${id} requires task and merge features`);
    }
    const { map } = definition.config.game;
    const featureCount = new Set(definition.features).size;
    const townHall = map?.townHall ?? (featureCount <= 2 ? "village" : featureCount <= 4 ? "city" : "capital");
    const level = {
      ...definition, number: index + 1, enabled,
      config: {
        ...definition.config, issues: enabled("issues"), editor: enabled("editor"),
        sessions: enabled("sessions"), minimap: enabled("minimap"),
        game: {
          ...definition.config.game,
          map: { ...map, townHall },
          features: {
            ...Object.fromEntries(Object.keys(RepoTown.features).map(key => [key, false])),
            issues: enabled("task") || enabled("issues"), pulls: enabled("merge"),
            runs: !!definition.adds?.runs, agents: !!definition.adds?.agents || enabled("sessions"),
            people: enabled("task"),
            editor: enabled("editor"), sessions: enabled("sessions"), minimap: enabled("minimap"),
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
