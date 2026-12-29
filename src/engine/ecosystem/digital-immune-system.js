import { enterprisePortfolio } from "../enterprise-example.js";
import { institutionalMemory } from "../institutional-memory.js";
import { fields, freeze, whole } from "../playbooks/manifest.js";
import { oneOf, random } from "../util.js";
import { operatingRegion, securityGovernor } from "./security-governor.js";

const policies = ["none", "personal", "peer", "repository", "champion", "enterprise", "mandatory",
  "policy", "shared", "copies", "independent", "validated", "disclosure", "adaptive"];
const defaults = { policy: "validated", controller: "fixed", quota: 1, effort: 2, turnover: 15, transfer: 75,
  halfLife: 180, accuracy: 80, growth: 0, novelty: 10, restructure: 0, dependencies: 35, adoption: 0, heldOut: 0 };
const bounds = { quota: 3, effort: 4, halfLife: 3650, restructure: 1, heldOut: 1 };
const indicators = ["handoff", "ownership", "boundary", "release", "dependency", "retention"];
const remedies = ["second review", "ownership check", "contract test", "release rehearsal"];
const other = (value, u) => remedies.filter(x => x !== value)[Math.floor(u * (remedies.length - 1))];
const choose = (values, u) => values[Math.floor(u * values.length)];
const ratio = (n, d) => d ? n / d : -1;

export function immuneConfig(input = {}) {
  fields(input, Object.keys(defaults), "institutional memory");
  const p = { ...defaults, ...input };
  oneOf(p.policy, policies, "learning policy");
  oneOf(p.controller, ["fixed", "hybrid"], "operational controller");
  for (const [k, value] of Object.entries(defaults)) if (typeof value === "number")
    whole(p[k], k === "halfLife" ? 1 : 0, bounds[k] ?? 100, k);
  return p;
}

function network(seed, draw, heldOut) {
  const { repositories, teams, channels } = enterprisePortfolio(seed);
  const names = [...repositories.map(r => `${r.org}/${r.id}`), "port/service",
    ...heldOut ? ["port/mobile", "market/console"] : [], "commons/anchor"];
  const members = teams[0].members;
  return names.map((repo, i) => {
    const org = repo.split("/")[0], external = org === "commons";
    const peers = names.filter((name, j) => i !== j && !name.startsWith("commons/") &&
      (heldOut ? Math.abs(i - j) === 1 : i === 0 || j === 0 || draw(repo, name, "tie") < .3));
    return { repo, org, external, peers, team: i < 2 ? i : Number(draw(repo, "team") < .5),
      lead: members[i] ?? `lead-${i}`, agent: `copilot-${i}`,
      champion: channels.some(c => c.members.includes(members[i]) || c.repositories.includes(repo.split("/")[1])) };
  });
}

// Private generative tape. A coarse indication is shared by several lineages;
// neither a case receipt nor an adopted practice identifies the true family.
function opportunity(id, site, p, draw) {
  const batch = Number(id.split(".")[0]);
  const supplier = draw(id, "supplier") * 100 < p.dependencies;
  const group = supplier ? "shared" : site.org;
  const novel = draw(id, "novel") * 100 < p.novelty;
  const index = Math.floor(draw(id, "lineage") ** 2 * (p.heldOut ? 22 : 12));
  const family = `${p.heldOut}:${group}:${novel ? `new-${Math.floor(batch / 91)}` : "base"}:${index}`;
  const cue = supplier && index < 3 ? "dependency" : indicators[index % indicators.length];
  const component = choose(["client", "service", "adapter"], draw(id, "component"));
  const standard = remedies[indicators.indexOf(cue) % remedies.length];
  const variant = draw(family, "requirement") < (p.heldOut ? .4 : .2) || draw(family, component, "local") < .1;
  const requirement = variant ? other(standard, draw(family, "alternative")) : standard;
  return { family, component, requirement, cue: draw(id, "confusion") < .09 ?
    choose(indicators, draw(id, "indicator")) : cue };
}

function investment(p) {
  const adaptive = p.policy === "adaptive";
  return { rule: { initial: 0, min: 0, max: 4, delay: 7, minimum: 28, cost: 2, needsEvidence: true },
    controller: { id: "enterprise:learning", scope: "enterprise", interval: 28, rights: ["learning"],
      propose({ observation: o }) {
        const strained = o && (o.queue > 12 || o.headroom < .1);
        const recurring = o && (o.discovery > o.recovery || o.trend > 0);
        const value = !adaptive ? p.effort : strained ? Math.min(1, p.effort) : recurring ? p.effort : 0;
        return [{ key: "learning", value, reason: !adaptive ? "Fund the learning plan" :
          strained ? "Protect immediate response" : recurring ? "Reports outpace recovery or estimated debt rose" : "Conserve attention",
        expected: "Allocate up to this many review units per staffed day" }];
      } } };
}

export function digitalImmuneSystem(seed, input = {}) {
  const p = immuneConfig(input);
  const draw = (...keys) => random(JSON.stringify(["memory", seed, ...keys]))();
  const sites = network(seed, draw, p.heldOut);
  const graph = freeze(structuredClone(sites));
  const changes = new Map(), reports = new Map(), previous = new Map(), lineage = new Map();
  const receipts = [], path = [{ day: 0, delivered: 0, debt: 0, automated: 0 }];
  let day = 0;
  const m = { novel: 0, exact: 0, related: 0, crossRepo: 0, regression: 0, relevant: 0,
    firstExposure: 0, repeatExposure: 0, prevented: 0, harmful: 0, candidates: 0, applied: 0, incorrect: 0,
    fresh: 0, olderLessons: 0, freshSaved: 0, olderSaved: 0, transferred: 0, transferSaved: 0,
    controlRuns: 0, controlFlags: 0, falseAlarms: 0, investigations: 0, controlSpend: 0, blind: 0,
    drift: 0, firstBreach: -1, repeatReports: 0, successfulReviews: 0, teamCandidates: 0, teamSaved: 0,
    humanOffers: 0 };
  function replicate(issue, practice, independent, stage = "lesson") {
    const r = reports.get(issue);
    // A second noisy measurement; self-validation often shares the original error.
    if (!independent && draw(issue, "anchored") < .82) return true;
    const match = r.test === practice;
    return draw(issue, practice, "replicate", stage) < (match ? .94 : .13);
  }
  const memory = institutionalMemory({ ...p, domain: "ops", sites, draw, replicate, alternatives: other });
  function start(date, append, humanOffers) {
    day = date;
    m.humanOffers += humanOffers;
    memory.start(day, append);
  }
  function prepare(id, team, auto) {
    const site = choose(sites.filter(s => s.team === team), draw(id, "site"));
    const actor = auto ? site.agent : site.lead;
    const item = opportunity(id, site, p, draw);
    const plan = memory.select(site, actor, item.cue, item.component);
    const last = previous.get(item.cue);
    changes.set(id, { ...item, site, actor, plan, last, reviewed: day, team });
    return !!plan?.control;
  }
  function checked(id) {
    const item = changes.get(id), a = item.plan;
    m.controlRuns++;
    const blind = draw(a.dependency, a.version, Math.floor(day / 28), "blind") < .13;
    if (blind) m.blind++;
    if (a.drift) m.drift++;
    item.unavailable = blind;
    item.flagged = !blind && draw(id, "flag") < Math.min(.45, .035 * a.rules + (a.drift ? .18 : 0));
    if (item.flagged) m.controlFlags++;
    return item.flagged;
  }
  function introduce(id, candidate) {
    const item = changes.get(id), { family, component, requirement, site, plan } = item;
    const seen = lineage.get(family), key = `${site.repo}:${component}`;
    const type = !seen ? "novel" : seen.fixed.has(key) ? "regression" : seen.keys.has(key) ? "exact" :
      seen.repos.has(site.repo) ? "related" : "crossRepo";
    if (seen) m.relevant++;
    if (candidate) m.candidates++;
    if (item.flagged && !candidate) m.falseAlarms++;
    const used = plan && !item.unavailable;
    const fits = used && plan.practice === requirement;
    const cross = used && plan.origin !== site.repo;
    const crossTeam = used && plan.team !== item.team;
    const quality = used ? plan.quality * (cross ? p.transfer / 100 : 1) : 0;
    if (used) {
      m.applied++;
      if (!fits) m.incorrect++;
      if (candidate) {
        if (cross) m.transferred++;
        if (crossTeam) m.teamCandidates++;
        if (plan.age < 91) m.fresh++;
        else m.olderLessons++;
      }
    }
    const saved = candidate && fits && draw(id, "apply") < quality * (plan.control ? .98 : .78);
    const harmed = !candidate && used && !fits && draw(id, "harm") < .07 * quality;
    item.effect = used ? (fits ? quality : -.25 * quality) : 0;
    if (saved) {
      m.prevented++;
      if (!plan.control) m.successfulReviews++;
      if (cross) m.transferSaved++;
      if (crossTeam) m.teamSaved++;
      if (plan.age < 91) m.freshSaved++;
      else m.olderSaved++;
    }
    if (harmed) m.harmful++;
    if (saved || !candidate && !harmed) return false;
    m[type]++;
    item.repeat = !!seen;
    const history = seen ?? { keys: new Set(), repos: new Set(), fixed: new Set() };
    history.keys.add(key);
    history.repos.add(site.repo);
    history.fixed.delete(key);
    lineage.set(family, history);
    return true;
  }
  function report(id, issue, origin) {
    const item = changes.get(id), { site, actor, cue, component, last, plan, requirement } = item;
    const test = draw(issue, "test") < .9 ? requirement : other(requirement, draw(issue, "second"));
    const recommendation = draw(issue, "attribution") * 100 < p.accuracy ? requirement :
      other(requirement, draw(issue, "recommendation"));
    const row = { issue, day, repo: site.repo, actor, cue, component, reviewed: item.reviewed,
      previous: last?.issue, applied: plan, flagged: item.flagged };
    if (last) m.repeatReports++;
    receipts.push(freeze(row));
    previous.set(cue, row);
    reports.set(issue, { ...row, site, origin, recommendation, test });
  }
  function learn(r, source, evidence, confidence) {
    memory.observe({ issue: r.issue, day: r.day, cue: r.cue, component: r.component, site: r.site,
      actor: r.actor, recommendation: r.recommendation, confidence, source, evidence: [r.origin, evidence] });
    r.learned = true;
  }
  function inspection(id, issue, result) {
    const r = reports.get(issue);
    if (result.finding === "concern") {
      memory.evaluate(changes.get(id).plan, result.id);
      if (p.policy === "mandatory" || draw(issue, "wait") > .25) learn(r, "investigation", result.id, .72);
    } else if (draw(issue, "assess") < .08) learn(r, "assessment", result.id, .4);
  }
  function closure(issue, evidence, independent) {
    const r = reports.get(issue);
    if (independent && !r.learned) learn(r, "independent sign-off", evidence, .82);
    receipts.push(freeze({ day, issue, repo: r.repo, closed: true, independent, latency: day - r.day }));
  }
  const plant = { start, prepare, introduce, checked, report, inspection, closure, work: memory.work,
    consumed(cost) { m.controlSpend += cost; },
    materials(id) {
      const { plan } = changes.get(id);
      return plan && { materials: [plan.material], control: plan.control, version: plan.version };
    },
    reviewed(id, parent) {
      m.investigations++;
      memory.evaluate(changes.get(id).plan, parent);
    },
    detection: id => .12 * changes.get(id).effect,
    repair: id => .2 * changes.get(id).effect,
    eliminated(id) {
      const { family, site, component } = changes.get(id);
      lineage.get(family).fixed.add(`${site.repo}:${component}`);
    },
    expose(id, amount) {
      if (changes.get(id).repeat) m.repeatExposure += amount;
      else m.firstExposure += amount;
    } };
  const model = securityGovernor(seed, { controller: p.controller, quota: p.quota,
    topology: p.heldOut ? "distributed" : "hub" }, {
    horizon: 730, plant, investment: p.policy === "none" ? null : investment(p),
    demand(date, demand) {
      const automated = Number(date > 365 && draw(date, "adoption") * 100 < p.adoption);
      return { additional: Number(date > 365 && draw(date, "growth") * 100 < p.growth) - automated,
        demand: demand + automated };
    } });
  function measures() {
    const r = model.measures(), k = memory.measures();
    const repeats = r.introduced - m.novel;
    const region = day >= 28 ? operatingRegion(r, path[day - 28]) : { productive: 0, bounded: 0, lateGrowth: 0 };
    return { ...r, ...k, ...m, ...region, repeats, hazard: ratio(repeats * 100, m.relevant),
      acquisition: ratio(k.acquisitionDays, k.lessons), diffusion: ratio(k.diffusionDays, k.received),
      adoption: ratio(k.adoptionDays, k.adopted), retention: ratio(k.retained, k.adopted),
      transferEffect: ratio(m.transferSaved, m.transferred), teamEffect: ratio(m.teamSaved, m.teamCandidates),
      freshEffect: ratio(m.freshSaved, m.fresh),
      olderEffect: ratio(m.olderSaved, m.olderLessons),
      learningCost: k.learningWork + k.investment + m.controlSpend + m.investigations };
  }
  function advance() {
    const r = model.advance();
    if (r.violations && m.firstBreach === -1) m.firstBreach = day;
    path.push({ day, delivered: r.delivered, debt: r.debt, automated: r.automated });
    return measures();
  }
  return { advance, measures, graph, events: model.events, receipts: () => receipts.slice(), timeline: memory.timeline,
    decisions: () => freeze(structuredClone(model.decisions)) };
}
