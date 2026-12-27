// Illustrative workload. Draw all demand before assigning permissions or scheduling any actions.
const repos = ["platform", "api", "web", "mobile"];
const org = "studio";
const graphs = {
  fan: [[], [0], [0], [0]],
  chain: [[], [0], [1], [2]],
  diamond: [[], [0], [0], [1, 2]],
};

export function population(seed, random, structure = "fan") {
  if (!Object.hasOwn(graphs, structure)) throw new Error("Unknown migration graph");
  const rng = random(seed);
  const draw = n => Math.floor(rng() * n);
  const actors = repos.flatMap(repo => [0, 1, 2].map(i => ({ id: `${repo}-${i}`, skills: [repo] })));
  const work = [], objectives = [];
  for (const [i, repo] of repos.entries()) {
    const home = () => actors[3 * i + draw(3)].id;
    for (let wave = 0; wave < 3; wave++) {
      work.push({
        id: `${repo}-migration-${wave}`, repo, actor: home(), at: wave * 4,
        needs: graphs[structure][i].map(j => `${repos[j]}-migration-${wave}`),
        priority: 8, effort: 2 + draw(4), ci: 1 + draw(2), skill: repo,
      });
    }
    const count = (i ? 4 : 8) + draw(4);
    for (let j = 0; j < count; j++) {
      work.push({ id: `${repo}-task-${j}`, repo, actor: home(), at: draw(15),
        priority: 1 + draw(6), effort: 1 + draw(5), ci: 1 + draw(3), skill: repo });
    }
  }
  work.push({ id: "outage", repo: "platform", actor: actors[draw(3)].id, incident: true,
    at: 6, effort: 3, priority: 12, ci: 2, skill: "platform" });
  for (let wave = 0; wave < 3; wave++) {
    objectives.push({ id: `release-${wave}`, needs: repos.map(repo => `${repo}-migration-${wave}`), value: 10 });
  }
  objectives.push({ id: "restore", needs: ["outage"], value: 5 });
  const app = { id: "bot", kind: "app", installations: Object.fromEntries(repos.map(id => [id, "write"])) };
  return { seed, actors: [...actors, app], work, objectives };
}

export function assign({ seed, actors, work, objectives }, {
  staff, strategy = "priority", review = "roster", switchCost = 1, runners = 4, approvals = 1,
  reserve = 0, focus = 0, automate = false, credits = 500,
}) {
  const members = actors.filter(a => a.kind !== "app").map(a => a.id);
  const home = repos.map((_, i) => members.slice(3 * i, 3 * i + 3));
  const leads = home.map(team => team[0]);
  function roster(i, job) {
    const local = home[i];
    switch (staff) {
      case "local": return local;
      case "pool": return members;
      case "pair": return local.concat(home[i ^ 1]);
      case "matrix": return [...new Set(local.concat(leads))];
      case "surge": return i ? local : members;
      case "incident": return job.incident ? members : local;
      default: throw new Error("Unknown staffing plan");
    }
  }
  const teams = repos.map(repo => ({ id: `team-${repo}`, org, members: [], grants: { [repo]: "write" } }));
  const jobs = work.map(job => {
    const i = repos.indexOf(job.repo), candidates = roster(i, job);
    const reviewers = review === "board" ? leads : review === "pool" ? members : candidates;
    const team = teams[i];
    team.members = [...new Set(team.members.concat(candidates, reviewers))];
    return { ...job, candidates, reviewers, ...(automate && job.id.includes("-task-") && { workflow: "routine" }) };
  });
  const allocation = Object.fromEntries(repos.map(id => [id, .25]));
  return {
    seed, switchCost, organizations: [{ id: org, members, owners: [members[0]], runners, credits }],
    actors: actors.map(a => a.kind === "app" ? a : { ...a, strategy, focus, ...(strategy === "fixed" && { allocation }) }),
    workflows: automate ? [{ id: "routine", org, actor: "bot", effort: 1, repositories: repos }] : [],
    teams, work: jobs, objectives,
    repositories: repos.map((id, i) => ({ id, org, owners: [teams[i].id], approvals, reserved: i ? 0 : reserve })),
  };
}

export function observe({ work, actors, pools, delivered, time }, objectives) {
  const total = (list, key) => list.reduce((n, item) => n + item[key], 0);
  const repositories = repos.map(id => {
    const tasks = work.filter(w => w.repo === id);
    const completed = tasks.filter(w => w.phase === "done").length;
    return { id, completed, unfinished: tasks.length - completed,
      blocked: total(tasks, "blocked"), reviewWait: total(tasks, "reviewWait"), queue: total(tasks, "queue") };
  });
  const incident = work.find(w => w.incident);
  const people = actors.filter(a => a.id !== "bot");
  return {
    completed: total(repositories, "completed"), unfinished: total(repositories, "unfinished"),
    value: total(objectives.filter(o => delivered.includes(o.id)), "value"), delivered: delivered.length,
    switches: total(people, "switches"), lost: total(people, "lost"), spent: total(people, "spent"),
    appSlots: actors.find(a => a.id === "bot").spent, failed: work.filter(w => w.phase === "failed").length,
    credits: total(pools, "spent"), wait: total(pools, "wait"), runnerSlots: total(pools, "service"),
    blocked: total(work, "blocked"), reviewWait: total(work, "reviewWait"), waiting: total(work, "waiting"),
    outage: Math.max(0, (incident.doneAt ?? time) - incident.at), restored: Number(incident.phase === "done"),
    repositories,
  };
}
