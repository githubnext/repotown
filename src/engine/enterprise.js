import { fail, isObject, random } from "./util.js";
import { activities, competencies, initializeProfile, methods, neighborhoods } from "./enterprise-catalog.js";
import { enterpriseManagement, validateProposals } from "./enterprise-management.js";
import { levelAt } from "./playbooks/flow.js";
import { fiscalPeriod, HOUR, monthAnniversary } from "./playbooks/calendar.js";
import { compareUtility } from "./playbooks/decision.js";
import { sampleRun } from "./economy.js";
import { transaction, transactionId } from "./economic-accounting.js";

const indexed = rows => new Map(rows.map(r => [r.id, r]));
const whole = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
const names = values => Array.isArray(values) && values.every(v => typeof v === "string" && v &&
  !Object.hasOwn(Object.prototype, v)) && new Set(values).size === values.length;
const sum = rows => rows.reduce((n, x) => n + x, 0);
const round = n => Math.round(n * 100) / 100;
const ai = method => method === "delegate" || method === "assisted";
const human = method => ["consult", "collaborate", "escalate"].includes(method);

export function chargeCenter(c, key, cost) {
  c.costs[key] = round((c.costs[key] ?? 0) + cost);
  c.actual = round(c.actual + cost);
}

export const remainingFunding = c => round(c.funding - c.actual - c.committed);

export function validateEnterprise(config, index) {
  const e = config.enterprise;
  if (!e) {
    if (config.work.some(w => w.activity || w.house) || config.actors.some(a => a.profile)) fail("Missing enterprise");
    return;
  }
  if (isObject(e.period)) {
    if (!index.calendar || ![1, 3, 12].includes(e.period.months) ||
        Object.keys(e.period).some(k => !["months", "startMonth"].includes(k))) fail("Invalid fiscal period or missing calendar");
    fiscalPeriod(index.calendar.start, e.period.startMonth);
  } else if (!whole(e.period, 1)) fail("Invalid enterprise period");
  if (!whole(e.delay ?? 1, 1) || !whole(e.span ?? 6, 1) ||
      e.delegations != null && !Array.isArray(e.delegations)) fail("Invalid enterprise policy");
  for (const rows of [e.centers, e.houses, e.proposals ?? [], e.contracts ?? []])
    if (!Array.isArray(rows) || !names(rows.map(r => r.id))) fail("Invalid enterprise IDs");
  const centers = indexed(e.centers), houses = indexed(e.houses), profiles = new Map();
  for (const a of config.actors) if (a.profile) {
    if (!names([a.id]) || ["app", "agent"].includes(a.kind)) fail("Invalid enterprise resident");
    profiles.set(a.id, initializeProfile(config.seed, a, e.archetypes));
  }
  const org = id => houses.get(id)?.org;
  for (const c of e.centers) {
    if (!index.orgs.has(c.org) || !c.unit || !whole(c.funding) || !whole(c.headcount) ||
      c.frozen != null && typeof c.frozen !== "boolean" ||
      !["infrastructure", "tooling", "github"].every(k => whole(c[k] ?? 0))) fail(`Invalid cost center: ${c.id}`);
  }
  for (const h of e.houses) {
    if (!Object.hasOwn(neighborhoods, h.neighborhood) || !neighborhoods[h.neighborhood].includes(h.type) ||
        !h.org || centers.get(h.center)?.org !== h.org || !whole(h.capacity, 1) || !whole(h.cost ?? 0) ||
        !names(h.repositories) || !h.repositories.length || h.repositories.some(id => index.repos.get(id)?.org !== h.org) ||
        h.lead && org(profiles.get(h.lead)?.home) !== h.org || !fraction(h.reporting ?? 1) ||
        !names(h.links ?? []) || h.links?.some(id => org(id) !== h.org) ||
        !names(h.rights ?? []) || !names(h.access ?? []) || !names(h.objectives ?? []) ||
        h.open != null && typeof h.open !== "boolean")
      fail(`Invalid enterprise house: ${h.id}`);
  }
  for (const p of profiles.values()) {
    const parent = org(p.home);
    if (!parent || typeof p.title !== "string" || !p.title || p.title.length > 120 ||
      ![p.reportsTo, p.affiliations, p.access, p.rights, p.tools, p.objectives].every(names) ||
      p.affiliations.some(id => org(id) !== parent) || p.reportsTo.some(id => org(profiles.get(id)?.home) !== parent) ||
      !whole(p.budget) || !isObject(p.responsibilities) ||
      Object.entries(p.responsibilities).some(([id, n]) => !Object.hasOwn(activities, id) || !fraction(n)) ||
      sum(Object.values(p.responsibilities)) > 1.000001 ||
      ![p.incentives, p.preferences, p.beliefs].every(row => isObject(row) && Object.values(row).every(fraction)))
      fail(`Invalid enterprise profile: ${p.id}`);
    const pending = new Set(p.reportsTo);
    for (const id of pending) {
      if (id === p.id) fail("Reporting cycle");
      for (const next of profiles.get(id)?.reportsTo ?? []) pending.add(next);
    }
  }
  for (const d of e.delegations ?? []) {
    if (!profiles.get(d.by)?.rights.includes(d.right) || !profiles.has(d.to) ||
        org(profiles.get(d.to).home) !== org(profiles.get(d.by).home)) fail("Invalid enterprise delegation");
  }
  for (const w of config.work) {
    if (!w.activity && !w.house) continue;
    const h = houses.get(w.house), spec = activities[w.activity];
    if (!h?.repositories.includes(w.repo) || !Object.hasOwn(activities, w.activity) || !profiles.has(w.actor) ||
        !names(w.methods ?? ["direct"]) || w.methods?.length === 0 ||
        w.requires != null && (!isObject(w.requires) || Object.entries(w.requires).some(([k, n]) => !competencies.includes(k) || !fraction(n))) ||
        w.right != null && !names([w.right]) || w.access != null && !names([w.access]) ||
        w.methods?.some(m => !methods.includes(m)) || w.methods?.some(human) && !profiles.has(w.partner) ||
        w.methods?.includes("delegate") && !["app", "agent"].includes(index.actors.get(w.agent)?.kind) ||
        !fraction(w.error ?? 0) || w.workflow || w.placements || w.speculative || w.credits || w.transferFrom ||
        index.repos.get(w.repo).town && (!spec.pull || w.methods?.some(m => !["direct", "delegate"].includes(m)) ||
          w.methods?.includes("delegate") && w.agent !== "copilot") ||
        !spec.pull && (w.operations || w.actions || w.ci || w.deploy || w.component || w.reviewers?.length) ||
        w.project && !e.proposals?.some(r => r.id === w.project && r.kind === "invest" && r.house === w.house))
      fail(`Invalid enterprise work: ${w.id}`);
  }
  for (const c of e.contracts ?? []) {
    if (!centers.has(c.center) || !c.customer || !whole(c.revenue) || !fraction(c.risk) || !whole(c.due, 1) ||
        !names(c.needs) || !c.needs.length || c.needs.some(id => index.repos.get(index.items.get(id)?.repo)?.org !== centers.get(c.center).org))
      fail(`Invalid contract: ${c.id}`);
  }
  validateProposals(e, houses, profiles, index);
}

export function enterpriseSimulation(config, saved, host) {
  const e = config.enterprise;
  if (!e) return;
  const { work, emit, people, pools } = host;
  const state = structuredClone(saved ?? {
    profiles: config.actors.filter(a => a.profile).map(a => initializeProfile(config.seed, a, e.archetypes)),
    houses: e.houses.map(h => ({ ...h, open: h.open !== false, incoming: [], completed: 0, commitments: [] })),
    centers: e.centers.map(c => ({ ...c, committed: 0, actual: 0, revenue: 0, costs: {}, periods: [] })),
    contracts: (e.contracts ?? []).map(c => ({ ...c, active: true, renewals: 0 })),
    decisions: [], reports: [], messages: [], history: [], remediation: 0,
  });
  const profiles = indexed(state.profiles), houses = indexed(state.houses), centers = indexed(state.centers);
  const employed = id => host.index.actors.has(id) && host.index.actors.get(id).employed !== false;
  const residents = h => state.profiles.filter(p => p.home === h.id && employed(p.id));
  const authorized = (p, right) => !right || p.rights.includes(right) ||
    houses.get(p.home).rights?.includes(right) && houses.get(p.home).lead === p.id ||
    e.delegations?.some(d => d.to === p.id && d.right === right && employed(d.by));
  const informed = (p, key) => !key || p.access.includes(key) || houses.get(p.home).access?.includes(key);
  const charge = chargeCenter;
  function capacity() {
    for (const c of state.centers) c.staff = c.available = c.recurring = 0;
    for (const h of state.houses) {
      const members = residents(h), c = centers.get(h.center);
      h.residents = members.map(p => p.id);
      h.available = members.filter(p => !p.onboarding).length;
      if (members.length > h.capacity || !h.open && members.length) fail(`Invalid staffing: ${h.id}`);
      if (h.neighborhood !== "External") {
        c.staff += members.length;
        c.available += h.available;
        c.recurring += sum(members.map(p => host.index.actors.get(p.id).wage ?? 1));
      }
      c.recurring += h.open ? h.cost ?? 0 : 0;
      h.incoming = [];
      h.completed = 0;
      h.commitments = state.contracts.filter(c => c.active && c.needs.some(id =>
        work.get(id).house === h.id && work.get(id).phase !== "done")).map(c => c.id);
    }
    for (const w of work.values()) if (w.house && w.phase !== "scheduled") {
      const h = houses.get(w.house);
      if (w.phase === "done") h.completed++;
      else h.incoming.push(w.id);
    }
    for (const c of state.centers) {
      c.recurring += (c.infrastructure ?? 0) + (c.tooling ?? 0) + (c.github ?? 0);
      if (c.staff > c.headcount) fail(`Headcount exceeded: ${c.id}`);
      c.remaining = remainingFunding(c);
    }
  }
  capacity();
  const management = enterpriseManagement(e, state, { work, emit, people, pools, available: host.available,
    current: () => host.index, profiles, houses, centers, residents, employed, informed, authorized, charge, capacity, seed: config.seed });

  const fiscal = isObject(e.period) ? e.period : null;
  const origin = host.index.calendar?.start;
  function begin(time) {
    const now = fiscal && origin + time * HOUR;
    if (fiscal ? !time || now >= state.nextPeriod : time % e.period === 0) {
      if (fiscal) {
        const period = fiscalPeriod(now, fiscal.startMonth);
        state.nextPeriod = fiscal.months === 1 ? period.nextMonth : fiscal.months === 3 ? period.nextQuarter : period.nextYear;
      }
      for (const c of state.centers) {
        if (time) c.periods.push({ until: time, funding: c.funding, actual: c.actual, committed: c.committed, costs: c.costs });
        c.actual = 0;
        c.costs = {};
        for (const key of ["infrastructure", "tooling", "github"]) charge(c, key, c[key] ?? 0);
        for (const h of state.houses.filter(h => h.open && h.center === c.id)) {
          charge(c, "facilities", h.cost ?? 0);
          if (h.neighborhood !== "External")
            for (const p of residents(h)) charge(c, "employment", host.index.actors.get(p.id).wage ?? 1);
        }
      }
    }
    for (const contract of state.contracts) {
      if (!contract.active || time < contract.due) continue;
      if (fiscal ? now < monthAnniversary(origin + contract.due * HOUR, contract.renewals * fiscal.months)
        : (time - contract.due) % e.period) continue;
      const missed = contract.needs.filter(id => work.get(id).phase !== "done");
      const risk = contract.risk + (1 - contract.risk) * missed.length / contract.needs.length;
      contract.active = random(JSON.stringify([config.seed, "renew", contract.id, time]))() >= risk;
      if (contract.active) {
        contract.renewals++;
        centers.get(contract.center).revenue += contract.revenue;
      }
      emit(contract.active ? "renew" : "churn", null, { contract: contract.id, risk, missed });
    }
    capacity();
    management.step(time);
  }
  function eligible(w, id) {
    if (!w.activity) return host.index.access.canWrite(id, w.repo);
    const p = profiles.get(id), h = houses.get(w.house);
    if (!h.open || !p || !employed(id) || p.onboarding || !informed(p, w.access) ||
        ![p.home, ...p.affiliations].includes(h.id) || !authorized(p, activities[w.activity].right) || !authorized(p, w.right) ||
        w.project && !state.decisions.some(d => d.id === w.project && d.status === "approved")) return false;
    if (Object.keys(p.responsibilities).length && !p.responsibilities[w.activity]) return false;
    return activities[w.activity].pull ? host.index.access.canWrite(id, w.repo) : host.index.access.role(id, w.repo) !== "none";
  }
  function agentAccess(w) {
    const { access, actors } = host.index, agent = actors.get(w.agent);
    return agent.employed !== false && (!w.access || agent.access?.includes(w.access)) &&
      (activities[w.activity].pull ? access.canWrite(w.agent, w.repo) : access.role(w.agent, w.repo) !== "none");
  }
  function writers(w, ids) {
    if (w.execution?.stage === "agent") return eligible(w, w.actor) && agentAccess(w) ? [w.agent] : [];
    if (w.execution?.stage === "partner") {
      const p = profiles.get(w.partner);
      return eligible(w, w.actor) && partnerAccess(w, p, w.execution.method) ? [p.id] : [];
    }
    return (w.execution ? [w.actor] : ids).filter(id => eligible(w, id));
  }
  function partnerAccess(w, peer, method) {
    return employed(peer.id) && informed(peer, w.access) && (method === "collaborate" && activities[w.activity].pull ?
      host.index.access.canWrite(peer.id, w.repo) : host.index.access.role(peer.id, w.repo) !== "none");
  }
  function score(w, id) {
    const p = profiles.get(id);
    if (!w.activity || !p) return 0;
    const share = p.responsibilities[w.activity];
    const local = p.home === w.house ? p.incentives.local ?? 0 : 0;
    const objective = [...p.objectives, ...houses.get(p.home).objectives ?? []].includes(w.objective);
    return local + (objective ? p.incentives.enterprise ?? 1 : 0) + (p.trust[w.partner] ?? 0) +
      (share ? share * (1 + sum(Object.values(p.attention))) - (p.attention[w.activity] ?? 0) : 0);
  }
  function plan(w, id) {
    if (w.execution) return w.execution;
    const p = profiles.get(id), h = houses.get(w.house), c = centers.get(h.center);
    const skills = p.competencies, peer = profiles.get(w.partner);
    const required = { ...activities[w.activity].requires };
    for (const [key, n] of Object.entries(w.requires ?? {})) required[key] = Math.max(n, required[key] ?? 0);
    const choices = [];
    for (const method of w.methods ?? ["direct"]) {
      const delegated = method === "delegate";
      let credits = 0, failed = false;
      if (ai(method)) {
        if (!p.tools.includes(method) || !authorized(p, "ai")) continue;
        if (delegated && (!agentAccess(w) || host.index.orgs.get(h.org).agents === 0)) continue;
        const run = sampleRun({ id: w.agent ?? id }, random(JSON.stringify([config.seed, w.id, w.revision ?? 1, method])), "issues");
        credits = run.aic;
        failed = run.failed;
        if (p.spent + credits > p.budget || credits > c.remaining ||
            pools.get(h.org).spent + credits > (host.index.orgs.get(h.org).credits ?? 0)) continue;
      }
      if (human(method) && (peer.id === id || !partnerAccess(w, peer, method) ||
          method === "escalate" && !p.reportsTo.includes(peer.id))) continue;
      const boost = ai(method) ? p.proficiency * (delegated ? skills.delegation : skills.supervision) : 0;
      const ability = Object.entries(required).map(([key, min]) => {
        const help = human(method) ? peer.competencies[key] * (method === "collaborate" ? .85 : .6) : boost;
        return Math.min(1, skills[key] + help) - min;
      });
      const margin = Math.min(...ability);
      if (margin < 0) continue;
      const duration = Math.max(1, Math.ceil(w.remaining / (1 + margin + boost)));
      const verify = ai(method) ? Math.max(1, Math.ceil(duration * (1 - skills.aiVerification) * .5)) : 0;
      const remote = human(method) && peer.home !== p.home && !h.links?.includes(peer.home);
      const partner = human(method) ? (method === "collaborate" ? duration : 1) + Number(remote) : 0;
      const risk = Math.min(1, (w.error ?? .1) * (1 - margin) * (ai(method) ? 2 - skills.supervision : 1));
      choices.push({ method, credits, failed, duration, verify, partner, risk, owner: id,
        numerator: Math.round(1000 * (1 + (p.preferences[method] ?? 0)) * (1 - risk)),
        expectedMinutes100: 6000 * (duration + verify + partner + Number(delegated || !!partner)) + Math.round(credits * 100) });
    }
    return choices.sort((a, b) => compareUtility(a, b))[0];
  }
  function start(w, choice, stage) {
    const p = profiles.get(choice.owner), c = centers.get(houses.get(w.house).center);
    if (w.project) management.drawInvestment(w.project);
    w.execution = { ...choice, stage };
    if (choice.credits) {
      p.spent = round(p.spent + choice.credits);
      charge(c, "ai", choice.credits);
      c.remaining = round(c.remaining - choice.credits);
    }
  }
  function execute(w, id, choice, time) {
    const p = profiles.get(choice.owner);
    if (!w.execution) {
      const duration = w.software ? Math.max(choice.duration, w.remaining) : choice.duration;
      start(w, choice, "work");
      w.remaining = duration;
      w.actor = id;
      if (choice.method === "delegate" || choice.partner) {
        w.execution.stage = choice.partner ? "partner" : "agent";
        p.coordination++;
        emit(choice.method, w, { actor: id, target: choice.partner ? w.partner : w.agent });
        return false;
      }
    }
    const x = w.execution, worker = profiles.get(id);
    if (worker) {
      worker.attention[w.activity] = (worker.attention[w.activity] ?? 0) + 1;
      worker.experience++;
    }
    if (x.stage === "partner") {
      worker.coordination++;
      if (!--x.partner) {
        x.stage = "work";
        p.trust[id] = levelAt(p.trust[id] ?? .5, .15);
        p.beliefs[w.activity] = ((p.beliefs[w.activity] ?? .5) + p.trust[id]) / 2;
        host.community.contact(host.index, time, w, p.id, id, "assist");
        emit("advice", w, { actor: id, target: p.id });
      }
      return false;
    }
    if (x.stage === "verify") {
      p.verification++;
      emit("verify", w, { actor: id });
      if (--x.verify) return false;
    } else if (--w.remaining) return false;
    else if (x.verify) { x.stage = "verify"; return false; }
    const draw = random(JSON.stringify([config.seed, w.id, w.revision ?? 1, "error"]));
    if (x.stage !== "repair" && (x.failed || draw() < x.risk)) {
      x.stage = "repair";
      w.remaining = Math.max(1, Math.ceil(w.effort * (1 - p.competencies.verification)));
      state.remediation += w.remaining;
      emit("remediation", w, { actor: id, slots: w.remaining });
      return false;
    }
    x.stage = "submitted";
    for (const key of Object.keys({ ...activities[w.activity].requires, ...w.requires }))
      p.competencies[key] = levelAt(p.competencies[key], ai(x.method) ? .04 : .1);
    if (ai(x.method)) p.competencies.aiVerification = levelAt(p.competencies.aiVerification, .1);
    emit(activities[w.activity].pull ? "submit-pr" : "artifact", w, { actor: p.id, method: x.method, activity: w.activity });
    return true;
  }
  function report() {
    capacity();
    return { houses: state.houses.filter(h => h.open).length, staff: sum(state.centers.map(c => c.staff)),
      available: sum(state.centers.map(c => c.available)), coordination: sum(state.profiles.map(p => p.coordination)),
      verification: sum(state.profiles.map(p => p.verification)), remediation: state.remediation,
      revenue: sum(state.centers.map(c => c.revenue)), actual: round(sum(state.centers.map(c => c.actual + sum(c.periods.map(r => r.actual))))),
      activeContracts: state.contracts.filter(c => c.active).length };
  }
  function transactions() {
    return state.centers.flatMap(c => {
      const entry = (category, amounts, time, stage = "settled") => transaction({
        id: transactionId("center", c.id, time, category), source: "enterprise", category, stage,
        clock: "hour", time, cutoff: host.time, organization: c.org, center: c.id, currency: "portfolio-unit", amounts });
      return [...c.periods, { until: host.time, costs: c.costs }].flatMap(p =>
        Object.entries(p.costs).map(([key, expenditure]) => entry(key, { expenditure }, p.until)))
        .concat(entry("contracts", { revenue: c.revenue }, host.time),
          entry("obligations", { expenditure: c.committed }, host.time, "committed"));
    });
  }
  return { begin, writers, score, plan, execute, start, agentAccess, report, capacity, state, management, transactions,
    reviewer: (w, id) => !w.activity || !w.access || profiles.has(id) && informed(profiles.get(id), w.access),
    artifact: w => w.activity && !activities[w.activity].pull,
    occupied: id => people.get(id).lastSlot === host.time || profiles.get(id)?.onboarding > 0 };
}
