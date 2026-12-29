import { createPortfolio } from "../../engine/modules/portfolio.js";
import { random } from "../../engine/modules/util.js";
import { assign, population } from "./coordination-tax-model.js";

export function enterprise(seed, options, intake = undefined) {
  const { base = 2, borrowed = 0, service = 1, staff = "local", approvals = 1, upkeep = false,
    changeAt = 24, increaseTo, requireReviews, strategy = "priority", shift = 8, automate = true } = options;
  const people = population(seed, random);
  if (intake) {
    const repos = ["platform", "api", "web", "mobile"];
    people.objectives = [];
    people.work = intake.map(({ id, repo, at }, i) => {
      if (!repos.includes(repo)) throw new Error("Conditional intake requires a mapped portfolio repository");
      return { id, repo, at, actor: `${repo}-${i % 3}`, effort: 2, priority: 1, skill: repo };
    });
  } else {
    const next = population(`${seed}:second-shift`, random);
    for (const task of next.work.filter(w => w.id.includes("-task-")))
      people.work.push({ ...task, id: `next-${task.id}`, at: 24 + task.at });
  }
  if (!intake && upkeep) {
    // Workflow upkeep competes for the same author, reviews and runners as delivery.
    for (const repo of ["api", "platform"]) {
      const task = { id: `upkeep-${repo}`, at: 2, repo, ci: service,
        actor: `${repo}-0`, effort: 2, priority: 10, skill: repo, maintenance: true };
      people.work.push(task);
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
  const world = createPortfolio(config);
  function step() {
    if (world.time === changeAt && increaseTo != null) world.command({ kind: "organization", id: "studio",
      org: "studio", by: "platform-0", patch: { runners: increaseTo + borrowed } });
    if (world.time === changeAt && requireReviews != null) world.command({ kind: "organization", id: "studio",
      org: "studio", by: "platform-0", patch: { approvals: requireReviews } });
    world.step();
  }
  function read() {
    const { events, pools } = world.snapshot();
    const count = type => events.filter(e => e.type === type).length;
    return { completed: count("complete"), arrived: count("arrive"), reviews: count("approve"),
      runnerHours: pools[0].service, wait: pools[0].wait, unfinished: count("arrive") - count("complete") };
  }
  return { world, step, read };
}
