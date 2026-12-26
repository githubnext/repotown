import { fail, random } from "../util.js";
import { DAY } from "./settings.js";
import { effects, priorities } from "./adoption-settings.js";
import { edition, exposure, publish, unit } from "./product.js";
import { userReport } from "./community.js";

const historyLimit = 90, reportLimit = 1024, dailyLimit = 8, slots = 16;
const sum = (rows, fn) => rows.reduce((total, row) => total + fn(row), 0);
const ratio = (n, d) => d ? n / d : 0;
const count = n => Number.isSafeInteger(n) && n >= 0;
const ring = (rows, row, limit) => {
  rows.push(row);
  if (rows.length > limit) rows.shift();
};
const stock = ["potential", "trial", "active", "dormant", "former"];
const titles = { bug: "Failed operation", feature: "Add missing capability", compatibility: "Restore compatibility",
  documentation: "How do I use this?", support: "Help getting started" };

// Cumulative rounding conserves the exact integer market, including tiny towns.
export function population(ctx) {
  const c = ctx.config.adoption;
  if (!c || ctx.history) return null;
  const { population, initialActive, priority, cadenceDays, capacity, documentation, onboarding, support } = c;
  const weight = sum(c.cohorts, g => g.weight);
  let used = 0, assigned = 0, started = 0;
  const cohorts = c.cohorts.map(g => {
    used += g.weight;
    const size = Math.round(population * used / weight) - assigned;
    assigned += size;
    const active = Math.round(initialActive * assigned / population) - started;
    started += active;
    return { ...g, size, potential: size - active, trial: 0, active, dormant: 0, former: 0,
      satisfaction: .6, expectation: .65, confidence: .5, frustration: 0, retention: 1, feedback: 0,
      exposure: exposure(), survival: [], visits: [], stars: 0, watchers: 0 };
  });
  const initial = edition(c);
  const a = { day: Math.floor(ctx.now / DAY), cohorts, history: [], reports: [], priority, cadenceDays,
    capacity, documentation, onboarding, support, invested: 0, burst: 0, excitation: 0,
    lastReleases: 0, version: "initial", initial, next: structuredClone(initial), live: structuredClone(initial),
    capabilities: initial.items.map(p => ({ id: p.id, availability: p.availability, usage: 0, unmet: 0 })),
    metrics: { population, active: initialActive, acquired: 0, activated: 0, churned: 0, abandoned: 0,
      reactivated: 0, silentChurn: 0, releases: 0, failures: 0, recognized: 0, reports: 0, duplicates: 0,
      contributions: 0, actionable: 0, dropped: 0, reactions: 0, downloads: 0, installations: 0, unstars: 0,
      forks: 0, subscriptions: 0, realizedValue: 0, deliveredValue: 0, cost: 0, velocity: 0,
      unmet: 0, latentDefects: 0, reportedDefects: 0, pressure: 0, maintenanceSeconds: 0,
      dau: 0, wau: 0, mau: 0, successful: 0, exposed: 0, responded: 0, incidentReports: 0 } };
  summarize(a, ctx);
  return a;
}

export function restorePopulation(ctx, saved) {
  const base = population(ctx);
  if (!base && saved == null) return null;
  const finite = n => Number.isFinite(n) && n >= 0;
  const fraction = n => finite(n) && n <= 1;
  const rows = (list, max) => Array.isArray(list) && list.length <= max;
  const valid = (row, sample) => Object.keys(sample).every(key => key === "velocity" ?
    Number.isSafeInteger(row?.[key]) : finite(row?.[key]));
  if (!base || !saved || !count(saved.day) || saved.day > base.day || saved.day < base.day - 1 ||
      !priorities.includes(saved.priority) || !count(saved.cadenceDays) || !saved.cadenceDays || saved.cadenceDays > 30 ||
      !count(saved.capacity) || !saved.capacity || saved.capacity > 1e9 || !count(saved.invested) ||
      ![saved.onboarding, saved.documentation, saved.support].every(n => count(n) && n <= 100) ||
      !fraction(saved.excitation) || !finite(saved.burst) || saved.burst > 3 || !valid(saved.metrics, base.metrics) ||
      !count(saved.lastReleases) || saved.lastReleases > saved.metrics.releases || typeof saved.version !== "string" ||
      !rows(saved.history, historyLimit) || saved.history.some(r => !count(r?.day) || !count(r.active) ||
        !fraction(r.satisfaction) || !fraction(r.retention) || !count(r.reports) || !count(r.releases) ||
        !finite(r.pressure) || !count(r.churn)) ||
      !rows(saved.reports, reportLimit) || new Set(saved.reports.map(r => r?.id)).size !== saved.reports.length ||
      saved.reports.some(r => typeof r?.id !== "string" || !count(r.reactions) || !count(r.day) || r.day > saved.day ||
        !ctx.community.people.some(p => p.id === r.owner && p.user) || !base.cohorts.some(g => g.id === r.group) ||
        !effects.includes(r.effect) || !base.capabilities.some(p => p.id === r.capability)) ||
      !rows(saved.cohorts, 16) || saved.cohorts.length !== base.cohorts.length ||
      saved.cohorts.some((g, i) => !g || g.size !== base.cohorts[i].size ||
        Object.keys(ctx.config.adoption.cohorts[i]).some(k => g[k] !== base.cohorts[i][k]) ||
        !stock.every(k => count(g[k])) || sum(stock, k => g[k]) !== g.size ||
        ![g.satisfaction, g.confidence, g.expectation, g.frustration, g.retention].every(fraction) ||
        ![g.stars, g.watchers].every(n => count(n) && n <= g.size) || !Number.isFinite(g.feedback) ||
        !valid(g.exposure, exposure()) || g.exposure.failed > g.exposure.requests ||
        !rows(g.survival, historyLimit) || !g.survival.every(fraction) || !rows(g.visits, 30) || !g.visits.every(count)) ||
      stock.some(key => sum(saved.cohorts, g => g[key]) !== saved.metrics[key]) ||
      saved.metrics.population !== base.metrics.population || saved.metrics.reports !== saved.metrics.actionable + saved.metrics.duplicates ||
      !rows(saved.capabilities, 32) || saved.capabilities.length !== base.capabilities.length ||
      saved.capabilities.some((p, i) => p?.id !== base.capabilities[i].id || !count(p.usage) || !count(p.unmet) || !fraction(p.availability)) ||
      [saved.initial, saved.next, saved.live].some(v => !count(v?.revision) || !rows(v.items, 32) ||
        v.items.length !== base.capabilities.length || v.items.some((p, i) => p?.id !== base.capabilities[i].id ||
          ![p.availability, p.quality, p.compatibility, p.documentation, p.support].every(fraction))))
    fail("Invalid saved adoption population");
  return saved;
}

function summarize(a, ctx) {
  const m = a.metrics, groups = a.cohorts;
  for (const key of stock) m[key] = sum(groups, g => g[key]);
  m.saturation = 1 - m.potential / m.population;
  m.satisfaction = ratio(sum(groups, g => g.active * g.satisfaction), m.active);
  m.retention = sum(groups, g => g.size * g.retention) / m.population;
  m.workload = Math.round(sum(groups, g => (g.active + .25 * g.trial) * g.intensity / 100));
  m.stars = sum(groups, g => g.stars);
  m.watchers = sum(groups, g => g.watchers);
  m.issuesPerActive = ratio(m.reports, m.active);
  m.duplicateRate = ratio(m.duplicates, m.reports);
  m.abandonmentRate = ratio(m.abandoned, m.acquired + ctx.config.adoption.initialActive);
  m.maintenancePerUser = ratio(m.maintenanceSeconds, m.active);
  const users = ctx.community.people.filter(p => p.user).map(p => ctx.org?.actors.get(p.id)).filter(p => p?.pulls);
  m.returningContributors = users.filter(p => p.pulls > 1).length;
  m.conversion = ratio(users.length, m.acquired + ctx.config.adoption.initialActive);
  for (const key of ["capacity", "documentation", "onboarding", "support", "invested"]) m[key] = a[key];
}

export function adoptionSnapshot(ctx) {
  const a = ctx?.adoption;
  if (!a) return null;
  const { priority, cadenceDays, metrics, cohorts, history, capabilities, reports, version } = a;
  const satisfactionDistribution = [0, 0, 0, 0, 0];
  for (const g of cohorts) satisfactionDistribution[Math.min(4, Math.floor(5 * g.satisfaction))] += g.active;
  return structuredClone({ priority, cadenceDays, metrics: { ...metrics, capacity: a.capacity, documentation: a.documentation,
    onboarding: a.onboarding, support: a.support, invested: a.invested }, cohorts, history, reports,
    capabilities: capabilities.map((row, i) => ({ ...a.live.items[i], ...row })),
    version, satisfactionDistribution });
}

function feedback(ctx) {
  const a = ctx.adoption;
  for (const r of a.reports) {
    if (r.settled) continue;
    const e = ctx.model.byId.get(r.id), g = a.cohorts.find(group => group.id === r.group);
    if (!g) continue;
    if (!r.responded && (e?.assignee || e?.work?.assigneeId || e?.timeline?.length > 1 || ctx.linked.has(r.id))) {
      g.feedback += .04;
      r.responded = true;
      a.metrics.responded++;
    }
    if (e?.state !== "open") {
      r.settled = true;
      if (e?.closeReason === "not planned") g.feedback -= .06;
    } else if (!r.responded) g.feedback -= .01;
  }
}

function experience(ctx, g, draw) {
  const a = ctx.adoption, c = ctx.config.adoption, m = a.metrics;
  const item = a.live.items.find(p => p.id === g.need), e = g.exposure;
  const seen = key => e.requests ? e[key] / e.requests : item[key];
  const docs = unit(a.documentation / 100 + seen("documentation"));
  const support = unit(a.support / 100 + seen("support"));
  const load = Math.max(0, m.workload / a.capacity - 1);
  const incident = ratio(e.failed, e.requests);
  const reliability = seen("quality") * (1 - incident);
  const performance = 1 / (1 + load + Math.max(0, ratio(e.latency, e.requests) - 100) / 1000);
  const fit = seen("availability") * seen("compatibility");
  const users = draw(g.active, 1 - Math.exp(-g.intensity / 50));
  const trials = g.trial;
  const sessions = users + trials;
  const failures = draw(sessions, 1 - reliability);
  const unmet = draw(sessions, 1 - seen("availability"));
  const incompatible = draw(sessions - unmet, 1 - seen("compatibility"));
  const value = unit(.36 * fit + .24 * reliability + .12 * performance + .13 * c.usability / 100 +
    .15 * docs - c.price / 500 - g.switching / 1000);
  const delivered = sessions * fit;
  m.deliveredValue += delivered;
  m.realizedValue += delivered * reliability * value;
  m.failures += failures;
  m.successful += sessions - failures;
  m.exposed += draw(sessions, incident);
  m.unmet += unmet + incompatible;
  const cap = a.capabilities.find(p => p.id === g.need);
  cap.unmet += unmet + incompatible;
  cap.usage += sessions - unmet - incompatible;
  cap.availability += sessions * seen("availability");
  const disappointment = Math.max(0, g.expectation - value);
  if (sessions) {
    g.frustration = unit(.72 * g.frustration + .4 * disappointment + .35 * failures / sessions);
    g.confidence = unit(.8 * g.confidence + .2 * reliability + clampFeedback(g.feedback));
    g.satisfaction = unit(.7 * g.satisfaction + .3 * value - .09 * g.frustration + clampFeedback(g.feedback));
    g.expectation = unit(.94 * g.expectation + .06 * value);
  }
  g.feedback = 0;
  g.exposure = exposure();
  ring(g.visits, users, 30);
  return { users, trials, sessions, problems: {
    bug: draw(failures, 1 - ratio(incident, 1 - reliability)),
    feature: unmet, compatibility: incompatible,
    documentation: draw(sessions, (1 - docs) * (1 - g.ability / 125) * .25),
    support: draw(sessions, (1 - support) * (1 - c.usability / 100) * .35 + ratio(trials, sessions) * (1 - a.onboarding / 100)),
  } };
}

const clampFeedback = n => Math.min(.06, Math.max(-.06, n));

// Cluster contacts on the airport's single follow-up, never a second backlog item.
export function incidentReports(ctx, incident) {
  const a = ctx.adoption, c = ctx.config.adoption;
  if (!incident.affected || c.mode === "exogenous" || !a.metrics.workload) return 0;
  const contacts = sum(a.cohorts, g => {
    const users = g.active + g.trial;
    const share = (g.active + .25 * g.trial) * g.intensity / 100 / a.metrics.workload;
    const affected = Math.min(users, incident.affected * share);
    const chance = (.35 + .006 * g.ability) * g.report * c.reporting / 100000;
    const rng = random(JSON.stringify([ctx.seed, ctx.model.name, "incident", incident.id, g.id]));
    return Math.floor(affected * chance + rng());
  });
  a.metrics.incidentReports += contacts;
  return contacts;
}

function discover(ctx, g, draw, reputation) {
  const a = ctx.adoption, c = ctx.config.adoption, m = a.metrics;
  const peers = c.mechanism === "bass" ? m.saturation : c.mechanism === "independent" ? 0 :
    (.6 * ratio(g.active, g.size) + .4 * m.active / m.population) * reputation;
  const channel = g.id === "enterprise" ? c.organizations : g.id === "downstream" ? c.ecosystem : 0;
  const outreach = .5 + (a.documentation + a.onboarding) / 200 + channel / 100 + a.burst * c.announcements / 50;
  const rate = (c.organic * outreach + c.imitation * peers) / 10000;
  return draw(g.potential, (1 - Math.exp(-rate)) * (1 - c.competition / 125));
}

function transition(ctx, g, draw, acquired) {
  const a = ctx.adoption, c = ctx.config.adoption, m = a.metrics;
  const preference = unit(.55 * g.satisfaction + .25 * g.confidence + .2 * a.onboarding / 100 - c.competition / 250);
  const activated = draw(g.trial, preference * g.activation / 100);
  const rejected = draw(g.trial - activated, .2 + .6 * (1 - preference));
  const churn = draw(g.active, g.churn / 100 * (1 - preference + g.frustration) *
    (1.25 - g.tolerance / 100) * (1 - g.switching / 125));
  const returns = draw(g.dormant, g.return / 100 * preference * (1 + a.burst));
  const lost = draw(g.dormant - returns, .03 + c.competition / 500);
  const retry = draw(g.former, .001 * a.burst * preference);
  g.retention *= 1 - ratio(churn, g.active);
  ring(g.survival, g.retention, historyLimit);
  g.potential -= acquired;
  g.trial += acquired + retry - activated - rejected;
  g.active += activated + returns - churn;
  g.dormant += churn - lost - returns;
  g.former += rejected + lost - retry;
  m.acquired += acquired;
  m.activated += activated;
  m.reactivated += returns;
  m.churned += churn;
  m.abandoned += rejected + lost;
  m.downloads += acquired + retry + draw(g.active, .15 * a.burst);
  m.installations += draw(acquired + retry, .7 + .003 * a.onboarding);
  const unstars = draw(g.stars, .03 * (1 - g.satisfaction));
  m.unstars += unstars;
  g.stars += Math.min(g.size - g.stars, draw(acquired + activated, .01 + g.satisfaction * .07)) - unstars;
  g.watchers += Math.min(g.size - g.watchers, draw(activated, g.ability / 1400)) - draw(g.watchers, .02 * (1 - preference));
  m.forks += draw(activated, g.ability * g.contribute / 200000);
  return churn;
}

function demand(ctx, host, record, g, problems, draw, ticket, remaining) {
  const a = ctx.adoption, c = ctx.config.adoption, m = a.metrics;
  let filed = 0;
  for (const [effect, cases] of Object.entries(problems)) {
    const key = `${effect}:${g.need}`;
    const noticed = draw(cases, .35 + .006 * g.ability);
    m.recognized += noticed;
    if (!noticed || c.mode === "exogenous") continue;
    const willing = draw(noticed, g.report * c.reporting / 100000 * (1 + a.burst + a.excitation));
    let original = a.reports.find(r => r.key === key && !r.duplicate && ctx.model.byId.get(r.id)?.state === "open");
    const repeats = draw(Math.max(0, willing - Number(!original)), .12 * (1 - a.support / 100));
    const attempts = repeats + Number(!original && willing > 0);
    for (let i = 0; i < Math.min(attempts, remaining); i++) {
      const duplicate = original?.id ?? null;
      const patch = !duplicate && ticket() < c.contribution * g.contribute * g.ability / 1000000;
      const result = userReport(ctx, host, g.id, Math.floor(ticket() * Math.min(slots, g.size)), {
        key, effect, capability: g.need, title: `${titles[effect]}: ${g.need}`,
        body: `${g.id} users · ${a.version} · ${noticed} observations.${duplicate ? ` Related report: ${duplicate}.` : ""}`,
      }, patch);
      if (!result) continue;
      const row = { ...result, key, group: g.id, effect, capability: g.need, duplicate, day: a.day,
        responded: false, settled: false, reactions: 0 };
      if (a.reports.length >= reportLimit) {
        const old = a.reports.findIndex(r => r.settled);
        a.reports.splice(Math.max(0, old), 1);
      }
      a.reports.push(row);
      original ??= row;
      filed++;
      if (duplicate) m.duplicates++;
      else m.actionable++;
      if (result.pull) m.contributions++;
      record("community", { kind: "issue", target: result.id, owner: result.owner, newcomer: result.newcomer, problem: key, duplicate });
      if (result.pull) record("community", { kind: "pull", target: result.pull, owner: result.owner, newcomer: false, problem: key });
    }
    remaining -= Math.min(attempts, remaining);
    if (original) {
      const reactions = draw(Math.max(0, willing - attempts), .55);
      original.reactions += reactions;
      m.reactions += reactions;
      m.subscriptions += draw(reactions, .25);
    }
    m.dropped += attempts;
  }
  m.dropped -= filed;
  m.reports += filed;
  return filed;
}

export function stepPopulation(ctx, host, record) {
  const a = ctx.adoption;
  if (!a || ctx.now < (a.day + 1) * DAY) return;
  const m = a.metrics, old = { ...m };
  a.day++;
  if (!host.production && a.day % a.cadenceDays === 0 && a.live.revision !== a.next.revision)
    publish(a, `package-${a.day}`, a.next);
  feedback(ctx);
  m.dau = m.wau = m.mau = m.unmet = 0;
  for (const p of a.capabilities) p.usage = p.unmet = p.availability = 0;
  const reputation = unit(.3 + .6 * m.satisfaction + .1 * ratio(m.responded, m.reports));
  const groups = a.cohorts;
  for (let index = 0; index < groups.length; index++) {
    const g = groups[(index + a.day) % groups.length];
    const rng = name => random(JSON.stringify([ctx.seed, ctx.model.name, "adoption", a.day, g.id, name]));
    // Unbiased stochastic rounding of aggregate flows; no per-person draws.
    const draw = stream => (n, probability) => Math.floor(n * unit(probability) + stream());
    const acquired = discover(ctx, g, draw(rng("discovery")), reputation);
    const { users, problems } = experience(ctx, g, draw(rng("usage")));
    const distinct = days => Math.round(g.active * (1 - g.visits.slice(-days).reduce((p, n) =>
      p * (1 - unit(ratio(n, g.active))), 1)));
    m.dau += users;
    m.wau += distinct(7);
    m.mau += distinct(30);
    const churn = transition(ctx, g, draw(rng("lifecycle")), acquired);
    const filed = demand(ctx, host, record, g, problems, draw(rng("reports")), rng("author"),
      dailyLimit - (m.reports - old.reports));
    m.silentChurn += Math.max(0, churn - filed);
  }
  for (const p of a.capabilities) {
    const item = a.live.items.find(row => row.id === p.id);
    p.availability = p.usage + p.unmet ? unit(p.availability / (p.usage + p.unmet)) : item.availability;
  }
  m.latentDefects = m.reportedDefects = 0;
  for (const item of a.live.items) if (item.quality < 1) {
    if (a.reports.some(r => r.effect === "bug" && r.capability === item.id && !r.settled)) m.reportedDefects++;
    else m.latentDefects++;
  }
  m.cost += (old.workload * 96 + a.capacity * 4) / 1000000;
  const reports = m.reports - old.reports;
  a.excitation = Math.min(1, .45 * a.excitation + .06 * reports);
  a.burst *= .4;
  summarize(a, ctx);
  m.velocity = m.active - old.active;
  const open = a.reports.filter(r => !r.settled && !r.duplicate).length;
  const days = Math.max(1, (ctx.now - ctx.observingSince) / DAY);
  m.pressure = ratio(open * 2 * 3600, Math.max(1, ctx.capacitySeconds / days));
  const point = { day: a.day, active: m.active, satisfaction: m.satisfaction, retention: m.retention,
    reports, releases: m.releases - a.lastReleases, pressure: m.pressure, churn: m.churned - old.churned };
  a.lastReleases = m.releases;
  ring(a.history, point, historyLimit);
  record("adoption", { ...point, metrics: { ...m } });
}
