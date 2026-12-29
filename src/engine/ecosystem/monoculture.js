import { enterprisePortfolio } from "../enterprise-example.js";
import { concentration, coverage, commonCause, exposureLedger, overlap, roles, tail, technologyHistory,
  verificationStats } from "../technology.js";
import { institutionalMemory } from "../institutional-memory.js";
import { fields, whole } from "../playbooks/manifest.js";
import { mean, sum } from "../experiment-statistics.js";
import { oneOf, random } from "../util.js";
import { portfolioAdmission, portfolioGovernor } from "./security-governor.js";

const defaults = { strategy: "mandate", rollout: "staged", size: 8, stacks: 4, models: 1, siblings: 0,
  harness: 1, instructions: 1, evidence: 1, infrastructure: 1, local: 1, memory: 1,
  intensity: 75, evidenceShare: 40, adoption: 100, turnover: 13, reserve: 0, budget: 16,
  pace: 2, hhi: 40, limit: 50, minChecks: 2, heldOut: 0 };
const ranges = { size: [4, 16], stacks: [1, 4], budget: [12, 64], turnover: [0, 52], pace: [1, 16],
  intensity: [0, 100], evidenceShare: [0, 100], adoption: [0, 100], limit: [25, 100], hhi: [25, 100], minChecks: [1, 3] };
export function monocultureConfig(input = {}) {
  fields(input, Object.keys(defaults), "technology portfolio");
  const p = { ...defaults, ...input };
  oneOf(p.strategy, ["mandate", "critical", "rotate", "diffuse", "rebuild", "guarded"], "strategy");
  oneOf(p.rollout, ["sync", "staged", "canary", "pin"], "rollout");
  for (const [key, value] of Object.entries(defaults)) if (typeof value === "number") {
    const [low, high] = ranges[key] ?? [0, 1];
    whole(p[key], low, high, key);
  }
  return p;
}

function sitesFor(seed, size, stacks) {
  const names = enterprisePortfolio(seed).repositories.map(r => `${r.org}/${r.id}`);
  return Array.from({ length: size }, (_, index) => {
    const repo = names[index] ?? `${["port", "market", "harbor"][index % 3]}/service-${index}`;
    return { repo, org: repo.split("/")[0], index, critical: index % 4 === 0, team: index % 2,
      lead: `lead-${index}`, agent: `agent-${index}`, version: 1, rollback: 0, prior: 0,
      experience: Array(stacks).fill(0), effective: 1 };
  });
}

function rollout(sites, week, p) {
  if (!p.turnover || p.rollout === "pin") return;
  const release = 1 + Math.floor((week - 1) / p.turnover);
  const age = (week - 1) % p.turnover;
  if (release === 1 || release === sites[0].rollback) return;
  if (p.rollout === "canary" && sites[0].prior && age === 1) {
    sites[0].version = sites[0].pinned;
    sites[0].rollback = release;
    return;
  }
  for (const site of sites) {
    const delay = p.rollout === "sync" ? 0 : p.rollout === "canary" ? Number(site.index > 0) * 2 : site.index % 4;
    if (age === delay) {
      site.pinned = site.version;
      site.version = release;
    }
  }
}

function bill(p, site, stack, lesson) {
  const id = p.models ? stack : 0, host = p.harness ? stack : 0, pool = p.infrastructure ? stack : 0;
  const family = `${p.heldOut ? "orbit" : "grove"}-${p.siblings ? 0 : id}`;
  const model = `${family}/model-${id}`, source = p.evidence ? stack : 0;
  const guide = p.instructions ? host : 0, owner = p.local ? site.repo : "central";
  const knowledge = lesson?.dependency ?? (p.memory ? site.repo : "handbook");
  return { provider: `provider-${family}`, family, model, version: `${model}@${site.version}`,
    engine: `engine-${host}`, harness: `host-${host}`, skill: `skill-${host}`, mcp: `service-${host}`,
    instructions: `guide-${guide}`, policy: `policy-${guide}`, knowledge,
    workflow: `${owner}/build@${lesson?.version ?? 1}`, library: `library-${p.local ? site.repo : "central"}`,
    image: `image-${pool}`, pool: `pool-${pool}`, infrastructure: `tenant-${pool}`,
    store: `store-${p.heldOut ? pool % 2 : pool}`, tool: `check-${stack}`,
    evidence: `source-${source}`, dataset: `data-${p.heldOut ? source % 2 : source}`, rubric: `rubric-${source}` };
}

function assignments(p, site, active, providers, week, lesson) {
  const isolated = p.strategy !== "critical" || site.critical;
  const count = isolated ? providers.length : 1;
  const start = providers.indexOf(active[site.repo]);
  return roles.map((_, i) => {
    const rotation = p.strategy === "rotate" && i ? week % Math.max(1, count - 1) : 0;
    const offset = i === 4 ? 1 : i;
    const slot = rotation ? 1 + (offset - 1 + rotation) % (count - 1) : offset;
    const stack = providers[(start + slot) % count];
    return bill(p, site, stack, lesson);
  });
}

function memoryBoard(p, sites, draw) {
  return institutionalMemory({ sites, domain: "ops", policy: p.memory ? "independent" : p.local ? "copies" : "shared",
    halfLife: 180, turnover: 15, transfer: 80, restructure: 0, draw,
    replicate: (id, practice, independent) => draw("replicate", id, practice) < (independent ? .8 : .95),
    alternatives: practice => practice === "replay" ? "compare" : "replay" });
}

// Recording a provenance graph is optional; selecting a replay must never
// change the decisions, receipts, cost or random streams of the experiment.
export function monoculture(seed, input = {}, trace = false) {
  whole(seed, 0, 0xffffffff, "seed");
  const p = monocultureConfig(input);
  const draw = (...keys) => random(JSON.stringify(["monoculture", seed, ...keys]))();
  const miss = commonCause(seed, p.intensity, p.evidenceShare);
  const sites = sitesFor(seed, p.size, p.stacks);
  const governor = portfolioGovernor(sites, p), memory = memoryBoard(p, sites, draw);
  const graph = trace ? technologyHistory() : null;
  const ledger = exposureLedger(), pairs = verificationStats(), conditional = verificationStats();
  const path = [], queue = [], incidents = [], losses = [], byRepo = sites.map(() => 0);
  const reports = Array(p.stacks).fill(0), usage = reports.slice();
  let active = governor.initial, week = 0, previousWidth = 1, serial = 0, recoveryStart = 0;
  const m = { offered: 0, delivered: 0, spent: 0, operating: 0, hours: 0, conflicts: 0, integration: 0,
    loss: 0, affected: 0, peakLoss: 0, peakRecovery: 0, concurrent: 0, saturated: 0, escaped: 0, mistakes: 0, automated: 0,
    caught: 0, effectiveSum: 0, shared: 0, switches: 0, rollbacks: 0, upgrades: 0, migrationCost: 0,
    timeToDiversity: -1, rebuildCost: -1, reserveUses: 0, closed: 0, reserveCost: 0, maintenance: 0, held: 0 };
  function record(type, subject, actor, data = {}) {
    return graph ? graph.append({ ...data, at: week, type, subject, actor }) : ++serial;
  }
  function counts() {
    const bins = Array(p.stacks).fill(0);
    for (const id of Object.values(active)) bins[id]++;
    return bins;
  }
  function advance() {
    whole(++week, 1, 104, "week");
    const credits = p.size * p.budget;
    let remaining = credits;
    function pay(n) {
      if (remaining < n) return false;
      remaining -= n;
      m.spent += n;
      return true;
    }
    const observation = { counts: counts(), coverage: sites.map(s => s.effective),
      reports: reports.map((n, i) => n / (usage[i] + 1)), experience: sites.map(s => s.experience),
      experiment: sites.map(s => usage.map((_, i) => draw("try", week, s.index, i) ** 12 * 6)) };
    const order = governor.step(week, observation, credits - 3 * p.stacks - p.size - 2 * p.reserve);
    active = order.active;
    pay(order.cost);
    m.migrationCost += order.cost;
    m.switches += order.applied.length;
    if (week === 53) recoveryStart = m.migrationCost - order.cost;
    const shares = counts();
    const providers = shares.flatMap((n, i) =>
      n || !["rebuild", "diffuse", "guarded"].includes(p.strategy) ? [i] : []);
    const width = providers.length;
    const contracts = p.models ? width : 1;
    const fixed = 2 * contracts + (p.local ? sites.length : 1) + p.reserve * 2 + (p.evidence ? width : 1);
    if (!pay(fixed)) throw new Error("Unfunded portfolio");
    m.reserveCost += p.reserve * 2;
    m.operating += fixed;
    if (p.strategy === "rebuild" && week > 52 && m.timeToDiversity < 0 && concentration(shares).hhi <= .5) {
      m.timeToDiversity = week - 52;
      m.rebuildCost = m.migrationCost - recoveryStart;
    }
    memory.start(week * 7, record);
    memory.work(6, (_, cost) => {
      if (!pay(cost)) return false;
      m.maintenance += cost;
      return true;
    });
    const versions = sites.map(s => s.version);
    rollout(sites, week, p);
    const plans = sites.map(site => {
      const before = versions[site.index];
      site.prior = 0;
      const changed = before !== site.version || order.applied.some(d => d.key === site.repo) || width !== previousWidth;
      if (before > site.version) m.rollbacks++;
      if (before < site.version) m.upgrades++;
      const lesson = memory.select(site, site.agent, "release", "service");
      const bills = assignments(p, site, active, providers, week, lesson);
      site.effective = coverage(bills.slice(1, 4));
      const ids = graph && bills.map((b, i) => graph.assign(week, site.repo, site.org, roles[i], b,
        lesson ? [lesson.material] : []));
      const id = `${week}.${site.index}`;
      queue.push({ id, site, value: (site.critical ? 5 : 1) * (1 + Math.floor(3 * draw(id, "value"))),
        auto: draw(id, "adopt") * 100 < p.adoption });
      m.offered++;
      return { bills, ids, lesson, changed };
    });
    previousWidth = width;
    const slots = Math.ceil(p.size / 5);
    m.peakRecovery = Math.max(m.peakRecovery, incidents.length);
    if (incidents.length > slots + p.reserve) m.saturated++;
    const attempts = Math.min(incidents.length, slots + p.reserve, Math.floor(remaining / 3));
    m.concurrent = Math.max(m.concurrent, attempts);
    for (let i = 0; i < attempts; i++) {
      pay(3);
      const item = incidents.shift(), { site, id } = item;
      const plan = plans[site.index], alternate = i >= slots;
      const b = alternate ? bill(p, site, p.stacks, null) : plan.bills[4];
      if (alternate) m.reserveUses++;
      const failed = miss(b, site.org, week, `repair:${id}:${week}`, !alternate && plan.changed);
      const assignment = alternate && graph ? graph.assign(week, site.repo, site.org, "reserve", b) : plan.ids?.[4];
      item.parent = record("recovery", id, site.agent, { repo: site.repo, parents: [item.parent],
        materials: [assignment], result: failed ? "retry" : "verified" });
      if (failed) incidents.push(item);
      else m.closed++;
    }
    const affected = new Set();
    const deferred = [];
    while (queue.length) {
      const item = queue[0], { site, id, value, auto } = item;
      const { bills, changed, ids, lesson } = plans[site.index];
      if (auto && !portfolioAdmission(p, site.critical, bills, site.effective)) {
        deferred.push(queue.shift());
        m.held++;
        continue;
      }
      const supplier = active[site.repo];
      const heterogeneous = bills[0].tool !== bills[1].tool;
      const volume = shares[supplier] >= p.size / 2;
      const trained = site.experience[supplier] >= 2 || shares[supplier] >= 4;
      const cost = auto ? 6 + Number(!volume) + Number(!trained) + Number(heterogeneous) +
        Number(changed) + Number(p.local) : 13;
      if (remaining < cost + 4) break; // Reserve two rework and two interface credits.
      queue.shift();
      const errors = bills.map((b, i) => auto ? miss(b, site.org, week, `${id}:${roles[i]}`, changed) :
        draw("manual", id, i) < .2);
      const votes = errors.slice(1, 4), conflict = votes.some(Boolean) && !votes.every(Boolean);
      const escaped = errors[0] && votes.every(Boolean);
      const repair = errors[0] && !escaped;
      const integration = auto && heterogeneous && draw("interface", id) < (changed ? .22 : .06);
      const fee = cost + Number(conflict) + Number(repair) + 2 * Number(integration);
      pay(fee);
      m.operating += fee;
      m.hours += fee + 2 * Number(conflict) + 4 * Number(integration);
      m.integration += Number(integration);
      m.conflicts += Number(conflict);
      m.delivered++;
      m.mistakes += Number(errors[0]);
      m.caught += Number(repair);
      pairs.record(errors);
      if (errors[0]) conditional.record(errors);
      if (auto) {
        m.automated++;
        usage[supplier]++;
        site.experience[supplier] = Math.min(4, site.experience[supplier] + 1);
        m.effectiveSum += site.effective;
        m.shared += mean(bills.slice(1, 4).map(b => overlap(bills[0], b)));
        for (const b of bills.slice(0, 4)) ledger.add(b, value, site.critical);
      }
      const sessions = [];
      if (graph && auto) for (let i = 0; i < 4; i++) {
        sessions.push(record(i ? "verification" : "execution", id, site.agent, { repo: site.repo, org: site.org,
          role: roles[i], changed, materials: [ids[i]], parents: i ? [sessions[0]] : [],
          ...(i && { judgment: errors[i] === errors[0] ? "accept" : "challenge" }) }));
      }
      const parent = record("delivery", id, auto ? site.agent : site.lead, { repo: site.repo, org: site.org,
        materials: sessions, value, conflict, integration, automatic: auto });
      if (!escaped) continue;
      affected.add(site.repo);
      m.escaped++;
      site.prior++;
      if (auto) reports[supplier]++;
      item.parent = record("incident", id, site.lead, { repo: site.repo, org: site.org, parents: [parent], value });
      incidents.push(item);
      if (auto) memory.evaluate(lesson, item.parent);
      memory.observe({ issue: id, site, actor: site.lead, day: week * 7, cue: "release", component: "service",
        recommendation: draw("advice", id) < .5 ? "replay" : "compare", confidence: .75,
        evidence: [item.parent], source: "incident" });
    }
    queue.unshift(...deferred);
    for (const item of incidents) byRepo[item.site.index] += item.value;
    const loss = sum(incidents.map(i => i.value));
    losses.push(loss);
    m.loss += loss;
    m.peakLoss = Math.max(m.peakLoss, loss);
    m.affected = Math.max(m.affected, affected.size);
    governor.measure(week, { loss, queue: queue.length });
    path.push({ week, loss, affected: [...affected], backlog: queue.length, open: incidents.length,
      spent: m.spent, delivered: m.delivered, total: m.loss, supplierHHI: concentration(shares).hhi });
  }
  function measures() {
    const c = ledger.read("family"), review = conditional.report()["review:test"];
    return { ...m, week, backlog: queue.length, open: incidents.length, nominal: 3,
      effective: m.automated ? m.effectiveSum / m.automated : -1, overlap: m.automated ? m.shared / m.automated : -1,
      hhi: c.hhi ?? -1, diversity: c.diversity ?? -1, evidenceHHI: ledger.read("dataset").hhi ?? -1,
      joint: review?.joint ?? -1, cofailure: review?.conditional ?? -1,
      agreement: review?.agreement ?? -1, lossHHI: concentration(byRepo).hhi ?? -1,
      efficiency: m.operating ? m.delivered * 100 / m.operating : 0,
      ...week ? tail(losses) : { threshold: 0, shortfall: 0 },
      adopted: memory.measures().adopted, learningQueue: memory.measures().learningQueue };
  }
  return { advance, measures, report: () => ({ path, layers: ledger.report(), pairs: pairs.report(),
    conditional: conditional.report(), memory: memory.measures(), decisions: governor.history, events: graph?.events() }) };
}
