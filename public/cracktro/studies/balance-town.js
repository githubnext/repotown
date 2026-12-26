import RepoTown from "../../engine/city.js";
import { random } from "../../engine/modules/util.js";
import { createLevels, levels } from "../../levels.js";
import { startRound } from "../../orchestrator.js";

const [level] = createLevels(levels.filter(l => l.id === "orchestrator"), {
  localStorage: { getItem: () => null, setItem() { throw new Error("A study cannot save player progress"); } },
});
const config = level.challenge.config;
if (!Array.isArray(config.arrivals)) throw new Error("Missing gameplay arrivals");
export const balanceConfig = { ...config, arrivals: config.arrivals };

export function balanceTown(seed) {
  const { data, game } = level.config;
  return { data, game: { ...game, seed }, playbooks: [] };
}

// This player sees only the public town and its own actions, never the arrival tape or latent defects.
export function startPolicy(world, { policy, delay }, config = balanceConfig) {
  if (!["manual", "delegated", "automated"].includes(policy) || !Number.isInteger(delay) || delay < 1 || delay > 600)
    throw new Error("Expected a gameplay policy and a decision delay of 1–600 ticks");
  return player(world, policy, delay, undefined, config);
}

export function startLearner(world, { learner }) {
  if (!["novice", "improving", "experienced", "hinted", "dependent", "expert"].includes(learner))
    throw new Error("Unknown synthetic learner");
  return player(world, ["dependent", "expert"].includes(learner) ? "automated" : "manual", 90, learner);
}

function player(world, policy, delay, learner, config = balanceConfig) {
  const round = startRound(world, config);
  const rng = random(JSON.stringify(["player", world.game.seed]));
  const replied = new Set();
  const assign = (book, people) => world.playbooks.enable(RepoTown.playbooks.find(b => b.id === book), people);
  let workflow, next = 1;
  const team = world.model.people.map(p => p.id);
  const split = Math.ceil(team.length / 2);
  const setup = policy === "manual" ? [] : [
    () => assign("town.review", team.slice(0, split)),
    () => assign("town.repair", team.slice(split)),
  ];
  if (policy === "automated") setup.push(
    () => world.addActions(null, { by: "You" }),
    () => { workflow = world.addWorkflow({ on: "issues", outputs: ["add-labels"] }); },
  );
  function decide() {
    const { byId, entities } = world.model;
    const opening = learner !== "dependent" && byId.get("guide-fix")?.state === "open";
    if (opening && (learner === "novice" || learner === "improving")) {
      const guide = byId.get("welcome");
      if (!guide.labels.length) return world.editIssue(guide.id, { labels: ["bug"] }, "You");
      if (learner === "novice") {
        // Different edits on the same unresolved classification must not buy confidence.
        return world.editIssue(guide.id, { labels: [guide.labels.includes("bug") ? "enhancement" : "bug"] }, "You");
      }
      if (!guide.labels.includes("documentation")) return world.editIssue(guide.id, { labels: ["documentation"] }, "You");
    }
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
      if (!issue.labels.length) {
        if (learner === "hinted") round.hintIntake(issue.id);
        return world.editIssue(issue.id, { labels: [opening ? "documentation" : "enhancement"] }, "You");
      }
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
    if (world.frame === config.arrivals.length * 600) {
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
