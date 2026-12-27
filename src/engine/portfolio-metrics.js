import { ratio, sum } from "./experiment-statistics.js";
import { governance } from "./portfolio-governance.js";
import { economicMetrics } from "./software/evolution.js";
import { architectureMetrics } from "./software/metrics.js";

// Observer only. Team rows are overlapping cohorts; never sum them to get payroll.
export function portfolioMetrics({ time, config, actors, pools, work, events, delivered, architecture = undefined, enterprise = undefined }) {
  const access = governance(config);
  const jobs = new Map(work.map(w => [w.id, w]));
  const repos = new Map(config.repositories.map(r => [r.id, { id: r.id, org: r.org ?? r.id,
    demand: 0, completed: 0, lead: 0, blocked: 0, unmet: 0, review: 0, queue: 0, service: 0,
    credits: 0, effort: 0, experts: 0, maxKnowledge: 0, knowledge: 0, handoffs: 0, incidents: 0 }]));
  const contacts = new Map(), dependencies = new Map(), shared = new Set();
  const pair = (a, b) => JSON.stringify([a, b]);
  if (architecture) {
    const locations = new Map(architecture.components.filter(c => !c.retired).map(c => [c.id, c.repo]));
    for (const edge of architecture.structural) {
      const from = locations.get(edge.to), to = locations.get(edge.from);
      if (from && to && from !== to) dependencies.set(pair(from, to), [from, to]);
    }
  }
  const history = new Map(actors.map(a => [a.id, new Set()]));
  for (const e of events) {
    if (!e.repo) continue;
    const r = repos.get(e.repo);
    if (e.type === "ci") r.service++;
    if (e.type === "work" || e.type === "native-start") r.credits += e.credits;
    if (e.type === "handoff") r.handoffs++;
    if (e.type === "transfer" || e.type === "read") shared.add(pair(e.from, e.repo));
    if (e.type === "work" || e.type === "approve" || e.type === "town-service") {
      history.get(e.actor).add(e.repo);
      if (!contacts.has(e.repo)) contacts.set(e.repo, new Set());
      contacts.get(e.repo).add(e.actor);
    }
  }
  for (const w of work) {
    if (w.phase === "scheduled") continue;
    const r = repos.get(w.repo);
    r.demand++;
    r.completed += Number(w.phase === "done");
    r.lead += (w.doneAt ?? time) - (w.at ?? 0);
    r.blocked += w.blocked;
    r.review += w.reviewWait;
    r.unmet += w.waiting;
    r.queue += w.queue;
    if (w.incident) r.incidents++;
    for (const id of w.needs ?? []) {
      const from = jobs.get(id).repo;
      if (from !== w.repo) dependencies.set(pair(from, w.repo), [from, w.repo]);
    }
  }
  const staff = new Map(config.actors.map(a => [a.id, a]));
  const workforce = actors.map(a => {
    const assignment = staff.get(a.id).allocation ?? {};
    const weights = sum(Object.values(assignment));
    for (const row of a.local) {
      const r = repos.get(row.id);
      r.effort += row.spent;
      r.knowledge += row.knowledge;
      r.maxKnowledge = Math.max(r.maxKnowledge, row.knowledge);
      if (row.knowledge > 0 && staff.get(a.id).employed !== false) r.experts++;
    }
    return { id: a.id, motivation: a.motivation, fatigue: a.fatigue, projects: history.get(a.id).size, switches: a.switches, interruptions: a.interruptions,
      ...(a.afterHours && { afterHours: a.afterHours, compensatoryDue: a.compensatoryDue ?? 0, compensatoryTaken: a.compensatoryTaken ?? 0 }),
      switchesPerDay: ratio(a.switches * (config.day ?? 8), time), spent: a.spent, lost: a.lost,
      allocation: a.local.map(row => ({ repo: row.id, actual: ratio(row.spent, a.spent),
        planned: ratio(assignment[row.id] ?? 0, weights) })) };
  });
  for (const [key, [from, to]] of dependencies) {
    for (const actor of contacts.get(from) ?? []) {
      if (contacts.get(to)?.has(actor)) { shared.add(key); break; }
    }
  }
  const people = new Map(actors.map(a => [a.id, a]));
  const teams = config.teams.map(team => {
    const members = access.members(team.id);
    return { id: team.id, members: members.length, spent: sum(members.map(id => people.get(id).spent)),
      lost: sum(members.map(id => people.get(id).lost)) };
  });
  const organizations = pools.map(p => ({ id: p.id, service: p.service, wait: p.wait,
    utilization: ratio(p.service, p.capacity), credits: p.spent, payroll: p.payroll }));
  const realized = new Set(delivered);
  const value = sum(config.objectives.filter(o => realized.has(o.id)).map(o => o.value));
  const repositories = [...repos.values()].map(r => ({ ...r, concentration: ratio(r.maxKnowledge, r.knowledge),
    meanCappedLead: ratio(r.lead, r.demand), delivery: ratio(r.completed, r.demand) }));
  const rates = repositories.map(r => r.delivery).filter(n => n != null);
  return { time, throughEvent: events.length, seed: config.seed ?? config.provenance?.seed ?? null,
    ...(enterprise && { enterprise: enterpriseMetrics(enterprise, work) }),
    ...(architecture && { architecture: { ...economicMetrics(architecture), structural: architectureMetrics(architecture) } }),
    workforce, teams, organizations, repositories, delivered: realized.size, value,
    completion: ratio(realized.size, config.objectives.length), creditsPerObjective: ratio(sum(pools.map(p => p.spent)), realized.size),
    congruence: ratio([...dependencies.keys()].filter(k => shared.has(k)).length, dependencies.size),
    fairness: ratio(sum(rates) ** 2, rates.length * sum(rates.map(n => n ** 2))) };
}

// Role concentration is defined only over observed activity, not title or
// affiliation counts. A broadly trained resident can still specialize.
function enterpriseMetrics({ profiles, centers, houses, decisions, remediation }, work) {
  const workforce = profiles.map(p => {
    const slots = Object.values(p.attention), total = sum(slots);
    return { id: p.id, home: p.home, activities: slots.length, coordination: p.coordination,
      verification: p.verification, credits: p.spent, concentration: ratio(sum(slots.map(n => n * n)), total * total) };
  });
  const methods = new Map();
  for (const w of work) if (w.execution) {
    const { method } = w.execution;
    if (!methods.has(method)) methods.set(method, { method, started: 0, completed: 0 });
    const row = methods.get(method);
    row.started++;
    if (w.phase === "done") row.completed++;
  }
  return { workforce, methods: [...methods.values()], remediation, houses: houses.filter(h => h.open).length,
    coordination: sum(workforce.map(p => p.coordination)), verification: sum(workforce.map(p => p.verification)),
    dissent: sum(decisions.map(d => d.discussion?.metrics.dissent ?? 0)),
    revenue: sum(centers.map(c => c.revenue)), committed: sum(centers.map(c => c.committed)),
    actual: sum(centers.map(c => c.actual + sum(c.periods.map(period => period.actual)))) };
}
