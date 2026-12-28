import { advisoryStep, assignCve, reviewDelay } from "../advisories.js";
import { DAY } from "../economy.js";
import { chargeCenter, remainingFunding as available } from "../enterprise.js";
import { enterprisePortfolio } from "../enterprise-example.js";
import { sum } from "../experiment-statistics.js";
import { fields, whole } from "../playbooks/manifest.js";
import { createProduction } from "../production.js";
import { createProvenance } from "../provenance.js";
import { fail, oneOf, random } from "../util.js";
import { researchMarket } from "./research-market.js";
import { resolveDependencies } from "./resolver.js";
import { responseDesk } from "./response.js";
import { revise } from "./security.js";

const topics = ["change", "component", "dependency", "infrastructure", "practice"];
const projects = [...enterprisePortfolio().repositories.map(r => `${r.org}/${r.id}`), "commons/anchor"];
const buyers = ["Harbor", "Port", "Market"];
const defaults = { program: "none", scope: "local", budget: 120, reward: 6, eligibility: 0,
  commitment: 3, delay: 3, disclosure: "coordinated", sponsors: 0, turnover: 3,
  changes: 2, researchers: 0, engineers: 0, agents: 0, maintainers: 0 };
const limits = { budget: 600, reward: 30, eligibility: 100, commitment: 14, delay: 30,
  sponsors: 2, turnover: 100, changes: 5, researchers: 3, engineers: 3, agents: 3, maintainers: 3 };
const product = id => ({ id, quality: 1, debt: 0, size: 1 });
const ratio = (n, d) => d ? n / d : -1;

export function marketPolicy(input) {
  fields(input, Object.keys(defaults), "market");
  const p = { ...defaults, ...input };
  oneOf(p.program, ["none", "internal", "periodic", "continuous", "fixed", "weighted", "hybrid"], "program");
  oneOf(p.scope, ["local", "application", "platform", "all"], "scope");
  oneOf(p.disclosure, ["coordinated", "private"], "disclosure");
  for (const [key, limit] of Object.entries(limits)) whole(p[key], 0, limit, key);
  if (p.sponsors && p.budget < 60) fail("Pooled funding requires a budget of at least 60 credits");
  return p;
}

export function conditionTraits(draw, id) {
  return { topic: topics[Math.floor(draw(id, "topic") * topics.length)],
    severity: 1 + Math.floor(4 * draw(id, "severity")), visibility: .2 + .8 * draw(id, "visibility"),
    persistence: 1 + Math.floor(4 * draw(id, "persistence")), effort: 1 + Math.floor(5 * draw(id, "effort")) };
}

// Common random numbers: the number and order of decisions cannot move intake.
function workload(draw, changes) {
  const rows = [];
  for (let day = 1; day <= 30; day++) {
    for (let slot = 0; slot < (day === 1 ? 10 : changes); slot++) {
      const id = `${day}.${slot}`;
      if (day > 1 && draw(id, "arrival") > .65) continue;
      const project = Math.floor(draw(id, "project") * projects.length);
      const users = buyers.map((_, i) => i && project !== 2 ? 0 : 20 + Math.floor(180 * draw(id, "users", i)));
      rows.push({ id, day, project, users, ...conditionTraits(draw, id) });
    }
  }
  return rows;
}

function funds(p) {
  const centers = buyers.slice(0, 2).map((id, i) => ({ id, actual: 0, committed: 0, costs: {},
    funding: i ? p.sponsors === 2 ? 30 : 0 : p.budget - (p.sponsors === 2 ? 30 : 0) +
      30 * (p.researchers + p.engineers + p.agents + p.maintainers) }));
  for (const [post, count] of Object.entries({ researchers: p.researchers, engineers: p.engineers,
    agents: p.agents, maintainers: p.maintainers })) chargeCenter(centers[0], post, count * 30);
  for (const center of centers.slice(0, p.sponsors)) chargeCenter(center, "sponsorship", 60 / p.sponsors);
  // A transfer to the cooperative isn't a second enterprise expense.
  const pool = { id: "Anchor", funding: p.sponsors ? 60 : 0, actual: 0, committed: 0, costs: {} };
  if (p.sponsors) chargeCenter(pool, "maintenance", 30);
  return { centers, pool };
}

const paidRoles = ["independent", "bounty"];
function board(p, day, sites, centers, pool) {
  const periodic = (day - 1) % 7 < 2;
  const roles = { none: [], internal: ["internal"], periodic: periodic ? ["professional", "consultancy"] : [],
    continuous: ["automated"], fixed: paidRoles, weighted: paidRoles,
    hybrid: [...paidRoles, "internal", "automated", ...periodic ? ["consultancy"] : []] };
  return sites.map((site, project) => {
    const shared = project === 2 && p.sponsors;
    const scoped = shared || p.scope === "all" || (p.scope === "local" ? project < 2 : site.repo.endsWith(`/${p.scope}`));
    const eligible = shared ? ["internal", "automated", ...paidRoles] : scoped ? roles[p.program] : [];
    const center = shared ? pool : centers[0];
    const reward = eligible.includes("bounty") ? p.reward : 0;
    const expectedReward = p.program === "weighted" ? reward * site.meanSeverity / 2.5 : reward;
    return { project, scoped, voluntary: p.scope === "local" && project === 2 && !shared,
      center, remaining: available(center), roles: eligible, program: eligible.length > 0,
      eligibility: p.eligibility / 100, competition: site.competition, reputation: site.reputation,
      topic: topics[(day + project) % topics.length], reward, expectedReward, validationChance: site.validationChance };
  });
}

export function securityMarketplace(seed, input = {}, horizon = 30) {
  whole(seed, 0, 0xffffffff, "seed");
  whole(horizon, 1, 30, "horizon");
  const p = marketPolicy(input);
  const draw = (...keys) => random(["market", seed, ...keys].join(":"))();
  const roster = researchMarket(draw, topics, p.turnover / 100, p.researchers);
  const { centers, pool } = funds(p);
  const sites = projects.map(repo => ({ repo, reputation: .7, effort: 0, competition: 0, awards: 0, fees: 0,
    meanSeverity: 2.5, validationChance: .8,
    production: createProduction({ seed, repository: repo, roster: ["release"], config: { baseline: 0 },
      initial: product("initial"), journal: false }) }));
  const intake = workload(draw, p.changes), log = createProvenance();
  const conditions = [], cases = new Map(), receipts = [], awards = [], visits = new Map();
  const clocks = { undiscoveredDays: 0, validationDays: 0, repairDays: 0, deploymentDays: 0, adoptionDays: 0 };
  const avoided = [0, 0, 0], upstreamAvoided = [0, 0, 0];
  let peakPending = 0;
  let day = 0, exposure = 0, customerDays = 0, busy = 0, capacity = 0, duplicates = 0, disputes = 0;
  let regressions = 0, incomplete = 0, invalid = 0, overlaps = 0, fast = 0, validations = 0;
  function record(type, subject, actor, data = {}) {
    const id = log.append({ at: day, type, subject, actor, ...data });
    const file = cases.get(subject);
    if (file) {
      file.trace.push({ day, type, actor });
      if (type === "inspection") file.inspection = id;
    }
    return id;
  }
  function introduce(traits, parent = null) {
    const origin = record(parent ? "regression" : "introduced", traits.id, "change", {
      repo: projects[traits.project], parents: parent ? [parent] : [] });
    conditions.push({ ...traits, traits, origin, remaining: traits.effort, stage: "undiscoveredDays", attempts: 0,
      observers: new Set(), adopted: [false, false, false] });
  }
  function rate(site, change) {
    site.reputation = revise(site, { reputation: change }).reputation;
  }
  function validate(subject, actor, result, triage) {
    const file = cases.get(subject), c = file.condition;
    const report = file.reports.find(r => r.actor === actor);
    const site = sites[file.project];
    const prompt = day - report.day <= p.commitment;
    const accepted = result.finding === "concern" && !file.validated;
    const parents = [triage, result.id];
    if (accepted) {
      file.validated = day;
      site.meanSeverity = .8 * site.meanSeverity + .2 * c.severity;
      c.stage = "repairDays";
      c.priority = record("prioritized", subject, "maintainer", { parents, severity: c.severity });
      advisoryStep(file.advisory, "accept").apply(file.advisory, day * DAY);
      if (c.severity >= 3 && p.disclosure !== "private") {
        advisoryStep(file.advisory, "requestCve").apply(file.advisory, day * DAY);
        file.request = record("CVE requested", subject, "maintainer", { parents: [c.priority] });
      }
      validations++;
      if (prompt) fast++;
    } else if (!c) {
      invalid++;
      if (file.advisory.state === "triage") advisoryStep(file.advisory, "close").apply(file.advisory, day * DAY);
    }
    const value = accepted && !report.fee ? Math.ceil(report.reward *
      (p.program === "weighted" ? c.severity / 2.5 : 1)) : 0;
    site.validationChance = .8 * site.validationChance + .2 * Number(accepted && prompt);
    const disputed = report.quality < draw("dispute", subject, actor) * .8 || value > available(file.center);
    if (disputed) {
      disputes++;
      record("disputed", subject, actor, { parents });
    }
    rate(site, !prompt || disputed ? -.18 : .08);
    roster.feedback(actor, file.project, c?.topic, accepted ? .3 : c ? 0 : -.2, !prompt || disputed ? -.4 : accepted ? .3 : -.1);
    if (value && value <= available(file.center)) {
      file.center.committed += value;
      awards.push({ actor, file, value, due: day + p.delay + (disputed ? 2 : 0),
        id: record("award", subject, "finance", { parents, value }) });
    }
  }
  function settle() {
    for (const a of awards) {
      if (a.paid || a.due > day) continue;
      a.paid = day;
      const { center, project, advisory } = a.file;
      center.committed -= a.value;
      chargeCenter(center, "rewards", a.value);
      sites[project].awards += a.value;
      rate(sites[project], day - a.file.validated > p.commitment ? -.12 : .15);
      record("paid", advisory.id, "finance", { parents: [a.id], value: a.value });
    }
  }
  const desk = responseDesk({ responders: Array.from({ length: 1 + p.engineers }, (_, i) => `engineer-${i}`),
    continuous: true, distributed: false, automated: false, threshold: 1, warning: "verified",
    record, inspect: subject => cases.get(subject).condition ? "concern" : "clear",
    notify: (subject, cause) => record("private-notice", subject, "desk", { parents: [cause] }),
    feedback: validate, autonomousContainment: true });

  function research() {
    const offers = board(p, day, sites, centers, pool);
    const shifts = roster.allocate(day, offers, (offer, person) => {
      if (person.fee && !person.retained) {
        chargeCenter(offer.center, "contracts", person.fee);
        sites[offer.project].fees += person.fee;
        for (const o of offers) o.remaining = available(o.center);
      }
    });
    for (const site of sites) site.competition = 0;
    for (const shift of shifts) {
      const { actor, project, specialty, expertise, quality } = shift;
      const site = sites[project], offer = offers[project];
      site.effort++;
      site.competition++;
      const visit = `${project}:${day}:${specialty}`;
      if (visits.has(visit)) overlaps++;
      else visits.set(visit, record("coverage", visit, actor, { repo: site.repo }));
      // Shared visibility shock, individual observation noise, one report per shift.
      const c = conditions.find(row => row.project === project && !row.file?.validated && !row.observers.has(actor) &&
        draw("coverage", row.id, day) < row.visibility &&
        draw("observation", row.id, day, actor) < expertise * (row.topic === specialty ? .8 : .24));
      if (!c && draw("noise", actor, day) >= .35 * (1 - quality)) continue;
      let file = c?.file;
      if (!file) {
        const id = `case-${cases.size + 1}`;
        file = { advisory: { id, state: "triage" }, center: offer.center, condition: c, project, trace: [], reports: [] };
        cases.set(id, file);
        if (c) {
          c.file = file;
          c.stage = "validationDays";
        }
      } else duplicates++;
      const subject = file.advisory.id;
      const cause = record("observation", subject, actor, { parents: c ? [c.origin] : [] });
      const origin = visits.get(visit);
      c?.observers.add(actor);
      file.reports.push({ ...shift, day });
      receipts.push({ subject, actor, project, day, role: shift.role, quality });
      desk.submit({ actor, subject, origin, cause, repo: site.repo, independent: true, confidence: quality });
    }
  }

  function repair() {
    const work = conditions.filter(c => c.stage === "repairDays")
      .sort((a, b) => b.severity - a.severity || a.file.validated - b.file.validated);
    const local = 2 + 2 * p.agents, upstream = 1 + 2 * p.maintainers + Number(!!p.sponsors);
    capacity += local + upstream;
    let left = local, shared = upstream;
    for (const c of work) {
      const hours = Math.min(c.remaining, c.project === 2 ? shared : left);
      if (!hours) continue;
      if (c.project === 2) shared -= hours;
      else left -= hours;
      busy += hours;
      c.remaining -= hours;
      if (c.remaining) continue;
      const subject = c.file.advisory.id;
      const attempt = record("repair", subject, "maintainer", { parents: [c.priority] });
      c.attempts++;
      const passed = draw("retest", c.id, c.attempts) > .07 * c.persistence;
      c.priority = record(passed ? "retested" : "incomplete", subject, "independent QA", { parents: [attempt] });
      if (!passed) {
        incomplete++;
        c.remaining = c.persistence;
      } else {
        c.stage = "deploymentDays";
        c.ready = day + 1;
      }
    }
  }
  function release() {
    for (const [project, site] of sites.entries()) {
      const c = conditions.find(row => row.project === project && row.stage === "deploymentDays" && row.ready <= day);
      if (!c) continue;
      const { advisory } = c.file;
      if (!site.production.request(product(advisory.id))) fail("Production refused repair");
      site.production.step();
      if (site.production.snapshot(false).version.id !== advisory.id) continue;
      c.deployed = day;
      c.stage = "adoptionDays";
      c.deployment = record("deployed", advisory.id, "production", { parents: [c.priority] });
      if (p.disclosure === "coordinated") {
        advisoryStep(advisory, "publish").apply(advisory, day * DAY);
        record("published", advisory.id, "maintainer", { parents: [c.deployment], public: true });
      }
    }
    for (const c of conditions) {
      if (c.stage !== "adoptionDays") continue;
      const { id } = c.file.advisory;
      for (const [i, users] of c.users.entries()) {
        if (!users || c.adopted[i]) continue;
        if (c.project === 2) {
          if (day - c.deployed < 1 + Math.floor(5 * draw("adopt", c.id, i))) continue;
          const name = "anchor", versions = [{ version: "1.0.0" }, { version: "1.0.1" }];
          const { edges } = resolveDependencies(new Map([[name, { name, versions }]]),
            [{ name, range: "^1.0.0" }], { update: [name], advisories: [{ name, range: "1.0.0" }] });
          if (edges[0]?.version !== "1.0.1") continue;
        }
        c.adopted[i] = record("adopted", id, buyers[i], { parents: [c.deployment] });
      }
      if (c.users.some((users, i) => users && !c.adopted[i])) continue;
      c.stage = "verified";
      c.recovery = record("verified", id, "independent QA", { parents: c.adopted.filter(Boolean) });
      if (!c.regression && draw("regress", c.id) < .035 * c.persistence) {
        regressions++;
        introduce({ ...c.traits, id: `${c.id}.r`, day, regression: true }, c.recovery);
      }
    }
  }
  function advance() {
    if (day >= horizon) fail("Study horizon reached");
    day++;
    for (const row of intake) if (row.day === day) introduce(row);
    for (const c of conditions) {
      const a = c.file?.advisory;
      if (a?.cveState === "requested" && day * DAY >= a.cveRequestedAt + reviewDelay) {
        assignCve(a, projects[c.project]);
        record("CVE assigned", a.id, "GitHub", { parents: [c.file.request] });
      }
      if (c.stage !== "verified") {
        clocks[c.stage]++;
        exposure += c.severity;
      }
      c.users.forEach((users, i) => {
        if (!c.adopted[i]) customerDays += users;
        const saved = (Number(!!c.adopted[i]) - Number(!!c.regression)) * users;
        avoided[i] += saved;
        if (c.project === 2) upstreamAvoided[i] += saved;
      });
    }
    settle();
    research();
    for (let slot = 1; slot <= 12; slot++) desk.serve((day - 1) * 1440 + 15 * slot);
    peakPending = Math.max(peakPending, desk.metrics().pending);
    settle();
    repair();
    release();
  }
  function visible() {
    const spent = sum(centers.map(c => c.actual));
    const { investigatorMinutes, pending, utilization } = desk.metrics();
    const verified = conditions.filter(c => c.stage === "verified").length;
    const displaced = busy + investigatorMinutes / 60;
    const cost = spent + displaced;
    return { day, ...roster.metrics(), reports: receipts.length, duplicates, invalid, disputes, validations, pending, peakPending,
      duplicateRate: ratio(duplicates, receipts.length), invalidRate: ratio(invalid, receipts.length),
      verified, incomplete, backlog: conditions.filter(c => c.stage === "repairDays").length,
      spent, cost, displaced, validationCost: investigatorMinutes / 60, costPerRecovery: ratio(cost, verified),
      committed: centers[0].committed + pool.committed, paid: sum(sites.map(s => s.awards)),
      reputation: sum(sites.map(s => s.reputation)) / sites.length, responseRate: ratio(fast, validations),
      triageLoad: utilization, repairLoad: ratio(busy, capacity), coverage: visits.size, overlaps,
      upstreamEffort: sites[2].effort, applicationEffort: sites[0].effort,
      quality: ratio(sum(receipts.map(r => r.quality)), receipts.length) };
  }
  function measures() {
    const m = visible(), total = conditions.length;
    const unseen = conditions.filter(c => !c.file).length;
    const a = new Set(), b = new Set();
    for (const r of receipts) if (cases.get(r.subject).validated)
      (["internal", "automated"].includes(r.role) ? a : b).add(r.subject);
    const overlap = [...a].filter(id => b.has(id)).length;
    return { ...m, ...clocks, exposure, customerDays, total, unseen, regressions,
      upstreamUnseen: conditions.filter(c => !c.file && c.project === 2).length,
      discoveryRate: ratio(total - unseen, total), remediationRate: ratio(m.verified, total),
      estimatedTotal: overlap ? (a.size + 1) * (b.size + 1) / (overlap + 1) - 1 : -1,
      privateBenefit: avoided[0], ecosystemBenefit: sum(avoided), externality: avoided[1] + avoided[2],
      sponsorBenefit: sum(upstreamAvoided.slice(0, p.sponsors)), freeRiderBenefit: sum(upstreamAvoided.slice(p.sponsors)),
      privateReturn: ratio(avoided[0], centers[0].actual), socialReturn: ratio(sum(avoided), m.spent) };
  }
  function deskView() {
    return structuredClone({ metrics: visible(), centers, pool, participation: roster.participation(),
      projects: sites.map(({ repo, effort, reputation, fees, awards }) => ({ repo, effort, reputation, fees, awards })),
      cases: [...cases.values()].map(({ advisory, trace, project, reports }) =>
        ({ ...advisory, trace, repo: projects[project], reports: reports.length })) });
  }
  function evaluate() {
    if (day !== horizon) fail("Evaluation requires the completed experiment");
    return structuredClone({ metrics: measures(), conditions: conditions.map(c => ({ ...c.traits,
      stage: c.stage, case: c.file?.advisory.id, attempts: c.attempts })), events: log.events() });
  }
  return { advance, deskView, evaluate, measures };
}

// Keep the worker's privileged aggregate channel off the player interface.
export function enterpriseDesk(seed, input, horizon) {
  const { advance, deskView, evaluate } = securityMarketplace(seed, input, horizon);
  return { advance, deskView, evaluate };
}
