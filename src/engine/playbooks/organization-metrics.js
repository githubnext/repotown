import { DAY, WEEK } from "./settings.js";

const rate = (n, total) => total ? n / total : null;
const mean = values => rate(values.reduce((n, x) => n + x, 0), values.length);
const available = a => a.stage !== "departed" && a.stage !== "dormant";
const contributed = a => a.first != null;

function concentration(values) {
  const total = values.reduce((n, x) => n + x, 0);
  return total ? values.reduce((n, x) => n + (x / total) ** 2, 0) : null;
}

function cohort(people) {
  const contributors = people.filter(contributed), active = contributors.filter(available).length;
  const departed = contributors.filter(a => a.left != null).length, activated = contributors.length;
  return { acquisition: people.length, activated, activation: rate(activated, people.length),
    active, departed, dormant: activated - active - departed, retention: rate(active, activated), churn: rate(departed, activated) };
}

function survivalCurve(contributors, now) {
  const times = new Map();
  for (const a of contributors) {
    const seconds = (a.left ?? now) - a.first;
    if (!times.has(seconds)) times.set(seconds, { days: seconds / DAY, departed: 0, censored: 0 });
    const row = times.get(seconds);
    if (a.left == null) row.censored++;
    else row.departed++;
  }
  let atRisk = contributors.length, survival = 1;
  return [...times.values()].sort((a, b) => a.days - b.days).map(row => {
    // Kaplan–Meier: tied departures occur before censoring.
    survival *= 1 - row.departed / atRisk;
    const point = { ...row, atRisk, survival };
    atRisk -= row.departed + row.censored;
    return point;
  });
}

function replacement(people) {
  const changes = [];
  for (const a of people) {
    if (a.career.length >= 24) return null; // The initial role may have fallen out of the career log.
    let held = false;
    for (const { event, at } of a.career) {
      if (event === "maintainer") held = true;
      if (event === "promote") {
        held = true;
        changes.push({ at, vacancy: false });
      } else if (held && (event === "resign" || event === "departed")) {
        held = false;
        changes.push({ at, vacancy: true });
      }
    }
  }
  let lost = 0, filled = 0;
  for (const change of changes.sort((a, b) => a.at - b.at || Number(b.vacancy) - Number(a.vacancy))) {
    if (change.vacancy) lost++;
    else if (filled < lost) filled++;
  }
  return rate(filled, lost);
}

function lifecycle(people, now) {
  const weeks = new Map(), independent = [];
  for (const a of people) {
    const week = Math.floor(a.joined / WEEK);
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week).push(a);
    const core = a.career.find(r => r.event === "core");
    if (core && a.career.length < 24) independent.push((core.at - a.joined) / DAY);
  }
  const contributors = people.filter(contributed), merged = people.filter(a => a.firstMerge != null);
  const eligible = people.filter(a => a.pulls >= 2 && a.merges);
  const inactive = people.filter(a => a.returns || a.career.some(r => r.event === "dormant"));
  return { ...cohort(people),
    firstContributionDays: mean(contributors.map(a => (a.first - a.joined) / DAY)),
    firstMergeDays: mean(merged.map(a => (a.firstMerge - a.joined) / DAY)), merged: merged.length,
    independentDays: mean(independent), independent: independent.length,
    promotionRate: rate(eligible.filter(a => a.promotions).length, eligible.length),
    reactivationRate: rate(inactive.filter(a => a.returns).length, inactive.length),
    returning: contributors.filter(a => available(a) && a.returns).length,
    maintainers: people.filter(a => available(a) && a.maintainer).length,
    maintainerReplacement: replacement(people),
    cohorts: [...weeks].sort(([a], [b]) => a - b).map(([week, group]) => ({ week, ...cohort(group) })),
    survival: survivalCurve(contributors, now) };
}

function knowledge(people, components) {
  const owners = new Map(components.map(c => [c.path, new Set()])), shares = [];
  for (const a of people) {
    let paths = 0;
    for (const { path, value } of a.skills) {
      const experts = owners.get(path);
      if (value >= .3 && experts && !experts.has(a.id)) {
        experts.add(a.id);
        paths++;
      }
    }
    shares.push(paths);
  }
  const criticalDependencies = [], docs = [];
  let covered = 0, redundant = 0, minimum = Infinity;
  for (const { path, sources } of components) {
    const experts = owners.get(path);
    const doc = sources.find(s => s.kind === "documentation");
    if (doc) docs.push(doc.freshness);
    if (!experts.size) continue;
    covered++;
    minimum = Math.min(minimum, experts.size);
    if (experts.size > 1) redundant++;
    else criticalDependencies.push({ path, owner: experts.values().next().value });
  }
  const n = components.length;
  return { coverage: rate(covered, n), redundancy: rate(redundant, n), concentration: concentration(shares),
    truckFactor: covered ? minimum : n ? 0 : null, criticalDependencies,
    documentation: rate(docs.length, n), freshness: mean(docs) };
}

function fragmentation(nodes) {
  const seen = new Set();
  let connected = 0;
  for (const node of nodes.values()) {
    if (seen.has(node)) continue;
    const stack = [node], before = seen.size;
    seen.add(node);
    while (stack.length) {
      for (const other of stack.pop().neighbors) {
        if (seen.has(other)) continue;
        stack.push(other);
        seen.add(other);
      }
    }
    const size = seen.size - before;
    connected += size * (size - 1);
  }
  return nodes.size < 2 ? null : 1 - connected / (nodes.size * (nodes.size - 1));
}

function network(active, newcomers) {
  const nodes = new Map();
  for (const a of active) nodes.set(a.id, { id: a.id, neighbors: new Set(), outgoing: new Set(), incoming: 0,
    reliability: new Map(a.evidence.filter(r => r.kind === "reliability" && r.good + r.bad > 0)
      .map(r => [r.domain, r.good / (r.good + r.bad)])) });
  let edges = 0, reciprocal = 0, persistent = 0, maxIn = 0, integrated = 0;
  const mentored = new Set(), errors = [];
  for (const a of active) {
    const from = nodes.get(a.id);
    for (const edge of a.edges) {
      const to = nodes.get(edge.to);
      if (!to) continue;
      for (const [domain, trust] of Object.entries(edge.trust)) {
        if (to.reliability.has(domain)) errors.push(Math.abs(trust - to.reliability.get(domain)));
      }
      if (edge.mentorship >= .1) mentored.add(to);
      if (edge.collaboration < .1) continue;
      edges++;
      if (edge.at - edge.since >= WEEK) persistent++;
      if (to.outgoing.has(from)) reciprocal += 2;
      from.outgoing.add(to);
      from.neighbors.add(to);
      to.neighbors.add(from);
      maxIn = Math.max(maxIn, ++to.incoming);
    }
  }
  for (const id of newcomers) {
    if ([...nodes.get(id).neighbors].some(n => !newcomers.has(n.id))) integrated++;
  }
  const n = nodes.size;
  return { density: rate(edges, n * (n - 1)), reciprocity: rate(reciprocal, edges),
    centralization: n < 2 ? null : (n * maxIn - edges) / (n - 1) ** 2,
    persistence: rate(persistent, edges), mentoring: rate(mentored.size, n), fragmentation: fragmentation(nodes),
    newcomerIntegration: rate(integrated, newcomers.size), trustCalibrationError: mean(errors), trustComparisons: errors.length };
}

function reputation(active, newcomers) {
  const scores = [], uncertainty = [], errors = [], fresh = [], established = [];
  for (const a of active) {
    // Each observation also has a domain row. Use the pooled row once.
    const rows = a.evidence.filter(r => r.domain === "*" && r.good + r.bad > 0);
    const group = newcomers.has(a.id) ? fresh : established;
    group.push(mean(rows.map(r => r.mean * r.confidence)) ?? 0);
    if (!rows.length) continue;
    scores.push(mean(rows.map(r => r.mean)));
    uncertainty.push(mean(rows.map(r => r.uncertainty)));
    const delivery = rows.find(r => r.kind === "delivery");
    if (delivery && a.pulls && a.merges <= a.pulls) errors.push(Math.abs(delivery.mean - a.merges / a.pulls));
  }
  return { evidenceCoverage: rate(scores.length, active.length), uncertainty: mean(uncertainty),
    reputation: mean(scores), reputationConcentration: concentration([...fresh, ...established]),
    reputationError: mean(errors), reputationComparisons: errors.length,
    newcomerDisadvantage: scores.length && fresh.length && established.length ? Math.max(0, mean(established) - mean(fresh)) : null };
}

export function organizationMetrics(snapshot) {
  if (!snapshot) return null;
  const { actors, components, now } = snapshot;
  const people = actors.filter(a => a.origin !== "agent"), present = people.filter(available);
  const active = present.filter(contributed);
  const newcomers = new Set(active.filter(a => now - a.joined < 30 * DAY).map(a => a.id));
  return { ...lifecycle(people, now), ...knowledge(present, components), newcomers: newcomers.size,
    ...network(active, newcomers), ...reputation(active, newcomers) };
}
