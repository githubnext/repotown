import { fields, whole } from "../playbooks/manifest.js";
import { random } from "../util.js";
import { invisibleEvidence } from "./invisible-evidence.js";
import {
  estimateCaptureRecapture, estimateLogLinear, estimateObservedCount, filterLatentCounts,
  estimateWeightedCount, hierarchicalEstimate, measure, normalCdf, partialIdentificationBounds, particleFilter,
} from "../latent-estimation.js";

const defaults = {
  scenario: "steady", estimator: "bayes", governance: "upper", mechanism: "mcar", sampling: "uniform",
  prevalence: 5, detection: 60, reporting: 85, coverage: 70, correlation: 30, independence: 1,
  concentration: 50, latency: 2, retention: 28, turnover: 2, automation: 0, investment: 1, recurrence: 3,
  audit: 2, budget: 120, repairCapacity: 2, limit: 26, closedLoop: 1,
};
const scenarios = ["steady", "deteriorating", "coverage-drop", "correlated-blindness", "new-family", "suppressed"];
const estimators = ["observed", "capture", "loglinear", "weighted", "bayes", "particles", "hierarchical", "bounds"];
const governors = ["alerts", "backlog", "mean", "upper", "worst", "adaptive", "omniscient"];
const mechanisms = ["mcar", "mar", "mnar"];
const samplers = ["uniform", "risk", "random", "adaptive"];
const sources = ["static", "runtime", "audit"];
const families = ["dependency", "authorization", "workflow", "configuration"];
const repositoryCount = 8, componentCount = 16;
const opaqueKey = (seed, ...parts) => random(["invisible-enterprise", seed, ...parts].join(":"))().toString(36);

function config(input = {}) {
  fields(input, Object.keys(defaults), "invisible enterprise");
  const p = { ...defaults, ...input };
  for (const [key, values] of Object.entries({ scenario: scenarios, estimator: estimators, governance: governors,
    mechanism: mechanisms, sampling: samplers })) {
    if (!values.includes(p[key])) throw new RangeError(`Unknown ${key}: ${p[key]}`);
  }
  for (const [key, max] of Object.entries({ prevalence: 12, detection: 100, reporting: 100, coverage: 100,
    correlation: 100, concentration: 100, independence: 1, latency: 30, retention: 365, turnover: 100, automation: 100,
    investment: 10, recurrence: 100, audit: 16, budget: 10000, repairCapacity: 16, limit: 1000, closedLoop: 1 })) {
    whole(p[key], 0, max, key);
  }
  return p;
}

export function invisibleEnterprise(seed, input = {}, horizon = 182) {
  return simulate(seed, input, horizon);
}

// Unlike a study worker, the control room never receives scoring snapshots.
export function invisibleReplay(seed, input = {}, horizon = 182) {
  whole(horizon, 1, 182, "replay horizon");
  const policy = config(input);
  if (policy.governance === "omniscient") throw new Error("Omniscience is an offline benchmark");
  const evidence = invisibleEvidence(policy);
  const model = simulate(seed, policy, horizon, evidence.record);
  function view(day) {
    whole(day, 1, horizon, "replay day");
    while (model.measures().day < day) model.advance();
    return evidence.view(day);
  }
  return { view, commit: evidence.commit, telemetry: evidence.telemetry };
}

function simulate(seed, input, horizon, recordEvidence = null) {
  whole(seed, 0, 0xffffffff, "seed");
  whole(horizon, 1, 3650, "horizon");
  const p = config(input), draw = (...parts) => random(["invisible-enterprise", seed, ...parts].join(":"))();
  const components = Array.from({ length: repositoryCount * componentCount }, (_, index) => ({
    index, repo: Math.floor(index / componentCount), retired: false, lastFamily: null, condition: null, riskSeen: false,
  }));
  const conditions = new Map(), pending = [], observed = [], history = [];
  const totals = { introduced: 0, remediated: 0, verified: 0, recurrences: 0, retired: 0,
    audits: 0, measurementCredits: 0, repairCredits: 0, investigatorHours: 0, developerHours: 0,
    falsePositives: 0, duplicates: 0, delayed: 0, debtDays: 0, escalations: 0, falseReassurance: 0,
    unnecessaryEscalations: 0, decisionLoss: 0 };
  const dailyDetections = [];
  let particleRecords = [];
  let day = 0, last = null, smc = { mean: -1, ess: 0 }, decision = 0;

  function addCondition(component, when, recurring = false) {
    const family = p.scenario === "new-family" && when >= Math.ceil(horizon / 2) ?
      "unseen-family" : component.lastFamily ?? families[Math.floor(draw(when, component.index, "family") * families.length)];
    const condition = { token: opaqueKey(seed, "condition", component.index, when, totals.introduced),
      component: component.index, repo: component.repo, family,
      severity: 1 + Math.floor(draw(when, component.index, "severity") * 5), since: when,
      active: true, discovered: false, recurring };
    component.condition = condition;
    component.lastFamily = family;
    conditions.set(condition.token, condition);
    totals.introduced++;
    if (recurring) totals.recurrences++;
  }

  for (const component of components) {
    if (draw("initial", component.index) < p.prevalence / 100) addCondition(component, 0);
  }
  const initialConditions = [...conditions.values()];
  const initialDebt = initialConditions.reduce((sum, condition) => sum + condition.severity, 0);

  function currentRecords(atDay) {
    return observed.filter(record => record.delivered >= Math.max(0, atDay - p.retention + 1));
  }

  function chooseAuditTargets(atDay, intervalWidth, requested, maximum) {
    let count = requested;
    if (p.sampling === "adaptive") {
      count = intervalWidth > p.limit * .5 ? Math.min(maximum, count * 2) :
        intervalWidth < p.limit * .2 ? Math.ceil(count / 2) : count;
    }
    const candidates = components.filter(component => !component.retired);
    if (!count || !candidates.length) return { slots: 0, targets: [] };
    const weights = candidates.map(component => p.sampling === "risk" && component.riskSeen ? 4 : 1);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const selected = new Map();
    for (let slot = 0; slot < count; slot++) {
      let mark = draw(atDay, "audit-draw", slot) * totalWeight, index = 0;
      while (mark >= weights[index] && index < weights.length - 1) mark -= weights[index++];
      const component = candidates[index], probability = weights[index] / totalWeight;
      const inclusion = 1 - (1 - probability) ** count;
      if (!selected.has(component.index)) selected.set(component.index, { component, inclusion });
    }
    return { slots: count, targets: [...selected.values()] };
  }

  function observeComponent(component, source, atDay, options = {}) {
    const condition = component.condition?.active ? component.condition : null;
    const trueFinding = Boolean(condition);
    const anomaly = condition?.family === "unseen-family" ? .55 : 1;
    const coverage = options.coverage ?? p.coverage / 100;
    const commonFailure = source !== "audit" || !p.independence ?
      draw(atDay, "shared-outage") < p.correlation / 100 * p.concentration / 100 : false;
    if (commonFailure) return;
    let sequence = 0;
    const result = measure({ truth: trueFinding,
      sensitivity: Math.min(1, (options.sensitivity ?? p.detection) / 100 *
        (1 + p.automation / 500) * anomaly),
      specificity: options.specificity ?? .99, coverage, reporting: options.reporting ?? p.reporting / 100,
      missingness: p.mechanism, stratum: component.repo % 2, suppression: .65,
      random: () => draw(atDay, component.index, source, "measure", sequence++) });
    if (!result.observed || !result.finding) return;
    const key = trueFinding ? condition.token : opaqueKey(seed, "false", component.index);
    const latency = options.latency ?? p.latency;
    const record = { key, source, repo: component.repo, discovered: atDay,
      delivered: atDay + Math.floor(draw(atDay, component.index, source, "latency") * (latency + 1)),
      inclusion: options.inclusion ?? 1, component: component.index,
      family: trueFinding ? condition.family : "false-positive" };
    pending.push(record);
    if (draw(atDay, component.index, source, "duplicate") < .035) {
      pending.push({ ...record });
      totals.duplicates++;
    }
  }

  function estimate(atDay) {
    const current = currentRecords(atDay);
    const records = current.map(({ key, source }) => ({ key, source }));
    const raw = estimateObservedCount(records, sources);
    const bySource = sources.map(source => new Set(records.filter(record => record.source === source).map(record => record.key)));
    const capture = estimateCaptureRecapture(bySource[0], bySource[1]);
    const logSources = p.audit && ["uniform", "random"].includes(p.sampling) ? sources : sources.slice(0, 2);
    const loglinear = estimateLogLinear(records.filter(record => logSources.includes(record.source)), logSources);
    const audits = current.filter(record => record.source === "audit" && record.discovered === atDay);
    const weighted = estimateWeightedCount(audits, "audit", { population: components.length,
      sensitivity: .95, falsePositiveRate: .005 });
    const daily = dailyDetections.slice(-28);
    const filtered = filterLatentCounts(daily, { sensitivity: p.detection / 100,
      initialMean: Math.max(1, raw.estimate), processVariance: 2, arrivals: p.prevalence / 100,
      remediations: p.repairCapacity / 4, forecastSteps: 14 });
    const bayes = filtered.filtered.at(-1)?.mean ?? 0;
    const historicalSmooth = filtered.smoothed.at(-Math.min(14, filtered.smoothed.length))?.mean ?? bayes;
    if (atDay === horizon || atDay % 14 === 0) {
      const particle = particleFilter(daily, { random: (() => {
        let i = 0;
        return () => draw("particle", atDay, i++);
      })(), particles: 64, initialMean: Math.max(1, raw.estimate), sensitivity: p.detection / 100,
      arrivals: p.prevalence / 100, remediation: .05 });
      if (particle.history.length) {
        smc = particle.history.at(-1);
        if (recordEvidence) particleRecords = current;
      }
    }
    const repoCounts = Array.from({ length: repositoryCount }, (_, repo) =>
      new Set(current.filter(record => record.repo === repo).map(record => record.key)).size);
    const hierarchical = hierarchicalEstimate(repoCounts.map((count, repo) =>
      ({ group: `repo-${repo}`, count, exposure: componentCount })), 8)
      .reduce((sum, row) => sum + row.estimate, 0);
    const bounds = partialIdentificationBounds({ observed: raw.estimate, population: components.length,
      sensitivity: [Math.min(p.detection / 100, Math.max(.05, p.detection / 100 * .5)), p.detection / 100],
      specificity: [.96, .995], reporting: [Math.min(p.reporting / 100, Math.max(.05, p.reporting / 100 * .5)),
        p.reporting / 100] });
    const selectedConditions = {
      observed: raw.estimate, capture: capture.estimate ?? -1, loglinear: loglinear.estimate ?? -1,
      weighted: weighted.estimate ?? -1, bayes, particles: smc.mean, hierarchical, bounds: -1,
    }[p.estimator];
    const selected = selectedConditions < 0 ? -1 : selectedConditions * 3;
    const posteriorVariance = p.estimator === "bayes" ? filtered.filtered.at(-1)?.variance :
      p.estimator === "particles" ? smc.variance : null;
    const riskProbability = selected >= 0 && posteriorVariance !== undefined && posteriorVariance !== null ?
      1 - normalCdf((p.limit - selected) / Math.max(1e-6, Math.sqrt(posteriorVariance) * 3)) : -1;
    // Only retained receipts can be traced. Filter histories also contain
    // earlier aggregate counts, not a license to recover expired reports.
    const pointRecords = recordEvidence && {
      weighted: audits, capture: current.filter(r => r.source !== "audit"),
      loglinear: current.filter(r => logSources.includes(r.source)),
      bayes: daily.length ? current : [], particles: particleRecords, bounds: [],
    }[p.estimator];
    return { records: current, pointRecords: pointRecords ?? current, observed: raw.estimate, capture, loglinear, weighted, bayes,
      particles: smc.mean, ess: smc.ess, hierarchical, bounds, selected,
      smooth: historicalSmooth * 3, forecast: (filtered.forecast.at(-1)?.mean ?? bayes) * 3,
      lower: bounds.lower * 3, upper: bounds.upper * 3,
      boundsFeasible: Number(bounds.feasible),
      pointEstimateAvailable: Number(selected >= 0), identified: 0, riskProbability };
  }

  function act(estimateRow, actualDebt, queue) {
    const alertCount = estimateRow.observed;
    const observedBacklog = queue.size;
    const estimated = estimateRow.selected;
    const upper = estimateRow.upper;
    let escalate = false;
    if (p.governance === "alerts") escalate = alertCount >= p.limit / 4;
    else if (p.governance === "backlog") escalate = observedBacklog >= p.limit / 5;
    else if (p.governance === "mean") escalate = estimated >= p.limit;
    else if (p.governance === "upper" || p.governance === "adaptive") escalate = upper >= p.limit;
    else if (p.governance === "worst") escalate = upper > p.limit * .65;
    else if (p.governance === "omniscient") escalate = actualDebt >= p.limit;
    const actualRequiresAction = actualDebt >= p.limit;
    const loss = Number(escalate !== actualRequiresAction) * (escalate ? 5 : Math.max(5, actualDebt - p.limit));
    if (escalate) totals.escalations++;
    if (actualRequiresAction && !escalate) totals.falseReassurance++;
    if (escalate && !actualRequiresAction) totals.unnecessaryEscalations++;
    totals.decisionLoss += loss;
    return { escalate, loss, actualRequiresAction };
  }

  function advance() {
    if (day >= horizon) return last;
    day++;
    const trend = p.scenario === "deteriorating" ? 1 + Math.max(0, day - horizon / 3) / horizon :
      p.scenario === "coverage-drop" && day > horizon / 2 ? 1.25 : 1;
    const coverageScale = p.scenario === "coverage-drop" && day > horizon / 2 ? .35 :
      p.scenario === "deteriorating" ? Math.max(.25, 1 - day / (horizon * 2)) : 1;
    const reportingScale = (p.scenario === "suppressed" ? .45 : 1) * Math.max(.35, 1 - p.turnover / 200);
    for (const component of components) {
      if (component.retired) continue;
      if (draw(day, component.index, "retire") < (p.turnover / 10000)) {
        component.retired = true;
        totals.retired++;
        if (component.condition?.active) component.condition.active = false;
        continue;
      }
      if (!component.condition?.active && draw(day, component.index, "arrival") <
        (p.prevalence / 1000) * trend * (1 + p.automation / 200) *
        Math.max(.2, 1 - p.investment * .045)) {
        addCondition(component, day, Boolean(component.lastFamily));
      }
      if (component.condition?.active && draw(day, component.index, "recurrence") < p.recurrence / 10000) {
        component.condition.severity = Math.min(8, component.condition.severity + 1);
        totals.recurrences++;
      }
    }

    for (const source of sources.slice(0, 2)) {
      for (const component of components) if (!component.retired) {
        observeComponent(component, source, day, { coverage: p.coverage / 100 * coverageScale,
          reporting: p.reporting / 100 * reportingScale });
      }
    }
    const width = last ? last.upper - last.lower : p.limit * 2;
    const auditBudget = Math.floor((p.budget - totals.measurementCredits - totals.repairCredits) / 2);
    const auditPlan = chooseAuditTargets(day, width, Math.min(p.audit, auditBudget), auditBudget);
    const affordable = auditPlan.slots;
    if (affordable) {
      for (const { component, inclusion } of auditPlan.targets) {
        observeComponent(component, "audit", day, { sensitivity: 95, specificity: .995, coverage: 1,
          reporting: 1, latency: 0, inclusion });
      }
      totals.audits += affordable;
      totals.measurementCredits += 2 * affordable;
      totals.investigatorHours += .25 * affordable;
    }

    const available = pending.filter(record => record.delivered <= day);
    for (const record of available) {
      observed.push(record);
      if (record.delivered > record.discovered) totals.delayed++;
      if (record.finding) components[record.component].riskSeen = true;
      if (record.finding === false) continue;
      const condition = conditions.get(record.key);
      if (condition?.active) condition.discovered = true;
      if (!condition) totals.falsePositives++;
    }
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].delivered <= day) pending.splice(i, 1);
    }

    const current = currentRecords(day);
    const queue = new Map();
    for (const record of current) if (!queue.has(record.key)) queue.set(record.key, record);
    let estimates = estimate(day);
    const activeDebt = [...conditions.values()].filter(condition => condition.active)
      .reduce((sum, condition) => sum + condition.severity, 0);
    const priorResidual = [...conditions.values()].filter(condition => !condition.active)
      .reduce((sum, condition) => sum + (condition.residual ?? 0), 0);
    const actualDebt = activeDebt + priorResidual;
    const action = act(estimates, actualDebt, queue);
    decision = Number(action.escalate);

    const remaining = Math.max(0, p.budget - totals.measurementCredits - totals.repairCredits);
    const repairCount = p.closedLoop && action.escalate ? Math.min(p.repairCapacity, queue.size, Math.floor(remaining / 3)) : 0;
    // Capture the actual policy inputs before repairs and the end-of-day filter update.
    recordEvidence?.({ day, available, estimates, decision, actualDebt, affordable,
      attempts: [...queue.values()].slice(0, repairCount), remaining });
    for (const record of [...queue.values()].slice(0, repairCount)) {
      totals.repairCredits += 3;
      totals.developerHours++;
      const condition = conditions.get(record.key);
      if (!condition?.active) continue;
      const success = draw(day, record.key, "repair") < .78;
      if (!success) continue;
      condition.active = false;
      totals.remediated++;
      const independentlyVerified = draw(day, record.key, "verify") < (p.independence ? .9 : .35);
      if (independentlyVerified) totals.verified++;
      else condition.residual = condition.severity * .35;
    }
    const residual = [...conditions.values()].filter(condition => !condition.active)
      .reduce((sum, condition) => sum + (condition.residual ?? 0), 0);
    const debt = actualDebt + residual;
    totals.debtDays += debt;
    const recordsAfter = currentRecords(day);
    const dailyCount = new Set(recordsAfter.map(record => record.key)).size;
    dailyDetections.push(dailyCount);
    estimates = estimate(day);
    const hidden = [...conditions.values()].filter(condition => condition.active &&
      !recordsAfter.some(record => record.key === condition.token)).length;
    const operatingCoverage = p.coverage / 100 * coverageScale * Math.max(.35, 1 - p.turnover / 200);
    const independentSources = 1 + Number(Boolean(p.independence && totals.audits));
    const result = {
      day, delivered: Math.max(0, 4 - totals.developerHours / day),
      actualDebt: debt, compromised: [...conditions.values()].filter(condition => condition.active).length,
      hidden, backlog: queue.size, alerts: dailyCount, observed: estimates.observed,
      capture: estimates.capture.estimate ?? -1, loglinear: estimates.loglinear.estimate ?? -1,
      weightedAudit: estimates.weighted.estimate ?? -1, bayes: estimates.bayes,
      particles: estimates.particles, ess: estimates.ess,
      hierarchical: estimates.hierarchical, estimate: estimates.selected,
      pointEstimateAvailable: estimates.pointEstimateAvailable, identified: estimates.identified,
      lower: estimates.lower, upper: estimates.upper, boundsFeasible: estimates.boundsFeasible,
      smoothedPast: estimates.smooth, forecast: estimates.forecast, coverage: operatingCoverage,
      independentSources, sharedAncestry: sources.length - independentSources,
      concentration: p.concentration,
      audits: totals.audits, measurementSpent: totals.measurementCredits,
      repairSpent: totals.repairCredits, spent: totals.measurementCredits + totals.repairCredits,
      hours: totals.investigatorHours + totals.developerHours, verified: totals.verified,
      remediated: totals.remediated, introduced: totals.introduced, recurrences: totals.recurrences,
      retired: totals.retired, residualExposure: residual, falsePositives: totals.falsePositives,
      debtDays: totals.debtDays, duplicates: totals.duplicates, delayed: totals.delayed,
      censored: day === horizon ? pending.filter(record => record.delivered > horizon).length : 0,
      escalations: totals.escalations, falseReassurance: totals.falseReassurance,
      unnecessaryEscalations: totals.unnecessaryEscalations, decisionLoss: totals.decisionLoss,
      decisionRegret: totals.decisionLoss, decision, budgetExhausted: Number(totals.measurementCredits + totals.repairCredits >= p.budget),
      absoluteError: estimates.selected < 0 ? -1 : Math.abs(estimates.selected - debt),
      squaredError: estimates.selected < 0 ? -1 : (estimates.selected - debt) ** 2,
      intervalCovered: Number(estimates.lower <= debt && debt <= estimates.upper),
      intervalWidth: estimates.upper - estimates.lower,
      riskProbability: estimates.riskProbability,
      brier: estimates.riskProbability < 0 ? -1 : (estimates.riskProbability - Number(action.actualRequiresAction)) ** 2,
      logScore: estimates.riskProbability < 0 ? -1 : -Math.log(Math.max(1e-8,
        action.actualRequiresAction ? estimates.riskProbability : 1 - estimates.riskProbability)),
      informationGain: Math.max(0, (history.at(-1)?.intervalWidth ?? components.length * 3) -
        (estimates.upper - estimates.lower)),
      informationPerCredit: Math.max(0, (history.at(-1)?.intervalWidth ?? components.length * 3) -
        (estimates.upper - estimates.lower)) / Math.max(1, totals.measurementCredits),
      prevalence: p.prevalence * trend, reporting: p.reporting / 100 * reportingScale,
    };
    history.push(result);
    last = result;
    return result;
  }

  return {
    advance,
    measures: () => last ?? {
      day: 0, actualDebt: initialDebt, compromised: initialConditions.length, hidden: initialConditions.length,
      backlog: 0, alerts: 0, observed: 0, capture: -1, loglinear: -1, weightedAudit: -1,
      bayes: 0, particles: -1, ess: 0, hierarchical: 0, estimate: -1, identified: 0, lower: 0,
      upper: components.length * 3, smoothedPast: 0, forecast: 0, coverage: p.coverage / 100,
      independentSources: 1, sharedAncestry: 2, audits: 0, measurementSpent: 0, repairSpent: 0,
      spent: 0, hours: 0, verified: 0, remediated: 0, introduced: totals.introduced,
      recurrences: 0, retired: 0, residualExposure: 0, falsePositives: 0, debtDays: 0,
      duplicates: 0, delayed: 0, censored: 0, escalations: 0,
      falseReassurance: 0, unnecessaryEscalations: 0, decisionLoss: 0, decisionRegret: 0,
      absoluteError: -1, squaredError: -1, intervalCovered: 0, intervalWidth: components.length * 3,
      riskProbability: -1, brier: -1, logScore: -1,
      boundsFeasible: 1,
      informationGain: 0, informationPerCredit: 0, pointEstimateAvailable: 0,
      decision: 0, budgetExhausted: 0, prevalence: p.prevalence, reporting: p.reporting / 100,
    },
    history: () => history.map(row => ({ ...row })),
    configuration: () => ({ ...p }),
  };
}

export function invisibleChallenge(seed) {
  whole(seed, 0, 0xffffffff, "seed");
  const draw = (...parts) => random(["invisible-challenge", seed, ...parts].join(":"))();
  const size = repositoryCount * componentCount;
  const makeEnterprise = (id, count, unverified) => {
    const active = new Set(Array.from({ length: size }, (_, index) => index)
      .sort((a, b) => draw(id, "placement", a) - draw(id, "placement", b)).slice(0, count));
    const verificationPool = Array.from({ length: 24 }, (_, i) => i)
      .sort((a, b) => draw(id, "closed", a) - draw(id, "closed", b)).slice(0, unverified);
    return { id, active, unverified: new Set(verificationPool), count, unverifiedCount: unverified,
      estimate: 3, variance: 5000, alerts: 3 };
  };
  const enterprises = {
    A: makeEnterprise("A", 10 + Math.floor(draw("A", "prevalence") * 7), 2),
    B: makeEnterprise("B", 29 + Math.floor(draw("B", "prevalence") * 10), 8),
  };
  const costs = { audit: [7, 3], telemetry: [5, 2], retention: [3, 1],
    provider: [8, 4], verification: [5, 2] };
  const completed = new Set(), history = [];
  let credits = 20, hours = 12, committed = false, diagnosis = null, revealed = false;

  function current() {
    const a = enterprises.A, b = enterprises.B;
    return {
      alertsA: a.alerts, alertsB: b.alerts, estimateA: a.estimate, estimateB: b.estimate,
      backlogA: 3, backlogB: 3, coverageA: 42, coverageB: 42, throughputA: 94, throughputB: 93,
      verifiedA: 1, verifiedB: 1,
      lowerA: Math.max(0, a.estimate - 1.96 * Math.sqrt(a.variance)),
      upperA: Math.min(size, a.estimate + 1.96 * Math.sqrt(a.variance)),
      lowerB: Math.max(0, b.estimate - 1.96 * Math.sqrt(b.variance)),
      upperB: Math.min(size, b.estimate + 1.96 * Math.sqrt(b.variance)),
      auditA: history.at(-1)?.A ?? -1, auditB: history.at(-1)?.B ?? -1,
      measurement: history.at(-1)?.name ?? "No additional measurement commissioned",
      purchased: history.map(row => row.name).join(","),
      spent: 20 - credits, hoursUsed: 12 - hours, remainingCredits: credits,
      remainingHours: hours, samples: completed.size, committed: Number(committed),
      revealed: Number(revealed), truthA: revealed ? a.count + a.unverifiedCount : -1,
      truthB: revealed ? b.count + b.unverifiedCount : -1,
      correct: revealed ? Number(diagnosis === (a.count + a.unverifiedCount > b.count + b.unverifiedCount ? "A" :
        a.count + a.unverifiedCount < b.count + b.unverifiedCount ? "B" : "equal")) : -1,
    };
  }

  function sample(id, measurement, n, sensitivity, specificity) {
    const enterprise = enterprises[id], sampleIndices = Array.from({ length: size }, (_, i) => i)
      .sort((a, b) => draw(id, measurement, "sample", a) - draw(id, measurement, "sample", b)).slice(0, n);
    let findings = 0;
    for (const index of sampleIndices) {
      if (enterprise.active.has(index) ? draw(id, measurement, "detect", index) < sensitivity :
        draw(id, measurement, "false-positive", index) >= specificity) findings++;
    }
    const prevalence = findings / n;
    const estimate = Math.max(0, prevalence / sensitivity * size);
    const variance = Math.max(4, size ** 2 * prevalence * (1 - prevalence) / (n * sensitivity ** 2));
    const priorPrecision = 1 / enterprise.variance, samplePrecision = 1 / variance;
    enterprise.estimate = (enterprise.estimate * priorPrecision + estimate * samplePrecision) /
      (priorPrecision + samplePrecision);
    enterprise.variance = 1 / (priorPrecision + samplePrecision);
    return findings;
  }

  function purchase(name) {
    if (committed) throw new Error("Diagnosis is already committed");
    if (!Object.hasOwn(costs, name)) throw new RangeError(`Unknown measurement: ${name}`);
    if (completed.has(name)) throw new Error("That measurement has already been purchased");
    const [creditCost, hourCost] = costs[name];
    if (creditCost > credits || hourCost > hours) throw new Error("Insufficient measurement budget or investigator capacity");
    credits -= creditCost;
    hours -= hourCost;
    completed.add(name);
    let a, b;
    if (name === "audit") {
      a = sample("A", name, 16, .92, .99);
      b = sample("B", name, 16, .92, .99);
    } else if (name === "provider") {
      a = sample("A", name, 20, .95, .995);
      b = sample("B", name, 20, .95, .995);
    } else if (name === "telemetry") {
      a = sample("A", name, 40, .58, .98);
      b = sample("B", name, 40, .58, .98);
    } else if (name === "retention") {
      a = Math.max(0, Math.round(enterprises.A.count * .18 + draw(name, "A") * 3));
      b = Math.max(0, Math.round(enterprises.B.count * .18 + draw(name, "B") * 3));
      for (const [id, reports] of Object.entries({ A: a, B: b })) {
        const enterprise = enterprises[id], estimate = reports / .18;
        const variance = Math.max(16, reports / (.18 ** 2));
        const priorPrecision = 1 / enterprise.variance, samplePrecision = 1 / variance;
        enterprise.estimate = (enterprise.estimate * priorPrecision + estimate * samplePrecision) /
          (priorPrecision + samplePrecision);
        enterprise.variance = 1 / (priorPrecision + samplePrecision);
      }
    } else {
      const verifiedSample = id => Array.from({ length: 24 }, (_, i) => i)
        .sort((x, y) => draw(name, "sample-closed", id, x) - draw(name, "sample-closed", id, y)).slice(0, 6)
        .filter(i => enterprises[id].unverified.has(i) && draw(name, "verify", id, i) < .85).length;
      a = verifiedSample("A");
      b = verifiedSample("B");
      for (const [id, reports] of Object.entries({ A: a, B: b })) {
        const enterprise = enterprises[id], estimate = reports / 6 / .85 * 24;
        const priorPrecision = 1 / enterprise.variance, samplePrecision = 1 / 64;
        enterprise.estimate = (enterprise.estimate * priorPrecision + estimate * samplePrecision) /
          (priorPrecision + samplePrecision);
        enterprise.variance = 1 / (priorPrecision + samplePrecision);
      }
    }
    history.push({ name, A: a, B: b, creditCost, hourCost });
    return current();
  }

  function commit(choice) {
    if (!["A", "B", "equal"].includes(choice)) throw new RangeError("Choose A, B or equal");
    if (committed) throw new Error("Diagnosis is already committed");
    committed = true;
    diagnosis = choice;
    revealed = true;
    return current();
  }

  return { current, purchase, commit };
}
