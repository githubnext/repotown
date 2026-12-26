import RepoTown from "../../engine/city.js";
import { random } from "../../engine/modules/util.js";
import { startRound } from "../../orchestrator.js";
import { balanceConfig, balanceTown, startPolicy } from "./balance-town.js";

export function organizationTown(seed, { team = 4, budget = 180 }) {
  if (![2, 4, 8].includes(team)) throw new Error("Choose a team of 2, 4 or 8");
  const { data, game } = balanceTown(seed);
  const people = [...data.people, ...data.people.map(p => ({ ...p, id: `${p.id}-2` }))].slice(0, team);
  return { data: { ...data, people }, game: { ...game, economy: { budget } }, playbooks: [] };
}

export function startOrganizationPolicy(world, options, treatment = undefined) {
  const { policy, attention, competence, risk, cost, horizon, automation, load = 1, supervise = true, weeks = 2 } = options;
  if (![1, 2].includes(load) || ![2, 4].includes(weeks) || !Number.isInteger(attention) || attention < 1 || attention > 600)
    throw new Error("Invalid workload, horizon or attention interval");
  const arrivals = Array.from({ length: weeks / 2 }, () => balanceConfig.arrivals.map(n => n * load)).flat();
  const config = { ...balanceConfig, arrivals };
  if (["manual", "delegated", "automated"].includes(policy)) return startPolicy(world, { policy, delay: attention }, config);
  const baseline = policy === "idle" || policy === "random";
  if (!baseline && (!["novice", "reactive", "quality", "cost", "enthusiast", "reliability", "manager", "expert"].includes(policy) ||
    ![competence, risk, cost, automation].every(x => Number.isInteger(x) && x >= 0 && x <= 100) ||
    !Number.isInteger(horizon) || horizon < 1 || horizon > 28)) throw new Error("Invalid player profile");
  const round = treatment?.round ?? startRound(world, config);
  const rng = random(JSON.stringify(["player", world.game.seed]));
  const choice = random(JSON.stringify(["decisions", world.game.seed]));
  const team = world.model.people.map(p => p.id), split = team.length / 2;
  const assign = (id, residents) => world.playbooks.enable(RepoTown.playbooks.find(b => b.id === `town.${id}`), residents);
  const replied = new Set(), seen = new Map();
  const stop = world.on("workflow:delivered", e => { if (e.output === "add-comment") replied.add(e.target); });
  let next = 1, factory, review = false, repair = false, testing = false;
  function decide() {
    if (policy === "idle" || !baseline && !treatment?.act && 100 * choice() >= (treatment?.competence() ?? competence)) return;
    const plan = treatment?.plan?.();
    const { byId, entities } = world.model;
    const pulls = entities.filter(e => e.kind === "pull" && e.closes);
    const opening = byId.get("guide-fix")?.state === "open";
    const open = pulls.filter(p => p.state === "open");
    const red = open.some(p => p.checks === "failure" || p.review === "changes");
    const random = policy === "random";
    const actions = [];
    if (!opening || random) {
      const delegate = horizon > 1 || open.length >= 2;
      if (!testing && (plan?.test ?? (random || risk < 50 && cost < 90 || policy === "enthusiast")))
        actions.push(["test", () => { world.addActions(null, { by: "You" }); testing = true; }]);
      if (!review && (plan?.delegate ?? (random || delegate && policy !== "novice")))
        actions.push(["delegate", () => { assign("review", policy === "manager" ? team : team.slice(0, split)); review = true; }]);
      if (!repair && (random || red || review && risk < 60))
        actions.push(["repair", () => { assign("repair", policy === "reliability" ? team : team.slice(split)); repair = true; }]);
      if (!factory && (plan?.automate ?? (random || automation > cost && horizon >= 3)) && world.economy().wallet >= world.game.economy.build)
        actions.push(["automate", () => {
          factory = world.addWorkflow({ on: "issues", outputs: horizon >= 6 ? ["add-labels", "add-comment"] : ["add-labels"] });
        }]);
      if (factory && !byId.get(factory).workflow.outputs.includes("add-comment") &&
        entities.some(e => e.kind === "issue" && e.body?.includes("reply")))
        actions.push(["adapt", () => world.setWorkflow(factory, { on: "issues", outputs: ["add-labels", "add-comment"] })]);
    }
    for (const p of pulls) {
      const issue = byId.get(p.closes);
      if (!issue) continue;
      if (!seen.has(issue.id)) seen.set(issue.id, world.frame);
      // Allow couriers time to arrive before intervening. Never inspect pending run quotes or latent defects.
      const fallback = !factory || random || (plan?.supervise ?? (supervise && risk < 70)) &&
        world.frame - seen.get(issue.id) >= (plan?.wait ?? 180);
      if (fallback && !issue.labels.length)
        actions.push(["label", () => world.editIssue(issue.id, { labels: [issue.id === "welcome" ? "documentation" : "enhancement"] }, "You"), issue.id]);
      if (fallback && issue.body?.includes("reply") && !replied.has(issue.id))
        actions.push(["reply", () => { if (world.comment(issue.id, "Thanks for contributing!", "You")) replied.add(issue.id); }, issue.id]);
      if (p.state !== "open" || review && !random && !(plan?.intervene ?? (policy === "reactive"))) continue;
      if (p.stack.ready) actions.push(["merge", () => world.merge(p.id, "You"), p.id]);
      else if (p.review !== "approved" && p.checks !== "failure") actions.push(["approve", () => world.approve(p.id, "You"), p.id]);
    }
    if (!actions.length) return;
    const [action, execute, target] = actions[random ? Math.floor(choice() * actions.length) : 0];
    if (!treatment?.act || treatment.act(action, target)) execute();
  }
  const off = world.onStep(() => {
    if (world.frame === arrivals.length * 600) {
      off();
      world.stopClock();
      stop();
      round.end();
    } else if (world.frame === next) {
      next += attention + Math.floor(rng() * attention / 4);
      decide();
    }
  });
  return round;
}
