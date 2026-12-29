import { aggregatePressure } from "./ecosystem/agent-arms-race.js";
import { researchMarket } from "./ecosystem/research-market.js";
import { conditionTraits } from "./ecosystem/security-marketplace.js";
import { measure, partialIdentificationBounds } from "./latent-estimation.js";
import { fields, whole } from "./playbooks/manifest.js";
import { createProvenance } from "./provenance.js";
import { groupEpisodes } from "./related.js";
import { fileClaim, securityLedger } from "./security-contracts.js";
import { commonCause } from "./technology.js";
import { oneOf, random } from "./util.js";

const domains = ["dependency and supply chain", "identity and permissions", "build and artifact integrity"];
const defaults = { pressure: "continuous", provider: "autonomous", agents: 3, sources: 3, interval: 3,
  authorization: 100, validators: 3, engineers: 2, verifiers: 2, calendar: 0, insured: 1, freshness: 6 };
export function securityContract(input = {}) {
  fields(input, Object.keys(defaults), "security campaign");
  const s = { ...defaults, ...input };
  oneOf(s.pressure, ["continuous", "accelerating", "bursty", "systemic", "benign"], "pressure");
  oneOf(s.provider, ["human", "autonomous", "supervised"], "assessment provider");
  for (const key of ["agents", "validators", "engineers", "verifiers"]) whole(s[key], 0, 100, key);
  for (const key of ["calendar", "insured"]) whole(s[key], 0, 1, key);
  for (const key of ["interval", "freshness", "sources"]) whole(s[key], 1, 100, key);
  whole(s.authorization, 0, 100, "authorization");
  return s;
}

// Only aggregate workload draws, keyed independently of any treatment or decision.
export function pressureWeek(draw, regime, week) {
  const shock = draw("region", Math.floor(week / 4)) < .24;
  const intensity = { continuous: 1, accelerating: .5 + week / 22, benign: 0,
    bursty: draw("burst", week) < .2 ? 4 : .35, systemic: shock ? 3 : .6 }[regime];
  const persistence = 8 + 16 * draw("duration", week);
  const concurrency = 1 + Math.floor(4 * draw("parallel", week));
  const cost = .6 + draw("price", week);
  return { pressure: aggregatePressure(intensity, persistence, concurrency, 85, 90, cost, 95, 85),
    systemic: regime === "systemic" && shock, persistence, concurrency, cost };
}

export function securityOperations(seed, portfolio, campaigns, report) {
  const s = portfolio.security, log = createProvenance(), money = securityLedger();
  const draw = (...keys) => random(JSON.stringify([seed, "security", ...keys]))();
  const market = researchMarket(draw, domains, .02);
  const blind = commonCause(seed, portfolio.concentration, 80);
  const accounts = new Map(), shifts = new Map();
  const assessors = campaigns.filter(c => c.model === "assessment");
  money.open("enterprise", 0);
  money.open("carrier", 0);
  let host, week, environment, policy, slots;
  const m = { assessments: 0, authorized: 0, authorizationDelay: 0, arrivals: 0, findings: 0,
    duplicatesReported: 0, falseAssurance: 0, falseReports: 0, pendingEvidence: 0, missedEvidence: 0,
    deployed: 0, verified: 0, customerExposure: 0, securityIncidents: 0, oversight: 0, blocked: 0 };
  function record(a, type, parents = [], detail = {}) {
    return portfolio.trace ? log.append({ at: week, type, repo: a.repo.name, parents, ...detail }) : 0;
  }
  function initialize(repo) {
    const a = { repo, debt: [], cases: new Map(), evidence: new Map(), next: 0, authorized: false };
    accounts.set(repo.name, a);
    const enrolled = assessors.some(c => repo.assets.some(asset => asset.workflow === c.index + 1));
    if (!enrolled || draw(repo.id, "scope") * 100 >= s.authorization) {
      record(a, enrolled ? "not authorized" : "not enrolled");
      return;
    }
    const request = record(a, "authorization requested");
    host.enqueue(host.control, repo.team, "authorization", 1, () => {
      a.authorized = true;
      a.approval = record(a, "authorized", [request]);
      m.authorized++;
      m.authorizationDelay += week;
    });
  }
  function pressure(a) {
    const id = `${a.repo.id}:${week}`;
    const { pressure, systemic } = environment;
    if (draw(id, "arrival") < (!week ? .6 : .035 + pressure * .055) || systemic && draw(week, "cluster") < .24) {
      const traits = conditionTraits(draw, id);
      a.debt.push({ ...traits, id, domain: domains[Math.floor(draw(id, "domain") * domains.length)],
        users: 10 + Math.floor(90 * draw(id, "users")), fixed: false });
      m.arrivals++;
    }
    for (const d of a.debt) if (!d.fixed) {
      m.customerExposure += d.users;
      if (draw(d.id, week, "loss") >= pressure * .02 * d.severity / d.persistence &&
          !(systemic && draw(week, "incident") < .12)) continue;
      const damage = d.users * d.severity;
      money.post(week, "damage", "incident", damage, "enterprise", null, d.id);
      const award = fileClaim(policy, week, damage, systemic, true);
      money.post(week, "transfer", "settlement", award.amount, "carrier", "enterprise", d.id);
      m.securityIncidents++;
    }
  }
  function start(h) {
    host = h;
    environment = pressureWeek(draw, s.pressure, week);
    if (!(week % 52)) policy = s.insured ? { start: week, end: week + 52, remaining: 3000, deductible: 30 } : null;
    const staffed = !s.calendar || week % 4 !== 3;
    slots = { validate: staffed ? s.validators : 0, coordinate: staffed ? s.engineers : 0,
      retest: staffed ? s.verifiers : 0 };
    shifts.clear();
    const offers = [];
    for (const repo of h.repositories) {
      if (!accounts.has(repo.name)) initialize(repo);
      const a = accounts.get(repo.name);
      pressure(a);
      if (s.provider === "autonomous" || !staffed || !a.authorized || week < a.next || !repo.visible) continue;
      offers.push({ project: repo.id, scoped: true, program: true, roles: ["professional", "consultancy", "internal"],
        eligibility: 0, competition: 0, remaining: 100, expectedReward: 0, validationChance: 1,
        topic: domains[week % domains.length] });
    }
    if (offers.length) market.allocate(week, offers, (offer, person) => shifts.set(offer.project, person));
    if (assessors.length && s.agents && week && !(week % 13) && s.provider !== "human") {
      const teams = portfolio.ownership === "Local" ? new Set(h.repositories.map(repo => repo.team)) : [h.platform];
      for (const team of teams) host.enqueue(host.control, team, "migration", s.agents);
    }
  }
  function observe(repo) {
    const a = accounts.get(repo.name), tasks = [];
    if (a.authorized) {
      if (week >= a.next && (s.provider === "human" || s.agents) && (s.provider === "autonomous" || shifts.has(repo.id)))
        tasks.push({ worker: "assess", target: `${repo.id}/assessment/${week}`, age: week - a.next });
      for (const c of a.cases.values()) if (!c.busy && c.worker)
        tasks.push({ worker: c.worker, target: c.id, age: week - c.at, blocked: slots[c.worker] ? "" : "shift unavailable" });
    }
    return { authorized: a.authorized, tasks };
  }
  function deliver(a, assessment, at, reports, campaign) {
    m.pendingEvidence--;
    const evidence = record(a, "evidence consolidated", [assessment], { sampled: at, reports: reports.length });
    for (const { domain, source, condition, finding } of reports) {
      const key = `${domain}/${source}`, prior = a.evidence.get(key);
      if (!prior || prior.at <= at) a.evidence.set(key, { domain, source, at, finding: finding || (prior?.at === at && prior.finding) });
      if (!finding) {
        if (condition) m.falseAssurance++;
        continue;
      }
      if (condition?.case) {
        m.duplicatesReported++;
        record(a, "duplicate", [evidence, condition.case.event], { subject: condition.case.id });
        continue;
      }
      const id = `F${++m.findings}`;
      const event = record(a, "finding", [evidence], { subject: id, domain, source });
      const c = { id, event, condition, at: week, worker: "validate", busy: false, attempts: 0, parents: [{ campaign }] };
      if (condition) condition.case = c;
      else m.falseReports++;
      a.cases.set(id, c);
    }
  }
  function assess(a, trace) {
    const at = week, { repo } = a, person = shifts.get(repo.id);
    const human = s.provider === "human", count = human ? 1 : s.agents, reports = [];
    const version = Math.floor(week / 13);
    const assessment = record(a, "assessment", [a.approval], { actor: person?.id ?? s.provider,
      campaign: trace.campaign, subject: trace.target, version, count });
    a.next = week + s.interval;
    m.assessments++;
    for (let i = 0; i < count; i++) {
      const source = human ? person.id : `family-${i % s.sources}`;
      const bill = { family: source, engine: source, library: source, instructions: source, version: `${source}/${version}`,
        knowledge: source, dataset: source, rubric: source, pool: "hosted", store: source };
      const failure = blind(bill, portfolio.ownership, week + 1, `${repo.id}/${source}/${week}`);
      for (const domain of domains) {
        const items = a.debt.filter(d => !d.fixed && d.domain === domain);
        for (const condition of items.length ? items : [null]) {
          const expertise = person ? person.skill + Number(person.specialty === domain) * .1 :
            .65 + .3 * draw(source, domain, version);
          const result = measure({ truth: !!condition, sensitivity: failure ? 0 :
            Math.min(1, expertise * (condition?.visibility ?? 1)), specificity: .99, coverage: .94,
            reporting: Math.min(1, person?.quality ?? .9),
            random: random(JSON.stringify([seed, repo.id, at, source, domain, condition?.id])) });
          if (result.observed) reports.push({ condition, domain, source, finding: result.finding });
          else m.missedEvidence++;
        }
      }
    }
    m.pendingEvidence++;
    const finish = () => host.later(Math.max(1, portfolio.lag), () => deliver(a, assessment, at, reports, trace.campaign));
    if (person) host.enqueue(host.control, repo.team, "review", human ? person.fee : 1, finish);
    else finish();
  }
  function apply(repo, task, trace) {
    const a = accounts.get(repo.name), { worker, target } = task;
    if (!a.authorized) return { status: "deferred", reason: "authorization" };
    if (worker === "assess") {
      if (week < a.next) return { status: "duplicate" };
      assess(a, trace);
      return { status: "assessed" };
    }
    const c = a.cases.get(target);
    if (!c || c.busy || c.worker !== worker) return { status: "duplicate" };
    if (!slots[worker]) return { status: "deferred", reason: "shift unavailable" };
    slots[worker]--;
    c.busy = true;
    c.parents.push({ campaign: trace.campaign });
    const stage = (type, actor) => {
      c.event = record(a, type, [c.event], { subject: target, campaign: trace.campaign, actor });
    };
    const next = worker => { c.worker = worker; c.busy = false; c.at = week; };
    const work = (kind, hours, done) => host.enqueue(host.control, repo.team, kind, hours, done);
    if (worker === "validate") {
      work("specialist", 1, () => {
        stage(c.condition ? "independently validated" : "dismissed", "validator");
        if (!c.condition) {
          report(c, false);
          return next(null);
        }
        stage("private disclosure", "coordinator");
        next("coordinate");
      });
    } else if (worker === "coordinate") {
      c.attempts++;
      stage("remediation", "engineer");
      work("repair", c.condition.effort, () => work("review", 1, () => work("deploy", .5, () => {
        c.condition.fixed = draw(c.condition.id, c.attempts, "repair") < .89;
        m.deployed++;
        stage("deployment", "operator");
        next("retest");
      })));
    } else {
      work("specialist", 1, () => {
        stage("independent retest", "verifier");
        if (!c.condition.fixed) return next("coordinate");
        stage("verified recovery", "verifier");
        m.verified++;
        report(c, true);
        next(null);
      });
    }
    return { status: "queued" };
  }
  function read(row, costs) {
    let effective = 0, independent = 0, securityDebt = 0, undiscovered = 0, unverified = 0;
    const queues = { validate: 0, coordinate: 0, retest: 0 };
    for (const a of accounts.values()) {
      for (const domain of domains) {
        const fresh = [...a.evidence.values()].filter(e => e.domain === domain && week - e.at < s.freshness);
        effective += Number(fresh.length > 0);
        independent += Number(fresh.length > 1);
      }
      for (const d of a.debt) {
        securityDebt += Number(!d.fixed);
        undiscovered += Number(!d.case);
        unverified += Number(d.fixed && !!d.case.worker);
      }
      for (const c of a.cases.values()) if (c.worker) queues[c.worker]++;
    }
    const population = accounts.size * domains.length;
    const { damage } = money.reconcile(), transferred = 0 - money.account("carrier").balance;
    return { ...m, pressure: environment.pressure, effectiveCoverage: effective / population,
      independentCoverage: independent / population, coverageGaps: population - effective,
      securityDebt, undiscovered, unverified, validationBacklog: queues.validate, repairBacklog: queues.coordinate,
      retestBacklog: queues.retest, damage, transferred, retained: damage - transferred,
      inference: row.credits / 100, infrastructure: row.runnerHours * 2, maintenanceCost: row.maintenance * 60,
      migrationCost: costs.migration ?? 0, recoveriesPerThousand: row.cost ? m.verified * 1000 / row.cost : 0 };
  }
  function inspect() {
    const repos = [...accounts.values()].map(a => ({ name: a.repo.name, authorized: a.authorized,
      visible: a.repo.visible, evidence: [...a.evidence.values()].filter(e => week - e.at < s.freshness) }));
    const observed = repos.filter(r => r.evidence.some(e => e.finding)).length;
    const events = log.events();
    const edges = events.flatMap(e => e.parents.map(source => ({ episode: e.repo, source, target: e.id,
      from: events[source - 1].type, to: e.type, trait: e.type === "finding" ? "evidence" : "action" })));
    return { repos, events, episodes: groupEpisodes(1, edges).episodes,
      bounds: partialIdentificationBounds({ observed, population: repos.length,
      sensitivity: [.3, 1], specificity: [.9, 1], reporting: [0, 1] }) };
  }
  return { start, observe, apply, read, inspect, clock(now) { week = now; },
    blocked() { m.blocked++; }, oversee(hours) { m.oversight += hours; } };
}
