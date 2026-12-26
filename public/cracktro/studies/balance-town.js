import RepoTown from "../../engine/city.js";
import { random } from "../../engine/modules/util.js";
import { createLevels, levels } from "../../levels.js";
import { startRound } from "../../orchestrator.js";

const [level] = createLevels(levels.filter(l => l.id === "orchestrator"), {
  localStorage: { getItem: () => null, setItem() { throw new Error("A study cannot save player progress"); } },
});
const { days, config } = level.challenge;

export function balanceTown(seed) {
  const { data, game } = level.config;
  return { data, game: { ...game, seed }, playbooks: [] };
}

// This player sees only the public town and its own actions, never the arrival tape or latent defects.
export function startPolicy(world, { policy, delay }) {
  if (!["manual", "delegated", "automated"].includes(policy) || !Number.isInteger(delay) || delay < 1 || delay > 600)
    throw new Error("Expected a gameplay policy and a decision delay of 1–600 ticks");
  const round = startRound(world, config);
  const rng = random(JSON.stringify(["player", world.game.seed]));
  const replied = new Set();
  const assign = (book, people) => world.playbooks.enable(RepoTown.playbooks.find(b => b.id === book), people);
  let workflow, next = 1;
  const setup = policy === "manual" ? [] : [
    () => assign("town.review", ["pip", "patch"]),
    () => assign("town.repair", ["beacon", "howl"]),
  ];
  if (policy === "automated") setup.push(
    () => world.addActions(null, { by: "You" }),
    () => { workflow = world.addWorkflow({ on: "issues", outputs: ["add-labels"] }); },
  );
  function decide() {
    const { byId, entities } = world.model;
    const opening = byId.get("guide-fix").state === "open";
    if (!opening && setup.length) return setup.shift()();
    if (!opening && workflow) {
      const spec = byId.get(workflow).workflow;
      if (!spec.outputs.includes("add-comment") && entities.some(e => e.kind === "issue" && e.body?.includes("reply")))
        world.setWorkflow(workflow, { ...spec, outputs: ["add-labels", "add-comment"] });
      return;
    }
    for (const pull of entities) {
      if (pull.kind !== "pull" || !pull.closes) continue;
      const issue = byId.get(pull.closes);
      if (!issue) continue;
      if (!issue.labels.length) return world.editIssue(issue.id, { labels: [opening ? "documentation" : "enhancement"] }, "You");
      if (issue.body?.includes("reply") && !replied.has(issue.id)) {
        if (world.comment(issue.id, "Thanks for the contribution!", "You")) replied.add(issue.id);
        return;
      }
      if ((opening || policy === "manual") && pull.state === "open") {
        if (pull.stack.ready) return world.merge(pull.id, "You");
        if (pull.review !== "approved") return world.approve(pull.id, "You");
      }
    }
  }
  const off = world.onStep(() => {
    if (world.frame === days * 600) {
      off();
      world.stopClock();
      round.end();
    } else if (world.frame === next) {
      next += delay + Math.floor(rng() * delay / 4);
      decide();
    }
  });
  return round;
}
