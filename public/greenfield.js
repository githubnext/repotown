// Greenfield: start from an empty repository and grow it into a published, starred TownByte game. Milestones are
// read from the repository the player builds, never awarded by script: the first merge on main, a passing push check
// on main, a successful GitHub Pages deployment, a team and a release of a green, deployed main.
import { registerChallenge, registerMetric } from "./challenge-registry.js";
import { DAY } from "./engine/modules/economy.js";
import { isPages } from "./engine/modules/deployments.js";
import catalog from "./engine/modules/levels.contributes.json" with { type: "json" };

const tracked = new WeakMap();
const mainGame = model => model.branch.files?.find(file => file.path === "main.tb")?.content ?? null;
const pagesLive = model => model.entities.some(e => e.kind === "deployment" && isPages(e.environment) && e.state === "success" && e.sourceRevision);
const CHECKS = ["build", "test", "pytest", "go-test", "playwright", "lint"];
const ciWorkflows = model => model.entities.filter(e => e.kind === "run" && e.workflow.on.includes("push") &&
  e.workflow.jobs.some(job => job.steps.some(step => CHECKS.includes(step))));
const teamSize = model => model.people.filter(p => !["stargazer", "coder", "agent", "guide"].includes(p.script) && p.avatar !== "copilot").length +
  model.entities.filter(e => e.kind === "agent").length;

/** Records the world time of each milestone the first time the repository reaches it. */
function milestones(world) {
  if (tracked.has(world)) return tracked.get(world);
  const reached = {};
  const mark = name => { reached[name] ??= world.time; };
  world.on("pull:merged", ({ by }) => {
    if (by === "You" && mainGame(world.model) != null) mark("firstMerge");
  });
  world.on("actions:completed", ({ id, conclusion }) => {
    if (conclusion === "success" && world.model.branch.state === "success" && ciWorkflows(world.model).some(run => run.id === id)) mark("ciGreen");
    if (pagesLive(world.model)) mark("deployed");
  });
  world.on("release:published", () => {
    if (world.model.branch.state === "success" && pagesLive(world.model)) mark("released");
  });
  world.onStep(() => { if (teamSize(world.model) > 0) mark("team"); });
  const state = { reached, start: world.time };
  tracked.set(world, state);
  return state;
}

for (const name of ["firstMerge", "ciGreen", "deployed", "team", "released"]) {
  registerMetric(name, world => {
    const { reached } = milestones(world);
    return () => Number(reached[name] !== undefined);
  });
}
registerMetric("stars", world => () => world.model.stars ?? 0);

const roadmapOf = level => level.challenge.config.roadmap.map(name => {
  const lines = catalog.sources[name];
  if (!lines) throw new Error(`Unknown TownByte source: ${name}`);
  return lines.join("\n");
});

function validateGreenfieldConfig(config) {
  if (Object.keys(config).some(key => key !== "roadmap") ||
      !Array.isArray(config.roadmap) || !config.roadmap.length ||
      config.roadmap.some(name => typeof name !== "string" || !Object.hasOwn(catalog.sources, name)) ||
      new Set(config.roadmap).size !== config.roadmap.length) {
    throw new Error("roadmap must list unique TownByte source names");
  }
}

registerChallenge("greenfield", ({ world, level }) => {
  const { reached, start } = milestones(world);
  const roadmap = roadmapOf(level);
  const day = time => Math.floor((time - start) / DAY) + 1;
  // Copilot implements the next stage of the game's roadmap after the version on main, starting with the scaffold.
  world.on("agent:assigned", ({ id, engine }) => {
    if (engine !== "copilot" || !roadmap.length) return;
    const agent = world.npc(id), current = mainGame(world.model);
    const next = roadmap[Math.min(roadmap.indexOf(current) + 1, roadmap.length - 1)];
    if (agent) agent.memory.files = [
      { path: "main.tb", content: next },
      ...(world.model.branch.files ?? []).filter(file => file.path !== "main.tb"),
    ];
  });
  const openWork = kind => world.model.entities.find(e => e.kind === kind && ["open", "draft"].includes(e.state));
  function action() {
    const { model } = world;
    if (!reached.firstMerge) {
      const pull = model.entities.find(e => e.kind === "pull" && e.state === "open" && e.author === "copilot");
      if (pull) return { label: "Review and merge", title: pull.label, text: "Copilot's pull request is ready.",
        hint: "Open the PR building.", directions: "Try Simulator, choose Review changes, Approve, then Merge pull request." };
      if (openWork("pull") || openWork("issue")?.assignee === "copilot") return { label: "Copilot is working…", title: "Initial commit",
        text: "Copilot is scaffolding the game on a draft pull request." };
      return { label: "File issue #1", title: "Initial commit", text: "Ask Copilot to scaffold a TownByte game. Visitors give you stars when they play it on GitHub Pages without errors.",
        hint: "Choose an empty lot and choose Issue.", directions: "Title it Scaffold the game, under Assignee choose Copilot, then choose File issue." };
    }
    if (!ciWorkflows(model).length) return { label: "Make it testable", title: "Add CI",
      text: "Commit a GitHub Actions workflow that runs on push.", hint: "Choose an empty lot and choose Actions workflow.",
      directions: "Keep the push trigger and the build and test jobs. Committing it runs the workflow on main." };
    if (model.branch.state === "failure") return { label: "Main is red", title: "Fix main",
      text: "A check failed on main. It stays red until a later run passes.", hint: "Open the Actions factory.",
      directions: "Choose Run workflow to rerun it, or merge a fix." };
    if (!reached.ciGreen) return { label: "Waiting for CI…", title: "Make it testable", text: "Main's checks are running." };
    if (!reached.deployed) return { label: "Ship it", title: "Deploy to GitHub Pages",
      text: "Publish the game on Pages. Each visitor can star it once if it runs without errors.", hint: "Open the Actions crafting table.",
      directions: "Add the deploy job (Deploy Pages step) to a push workflow, then merge or run it." };
    if (!reached.team) return { label: "Grow a team", title: "Hire help",
      text: "Visitors are arriving. Add an agentic workflow or hire a resident.", hint: "Choose an empty lot and choose Agentic workflow.",
      directions: "Or open Town Hall, choose Team and hire a resident with a playbook." };
    if (!reached.released) return { label: "Cut a release", title: "Release v1.0",
      text: "Release once main is green and the site is deployed.", hint: "Open Town Hall.",
      directions: "Enter a tag such as v1.0 and choose Create release." };
    return { label: "Keep shipping", title: "Earn stars", text: "Each visitor stars the first version they play without errors. Your own star doesn't count.",
      hint: "Give visitors time to play on GitHub Pages.", directions: "If the game crashes, merge a fix and deploy it to Pages so visitors can try again." };
  }
  return {
    action,
    snapshot: () => ({ milestones: Object.fromEntries(Object.entries(reached).map(([name, time]) => [name, day(time)])) }),
    report() {
      const { model } = world, economy = world.economy();
      const merged = model.entities.filter(e => e.kind === "pull" && e.state === "merged").length;
      return {
        stats: [
          { label: "Days to release", value: reached.released === undefined ? "Not released" : day(reached.released) },
          { label: "Credits per merged PR", value: economy && merged ? Math.round(economy.spent / merged) : "—" },
          { label: "Skyline", value: `${model.entities.filter(e => e.kind !== "hall").length} buildings` },
        ],
        explanations: Object.entries(reached).sort((a, b) => a[1] - b[1])
          .map(([name, time]) => `Day ${day(time)}: ${MILESTONES[name]}`),
      };
    },
  };
}, validateGreenfieldConfig);

const MILESTONES = { firstMerge: "first commit merged", ciGreen: "main passed CI", deployed: "game published on GitHub Pages",
  team: "team grew", released: "first release launched" };
