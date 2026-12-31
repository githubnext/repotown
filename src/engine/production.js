import { clamp, fail, random, oneOf } from "./util.js";
import { defineProduction, weatherTypes, decideResponse, staff } from "./playbooks/on-call.js";
import { observeTraffic, rolloutTraffic, standardTraffic } from "./telemetry.js";
import { defineRollout, evaluateStage, startStage } from "./playbooks/rollout.js";
import { absentDuring, HOUR, normalizeCalendar } from "./playbooks/calendar.js";
import { createCollector } from "./otel-collector.js";
import { canInvestigate, observationCommand, defineObservability } from "./otel-policy.js";
import { alertEvidence, investigationPlan } from "./playbooks/investigation.js";

const dt = .25, week = 168;
export const MAX_PRODUCTION_COMMANDS = 65536;
const flightStep = throughput => Math.min(.45, throughput / 4);

// Play back the last measured batch over the next interval, never predicting future requests.
export function flightAt({ flight, telemetry, startHours, at }, hours) {
  const remaining = clamp(1 - (hours - startHours - at) / dt, 0, 1);
  return flight - remaining * flightStep(telemetry.throughput);
}

const riskOf = size => Math.min(1, size / 500);
function append(rows, row) {
  if (rows.length >= 128) rows.shift();
  rows.push(row);
  return row;
}
function artifact({ id, debt, quality, size, product = null, architecture = null, pulls = [] }) {
  if (typeof id !== "string" || !id || ![debt, quality].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
      !Number.isSafeInteger(size) || size < 0) fail("Invalid production artifact");
  if (architecture) for (const rows of [architecture.standard, architecture.batch]) {
    if (!Array.isArray(rows) || rows.length > 256 || rows.some(r => !Number.isSafeInteger(r.fault) || r.fault < 0 ||
        !Number.isFinite(r.share) || r.share < 0) || rows.reduce((n, r) => n + r.share, 0) > 1 + 1e-9)
      fail("Invalid production routes");
  }
  if (!Array.isArray(pulls) || pulls.some(p => typeof p !== "string")) fail("Invalid build provenance");
  return Object.freeze({ id, debt, quality, size, ...(pulls.length && { pulls: pulls.slice(-64) }),
    ...(product && { product: structuredClone(product) }),
    ...(architecture && { architecture: structuredClone(architecture) }) });
}

// Sampling and replay need fault attribution. Deployment history and the
// on-call policy can see only the version actually served and its observations.
function publicArtifact(build) {
  if (!build.architecture) return build;
  const { architecture: _paths, ...visible } = build;
  return visible;
}

const ambientOf = (u, c) => u < c.stormChance ? "storm" : u < c.stormChance + c.rainChance ? "rain" : "clear";

/** The ambient weather production will draw: its seeded stream replayed from the start, so the forecast matches the
 * sky every later step sees. Returns periods of production hours [{ start, end, weather }] overlapping [from, to). */
export function forecastProduction(seed, config, from, to) {
  const c = defineProduction(config), hours = c.weatherSteps * dt, draw = random(`${seed}:production:weather`);
  const periods = [];
  // Draw k happens on step 1 + k·weatherSteps and holds until the next one; before the first draw the sky is clear.
  if (from < dt) periods.push({ start: 0, end: dt, weather: "clear" });
  for (let start = dt; start < to; start += hours) {
    const weather = ambientOf(draw(), c);
    if (start + hours > from) periods.push({ start, end: start + hours, weather });
  }
  return periods;
}

export function intensities(v, stress, at, c) {
  const recent = v.risk * Math.exp(-(at - v.at) / c.decayHours);
  return c.baseline * Math.exp(c.betaDebt * v.debt + c.betaQuality * (1 - v.quality) +
    c.betaStress * stress + c.betaInteraction * stress * (v.debt + 1 - v.quality) / 2 + c.betaChange * recent);
}

export function createProduction({ seed, roster, config = {}, initial, startHours = 0, clockOffsetSeconds = 0, calendars = {},
  repository = "simulation", airport = "airport", journal = true }) {
  const c = defineProduction(config);
  if (!c) fail("Production disabled");
  roster = [...roster];
  initial = artifact(initial);
  const order = c.order.length ? c.order : [...roster];
  if (!order.length || order.some(id => !roster.includes(id)) || new Set(roster).size !== roster.length ||
      roster.some(id => typeof id !== "string" || !id))
    fail("Production needs eligible developers");
  if (!Number.isSafeInteger(clockOffsetSeconds) || clockOffsetSeconds < -9 * HOUR)
    fail("Invalid production clock offset");
  if (!calendars || typeof calendars !== "object" || Array.isArray(calendars)) fail("Invalid production calendars");
  for (const id of Object.keys(calendars)) {
    if (!roster.includes(id)) fail("Production calendar needs an eligible developer");
  }
  calendars = structuredClone(Object.fromEntries(Object.entries(calendars).map(([id, calendar]) =>
    [id, normalizeCalendar(calendar, `production calendar ${id}`)])));
  const stream = name => random(`${seed}:production:${name}`);
  const weatherDraw = stream("weather"), failure = stream("failure"), recover = stream("recovery");
  const responderDraw = stream("responder");
  const traceDraw = stream("traces");
  let measure = observeTraffic(c, traceDraw);
  const center = policy => createCollector(seed, c, policy, { repository, airport });
  let collector = c.observability ? center(c.observability) : null;
  let executions = [], availableCredits = Infinity, work = null, attention = 0, maintenance = 0;
  const received = { failed: 0, requests: 0, flight: 0, history: [] };
  let capacity = c.traffic;
  let r = c.rollout;
  const traffic = r && rolloutTraffic(seed, c);
  let workload = null, overload = 0;
  function load(requests, limit) {
    if (!Number.isSafeInteger(requests) || requests < 0 || requests > 1e9 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 1e9) fail("Invalid production workload");
    workload = requests;
    capacity = limit;
    overload = Math.min(10, Math.max(0, requests / capacity - 1));
  }
  function configureRelease({ stages, window, rollbackRate }) {
    if (!r || r.gate !== "fixed" || stage || emergency || !r.compatible && rollbackRate !== null)
      fail("Cannot change release policy");
    r = defineRollout({ ...r, stages, window, rollbackRate });
  }
  const commands = [], releases = new Set();
  let stage = null, rollbackAt = null, actual = null;
  const rollout = { approvals: 0, approvalHours: 0, aborted: 0 };
  let affectedRequests = 0, sharedSteps = 0;
  const engineers = roster.map(id => ({ id, activity: "developing", fatigue: 0, restHours: 0,
    interrupted: null, switchLeft: 0, nightPages: 0, sleepInterruptions: 0, contextSwitches: 0,
    operationalHours: 0, recoveryHours: 0, featureHours: 0, efficiency: 1 }));
  const metrics = { deployments: 0, rollbacks: 0, fixes: 0, freezes: 0, frozenHours: 0, failed: 0,
    requests: 0, changeFailures: 0, maxPending: 0, resumeHours: null, postFreezeRisk: null };
  const history = [], faults = [], incidents = [], alerts = [], healthHistory = [], decisions = [], freezes = [];
  const delivery = { ordinary: 0, affected: 0, leadHours: 0, emergencyHours: 0 };
  let measuredRelease = null;
  let owner = order[0], at = 0, weather = c.weather ?? "clear", ambient = "clear", override = c.weather;
  let stress = weather === "storm" ? 1 : weather === "rain" ? .4 : 0;
  const rotations = [{ at, owner }];
  let version = Object.freeze({ ...artifact(initial), at, risk: 0, previous: null }), previous = null;
  let health = "healthy", fault = null, telemetry = { requests: 0, success: 0, failed: 0, throughput: 0, backlog: 0 };
  let observation = null, flight = 0, incident = null, freeze = null, stable = 0, serial = 0;
  let ordinary = null, emergency = null, lifted = null, relief = 0, held = false;
  function observe(input) {
    const command = observationCommand(input, collector?.state.policy);
    if (command.action === "install") {
      collector = center(command.policy);
      // Pre-install batches have no retained signal IDs. Start a new evidence
      // window without restarting the independent traffic sampler.
      measure = observeTraffic(c, traceDraw);
      observation = null;
      maintenance += 1;
    } else if (command.action === "configure") {
      collector.configure(command.policy);
      maintenance += dt;
    } else {
      if (work || !canInvestigate(command, collector.state, incident, history)) return false;
      work = { ...command, incident: incident?.id };
    }
    return true;
  }
  function ingest(batches, credits) {
    executions = batches;
    availableCredits = credits;
  }
  function setWeather(value) {
    override = value === null ? null : oneOf(value, weatherTypes, "weather");
  }
  // A person on the team holds ordinary deployments until they lift the hold; emergency fixes and rollbacks still ship.
  function hold(on) {
    if (typeof on !== "boolean") fail("Expected a deploy freeze switch");
    held = on;
    append(decisions, { at, decision: on ? "hold" : "release" });
  }
  // Override the on-call schedule until its next weekly handoff, like paging a named responder.
  function assign(id) {
    if (!engineers.some(e => e.id === id)) fail(`${id} is not an eligible on-call developer`);
    if (id === owner) return;
    if (stage) delete stage.authorized;
    owner = id;
    append(rotations, { at, owner, incident: incident?.id ?? null, override: true });
    if (incident) incident.owner = owner;
  }
  function request(input, success = true) {
    const candidate = artifact(input);
    if (input.kind && input.kind !== "normal") {
      append(decisions, { at, id: candidate.id, decision: "unauthorized" });
      return false;
    }
    if (typeof success !== "boolean") fail("Expected a deployment outcome");
    if (r && (candidate.id === initial.id || candidate.id === ordinary?.candidate.id ||
        releases.has(candidate.id) || candidate.id.startsWith("fix-"))) {
      append(decisions, { at, id: candidate.id, decision: "duplicate" });
      return false;
    }
    const size = (ordinary?.size ?? 0) + candidate.size;
    if (!Number.isSafeInteger(size)) fail("Accumulated deployment too large");
    ordinary = { kind: "normal", candidate, success, requested: ordinary?.requested ?? at,
      count: (ordinary?.count ?? 0) + 1, size };
    metrics.maxPending = Math.max(metrics.maxPending, ordinary.count);
    append(decisions, { at, id: candidate.id, decision: freeze || held ? "held" : "queued" });
    return true;
  }
  function recordStage(decision, reason, by = "policy") {
    append(decisions, { at, decision, reason, by, id: stage.job.candidate.id, stage: stage.index,
      requests: stage.requests, failed: stage.failed, matched: stage.matched, excess: stage.excess,
      wealth: stage.wealth, pBound: stage.pBound, batches: stage.batches });
  }
  function abort(reason, by = "policy") {
    recordStage("abort", reason, by);
    rollout.aborted++;
    stage = null;
  }
  function advance(by) {
    recordStage("advance", stage.reason, by);
    stage.advance = true;
  }
  function decide(action, id, index, by) {
    oneOf(action, ["advance", "hold", "abort", "rollback"], "rollout decision");
    if (!r || by !== owner || !order.includes(by) || emergency) return false;
    if (action === "rollback") {
      if (stage || version.id !== id || !incident || incident.version !== id || !incident.symptoms.length ||
          !c.rollback || !previous || !r.compatible) return false;
      planRollback(incident.id, by);
      return true;
    }
    if (!stage || stage.job.candidate.id !== id || stage.index !== index || stage.advance) return false;
    if (action === "abort") abort("operator", by);
    else if (action === "hold") {
      if (r.gate !== "manual") return false;
      recordStage("hold", "operator", by);
      stage = startStage(stage.job, index, at + dt, r);
    } else {
      if (held || freeze || !stage.ready || r.gate !== "manual" || stage.authorized === owner) return false;
      stage.authorized = by;
    }
    return true;
  }
  function planRollback(source, by) {
    emergency = { kind: "rollback", candidate: previous, size: previous.size, requested: at,
      success: true, incident: source, ...(r && { target: version.id }) };
    rollbackAt = at + dt * (r?.rollbackSteps ?? 1);
    if (r) append(decisions, { at, decision: "rollback", id: version.id, by, incident: source });
  }
  function deploy() {
    if (emergency && (emergency.target ? emergency.target !== version.id : emergency.incident !== incident?.id)) {
      append(decisions, { at, decision: "expired", incident: emergency.incident });
      emergency = null;
    }
    if (emergency?.kind === "rollback" && at < rollbackAt) return;
    const urgent = emergency && (emergency.target || freeze || held || c.emergencyFirst || !ordinary ||
      emergency.requested <= ordinary.requested || stage);
    if (urgent && stage) abort("incident response", owner);
    const promoting = !!stage;
    if (stage && (!stage.advance || freeze || held)) return;
    if (stage && stage.index + 1 < r.stages.length) {
      stage = startStage(stage.job, stage.index + 1, at, r);
      return;
    }
    const job = urgent ? emergency : !freeze && !held && (stage?.job ?? ordinary);
    if (!job) return;
    if (urgent) emergency = null;
    else if (stage) stage = null;
    else ordinary = null;
    const { kind, candidate, requested, size, success } = job;
    const risk = kind === "rollback" ? 0 : riskOf(size);
    if (!urgent && r && success && !promoting) {
      releases.add(candidate.id);
      if (r.stages.length && (r.adaptiveRisk === null || risk >= r.adaptiveRisk)) {
        stage = startStage(job, 0, at, r);
        recordStage("start", "canary");
        return;
      }
    }
    const entry = append(history, { at, kind, requested, size, risk, version: candidate.id,
      status: success ? "success" : "failure", incident: job.incident ?? null,
      ...(candidate.pulls && { pulls: candidate.pulls }) });
    append(decisions, { at, decision: "admitted", kind, incident: job.incident ?? null });
    if (!success) return;
    metrics.deployments++;
    if (urgent) delivery.emergencyHours += at - requested;
    else {
      delivery.ordinary++;
      delivery.leadHours += at - requested;
      measuredRelease = candidate.id;
    }
    if (kind === "normal" && lifted !== null) {
      metrics.resumeHours = at - lifted;
      metrics.postFreezeRisk = risk;
      lifted = null;
    }
    const old = version;
    version = kind === "rollback" ? candidate :
      Object.freeze({ ...candidate, at, size, risk, previous: old.id, ...(r && { release: kind === "normal" }) });
    previous = kind === "rollback" ? null : old;
    entry.snapshot = publicArtifact(version);
    if (urgent) {
      if (kind === "rollback") metrics.rollbacks++;
      else metrics.fixes++;
      if (incident && (job.incident === incident.id || job.incident === null))
        append(incident.actions, { at, kind, version: version.id, owner });
      if (fault?.version === old.id && (kind === "fix" || fault.cause === "regression")) relief = 1;
    }
  }
  function runtime(now) {
    if ((at / dt - 1) % c.weatherSteps === 0) {
      const u = weatherDraw();
      ambient = ambientOf(u, c);
    }
    weather = override ?? ambient;
    stress = weather === "storm" ? 1 : weather === "rain" ? .4 : 0;
    const lambda = intensities(version, stress, at, c) * (1 + overload ** 2);
    const responder = engineers.find(e => e.id === owner);
    const effort = incident?.stage === "mitigating" && c.intervention &&
      !absentDuring(calendars[owner], now) ? 1 - .5 * responder.fatigue : 0;
    const mu = (c.recovery + c.mitigation * effort + relief) / (1 + stress + (fault && !relief ? .5 : 0));
    const down = health === "unavailable" ? 0 : lambda;
    const up = health === "healthy" ? 0 : mu;
    const total = down + up, u = failure(), choice = recover();
    if (u >= -Math.expm1(-total * dt)) return;
    if (choice < down / total) {
      if (!fault) {
        const cause = version.risk && at - version.at <= 6 ? "regression" :
          stress > .5 ? "external stress" : version.debt > .4 || version.quality < .6 ? "fragility" : "unknown";
        fault = append(faults, { at, version: version.id, cause, resolved: null });
        if (cause === "regression") metrics.changeFailures++;
      }
      health = health === "degraded" || choice < .2 * down / total ? "unavailable" : "degraded";
    } else {
      health = "healthy";
      fault.resolved = at;
      fault = null;
      relief = 0;
    }
    append(healthHistory, { at, health, weather, version: version.id });
  }
  function evaluate(o) {
    const { seen, symptoms, notices, severity } = o;
    for (const alert of alerts) if (!alert.resolved && !symptoms.includes(alert.name) && !notices.includes(alert.name)) {
      alert.resolved = at;
      alert.state = "resolved";
    }
    for (const name of [...symptoms, ...notices]) {
      let alert = alerts.find(a => a.name === name && !a.resolved);
      if (!alert) {
        if (alerts.length >= 128) alerts.splice(alerts.findIndex(a => a.resolved), 1);
        alert = { name, detected: at, page: symptoms.includes(name), state: "open", acknowledged: null, resolved: null };
        if (o.evidence) Object.assign(alert, { start: o.start, end: seen.at, evidence: o.evidence });
        alerts.push(alert);
        if (collector && alert.page) attention++;
      }
      alert.severity = alert.page ? severity : "minor";
    }
    if (symptoms.length && !incident) {
      if (c.randomResponder && !collector?.state.policy.passive) {
        if (stage) delete stage.authorized;
        owner = order[Math.floor(responderDraw() * order.length)];
        append(rotations, { at, owner, incident: serial + 1 });
      }
      const affected = seen.candidate && !seen.rows.some(row => row.version === seen.version && row.failed)
        ? seen.candidate : seen.version;
      incident = append(incidents, { id: ++serial, owner, version: affected, detected: at, stage: "detected",
        acknowledged: null, mitigating: null, resolved: null, suspect: "unknown", actions: [], severities: [],
        failed: 0, engineeringHours: 0, freeze: null });
      if (affected === measuredRelease && affected === version.id && seen.at - version.at <= 6) {
        delivery.affected++;
        measuredRelease = null;
      }
    }
    if (!incident) return;
    if (symptoms.length && severity !== incident.severity) {
      incident.severity = severity;
      append(incident.severities, { at, severity });
    }
    incident.symptoms = symptoms;
    incident.failed += seen.failed;
    incident.duration = at - incident.detected;
  }
  function policy(o) {
    const reasons = [];
    if (c.criticalFreeze && incident?.severity === "critical" && o.symptoms.length) reasons.push("critical");
    if (c.budgetFreeze && o.budget >= 1) reasons.push("budget");
    if (held) reasons.push("manual");
    if (reasons.length && !freeze) {
      freeze = append(freezes, { at, triggeredBy: [...reasons], reasons, lifted: null });
      metrics.freezes++;
    }
    if (!freeze) return;
    for (const reason of reasons) if (!freeze.triggeredBy.includes(reason)) freeze.triggeredBy.push(reason);
    freeze.duration = at - freeze.at;
    if (incident) incident.freeze = freeze.at;
    stable = reasons.length || o.rate === null || o.symptoms.length ? 0 : stable + 1;
    // A freeze only a person started ends when they lift it; automatic freezes still verify recovery first.
    if (stable >= c.stableSteps || !reasons.length && freeze.triggeredBy.every(r => r === "manual")) {
      freeze.lifted = lifted = at;
      freeze = null;
    } else {
      freeze.reasons = reasons.length ? reasons : ["verifying recovery"];
      metrics.frozenHours += dt;
    }
  }
  function respond(o) {
    if (!incident || incident.detected === at || engineers.find(e => e.id === owner).activity !== "responding") return;
    const next = decideResponse({ stage: incident.stage, symptoms: o.symptoms, weather, version,
      at, affected: incident.version, rollback: c.rollback && !!previous && (!r || r.compatible && !stage),
      allowFix: c.allowFix && !stage && (!r || incident.version === version.id) });
    if (next.stage === incident.stage) return;
    incident.stage = next.stage;
    incident[next.stage] = at;
    if (next.suspect) incident.suspect = next.suspect;
    if (next.action && !emergency) {
      const kind = next.action;
      append(incident.actions, { at, kind: `plan:${kind}`, owner });
      if (kind === "rollback") planRollback(incident.id, owner);
      if (kind === "fix") {
        const candidate = artifact({ id: `fix-${incident.id}`,
          debt: version.debt, quality: Math.min(1, version.quality + .1), size: 10, product: version.product,
          architecture: version.architecture });
        emergency = { kind, candidate, size: candidate.size, requested: at, success: true, incident: incident.id };
      }
    }
    if (next.stage === "resolved") incident = null;
  }
  function investigate(now) {
    const otel = collector.state, p = otel.policy;
    if (p.passive) return;
    const person = engineers.find(e => e.id === owner);
    const responding = person.activity === "responding";
    const upkeep = (p.replicas + Number(p.metrics) + Number(p.logs) + Number(p.traces) +
      Object.keys(p.services).length) * .001;
    if (person.efficiency) {
      const hours = Math.min(dt * person.efficiency, upkeep + maintenance);
      maintenance = Math.max(0, maintenance + upkeep - hours);
      person.efficiency -= hours / dt;
      person.featureHours -= hours;
      person.operationalHours += hours;
      collector.bill(hours);
    }
    if (responding) collector.bill(dt);
    if (absentDuring(calendars[owner], now) || !responding && !person.efficiency) return;
    if (responding && attention > 1) { attention -= 2; return; }
    attention = 0;
    const agent = !work && p.agent && availableCredits >= 1 && otel.cost.inference < p.agentBudget * .01;
    const plan = work ?? (responding && p.automation && observation?.seen.requests && observation.evaluated !== false &&
      investigationPlan(otel, incident, history, at, agent));
    if (!plan) return;
    const actor = work ? "player" : agent ? "agent" : owner;
    work = null;
    if (!responding) {
      const hours = dt * person.efficiency;
      person.operationalHours += hours;
      person.featureHours -= hours;
      person.efficiency = 0;
      collector.bill(hours);
    }
    if (agent) { collector.bill(0, .01); availableCredits--; }
    const { action, hypothesis, evidence, confidence = null, service = "airport" } = plan;
    const note = append(otel.knowledge, { at, incident: incident?.id ?? null, actor, action, hypothesis, evidence, confidence });
    if (plan.incident && plan.incident !== incident?.id) { note.outcome = "expired"; return; }
    if (action === "sample") collector.boost(at);
    if (action === "instrument") {
      collector.configure(defineObservability({ ...p, services: { ...p.services,
        [service]: { metrics: true, logs: true, traces: true } } }));
      maintenance += .5;
    }
    if (action === "escalate" && !incident && evidence.length) {
      const sample = [...otel.metrics, ...otel.logs, ...otel.spans].find(row => evidence.includes(row.id));
      if (sample) evaluate({ seen: { version: sample.version, at: sample.at, failed: sample.failed ?? 0 },
        severity: "minor", symptoms: ["operator report"], notices: [], evidence, start: sample.start ?? sample.at });
    }
    if (!incident) return;
    incident.acknowledged ??= at;
    if (incident.stage === "detected") incident.stage = "acknowledged";
    append(incident.actions, { at, kind: action, owner, evidence, actor });
    if (action === "diagnose") {
      incident.suspect = hypothesis;
      incident.stage = "investigating";
      incident.investigating = at;
    }
    if (action === "escalate" && order.length > 1) assign(order[(order.indexOf(owner) + 1) % order.length]);
    if (action === "rollback") {
      if (stage?.job.candidate.id === incident.version) abort("investigation", owner);
      else if (!stage && previous && !emergency && c.rollback && (!r || r.compatible) && incident.version === version.id)
        planRollback(incident.id, owner);
      else { note.outcome = "not eligible"; return; }
    }
    if (action === "mitigate" || action === "rollback") {
      incident.stage = "mitigating";
      incident.mitigating = at;
    }
    if (action === "declare") {
      note.outcome = "declared without verification";
      incident.unverified = true;
    } else if (action === "verify") {
      if (!observation?.seen.requests || observation.rate === null || observation.seen.start < (incident.mitigating ?? 0)) {
        note.outcome = "missing evidence";
        return;
      }
      if (observation.symptoms.length || observation.seen.failed) { note.outcome = "still symptomatic"; return; }
    } else return;
    incident.stage = "resolved";
    incident.resolved = at;
    incident = null;
  }
  function review(o) {
    if (o && stage && !stage.advance && !stage.ready) {
      const reason = evaluateStage(stage, o.seen, r);
      if (reason === "error limit" || reason === "sequential alarm") return abort(reason);
      if (reason && reason !== stage.reason) {
        stage.reason = reason;
        stage.ready = reason === "pass";
        if (!stage.ready || freeze || held || ["human", "manual"].includes(r.gate))
          recordStage("hold", !stage.ready ? reason : freeze || held ? "freeze" : "approval");
      }
    }
    if (stage?.ready && !stage.advance && !freeze && !held && !emergency) {
      if (r.gate !== "human" && r.gate !== "manual") return advance("policy");
      if (!order.includes(owner) || r.gate === "manual" && stage.authorized !== owner) return;
      const person = engineers.find(e => e.id === owner);
      if (!person.efficiency) return;
      person.featureHours -= dt * person.efficiency;
      person.operationalHours += dt * (1 - c.monitoring);
      person.efficiency = 0;
      person.activity = "approving";
      rollout.approvalHours += dt;
      if (++stage.approval >= r.approvalSteps) {
        rollout.approvals++;
        advance(owner);
      }
    }
    if (!stage && !emergency && c.rollback && r.compatible && previous && r.rollbackRate !== null &&
        o?.seen.version === version.id && !o.seen.candidate && o.seen.at >= version.at &&
        o.seen.requests >= r.minRequests && o.seen.failed / o.seen.requests > r.rollbackRate)
      planRollback(null, "safety threshold");
  }
  function step() {
    at += dt;
    if (at % week === 0 && !c.randomResponder) {
      if (stage) delete stage.authorized;
      owner = order[at / week % order.length];
      append(rotations, { at, owner, incident: incident?.id ?? null });
      if (incident) incident.owner = owner;
    }
    deploy();
    const now = (9 + startHours + at) * HOUR + clockOffsetSeconds;
    runtime(now);
    actual = traffic?.route(at, version, stage, health, workload);
    const n = workload ?? c.traffic;
    const unsplit = !actual && version.architecture && standardTraffic(seed, at, version, health, n);
    const exposure = unsplit ? [unsplit] : actual?.exposure;
    const detections = [];
    const collect = collector && (batch => collector.collect(batch, actual, [version, stage?.job.candidate],
      exposure, executions, Math.max(1, Math.ceil(capacity / 900)), detections));
    ({ telemetry, observation } = measure(at, version.id, health, actual, n,
      unsplit ? unsplit.hits.reduce((a, b) => a + b, 0) : 0, collect));
    executions = [];
    if (collector) {
      if (observation) observation = alertEvidence(observation, collector.state, c);
      // Attribution stays private. Never announce a component just because its
      // hidden fault counter incremented before evidence reached the operator.
      for (const row of exposure ?? []) row.observed = false;
    }
    // Review can abort the canary in this same interval. Preserve what was served.
    const usage = workload == null && !exposure && !detections.length ? null : { at, version, candidate: stage?.job.candidate, telemetry,
      ...(exposure && { exposure }), ...(detections.length && { detections }) };
    if (actual) {
      affectedRequests += actual.rows.reduce((s, row) => s + row.affected, 0);
      if (actual.shared) sharedSteps++;
    }
    flight += flightStep(telemetry.throughput);
    metrics.failed += telemetry.failed;
    metrics.requests += telemetry.requests;
    const passive = collector?.state.policy.passive;
    if (observation?.seen.requests) {
      const seen = observation.seen;
      received.requests += seen.requests;
      received.failed += seen.failed;
      received.flight += flightStep(seen.throughput ?? (seen.requests - seen.failed) / 900);
      const status = seen.failed === seen.requests ? "unavailable" : seen.failed ? "degraded" : "healthy";
      if (status !== received.history.at(-1)?.health) append(received.history, { at: seen.at, health: status, version: seen.version });
      if (observation.evaluated !== false) {
        evaluate(observation);
        if (!passive) policy(observation);
      } else stable = 0;
    } else if (!collector || collector.state.collector.stale) stable = 0;
    // Only a responding team can close an incident and solicit customer reports.
    if (!passive && incident && workload != null) incident.affected = (incident.affected ?? 0) + telemetry.failed;
    staff(engineers, owner, passive ? null : incident, now, c, calendars);
    if (r && !passive) review(observation);
    if (collector) investigate(now);
    else if (observation?.seen.requests) respond(observation);
    if (incident?.acknowledged) for (const alert of alerts)
      if (alert.page && !alert.resolved && !alert.acknowledged) {
        alert.acknowledged = at;
        alert.state = "acknowledged";
      }
    return usage;
  }

  function snapshot(copy = true, observed = !!collector) {
    const status = !r && !version.architecture || !telemetry?.failed ? health : telemetry.success ? "degraded" : "unavailable";
    const visibleStage = stage?.job.candidate.architecture ?
      { ...stage, job: { ...stage.job, candidate: publicArtifact(stage.job.candidate) } } : stage;
    const state = { seed, config: r === c.rollout ? c : { ...c, rollout: r }, at, startHours, owner, held, remainingHours: week - at % week, rotations, engineers,
      health: status, healthHistory, version: publicArtifact(version), history, weather, stress, telemetry, observation, flight, incident,
      incidents, alerts, budget: observation?.budget ?? null, freeze, freezes, decisions, metrics,
      ...(collector && { otel: collector.state }),
      ...(r && { stage: visibleStage, rollout, rollbackAt: emergency?.kind === "rollback" ? rollbackAt : null }),
      delivery: { ...delivery, frequencyPerDay: at ? delivery.ordinary * 24 / at : null,
        changeFailureRate: delivery.ordinary ? delivery.affected / delivery.ordinary : null,
        meanLeadHours: delivery.ordinary ? delivery.leadHours / delivery.ordinary : null,
        meanEmergencyHours: metrics.fixes + metrics.rollbacks ? delivery.emergencyHours / (metrics.fixes + metrics.rollbacks) : null },
      pending: { ordinary: ordinary?.count ?? 0, emergency: Number(!!emergency), size: ordinary?.size ?? 0,
        age: ordinary ? at - ordinary.requested : 0, latest: ordinary?.candidate.id ?? null } };
    if (observed) {
      const seen = observation?.seen;
      const unavailable = { at: null, requests: null, failed: null, throughput: null, backlog: null };
      const safeIncident = raw => {
        if (!raw) return null;
        const { affected: _private, ...visible } = raw;
        return visible;
      };
      const { seed: _seed, ...visible } = state;
      function release(build) {
        const { quality: _quality, debt: _debt, product: _product, ...publicBuild } = build;
        return publicBuild;
      }
      const projection = { ...visible,
        ...(collector && { version: release(state.version),
          history: history.map(row => row.snapshot ? { ...row, snapshot: release(row.snapshot) } : row),
          ...(visibleStage && { stage: { ...visibleStage, job: { ...visibleStage.job, candidate: release(visibleStage.job.candidate) } } }) }),
        config: { weatherSteps: c.weatherSteps, slo: c.slo, delay: c.delay, rollback: c.rollback,
          rollout: r && { gate: r.gate, compatible: r.compatible, alpha: r.alpha } },
        health: seen?.requests ? received.history.at(-1).health : "unknown",
        healthHistory: received.history, flight: received.flight,
        telemetry: seen ? { ...seen, throughput: seen.throughput ?? (seen.requests - seen.failed) / 900 } : unavailable,
        metrics: { ...metrics, requests: received.requests || null, failed: received.requests ? received.failed : null, changeFailures: null },
        incident: safeIncident(incident), incidents: incidents.map(safeIncident),
        ...(collector && { investigating: !!work }) };
      return copy ? structuredClone(projection) : projection;
    }
    return copy ? structuredClone(state) : state;
  }
  // Production replay uses the same ordered, external commands as the worker.
  // Reconstruct private RNGs and the undelivered observation queue, not just the public projection.
  function record(name, fn) {
    if (!journal) return fn;
    return (...args) => {
      const result = fn(...args);
      if (commands.length <= MAX_PRODUCTION_COMMANDS) commands.push({ at, name, args: structuredClone(args) });
      return result;
    };
  }
  function save() {
    if (!journal) fail("Production command journal disabled");
    if (commands.length > MAX_PRODUCTION_COMMANDS) fail("Production command journal full");
    return structuredClone({ seed, roster, config: c, initial, startHours, commands, at, repository, airport,
      ...(clockOffsetSeconds && { clockOffsetSeconds }),
      ...(Object.keys(calendars).length && { calendars }) });
  }
  return { step, snapshot, save, request: record("request", request), load: record("load", load), setWeather: record("setWeather", setWeather),
    get commandCount() { return commands.length; },
    hold: record("hold", hold), assign: record("assign", assign), decide: record("decide", decide),
    configureRelease: record("configureRelease", configureRelease), observe: record("observe", observe), ingest: record("ingest", ingest),
    truth: () => structuredClone({ faults, fault, health, metrics, affected: incidents.at(-1)?.affected,
      population: { at, version: version.id, requests: telemetry.requests,
      failed: telemetry.failed, durationMs: telemetry.durationMs }, ...(r && { actual, affectedRequests, sharedSteps,
      regressions: [...releases].filter(traffic.regresses) }) }) };
}

export function advanceProduction(runtime, steps, copy = true) {
  const usage = [];
  for (let i = 0; i < steps; i++) {
    const sample = runtime.step();
    if (sample) usage.push(sample);
  }
  return { state: runtime.snapshot(copy, true), truth: runtime.truth(), usage };
}

export function restoreProduction(saved) {
  if (!Array.isArray(saved.commands) || saved.commands.length > MAX_PRODUCTION_COMMANDS)
    fail("Invalid production command journal");
  const runtime = createProduction(saved);
  let at = 0;
  function until(time) {
    if (!Number.isSafeInteger(time * 4) || time < at || time > saved.at) fail("Invalid production replay time");
    while (at < time) { runtime.step(); at += dt; }
  }
  for (const { at, name, args } of saved.commands) {
    until(at);
    productionCommand(runtime, { name, args });
  }

  until(saved.at);
  return runtime;
}

export function productionCommand(runtime, { name, args }) {
  if (!Array.isArray(args)) fail("Invalid production command arguments");
  switch (name) {
    case "request": return runtime.request(...args);
    case "hold": return runtime.hold(...args);
    case "assign": return runtime.assign(...args);
    case "decide": return runtime.decide(...args);
    case "setWeather": return runtime.setWeather(...args);
    case "configureRelease": return runtime.configureRelease(...args);
    case "load": return runtime.load(...args);
    case "observe": return runtime.observe(...args);
    case "ingest": return runtime.ingest(...args);
    default: fail("Invalid production command");
  }
}
