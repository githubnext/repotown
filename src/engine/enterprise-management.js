import { fail } from "./util.js";
import { advanceDiscussion, communicate, createDiscussion, decideDiscussion } from "./playbooks/deliberation.js";

const rights = { hire: "hire", transfer: "staff", form: "staff", split: "staff", consolidate: "staff",
  succession: "staff", budget: "budget", freeze: "budget", procure: "spend", invest: "spend" };
const money = n => Number.isSafeInteger(n) && n >= 0;
const unique = ids => Array.isArray(ids) && new Set(ids).size === ids.length;

export function validateProposals(e, houses, profiles, index) {
  for (const r of e.proposals ?? []) {
    const h = houses.get(r.house);
    const local = id => h && houses.get(profiles.get(id)?.home)?.org === h.org;
    if (!h || !Object.hasOwn(rights, r.kind) || !local(r.by) || !money(r.threshold ?? 1) ||
        r.members != null && !["transfer", "form", "split"].includes(r.kind) ||
        r.bids != null && r.kind !== "procure" ||
        !money(r.cost ?? 0) || !money(r.benefit ?? 1) || !money(r.transition ?? 1) ||
        !unique(r.voters ?? []) || r.voters?.some(id => !local(id)) || r.voters?.length > 30 ||
        r.automatic != null && typeof r.automatic !== "boolean" ||
        r.executive && !local(r.executive) || !["demand", "vacancy", "surplus", "overrun"].includes(r.trigger ?? "demand"))
      fail(`Invalid enterprise proposal: ${r.id}`);
    if (["transfer", "form", "split", "consolidate"].includes(r.kind) &&
        (!houses.has(r.to) || r.to === h.id || houses.get(r.to).org !== h.org ||
        (h.neighborhood === "External") !== (houses.get(r.to).neighborhood === "External") ||
        r.kind !== "consolidate" && (!unique(r.members) || !r.members.length || !r.members.every(local))))
      fail(`Invalid restructuring: ${r.id}`);
    if (r.kind === "hire" && (!local(r.actor) || !money(r.onboarding) || !r.onboarding || !r.cost) ||
        r.kind === "succession" && !local(r.actor) ||
        r.kind === "budget" && (!money(r.funding) || !money(r.headcount)) ||
        r.kind === "freeze" && typeof r.frozen !== "boolean" ||
        r.kind === "procure" && (!Array.isArray(r.bids) || !r.bids.length ||
          r.bids.some(b => !b.vendor || !money(b.cost) || !money(b.quality))) ||
        r.kind === "invest" && ![...index.items.values()].some(w => w.project === r.id) ||
        r.voters?.length && (r.cost > 1e9 || r.id.length > 120 || r.house.length > 120))
      fail(`Invalid ${r.kind} terms: ${r.id}`);
  }
}

export function enterpriseManagement(e, state, host) {
  const { profiles, houses, centers, work, people, emit, authorized, informed, employed, charge, capacity } = host;
  const proposals = new Map((e.proposals ?? []).map(r => [r.id, r]));
  const decision = id => state.decisions.find(d => d.id === id);
  const reports = id => state.profiles.filter(p => employed(p.id) && p.reportsTo.includes(id));
  const authority = (r, by) => {
    const p = profiles.get(by), h = houses.get(r.house);
    return p && employed(by) && !p.onboarding && houses.get(p.home).org === h.org && authorized(p, rights[r.kind]) &&
      informed(p, r.access) && (by === r.by || by === r.executive);
  };
  function observe(r, time) {
    const h = houses.get(r.house), c = centers.get(h.center), p = profiles.get(r.by);
    if (!h.open || !employed(p.id) || !informed(p, r.access)) return;
    const found = h.incoming.filter(id => {
      const w = work.get(id);
      return informed(p, w.access) && host.current().access.role(p.id, w.repo) !== "none";
    });
    const demand = Math.floor(found.length * (h.reporting ?? 1));
    const span = reports(p.id).length, delay = (e.delay ?? 1) + Math.floor(span / (e.span ?? 6));
    state.messages.push({ id: r.id, observed: time, at: time + delay, demand, staff: h.available,
      vacancy: !h.lead || !employed(h.lead), overrun: Math.max(0, -c.remaining), span, to: p.id,
      staffed: (r.members ?? []).every(id => h.residents.includes(id) && !profiles.get(id).onboarding) });
  }
  function choices(by, org) {
    const result = [];
    if (!profiles.has(by) || !host.available(by)) return result;
    for (const row of state.reports) {
      const r = proposals.get(row.id), h = houses.get(r.house);
      if (!row.staffed || decision(r.id) || org !== h.org || !authority(r, by) ||
          by !== r.by && authority(r, r.by)) continue;
      const p = profiles.get(by);
      const need = r.trigger === "vacancy" ? Number(row.vacancy) : r.trigger === "surplus" ?
        row.staff - row.demand : r.trigger === "overrun" ? row.overrun : row.demand;
      if (need < (r.threshold ?? 1)) continue;
      const forecast = (r.benefit ?? 1) * (1 + need / Math.max(1, row.staff)) * (p.beliefs[r.id] ?? 1) *
        (.5 + p.competencies.management);
      const alignment = p.objectives.includes(r.objective) ? p.incentives.enterprise ?? 1 : 0;
      const local = h.id === p.home ? p.incentives.local ?? 0 : 0;
      result.push({ id: r.id, kind: r.kind, house: r.house, observed: row.observed, demand: row.demand,
        forecast, score: forecast * (1 + alignment + local) - (r.cost ?? 0) * (p.incentives.cost ?? .5) });
    }
    return result.sort((a, b) => b.score - a.score);
  }
  function request(by, org, id) {
    const choice = choices(by, org).find(c => c.id === id);
    if (!choice) fail("Unavailable enterprise decision");
    state.decisions.push({ ...choice, by, status: "requested" });
    emit("request", null, { actor: by, proposal: id, org });
  }
  function reserve(p, time) {
    if (!employed(p.id) || !host.available(p.id) || people.get(p.id).lastSlot === time) return false;
    const org = houses.get(p.home).org, pool = host.pools.get(org);
    const wage = host.current().actors.get(p.id).wage ?? 1;
    if (pool.payroll + wage > (host.current().orgs.get(org).payroll ?? Infinity)) return false;
    pool.payroll += wage;
    emit("coordination", null, { actor: p.id, pool: org, payroll: wage });
    const a = people.get(p.id);
    a.spent++;
    a.lastSlot = time;
    p.coordination++;
    return true;
  }
  function debate(d, r, time) {
    if (!r.voters?.length) return true;
    const now = time * 3600;
    if (!d.discussion) {
      const ids = [...new Set([d.by, ...r.voters, ...r.executive ? [r.executive] : []])];
      if (ids.some(id => !informed(profiles.get(id), r.access))) {
        d.status = "blocked";
        d.reason = "information access";
        emit("blocked", null, { actor: d.by, proposal: r.id, reason: d.reason });
        return false;
      }
      const thread = createDiscussion({ id: r.id, target: r.house, objective: r.objective ?? r.kind,
        actors: ids.map(id => ({ id, role: profiles.get(id).title })), claims: [], protocol: "majority",
        eligible: ids, quorum: ids.length, ...(r.executive && { leader: r.executive }) }, host.seed, now);
      for (const action of ["approve", "reject"])
        communicate(thread, { author: d.by, kind: "proposal", proposal: { id: action, action, cost: r.cost ?? 0 } }, true);
      d.discussion = thread;
      d.status = "deliberating";
      return false;
    }
    const t = d.discussion;
    advanceDiscussion(t, now);
    for (const a of t.actors) {
      if (t.events.some(m => m.author === a.id && m.kind === "commitment")) continue;
      const p = profiles.get(a.id);
      if (p.onboarding || !reserve(p, time)) continue;
      const net = d.forecast * (p.beliefs[r.id] ?? 1) - (r.cost ?? 0) * (p.incentives.cost ?? .5);
      communicate(t, { author: a.id, kind: "commitment", choice: net > 0 ? "approve" : "reject" }, true);
    }
    const result = decideDiscussion(t);
    if (result.state === "blocked" && result.reason === "no majority" && r.executive &&
        authority(r, r.executive) && reserve(profiles.get(r.executive), time))
      communicate(t, { author: r.executive, kind: "escalation" }, true);
    if (["rejected", "deferred"].includes(result.state)) {
      d.status = result.state;
      emit(d.status, null, { actor: d.by, proposal: d.id });
    }
    return result.state === "accepted";
  }
  function cycle(changes) {
    for (const [id, managers] of changes) {
      const pending = new Set(managers);
      for (const key of pending) {
        if (key === id) return true;
        for (const parent of changes.get(key) ?? profiles.get(key).reportsTo) pending.add(parent);
      }
    }
    return false;
  }
  function move(p, target, managers, time, transition) {
    const old = houses.get(p.home);
    p.history.push({ time, previous: old.id, home: target.id });
    p.home = target.id;
    p.affiliations = p.affiliations.filter(id => id !== target.id);
    p.reportsTo = managers;
    for (const id of Object.keys(p.trust)) p.trust[id] *= .8;
    for (const memory of people.get(p.id).local) memory.knowledge *= .85;
    p.onboarding += transition;
  }
  function apply(d, r, time) {
    const h = houses.get(r.house), c = centers.get(h.center), p = profiles.get(r.actor);
    const bid = r.bids?.slice().sort((a, b) => (b.quality - b.cost) - (a.quality - a.cost))[0];
    const cost = bid?.cost ?? r.cost ?? 0;
    if (!authority(r, d.by) || !h.open) return "authority";
    if (cost && cost > c.remaining) return "funding";
    switch (r.kind) {
      case "budget":
        if (r.headcount < c.staff || r.funding < c.actual + c.committed) return "already committed";
        c.funding = r.funding;
        c.headcount = r.headcount;
        break;
      case "freeze": c.frozen = r.frozen; break;
      case "hire": {
        if (employed(p.id) || p.home !== h.id || h.neighborhood === "External" || c.frozen || c.staff >= c.headcount ||
            h.residents.length >= h.capacity) return "headcount";
        const actor = host.current().actors.get(p.id), wage = actor.wage ?? 1;
        if (cost + wage > c.remaining) return "payroll";
        actor.employed = true;
        p.onboarding = r.onboarding;
        p.history.push({ time, hired: h.id });
        charge(c, "employment", wage);
        break;
      }
      case "succession": {
        if (!employed(p.id) || ![p.home, ...p.affiliations].includes(h.id)) return "unavailable successor";
        const changes = new Map();
        for (const member of host.residents(h)) {
          const managers = member.reportsTo.filter(id => id !== h.lead);
          if (member !== p && !managers.includes(p.id)) managers.push(p.id);
          changes.set(member.id, managers);
        }
        if (cycle(changes)) return "reporting cycle";
        d.previous = h.lead ?? null;
        h.lead = p.id;
        for (const [id, managers] of changes) profiles.get(id).reportsTo = managers;
        p.history.push({ time, leads: h.id });
        break;
      }
      case "form": case "split": case "transfer": case "consolidate": {
        const to = houses.get(r.to), dest = centers.get(to.center);
        const members = r.kind === "consolidate" ? h.residents : r.members;
        if (to.open !== ["transfer", "consolidate"].includes(r.kind) ||
            members.some(id => !h.residents.includes(id)) || to.residents.length + members.length > to.capacity ||
            dest !== c && dest.staff + members.length > dest.headcount ||
            !to.open && (to.cost ?? 0) + (dest === c ? cost : 0) > dest.remaining) return "capacity";
        const pending = h.incoming.map(id => work.get(id));
        const affected = [...work.values()].filter(w => w.house === h.id && w.phase !== "done" &&
          (r.kind === "consolidate" || members.includes(w.actor)));
        if (affected.some(w => !to.repositories.includes(w.repo))) return "repository scope";
        const changes = new Map();
        for (const id of members) {
          const managers = profiles.get(id).reportsTo.filter(m => m !== h.lead);
          if (to.lead && id !== to.lead && !managers.includes(to.lead)) managers.push(to.lead);
          changes.set(id, managers);
        }
        if (cycle(changes)) return "reporting cycle";
        if (!to.open) charge(dest, "facilities", to.cost ?? 0);
        to.open = true;
        if (r.kind === "consolidate") h.open = false;
        if (members.includes(h.lead)) h.lead = null;
        for (const id of members) move(profiles.get(id), to, changes.get(id), time, r.transition ?? 1);
        for (const w of affected) {
          w.house = to.id;
          if (pending.includes(w) && w.remaining) w.remaining += r.transition ?? 1;
        }
        d.members = [...members];
        break;
      }
      case "procure": c.vendor = bid.vendor; break;
      case "invest":
        c.committed += cost;
        d.outstanding = cost;
        return;
    }
    charge(c, r.kind, cost);
  }
  function step(time) {
    for (const p of state.profiles) {
      if (p.onboarding && reserve(p, time)) {
        p.onboarding--;
        emit("onboard", null, { actor: p.id, remaining: p.onboarding });
      }
    }
    for (const m of state.messages.filter(m => m.at <= time)) {
      state.reports = state.reports.filter(row => row.id !== m.id);
      state.reports.push(m);
      emit("report", null, { actor: m.to, proposal: m.id, demand: m.demand, observed: m.observed });
    }
    state.messages = state.messages.filter(m => m.at > time);
    if (time && time % (e.delay ?? 1) === 0) {
      const cascade = [];
      for (const p of state.profiles) if (employed(p.id)) for (const id of p.reportsTo) {
        if (!employed(id)) continue;
        for (const objective of profiles.get(id).objectives)
          if (!p.objectives.includes(objective)) cascade.push({ p, id, objective });
      }
      for (const { p, id, objective } of cascade) if (!p.objectives.includes(objective)) {
        p.objectives.push(objective);
        emit("cascade", null, { actor: id, target: p.id, goal: objective });
      }
    }
    const busy = new Set();
    for (const r of proposals.values()) {
      if (decision(r.id)) continue;
      observe(r, time);
      if (!r.automatic) continue;
      const org = houses.get(r.house).org;
      const by = authority(r, r.by) ? r.by : r.executive;
      const best = choices(by, org).find(c => proposals.get(c.id).automatic);
      if (!busy.has(by) && best?.id === r.id && best.score > 0) {
        request(by, org, r.id);
        busy.add(by);
      }
    }
    for (const d of state.decisions) {
      const r = proposals.get(d.id);
      if (!["requested", "deliberating"].includes(d.status)) continue;
      if (d.status === "requested" && !reserve(profiles.get(d.by), time)) continue;
      if (!debate(d, r, time)) continue;
      const reason = apply(d, r, time);
      d.status = reason ? "blocked" : "approved";
      if (reason) d.reason = reason;
      state.history.push({ time, id: d.id, status: d.status, by: d.by });
      emit(d.status, null, { actor: d.by, proposal: d.id, house: r.house });
      capacity();
    }
  }
  function drawInvestment(project) {
    const d = decision(project);
    if (!d?.outstanding) return;
    const c = centers.get(houses.get(d.house).center);
    c.committed -= d.outstanding;
    charge(c, "investment", d.outstanding);
    d.outstanding = 0;
  }
  return { step, choices, request, drawInvestment, participant: (by, org) => [...proposals.values()].some(r =>
    houses.get(r.house).org === org && authority(r, by)) };
}
