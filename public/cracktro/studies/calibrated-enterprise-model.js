import { createPortfolio } from "../../engine/modules/portfolio.js";
import { random } from "../../engine/modules/util.js";
import { assign, population } from "./coordination-tax-model.js";

export const DAY = 24;
export const WEEK = 7 * DAY;

export function enterprise(seed, options, intake = undefined, horizon = WEEK + DAY) {
  const { base = 2, borrowed = 0, service = 1, staff = "local", approvals = 1, upkeep = false,
    changeAt = WEEK, increaseTo, requireReviews, strategy = "priority", shift = 8, automate = true } = options;
  const people = population(seed, random);
  if (intake) {
    const repos = ["platform", "api", "web", "mobile"];
    people.objectives = [];
    people.work = intake.map(({ id, repo, at }, i) => {
      if (!repos.includes(repo)) throw new Error("Conditional intake requires a mapped portfolio repository");
      return { id, repo, at, actor: `${repo}-${i % 3}`, effort: 2, priority: 1, skill: repo };
    });
  } else {
    // Only routine intake repeats. Never reset the portfolio or drain its backlog at midnight.
    for (let day = 0; day * DAY < horizon; day++) {
      if (day) {
        const next = population(`${seed}:day:${day}`, random);
        for (const task of next.work.filter(w => w.id.includes("-task-")))
          people.work.push({ ...task, id: `day-${day}-${task.id}`, at: day * DAY + task.at });
      }
      if (upkeep) for (const repo of ["api", "platform"]) {
        const task = { id: `upkeep-${repo}-${day}`, at: day * DAY + 2, repo, ci: service,
          actor: `${repo}-0`, effort: 2, priority: 10, skill: repo, maintenance: true };
        people.work.push(task);
      }
    }
  }
  const config = assign(people, { staff, strategy, approvals, runners: base + borrowed, automate });
  const scoped = (key, repo) => options[key + repo[0].toUpperCase() + repo.slice(1)];
  for (const repo of config.repositories) repo.approvals = scoped("approvals", repo.id) ?? approvals;
  for (const w of config.work) w.ci = scoped("service", w.repo) ?? service;
  for (const [i, actor] of config.actors.entries()) if (actor.id !== "bot") {
    const hours = scoped("shift", actor.skills[0]) ?? shift;
    actor.calendar = Array.from({ length: 12 }, (_, t) => (t + i % 4) % 12 < hours);
  }
  let arrived = 0, completed = 0, reviews = 0;
  const world = createPortfolio(config, null, {
    access() {},
    event({ type }) {
      if (type === "arrive") arrived++;
      if (type === "complete") completed++;
      if (type === "approve") reviews++;
    },
  });
  function step() {
    if (world.time === changeAt && increaseTo != null) world.command({ kind: "organization", id: "studio",
      org: "studio", by: "platform-0", patch: { runners: increaseTo + borrowed } });
    if (world.time === changeAt && requireReviews != null) world.command({ kind: "organization", id: "studio",
      org: "studio", by: "platform-0", patch: { approvals: requireReviews } });
    world.step();
  }
  function read() {
    const [pool] = world.report().pools;
    return { completed, arrived, reviews, runnerHours: pool.service, wait: pool.wait, unfinished: arrived - completed };
  }
  return { world, step, read };
}
