import { fail, isObject, random } from "./util.js";

const profiles = {
  startup:    { repos: 5,   people: 8,    orgs: 1, squad: 9, overlap: 80, coupling: 25, automation: 30, strategy: "priority" },
  product:    { repos: 16,  people: 48,  orgs: 1, squad: 6, overlap: 40, coupling: 55, automation: 65, strategy: "deadline" },
  enterprise: { repos: 750, people: 2250, orgs: 1, squad: 9, overlap: 15, coupling: 60, automation: 75, strategy: "priority" },
  foundation: { repos: 80,  people: 60,  orgs: 1, squad: 3, overlap: 65, coupling: 25, automation: 45, strategy: "round-robin" },
  platform:   { repos: 48,  people: 96,  orgs: 1, squad: 6, overlap: 50, coupling: 90, automation: 85, strategy: "expertise" },
  federated:  { repos: 120, people: 240, orgs: 4, squad: 7, overlap: 30, coupling: 65, automation: 70, strategy: "round-robin" },
  ai:         { repos: 30,  people: 24,  orgs: 1, squad: 4, overlap: 60, coupling: 45, automation: 98, strategy: "expertise" },
};
const domains = ["api", "data", "web", "mobile", "infra", "tools"];

function integer(value, min, max, field) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`${field} must be an integer in ${min}..${max}`);
  return value;
}

export function generatePortfolio(options = {}) {
  return generate(options, "synthetic");
}

// Only import population statistics. Never copy source labels, identities or work.
export function importPortfolio(summary, { seed = 1, archetype = "product" } = {}) {
  if (!isObject(summary)) fail("Expected aggregate portfolio counts");
  const repositories = integer(summary.repositories, 1, 50000, "repositories");
  const developers = integer(summary.developers, 1, 10000, "developers");
  const automation = integer(summary.automation, 0, 100, "automation");
  const coupling = integer(summary.coupling, 0, 100, "coupling");
  return generate({ seed, archetype, repositories, developers, automation, coupling }, "aggregate");
}

function generate(options, source) {
  let { seed = 1, archetype = "product", repositories: count, developers, automation, coupling } = options;
  if (typeof archetype !== "string" || !Object.hasOwn(profiles, archetype)) fail("Unknown portfolio archetype");
  integer(seed, 0, 0xffffffff, "seed");
  const profile = profiles[archetype];
  if (developers !== undefined) integer(developers, 1, 10000, "developers");
  if (count === undefined) count = developers === undefined ? profile.repos : Math.max(1, Math.round(developers * profile.repos / profile.people));
  integer(count, 1, 50000, "repositories");
  if (developers === undefined) developers = Math.min(10000, Math.max(1, Math.round(count * profile.people / profile.repos)));
  automation = integer(automation === undefined ? profile.automation : automation, 0, 100, "automation");
  coupling = integer(coupling === undefined ? profile.coupling : coupling, 0, 100, "coupling");
  const provenance = { version: 1, source, seed, archetype, repositories: count, developers, automation, coupling };
  const rng = random(seed);
  const roll = n => Math.floor(rng() * n);
  const organizations = [], teams = [], actors = [], repositories = [], work = [], objectives = [], workflows = [];
  const orgCount = Math.min(profile.orgs, count, developers);
  const cores = [];
  for (let i = 0; i < orgCount; i++) {
    const org = `org-${i + 1}`;
    const remaining = orgCount - i;
    const share = remaining === 1 ? 1 : (.7 + rng() * .6) / remaining;
    const split = n => Math.min(n - remaining + 1, Math.max(1, Math.round(n * share)));
    const people = split(developers - actors.length);
    const repos = split(count - repositories.length);
    const members = [], squads = [];
    const group = { id: org, members, owners: [], runners: Math.ceil(people * (1 + automation / 25) / 10), credits: 0 };
    organizations.push(group);
    while (members.length < people) {
      const skill = squads.length ? domains[roll(domains.length)] : "infra";
      const team = { id: `team-${teams.length + 1}`, org, grants: {}, members: [] };
      if (squads.length && archetype !== "startup" && archetype !== "foundation") {
        const parent = archetype === "enterprise" ? Math.floor((squads.length - 1) / 4) : 0;
        team.parent = squads[parent].team.id;
      }
      const size = Math.min(profile.squad - 1 + roll(3), people - members.length);
      for (let j = 0; j < size; j++) {
        const id = `actor-${actors.length + 1}`;
        const skills = [skill];
        if (roll(100) < profile.overlap) {
          const second = domains[roll(domains.length)];
          if (second !== skill) skills.push(second);
        }
        // Leave room for productive work after reconstructing context on rotation.
        const focus = profile.strategy === "round-robin" ? 3 : 0;
        actors.push({ id, skills, strategy: profile.strategy, focus });
        members.push(id);
        team.members.push(id);
      }
      if (squads.length && roll(100) < profile.overlap) team.members.push(squads.at(-1).team.members[0]);
      squads.push({ team, skill });
      teams.push(team);
    }
    group.owners.push(members[0]);
    const bot = { id: `maintenance-${org}`, kind: "app", installations: {} };
    if (archetype === "ai") {
      actors.push(bot);
      workflows.push({ id: `routine-${org}`, org, actor: bot.id, effort: 1 });
    }

    for (let j = 0; j < repos; j++) {
      const { team, skill } = squads[j % squads.length];
      const repo = `repo-${repositories.length + 1}`;
      // Policy comparisons must not resample other teams or their workloads.
      const workload = random(`${seed}:${repo}`);
      const draw = n => Math.floor(workload() * n);
      team.grants[repo] = "write";
      // Shared services and busy repositories attract more work and longer checks.
      const load = j === 0 ? 3 : 1 + Math.floor(3 * workload() ** 4);
      const automated = draw(100) < automation;
      const maturity = Math.floor(random(`${seed}:${repo}:age`)() * 100);
      const delegated = archetype === "ai" && automated;
      if (delegated) bot.installations[repo] = "write";
      repositories.push({ id: repo, org, approvals: 0, maturity, components: load * (1 + Math.floor(maturity / 10)),
        primaryTeam: team.id, service: j === 0, automated });
      const tasks = load + (archetype === "ai" && automated ? 2 : 0);
      const needs = [];
      for (let k = 0; k < tasks; k++) {
        const id = `work-${work.length + 1}`;
        const actor = team.members[draw(team.members.length)];
        const duration = load + draw(3);
        const ci = automated ? duration : 0;
        const item = {
          id, repo, actor, skill, candidates: team.members.slice(),
          ...(delegated && k >= load && { workflow: `routine-${org}`, reviewers: team.members.slice() }),
          effort: 1 + draw(automated ? 3 : 6), ci, at: draw(16), priority: load + draw(3),
        };
        if (profile.strategy === "deadline") item.deadline = item.at + 16 - item.priority;
        if (!k && work.length) {
          // Local consumers favor the shared service; federation roots can depend on peers.
          const dependency = j && draw(100) < 70 ? cores[i] : work[draw(work.length)].id;
          if (draw(100) < coupling) item.needs = [dependency];
        }
        if (!j && !k) cores.push(id);
        group.credits += delegated ? 10 : ci;
        work.push(item);
        needs.push(id);
      }
      objectives.push({ id: `objective-${objectives.length + 1}`, needs, value: load * 10 });
    }
  }
  return { seed, organizations, teams, actors, repositories, work, objectives, workflows, provenance };
}
