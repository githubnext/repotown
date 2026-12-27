import { DOMAINS, STARTERS, draw } from "../../engine/modules/playbooks/manifest.js";

const staff = ["ada", "bea", "cam", "dev"];
const regions = ["menu", "forms", "search", "editor"];
const policies = ["delivery", "mentor", "expert", "distribute", "document", "fast", "reputation", "random",
  "human", "ai", "incident", "remediation"];

export function demand(seed, day, load) {
  if (day % 7 >= 5) return [];
  return Array.from({ length: load }, (_, i) => {
    const id = `task-${day}-${i}`, region = regions[draw(regions.length, "resilience-demand", seed, id)];
    return { id, title: `Improve ${region} · ${day + 1}.${i + 1}`, work: { domain: "ui", regions: [region] } };
  });
}

export function communityResilienceTown(seed, config) {
  const { policy, load = 2, halfLifeDays = 90, growth } = config;
  if (!policies.includes(policy) || !Number.isInteger(load) || load < 1 || load > 6) throw new Error("Invalid resilience scenario");
  const observations = [];
  const report = (hour, outcome) => ({ hour, outcome, observers: staff, agent: "copilot", task: "ui",
    work: "editor regression", revision: 1, severity: 1, attribution: 1, credibility: 1 });
  if (["incident", "remediation"].includes(policy)) observations.push(report(168, "incident"));
  if (policy === "remediation") observations.push(report(240, "remediation"));
  const reviewerPolicy = ["expert", "distribute", "random", "reputation"].includes(policy) ? policy : "board";
  const playbooks = ["review", "repair", "code", "delegate"].map(name => {
    const manifest = structuredClone(STARTERS.find(b => b.id === `town.${name}`));
    const rule = manifest.contributes.find(row => row.rule).rule;
    if (name === "review" && policy === "fast") rule.stewardship = { prefer: "unanswered" };
    if (name === "review" && policy === "mentor") rule.stewardship = { action: "mentor", everyDays: 2 };
    if (name === "code" && policy === "document") rule.stewardship = { action: "document", everyDays: 3 };
    return { manifest, developers: name === "delegate" ? ["dev"] : staff };
  });
  return {
    data: { name: "demo/resilience", host: false,
      people: staff.map((id, i) => ({ id, avatar: i % 2 ? "mona" : "ducky", script: "idle" })),
      issues: demand(seed, 0, load), runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }] },
    game: { game: "town", seed, step: .25, simulation: {
      organization: { maintainers: ["ada", "bea"], halfLifeDays, exitPerTenThousand: config.exitPerTenThousand ?? 0, dormantDays: 10 },
      community: { pullsPerWeek: growth ? 24 : 6, patienceHours: 72, newcomerPercent: 60 },
      reviewerPolicy, meetings: [], weeklyCoins: 110, flakePercent: 0, repair: { defectDensity: 7 },
      developers: Object.fromEntries(staff.map((id, i) => [id, { skills: Object.fromEntries(DOMAINS.map(domain =>
        [domain, domain === "ui" ? i ? 62 + draw(19, seed, id) : 94 : 55 + draw(26, seed, id, domain)])) }])),
      aiTrust: { domains: ["ui"], observations, sharing: 0, verificationMinutes: 30 },
    } }, playbooks,
  };
}

export function advanceResilience(town, world, seed, config, index, advance = () => {
  for (let tick = 0; tick < 80; tick++) world.step();
}) {
  const issues = demand(seed, index, config.load ?? 2);
  if (index && issues.length) {
    const data = town.toState(world.model);
    data.issues.push(...issues);
    world.update(data);
  }
  const board = world.playbooks;
  if (config.departure && index === 14) {
    const mass = a => a.skills.reduce((n, s) => n + s.value, 0);
    const [owner] = board.organization().actors.filter(a => a.maintainer).sort((a, b) => mass(b) - mass(a));
    board.intervene("depart", owner.id);
  }
  if (["human", "ai"].includes(config.policy) && (index === 0 || index === 7)) {
    const path = board.organization().components[0].path;
    if (!index) board.intervene("document", "ada", { path });
    else if (config.policy === "ai") board.intervene("ai-onboard", "dev", { path });
    else board.intervene("mentor", "ada", { path, recipient: "dev" });
  }
  advance();
  if (world.errors.length || board.room().now !== 32400 + (index + 1) * 86400)
    throw new Error(world.errors[0]?.message ?? "Missed resilience cutoff");
  return issues.map(issue => issue.work.regions[0]);
}
