import { dependence } from "./dependence.js";
import { technologyGovernor } from "./ecosystem/security-governor.js";
import { fields, whole } from "./playbooks/manifest.js";
import { concentrationProfile, technologyGraph, verificationPanel } from "./technology.js";
import { oneOf, random } from "./util.js";

const defaults = { policy: "standard", vote: "any", model: "shock", split: 0, width: 10,
  reviewers: 10, providers: 10, repositories: 12, strength: 80, adoption: 100, novelty: 25,
  release: 4, switching: 8, skew: 0, pace: 1, limit: 50, reserve: 0, capacity: 2, budget: 10000 };
const bounds = { split: [0, 31], width: [1, 10], reviewers: [1, 10], providers: [1, 10],
  repositories: [1, 100], release: [1, 24], pace: [1, 12], skew: [0, 1], reserve: [0, 10],
  limit: [10, 100], capacity: [1, 100], budget: [1, 100000] };

function configuration(input) {
  fields(input, Object.keys(defaults), "technology");
  const p = { ...defaults, ...input };
  oneOf(p.policy, ["standard", "local", "preferred", "risk"], "portfolio");
  oneOf(p.vote, ["any", "majority", "specialist", "escalate"], "review decision");
  for (const [k, value] of Object.entries(defaults)) if (typeof value === "number") {
    const [min, max] = bounds[k] ?? [0, 100];
    whole(p[k], min, max, k);
  }
  return p;
}

function stack(site, plan, i, p) {
  const { base, repo, version } = site;
  const variant = base + (plan.separate ? 1 : 0) + i % plan.width;
  const choose = bit => plan.split & bit ? variant : base;
  const model = choose(1), implementation = choose(2), evidence = choose(4);
  const infrastructure = choose(8), knowledge = choose(16);
  const provider = model % p.providers;
  const release = Math.max(0, version - (p.skew ? i % 3 : 0));
  return { model, provider, version: `${model}@${release}`, inference: provider, training: model,
    implementation, engine: implementation, harness: implementation, instructions: implementation,
    skills: implementation, workflow: `${implementation}@${release}`, campaign: site.owner,
    evidence, mcp: evidence, connector: evidence, context: evidence,
    infrastructure, pool: infrastructure, environment: infrastructure, artifact: infrastructure,
    knowledge: plan.split & 16 ? `${repo}/${knowledge}` : `${knowledge}`,
    policy: knowledge, rubric: knowledge, grader: knowledge };
}

// Each row is one competing shock or one Gaussian variance component.
// The same address can affect multiple stages and several months.
function factors(b, repo, month, cue, strength) {
  const s = strength / 100;
  return { [`enterprise:${month}`]: .03 * s, [`provider:${b.provider}:${month}`]: .08 * s,
    [`family:${b.model}:${cue}`]: .12 * s, [`version:${b.version}`]: .12 * s,
    [`repository:${repo}:${month}`]: .03 * s, [`workflow:${b.workflow}:${month}`]: .12 * s,
    [`memory:${b.knowledge}:${cue}`]: .1 * s, [`evidence:${b.evidence}:${month}`]: .25 * s,
    [`pool:${b.infrastructure}:${month}`]: .15 * s };
}

function selection(site, p, shares, skill, history) {
  if (p.policy === "standard" || p.policy === "risk") return 0;
  const score = id => {
    const volume = shares[id], { failures, uses } = history[id];
    const discount = 4 * volume / p.repositories, sharedMaintenance = 3 / (1 + volume);
    const hiring = Math.log1p(volume), compatibility = site.fit[id];
    const reliability = (uses - failures + 3) / (uses + 4);
    return discount + hiring - sharedMaintenance + 12 * reliability + compatibility + skill[id] -
      (site.base === id ? 0 : p.switching) + (p.policy === "preferred" && id < 2 ? 6 : 0);
  };
  return shares.map((_, i) => i).reduce((a, b) => score(a) >= score(b) ? a : b);
}

export function monoculture(seed, input = {}, trace = false) {
  const p = configuration(input), sample = dependence(seed, p.model);
  const draw = id => random(`technology:${seed}:${id}`)();
  const local = p.policy === "local" || p.policy === "preferred";
  const sites = Array.from({ length: p.repositories }, (_, i) => {
    const org = i % 2 ? "port" : "market", repo = `${org}/r${i + 1}`;
    return { repo, org, owner: local ? repo : "platform", criticality: i % 4 ? 1 : 3, index: i,
      base: local ? Math.floor(draw(`incumbent:${i}`) * 4) : 0, version: 0, reported: false,
      fit: Array.from({ length: 4 }, (_, j) => 12 * draw(`fit:${i}:${j}`)) };
  });
  const graph = trace && technologyGraph(), queue = [], lessons = new Map();
  const panel = verificationPanel(p.reviewers), skill = [0, 0, 0, 0];
  const history = skill.map(() => ({ uses: 0, failures: 0 }));
  const m = { month: 0, cost: 0, maintenance: 0, integration: 0, validation: 0, retention: 0,
    migration: 0, switches: 0, upgrades: 0, displaced: 0, delivered: 0, escaped: 0, defects: 0,
    loss: 0, largest: 0, peak: 0, saturated: 0, recovered: 0, reservedUsed: 0, pending: 0,
    human: 0, observedMisses: 0, reviewedErrors: 0, producerDifferent: 0, informationDifferent: 0 };
  const observations = [], monthly = [], previous = new Map();
  let profile, automatic = 0;
  function step() {
    const month = ++m.month, shares = skill.map((_, i) => sites.filter(r => r.base === i).length);
    const inventory = new Set(), exposure = [], plans = [];
    const startCost = m.cost, additions = new Map(), changes = [];
    function pay(category, amount) {
      m[category] += amount;
      m.cost += amount;
    }
    for (const site of sites) {
      const prior = site.base;
      site.base = selection(site, p, shares, skill, history);
      const plan = p.policy === "risk" ? technologyGovernor({ criticality: site.criticality,
        reported: site.reported, reviewers: p.reviewers, limit: p.limit, pace: p.pace }) :
        { split: p.split, width: p.width, pace: p.pace, separate: false };
      if (previous.has(site.repo) && previous.get(site.repo) !== plan.width) pay("migration", p.switching);
      previous.set(site.repo, plan.width);
      const target = Math.floor((month - 1) / p.release) + 1;
      if (site.base !== prior) {
        pay("migration", p.switching);
        m.switches++;
      }
      if (site.version < target && (month === 1 || (month - 1) % plan.pace === site.index % plan.pace)) {
        if (site.version) { pay("migration", p.switching / 4); m.upgrades++; }
        site.version = target;
      }
      const producer = stack(site, { ...plan, split: 0 }, 0, p);
      const reviewers = Array.from({ length: p.reviewers }, (_, i) => stack(site, plan, i, p));
      const stages = { development: producer, test: reviewers.at(-1), security: reviewers.at(-2) ?? reviewers[0],
        recovery: reviewers.at(-1) };
      for (const [i, bill] of reviewers.entries()) {
        exposure.push({ ...bill, criticality: site.criticality });
        if (graph) graph.deploy(month, site, `review-${i + 1}`, bill, p.switching);
      }
      for (const bill of [producer, ...reviewers]) {
        for (const k of ["model", "implementation", "infrastructure", "knowledge", "evidence"])
          inventory.add(`${k}:${bill[k]}`);
      }
      if (graph) for (const [role, bill] of Object.entries(stages)) graph.deploy(month, site, role, bill, p.switching);
      plans.push({ site, producer, reviewers, stages });
    }
    const extra = inventory.size - 5;
    pay("maintenance", inventory.size * .4);
    pay("integration", extra * .15);
    pay("validation", inventory.size * .2);
    pay("retention", extra * .1 + p.reserve * 4);
    // The operating envelope funds new work after fixed costs. Mandatory
    // upkeep is still booked even when no new work can be admitted.
    let available = p.budget - (m.cost - startCost);
    const announced = new Set();
    for (const { site, producer, reviewers, stages } of plans) {
      const { repo, base, criticality } = site, key = `${month}:${repo}`;
      const auto = draw(`${key}:adoption`) * 100 < p.adoption;
      const price = auto ? 4 + p.reviewers + (p.vote === "escalate" ? 4 : 0) - shares[base] / sites.length : 20;
      if (available < price) { m.displaced++; continue; }
      available -= price;
      m.cost += price;
      const novel = draw(`${key}:novel`) * 100 < p.novelty;
      const cue = novel ? key : Math.floor(draw(`${key}:cue`) * 8);
      const known = b => (lessons.get(`${b.knowledge}:${cue}`) ?? 0) >= month;
      const latent = b => factors(b, repo, month, cue, p.strength);
      const producerError = auto ? sample(`${key}:produce`, latent(producer)) < (novel ? .32 : .2) :
        draw(`${key}:manual`) < .15;
      if (producerError) m.defects++;
      let escaped = producerError;
      if (auto) {
        const votes = reviewers.map((b, i) => sample(`${key}:review:${i}`, latent(b)));
        const probe = votes.map(x => x < .25);
        panel.add(probe);
        automatic++;
        m.producerDifferent += reviewers.filter(b => b.implementation !== producer.implementation).length;
        m.informationDifferent += reviewers.filter(b => b.evidence !== producer.evidence).length;
        const missed = votes.map((x, i) => x < (known(reviewers[i]) ? .16 : .25));
        if (producerError) {
          m.reviewedErrors++;
          m.observedMisses += missed.filter(Boolean).length;
        }
        if (trace) observations.push({ month, repo, probe, producerError });
        const count = missed.filter(Boolean).length;
        let pass = p.vote === "majority" ? count > missed.length / 2 :
          p.vote === "specialist" ? missed[Number(cue) % missed.length || 0] : count === missed.length;
        if (p.vote === "escalate" && pass && (novel || criticality > 1)) {
          m.human++;
          pass = draw(`${key}:human`) < .12;
        }
        escaped &&= pass && sample(`${key}:test`, latent(stages.test)) < .7 &&
          sample(`${key}:security`, latent(stages.security)) < .75;
        history[base].uses++;
        if (producerError && !escaped) {
          for (const b of reviewers) additions.set(`${b.knowledge}:${cue}`, month + 6);
        }
      } else escaped &&= draw(`${key}:manual-check`) < .2;
      if (escaped) {
        m.escaped++;
        queue.push({ site, key, cue });
        changes.push(criticality);
        announced.add(repo);
        if (auto) history[base].failures++;
      } else m.delivered++;
    }
    for (const site of sites) site.reported = announced.has(site.repo);
    for (const [k, expires] of additions) lessons.set(k, expires);
    for (const [i, volume] of shares.entries())
      skill[i] = volume ? Math.min(6, skill[i] + .4) : skill[i] * .75;
    const loss = queue.reduce((s, item) => s + item.site.criticality, 0);
    m.loss += loss;
    m.largest = Math.max(m.largest, changes.reduce((a, b) => a + b, 0));
    const concurrent = queue.length;
    m.peak = Math.max(m.peak, concurrent);
    if (queue.length > p.capacity + p.reserve) m.saturated++;
    const attempts = queue.splice(0, p.capacity + p.reserve);
    for (const [j, item] of attempts.entries()) {
      const { site, key, cue } = item, reserved = j >= p.capacity;
      const bill = reserved ? stack(site, { split: 31, width: 11, separate: true }, 10, p) :
        plans[site.index].stages.recovery;
      if (reserved) {
        m.reservedUsed++;
        if (graph) graph.deploy(month, site, "reserve", bill, p.switching);
      }
      if (sample(`${key}:recovery:${month}`, factors(bill, site.repo, month, cue, p.strength)) < .25)
        queue.push(item);
      else m.recovered++;
    }
    m.pending = queue.length;
    if (trace) monthly.push({ month, loss, concurrent, attempts: attempts.length, pending: m.pending });
    profile = concentrationProfile(exposure);
  }
  function read() {
    const { marginal, ...review } = panel.read();
    const votes = p.reviewers * automatic;
    return { ...m, ...review, lastBenefit: marginal.at(-1),
      actualMiss: m.reviewedErrors ? m.observedMisses / (p.reviewers * m.reviewedErrors) : -1,
      implementationDiversity: votes ? m.producerDifferent / votes : -1,
      informationDiversity: votes ? m.informationDifferent / votes : -1,
      saturation: m.month ? m.saturated / m.month : 0,
      modelHHI: profile?.model.hhi ?? 0, evidenceHHI: profile?.evidence.hhi ?? 0 };
  }
  return { step, read, profile: () => profile, marginal: () => panel.read().marginal,
    inspect: () => ({ events: graph ? graph.events() : [], observations, monthly }) };
}
