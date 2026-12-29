import { shuffled } from "./experiment-statistics.js";
import { linesForRegions } from "./playbooks/coding.js";
import { draw } from "./playbooks/manifest.js";

const domains = [["ui", "api", "a11y"], ["db", "release", "ops"], ["ci", "test"]];
const proficiency = ["experienced", "practiced", "practiced", "practiced", "learning"];
const series = (length, fn) => Array.from({ length }, (_, i) => fn(i));

export function roster(index, names, { population, seeds }) {
  const { exclusiveReposPerTeam, developersPerTeam } = population;
  const ids = [index * 2 + 1, index * 2 + 2].map(i => `t${i}`);
  const repos = names.map((name, i) => {
    const side = Math.floor(i / exclusiveReposPerTeam), skills = domains[side];
    return { name, teams: side === 2 ? ids : [ids[side]], domain: skills[i % skills.length] };
  });
  const developers = {}, people = [];
  const teams = ids.map((id, side) => {
    const staff = series(developersPerTeam, i => `d${(index * 2 + side) * developersPerTeam + i + 1}`);
    for (const [i, owner] of staff.entries()) {
      const skills = Object.fromEntries([...domains[side], ...domains[2]].map(d => [d, 68 + draw(27, seeds.roster, owner, d)]));
      developers[owner] = { team: id, skills, proficiency: proficiency[i], riskAversion: 1 + draw(2, seeds.roster, owner, "risk"),
        switchCost: draw(3, seeds.roster, owner, "switch"), sessionLimit: 0 };
      people.push({ id: owner, avatar: i % 2 ? "ducky" : "mona", script: "idle" });
    }
    return { id, repos: repos.filter(r => r.teams.includes(id)).map(r => r.name), staff };
  });
  return { index, repos, teams, developers, people };
}

// Draw all demand before any decisions. Repository-specific regions can collide
// within a shared repository but not across unrelated ones on the same board.
export function intake(g, seed, { population, schedule }) {
  const repos = new Map(g.repos.map(r => [r.name, r]));
  const pulls = [], work = [], batches = schedule.intakeHours.map(at => ({ at, issues: [] }));
  function make(name, team, at, authorId) {
    const repo = repos.get(name), slug = name.split("/")[1], id = `${authorId ? "p" : "i"}-${slug}-${work.length}`;
    const size = draw(100, seed, id, "size"), rank = draw(100, seed, id, "priority");
    const regions = series(size < 70 ? 1 : size < 94 ? 2 : 4, i => `${slug}-${i}`);
    const priority = rank < 45 ? "maintenance" : rank < 90 ? "ux" : "security";
    const item = { id, repo: name, work: { domain: repo.domain, priority, regions, requireCI: true, ...(authorId && { authorId }) } };
    work.push({ id, at, team: team.id, shared: repo.teams.length === 2, opening: !!authorId, item });
    return item;
  }
  for (const [side, team] of g.teams.entries()) {
    const exclusive = population.exclusiveReposPerTeam;
    const own = shuffled(team.repos.slice(0, exclusive), `${seed}/${side}/carry`);
    for (const [i, author] of team.staff.entries()) {
      const repo = i === team.staff.length - 1 ? team.repos[exclusive + side] : own[i];
      const pull = make(repo, team, 0, author);
      pulls.push({ ...pull, size: linesForRegions(pull.work.regions.length) });
    }
    for (let week = 0; week < 2; week++) {
      const pass = shuffled(team.repos, `${seed}/${side}/pass/${week}`);
      for (const [i, repo] of pass.entries()) {
        const batch = batches[week * 5 + Math.floor(i / 2)];
        batch.issues.push(make(repo, team, batch.at));
      }
    }
  }
  for (const batch of batches) batch.issues = shuffled(batch.issues, `${seed}/sort/${batch.at}`);
  return { work, pulls, batches };
}
