import { createActionRuntime } from "../action-runtime.js";
import { dependence } from "../dependence.js";
import { defineActions } from "../actions.js";
import { chargeCenter, remainingFunding } from "../enterprise.js";
import { assess } from "../investigation.js";
import { onDuty, utcToSeconds } from "../playbooks/calendar.js";
import { fields, whole } from "../playbooks/manifest.js";
import { authorityAt, createProvenance } from "../provenance.js";
import { oneOf, random } from "../util.js";
import { FRIDAY_START, responseDesk } from "./response.js";
import { conditionTraits } from "./security-marketplace.js";
import { revise } from "./security.js";

const defaults = { development: 0, defense: 0, autonomy: 0, delay: 0, diverse: 0, reserve: 0,
  reviewers: 3, budget: 24, allocation: 50, price: 2, adaptive: 0, benign: 0, size: 1,
  topology: "hub", pressure: "continuous", policy: "fair", runners: 1, gpu: 2, investigators: 1,
  devAutonomy: 100, externalAutonomy: 100, externalAdoption: 100, commonShare: 0 };
for (const role of ["dev", "def", "external"]) {
  Object.assign(defaults, { [`${role}Capability`]: 85, [`${role}Reliability`]: 85,
    [`${role}Hours`]: 24, [`${role}Concurrency`]: 3, [`${role}Cost`]: 1 });
}
const limits = { autonomy: 5, delay: 84, diverse: 1, adaptive: 1, benign: 1, reserve: 4,
  reviewers: 12, investigators: 4, size: 3, gpu: 4, runners: 6, price: 10, budget: 200 };
const repo = "harbor/product";
const start = utcToSeconds(FRIDAY_START);
const rate = (a, b) => b ? a / b : -1;
const shift = 900;

export function racePolicy(input) {
  fields(input, Object.keys(defaults), "automation");
  const p = { ...defaults, ...input };
  for (const key of Object.keys(defaults)) {
    if (typeof defaults[key] === "string") continue;
    const min = /Cost$|^(price|size|runners|gpu|investigators)$/.test(key) ? 1 : 0;
    whole(p[key], min, limits[key] ?? (/Hours$/.test(key) ? 24 : /Cost$|Concurrency$/.test(key) ? 8 : 100), key);
  }
  if (p.reserve > p.gpu) throw new Error("Reservation exceeds accelerator capacity");
  oneOf(p.pressure, ["continuous", "increasing", "bursty", "correlated"], "pressure");
  oneOf(p.topology, ["hub", "distributed"], "topology");
  oneOf(p.policy, ["fair", "priority", "fifo"], "policy");
  return p;
}

function scheduler(seed, p, learning) {
  const runtime = createActionRuntime({ seed, policy: p.policy, failureRate: 0, fidelity: "job",
    pools: [{ id: "general", capacity: p.runners, labels: ["ubuntu-latest"] },
      { id: "accelerated", capacity: p.gpu, reserve: p.reserve, gpu: 1, labels: ["ubuntu-latest", "gpu"] }] });
  for (const task of ["change", "scan", "repair", "verify", ...learning ? ["control"] : []]) {
    const specialized = task === "scan" || task === "verify";
    const spec = defineActions({ on: ["workflow_dispatch"], jobs: [{ id: task,
      ...specialized && { runsOn: "gpu", hardware: { gpu: 1 } },
      steps: [{ step: "test", seconds: task === "repair" ? 360 : task === "control" ? 60 : 240 }] }] });
    runtime.register(task === "change" ? repo : "harbor/security", task, spec, { workflowClass: task });
  }
  return runtime;
}

// The policy sees receipts, not latent conditions, missed detections or true repair outcomes.
export function investment({ waiting, reports, rejected, pending }) {
  return waiting + reports > 6 ? "staff" : pending > 4 ? "compute" : rejected > 2 ? "oversight" : "monitor";
}

export function agentArmsRace(seed, input = {}, horizon = 84, learning = undefined) {
  whole(seed, 0, 0xffffffff, "seed");
  whole(horizon, 1, learning ? 730 : 365, "horizon");
  const p = racePolicy(input), runtime = scheduler(seed, p, learning);
  const draw = (...keys) => random(["race", seed, ...keys].join(":"))();
  const assessDraw = dependence(seed);
  const log = createProvenance(), latent = new Map(), files = new Map(), covered = new Set();
  const inventory = [], ready = [], work = [], running = [], releases = [], decisions = [];
  const artifacts = new Map(), sessions = new Map();
  const center = { funding: 0, committed: 0, actual: 0, costs: {} };
  let day = 0, trust = .8, attention = 0, available = 0, rejected = 0, supply = 0;
  let pressure = 0, defense = 0, delegation = 0, securitySpend = 0, deskMinutes = 0;
  let control, leased = 0, online = p.runners, staffing = 0;
  const flow = { admitted: 0, automated: 0, offered: 0, rejected: 0, discoveries: 0, signoffs: 0,
    displaced: 0, interruptions: 0, fatigue: 0, priorityInversions: 0, reclaimed: 0 };
  const teams = [0, 0], requested = [0, 0], discovered = new Set();
  const m = { delivered: 0, value: 0, introduced: 0, eliminated: 0, verified: 0, exposure: 0,
    scans: 0, repairs: 0, repairWait: 0, shared: 0, correlated: 0, falsePositive: 0, unnecessary: 0,
    incomplete: 0, repeated: 0, human: 0, inference: 0, blocked: 0, interventions: 0, correct: 0,
    checks: 0, repairReviews: 0, repairDeployments: 0, repairCompute: 0, sharedPool: 0,
    inferenceUnits: 0, securityInference: 0, conditionDays: 0, development: 0 };
  const record = (type, subject, actor, data = {}) => log.append({ at: deskMinutes, day, type, subject, actor, ...data });
  const grant = record("granted", "maintainer", "owner", { repo, right: "repair" });
  if (p.autonomy >= 3) delegation = record("delegated", "agent", "maintainer", { repo, right: "repair", parents: [grant] });
  const permitted = authorityAt(log.events(), "agent", repo, "repair", 0).allowed;
  const bom = variant => ({ model: `model-${variant}@1`, harness: `host-${variant}@1`,
    instructions: `guide-${variant}@2`, tool: `check-${variant}@1`, workflow: `pipeline-${variant}@3`,
    infrastructure: `tenant-${variant}` });
  function pay(cost, security = false, switching = false) {
    if (cost > remainingFunding(center)) return false;
    chargeCenter(center, switching ? "switching" : "automation", cost);
    if (!switching) {
      m.inference += cost;
      m.inferenceUnits += cost / p.price;
      if (security) m.securityInference += cost;
    }
    if (security) securitySpend += cost;
    return true;
  }
  function review(units) {
    if (attention < units) return false;
    attention -= units;
    m.human += units;
    return true;
  }
  function signal(subject, stage) {
    const item = files.get(subject), condition = latent.get(item.id);
    const quality = Math.min(1, (item.auto ? p.defReliability / 100 : .9) + (learning?.detection(item.id) ?? 0));
    const correlated = item.auto && (p.commonShare ? assessDraw(`blind:${item.id}`,
      { [`batch:${item.batch}`]: p.commonShare / 100 }) : draw(item.id, "blind")) > quality;
    const seen = condition ? !correlated && draw(subject, stage) < quality * (stage === "scan" ?
      Math.min(1, condition.visibility + pressure / 6) : 1) : draw(subject, stage) < (1 - quality) * .6;
    return seen ? "concern" : "clear";
  }
  const approvals = [], retries = [];
  const desk = responseDesk({ responders: Array.from({ length: p.investigators }, (_, i) => `analyst-${i}`),
    continuous: true, distributed: false, automated: false, threshold: 1, warning: "verified",
    record, inspect(subject) {
      const item = files.get(subject);
      const finding = signal(subject, "inspection");
      const [belief] = assess([item.receipt, { subject, id: item.parent, signal: finding,
        origin: item.auto && !p.diverse ? item.receipt.origin : item.parent }]);
      return belief.confidence >= .5 ? "concern" : "clear";
    }, requireAuthorization: true,
    canAuthorize: actor => actor === "maintainer" || actor === "agent" && p.autonomy >= 2,
    notify: (subject, cause) => record("notice", subject, "desk", { parents: [cause] }),
    feedback(subject, _actor, result) {
      const item = files.get(subject);
      const confirmed = result.finding === "concern";
      learning?.inspection(item.id, item.subject, result);
      trust = revise({ reputation: trust }, { reputation: confirmed ? .05 : -.1 }).reputation;
      if (!confirmed) {
        rejected++;
        item.dismissed = true;
        inventory.push(item.id);
        return;
      }
      item.parent = result.id;
      approvals.push(item);
    } });

  function enqueue(task, item) {
    work.push({ task, item, since: day });
  }
  function scan(item) {
    m.scans++;
    if (signal(item.subject, "scan") === "clear") {
      inventory.push(item.id);
      return;
    }
    if (!latent.has(item.id)) m.falsePositive++;
    else discovered.add(item.id);
    flow.discoveries++;
    const origin = record("sensor", item.subject, "monitor", { parents: [item.parent] });
    learning?.report(item.id, item.subject, origin);
    const receipt = { id: origin, subject: item.subject, origin, signal: "concern" };
    const [belief] = assess([receipt]);
    item.receipt = receipt;
    desk.submit({ ...receipt, actor: "monitor", cause: item.parent, repo, independent: true, confidence: belief.confidence });
  }
  function intervene(item) {
    const automatic = item.auto && p.autonomy >= 2;
    const propose = automatic && p.autonomy >= 3 && permitted;
    const autonomous = propose && p.autonomy === 5 && p.diverse && trust >= (control?.approval ?? 50) / 100;
    const cost = (automatic ? 0 : 1) + (propose ? 0 : 2) + (autonomous ? 0 : p.autonomy >= 4 && propose ? 1 : 2);
    if (!review(cost)) return false;
    m.repairReviews += cost;
    securitySpend += cost;
    if (automatic) {
      m.interventions++;
      if (latent.has(item.id)) { m.correct++; covered.add(item.id); }
      else m.unnecessary++;
    }
    const actor = automatic ? "agent" : "maintainer";
    item.parent = record("hold-approved", item.subject, actor, { parents: [item.parent] });
    desk.authorizeContainment(item.subject, actor, item.parent);
    item.propose = propose;
    item.autonomous = autonomous;
    item.parent = record(autonomous ? "authorized" : "approved", item.subject, autonomous ? "agent" : "maintainer",
      { parents: [item.parent, propose ? delegation : grant], trust, authority: p.autonomy });
    if (item.autonomous) enqueue("repair", item);
    else retries.push(item);
    return true;
  }
  const flagged = [];
  function complete(task, item) {
    if (task === "control") {
      if (learning.checked(item.id)) flagged.push(item);
      else enqueue("change", item);
    }
    if (task === "change") releases.push(item);
    if (task === "scan") scan(item);
    if (task === "repair") {
      m.repairs++;
      item.attempt++;
      const quality = item.propose ? p.defReliability / 100 : .9;
      const error = draw(item.subject, item.attempt, "repair");
      item.fixed = error < quality - .04 * (latent.get(item.id)?.effort ?? 0) + (learning?.repair(item.id) ?? 0);
      if (!item.fixed) m.incomplete++;
      enqueue("verify", item);
    }
    if (task === "verify") {
      m.checks++;
      const shared = item.propose && !p.diverse;
      const miss = draw(item.subject, item.attempt, shared ? "repair" : "check") > (item.auto ? p.defReliability / 100 : .95);
      if (shared) m.shared++;
      if (!item.fixed && shared && miss) m.correlated++;
      if (!item.fixed && !miss) {
        m.repeated++;
        item.parent = record("rejected", item.subject, "verifier", { parents: [item.parent] });
        enqueue("repair", item);
      } else {
        item.independent = !shared;
        releases.push(item);
      }
    }
  }
  function deploy(item) {
    const id = item.id;
    const event = record("deployed", id, "release", { parents: [item.parent] });
    artifacts.set(id, event);
    if (item.subject) {
      m.repairDeployments++;
      if (item.independent) flow.signoffs++;
      item.closed = true;
      if (item.fixed && latent.delete(id)) {
        m.eliminated++;
        learning?.eliminated(id);
        if (item.independent) m.verified++;
      }
      const closure = record("closed", item.subject, "desk", { parents: [event], independent: item.independent });
      learning?.closure(item.subject, closure, item.independent);
      inventory.push(id);
      return;
    }
    m.delivered++;
    if (item.auto) teams[item.team]++;
    m.value += item.complexity;
    inventory.push(id);
    const common = item.auto && draw("common", item.batch, p.topology === "hub" ? "all" : id) > p.devReliability / 100;
    const growth = Math.min(.12, m.delivered / 2500) * (p.topology === "hub" ? 1 : .5);
    const risk = (.05 * item.complexity + growth + .08 * item.load) *
      (item.auto ? 1 - p.devCapability / 200 : 1);
    const candidate = common || draw(id, "condition") < risk;
    if (!p.benign && (learning ? learning.introduce(id, candidate) : candidate)) {
      latent.set(id, { ...conditionTraits(draw, id), day });
      m.introduced++;
    }
  }
  function dispatch() {
    const weight = control?.priority ?? 0;
    if (weight) work.sort((a, b) => a.since - b.since +
      weight * (Number(a.task === "change") - Number(b.task === "change")));
    let claims = 0;
    for (const job of work.slice()) {
      const { task, item } = job;
      if (running.length >= 24) { m.blocked++; break; }
      const security = task !== "change";
      if (control && !security && (claims >= control.orgQuota ||
          running.filter(j => j.task === "change").length >= control.concurrency)) {
        flow.displaced++;
        continue;
      }
      if (control && task === "verify" && running.filter(j => j.task === "verify").length >= control.verifiers) continue;
      const auto = task === "repair" ? item.propose : item.auto;
      const variant = task === "verify" && p.diverse ? "B" : control?.model && security ? "C" : "A";
      if (auto && draw("outage", day, variant) < .04) { m.blocked++; continue; }
      const cost = auto ? p.price * (security ? p.defCost : p.devCost) : 0;
      if (!security && control && cost && remainingFunding(center) - cost < control.reservation) {
        flow.displaced++;
        continue;
      }
      if (!pay(cost, security)) { m.blocked++; continue; }
      if (task === "control") learning.consumed(cost);
      if (!security) {
        claims++;
        if (work.some(j => j.task === "repair" && j.since < job.since)) flow.priorityInversions++;
      }
      const actor = auto ? "agent" : "maintainer";
      const [run] = runtime.publish({ repository: security ? "harbor/security" : repo, actor,
        type: "workflow_dispatch", sha: item.id, priority: task === "repair" ? 2 : security ? 1 : 0 }, task);
      item.parent = record(task, item.subject ?? item.id, actor, { parents: [item.parent],
        ...(task === "control" || task === "change") && learning?.materials(item.id),
        session: run.id, parentSession: sessions.get(item.id), consumed: item.parent,
        produced: `${task}/${run.id}`, inference: cost,
        dependencies: auto ? bom(variant) : { reviewer: task === "verify" ? "QA" : "maintainer" } });
      sessions.set(item.id, run.id);
      work.splice(work.indexOf(job), 1);
      running.push({ ...job, run });
    }
    runtime.advance(day * shift);
    for (const job of running.slice()) {
      if (!job.run.conclusion) continue;
      if (job.run.conclusion !== "success") throw new Error(`Unexpected synthetic job: ${job.run.conclusion}`);
      const { task, item, run } = job;
      running.splice(running.indexOf(job), 1);
      const seconds = run.jobs.reduce((n, j) => n + j.usage, 0);
      if (task === "control") learning.consumed(seconds / 240);
      if (task !== "change") securitySpend += seconds / 240;
      if (task === "repair") item.pool = run.jobs[0].pool;
      if (task === "verify" && item.pool === run.jobs[0].pool) m.sharedPool++;
      if (task === "repair" || task === "verify") m.repairCompute += seconds / 240;
      item.parent = record("artifact", item.subject ?? item.id, "runner",
        { parents: [item.parent], seconds, pool: run.jobs[0].pool, session: run.id });
      if (task === "repair") m.repairWait += day - job.since;
      complete(task, item);
    }
  }
  function adapt() {
    if (!p.adaptive) return;
    if (day % 14 === 0) {
      const observed = { waiting: approvals.length, reports: desk.metrics().pending, rejected, pending: running.length };
      decisions.push({ at: day + 7, action: investment(observed), observed });
      rejected = 0;
    }
    const change = decisions.find(d => d.at === day);
    if (!change || control?.shadow || !pay(4, true, true)) return;
    change.applied = day;
    record("investment", change.action, "finance", { observed: change.observed });
    if (change.action === "compute") {
      p.runners = Math.min(6, p.runners + 1);
      if (!control) runtime.resize("general", p.runners);
    }
    else if (change.action === "monitor") {
      p.defense = Math.min(100, p.defense + 10);
      p.allocation = Math.min(80, p.allocation + 5);
    } else {
      p.reviewers = Math.min(12, p.reviewers + 1);
      if (change.action === "oversight") p.autonomy = Math.min(4, p.autonomy);
    }
  }
  function advance(settings = undefined) {
    if (++day > horizon) throw new Error("Study horizon exceeded");
    control = settings;
    center.funding = center.actual + p.budget;
    if (control) {
      const { price, autonomy, diverse, allocation } = control;
      p.price = price;
      if (!p.adaptive) Object.assign(p, { autonomy, diverse, allocation });
      if (!pay(control.cost + control.extra, true, true)) throw new Error("Unfunded governance");
      center.funding = Math.min(center.funding, center.actual + control.inference);
      leased += control.extra;
    }
    adapt();
    if (control) {
      const capacity = Math.max(0, p.runners + control.extra - control.shortage);
      if (online !== capacity) {
        runtime.resize("general", capacity);
        online = capacity;
      }
      staffing += p.reviewers + p.investigators;
    }
    const staffed = onDuty(start + (day - 1) * 86400, null) && !control?.holiday;
    const present = staffed ? Math.max(0, p.reviewers - (control?.absent ?? 0)) : 0;
    const transferred = Math.min(present, control?.responders ?? 0);
    attention = (present - transferred) * 3;
    const initialAttention = attention;
    available += attention;
    supply += ((control ? online : p.runners) + p.gpu) * shift;
    const surge = day > 21 && day <= 56;
    const trajectory = { continuous: 1, increasing: day / 35, bursty: surge ? 3 : .3,
      correlated: draw("region", Math.floor(day / 7)) < .4 ? 3 : .5 }[p.pressure];
    pressure = trajectory * draw(day, "pressure") * p.externalHours / 24 * p.externalConcurrency *
      p.externalCapability * p.externalReliability / 10000 / p.externalCost *
      p.externalAutonomy * p.externalAdoption / 10000;
    defense = day > p.delay ? p.defense : 0;
    const throughput = role => Math.ceil(p[`${role}Concurrency`] * p[`${role}Hours`] / 24 *
      (1 + p[`${role}Capability`] / 100) * Math.sqrt(2 / p.price));
    const dev = control?.demand ?? Math.floor(throughput("dev") * p.development * p.devAutonomy / 10000);
    m.development = p.development;
    const humanOffers = staffed ? 2 * p.size + (control?.additional ?? 0) : 0;
    for (let i = 0; i < humanOffers + dev * p.size; i++) {
      const id = `${day}.${i}`, auto = i >= humanOffers;
      if (auto && i >= 2 * p.size + 12) break;
      const team = Number(draw(id, "team") < (p.topology === "hub" ? .25 : .5));
      if (auto) {
        requested[team]++;
        flow.offered++;
        if (control && ((i - humanOffers) % 3 > control.fanout || draw(id, "campaign") * 100 >= control.pace)) {
          flow.rejected++;
          continue;
        }
      }
      ready.push({ id, auto, team, batch: day, complexity: 1 + Math.floor(3 * draw(id, "complexity")),
        parent: record("requested", id, "maintainer", { repo }) });
    }
    learning?.start(day, record, humanOffers);
    const turns = (p.autonomy && defense ? 24 : 12) + transferred * 3;
    for (let i = 0; i < turns; i++) desk.serve(deskMinutes += 15);
    while (retries.length && review(1)) {
      const item = retries.shift();
      m.repairReviews++;
      securitySpend++;
      item.parent = record("retry-approved", item.subject, "maintainer", { parents: [item.parent] });
      enqueue("repair", item);
    }
    while (approvals.length && intervene(approvals[0])) approvals.shift();
    while (flagged.length && review(1)) {
      const item = flagged.shift();
      securitySpend++;
      item.parent = record("control-review", item.id, "maintainer", { parents: [item.parent] });
      learning.reviewed(item.id, item.parent);
      enqueue("change", item);
    }
    learning?.work(control.learning, (category, credits) => {
      if (remainingFunding(center) < credits || !review(1)) return false;
      chargeCenter(center, category, credits);
      securitySpend += credits + 1;
      return true;
    });
    const scans = Math.min(inventory.length, (staffed ? 2 : 0) +
      Math.floor(throughput("def") * defense / 100 * (1 + Math.min(1, pressure / 6))));
    const allowance = Math.floor(p.budget * p.allocation / 100 / (p.price * p.defCost));
    for (let i = 0; i < scans; i++) {
      const auto = i >= (staffed ? 2 : 0);
      if (auto && i >= allowance + (staffed ? 2 : 0)) break;
      if (!auto && !review(1)) break;
      if (!auto) securitySpend++;
      const id = inventory.shift(), subject = `${id}/case-${day}`;
      const item = { id, subject, auto, attempt: 0,
        parent: record("assessment", subject, "maintainer", { repo, materials: [artifacts.get(id)] }) };
      files.set(subject, item);
      enqueue("scan", item);
    }
    let admissions = 16 - work.filter(j => j.task === "change").length;
    let slots = control?.admission ?? 16;
    const accepted = [0, 0];
    while (ready.length && admissions-- > 0 && attention) {
      let index = 0;
      if (control) {
        const eligible = item => !item.auto || slots && accepted[item.team] < control.repoQuota;
        index = ready.findIndex(eligible);
        if (index < 0) break;
        if (control.delegated && ready[index].auto) {
          const team = accepted[0] === accepted[1] ? day % 2 : Number(accepted[0] > accepted[1]);
          const local = ready.findIndex(item => item.auto && item.team === team && eligible(item));
          if (local >= 0) index = local;
          else flow.reclaimed++;
        }
      }
      const [item] = ready.splice(index, 1);
      review(1);
      flow.admitted++;
      if (item.auto) { slots--; accepted[item.team]++; flow.automated++; }
      item.load = 1 - attention / initialAttention;
      const check = learning?.prepare(item.id, item.team, item.auto);
      enqueue(check ? "control" : "change", item);
    }
    if (initialAttention && !attention) flow.fatigue++;
    if (initialAttention > attention && approvals.length) flow.interruptions++;
    dispatch();
    if (staffed) for (const item of releases.splice(0, control?.release ?? 6)) deploy(item);
    const held = new Set([...files.values()].filter(f => !f.closed && desk.hold(f.subject)).map(f => f.id));
    m.conditionDays += latent.size;
    for (const [id, c] of latent) {
      const exposure = c.severity * (1 + pressure / c.persistence) * (held.has(id) ? .2 : 1);
      m.exposure += exposure;
      learning?.expose(id, exposure);
    }
    return measures();
  }
  function ledger() {
    const stages = { latent: 0, findings: 0, pending: 0, unverified: 0, residual: 0 };
    const active = new Map();
    for (const file of files.values()) {
      if (file.closed || file.dismissed || !file.receipt) continue;
      active.set(file.id, file.fixed !== undefined ? "unverified" : file.propose !== undefined ? "pending" : "findings");
    }
    let debt = 0, older = 0, middle = 0;
    for (const [id, c] of latent) {
      debt += c.severity;
      if (day - c.day >= 28) older++;
      else if (day - c.day >= 7) middle++;
      stages[active.get(id) ?? (discovered.has(id) ? "residual" : "latent")]++;
    }
    const shares = teams.map((n, i) => n / Math.max(1, requested[i]));
    const fairness = (shares[0] + shares[1]) ** 2 / (2 * (shares[0] ** 2 + shares[1] ** 2) || 1);
    return { ...flow, ...stages, debt, older, middleAge: middle, recent: latent.size - older - middle,
      discovered: discovered.size, fairness, leased, online, requested: requested.slice(), teams: teams.slice(),
      starvation: day - (ready[0]?.batch ?? day), waiting: approvals.length, reports: desk.metrics().pending };
  }
  function measures() {
    const known = new Set([...files.values()].filter(f => !f.closed && f.propose !== undefined).map(f => f.id));
    for (const item of approvals) known.add(item.id);
    const ages = [...latent].filter(([id]) => !known.has(id)).map(([, c]) => day - c.day);
    const queue = desk.metrics().pending + approvals.length + retries.length + flagged.length +
      [...work, ...running].filter(j => j.task !== "change").length + releases.filter(i => i.subject).length;
    const compute = runtime.service / 240;
    const pendingRepair = [...work, ...running].filter(j => j.task === "repair");
    return { ...m, day, queue, pressure, defense, perceived: known.size, stock: latent.size, unseen: ages.length,
      repairWait: m.repairWait + pendingRepair.reduce((n, j) => n + day - j.since, 0),
      young: ages.filter(a => a < 7).length, middle: ages.filter(a => a >= 7 && a < 28).length,
      old: ages.filter(a => a >= 28).length, oversight: rate(m.human, available), saturation: rate(runtime.service, supply),
      precision: rate(m.correct, m.interventions), recall: rate(covered.size, m.introduced),
      compute, spent: center.actual + compute + m.human + (control ? staffing : day * (p.reviewers + p.investigators)) + supply / shift,
      securitySpend, costPerRecovery: rate(securitySpend, m.verified), incoming: rate(m.introduced, day),
      capacity: rate(m.verified, day), balance: rate(m.introduced - m.verified, day), developmentQueue: ready.length,
      deploymentQueue: releases.length, reviewers: p.reviewers, runners: p.runners };
  }
  return { advance, measures, events: log.events, ledger, investments: decisions };
}
