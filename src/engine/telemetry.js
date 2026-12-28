import { random } from "./util.js";

function routedExposure(seed, at, artifact, cohort, requests, observed) {
  const paths = artifact?.architecture?.[cohort];
  if (!paths || !requests) return null;
  const roll = random(`${seed}:architecture:${at}:${cohort}`), hits = paths.map(() => 0);
  const sample = weight => {
    let n = roll();
    for (let i = 0; i < paths.length; i++) {
      n -= paths[i].share;
      if (n < 0) {
        hits[i] += weight;
        return true;
      }
    }
    return false;
  };
  return { sample, row: { version: artifact.id, cohort, requests, hits, observed } };
}

export function standardTraffic(seed, at, version, health, requests) {
  const risk = routedExposure(seed, at, version, "standard", requests, true);
  if (!risk) return null;
  const failed = health === "healthy" ? 0 : health === "degraded" ? Math.ceil(.3 * requests) : requests;
  const stride = Math.max(1, Math.ceil(requests / 512));
  if (risk.row.hits.length) for (let i = failed; i < requests; i += stride) risk.sample(Math.min(stride, requests - i));
  return risk.row;
}

// Prefix routing keeps the same requests and dependency shocks across arms.
// Compare equal-sized prefixes on either side of the split within each cohort.
export function rolloutTraffic(seed, c) {
  const r = c.rollout;
  const draw = key => random(`${seed}:production:traffic:${key}`);
  const regresses = id => draw(`artifact:${id}`)() < r.regressionChance;
  function route(at, version, stage, health, workload = null) {
    const tick = at * 4 - 1;
    const chance = tick >= r.degradation?.tick ? r.degradation.chance : r.sharedChance;
    const shared = draw(`dependency:${Math.floor(tick / r.sharedSteps)}`)() < chance;
    const observed = draw(`loss:${tick}`)() >= r.loss;
    const volume = workload ?? c.traffic;
    const batch = Math.floor(volume * r.batchShare + draw(`mix:${tick}`)());
    const rows = [], exposure = [], candidate = stage?.job.candidate.id ?? null;
    const base = health === "healthy" ? 0 : health === "degraded" ? .3 : 1;
    for (const cohort of ["standard", "batch"]) {
      const n = cohort === "batch" ? batch : volume - batch;
      const fraction = stage && (r.cohort === "all" || r.cohort === cohort) ? stage.fraction : 0;
      const count = Math.floor(n * fraction + draw(`route:${cohort}:${tick}`)());
      const matched = Math.min(n - count, count);
      const shock = draw(`shock:${cohort}:${tick}`), fault = draw(`fault:${cohort}:${tick}`);
      const noise = draw(`noise:${cohort}:${tick}`);
      for (const [id, requests] of [[candidate, count], [version.id, n - count]]) {
        if (!requests) continue;
        const regression = !!(id === candidate || version.release) && regresses(id) &&
          (r.faultCohort === "all" || r.faultCohort === cohort);
        const latency = health === "degraded" ? 800 : cohort === "batch" ? 250 : 100;
        let failed = 0, reported = 0, matchedFailed = 0, affected = 0;
        const common = shared ? Math.max(base, r.sharedSeverity) : base;
        const risk = routedExposure(seed, at, id === candidate ? stage.job.candidate : version, cohort, requests, observed);
        if (risk) exposure.push(risk.row);
        // With aggregate users, sample bounded matched and unmatched prefixes.
        const stride = workload == null ? 1 : Math.max(1, Math.ceil(requests / 512));
        if (common || regression || r.noise || risk?.row.hits.length) for (let i = 0; i < requests; i += stride) {
          const weight = Math.min(stride, requests - i);
          const external = shock() < common, broken = fault() < r.severity && regression;
          if (broken && !external) affected += weight;
          const error = external || broken || risk?.sample(weight) === true;
          if (error) failed += weight;
          if (error !== (noise() < r.noise)) {
            reported += weight;
            if (i < matched) matchedFailed += Math.min(weight, matched - i);
          }
        }
        rows.push({ version: id, cohort, requests, failed, latency, affected, reported, matched, matchedFailed });
      }
    }
    return { rows, candidate, shared, observed, ...(exposure.length && { exposure }) };
  }
  return { route, regresses };
}

// One batch represents 900 simulated seconds. Requests time out in their
// arrival interval; backlog is retry demand, not a second count of failures.
export function observeTraffic(c, sample) {
  const delay = [], window = [], aggregate = [];
  let requests = 0, failed = 0, backlog = 0;
  function measure(at, version, health, split = null, n = c.traffic, additional = 0, collect = null) {
    const errors = split ? split.rows.reduce((s, row) => s + row.failed, 0) :
      additional + (health === "healthy" ? 0 : health === "degraded" ? Math.ceil(.3 * n) : n);
    const success = n - errors, latency = health === "healthy" ? 100 : success ? 800 : 3000;
    backlog = Math.min(n * 4, Math.max(0, backlog + errors - success / 4));
    const attributes = { "service.name": "airport", "service.version": version, "http.request.method": "GET" };
    const sampled = sample() < c.sample && n > 0;
    const sequence = Math.round(at * 4).toString(16);
    const context = { traceId: sequence.padStart(32, "0"), spanId: sequence.padStart(16, "0") };
    const telemetry = {
      at, version, requests: n, failed: errors, success, throughput: success / 900,
      availability: n ? success / n : null, latency: n ? latency : null,
      durationMs: { 100: latency === 100 ? success : 0, 800: latency === 800 ? success : 0, 3000: errors },
      active: Math.ceil((success * latency + errors * 3000) / 900000), backlog,
      traces: sampled ? [{ ...context, name: "GET", kind: "SERVER", durationMs: success ? latency : 3000,
        attributes: { ...attributes, "http.response.status_code": success ? 200 : 503 }, at }] : [],
      logs: errors ? [{ ...(!success && sampled ? context : {}), attributes, severityText: "ERROR",
        body: "Request timeout", count: errors, at }] : [],
    };
    if (split) {
      const rows = split.rows.map(({ version, cohort, requests, failed, latency }) =>
        ({ version, cohort, requests, failed, latency: latency + (3000 - latency) * failed / requests }));
      const histogram = { 100: 0, 250: 0, 800: 0, 3000: errors };
      let ms = errors * 3000;
      for (const row of split.rows) {
        histogram[row.latency] += row.requests - row.failed;
        ms += (row.requests - row.failed) * row.latency;
      }
      const exemplar = split.rows.find(row => row.requests > row.failed) ?? rows[0];
      const tags = row => ({ ...attributes, "service.version": row.version, "repotown.cohort": row.cohort });
      if (sampled) Object.assign(telemetry.traces[0], { durationMs: success ? exemplar.latency : 3000,
        attributes: { ...telemetry.traces[0].attributes, ...tags(exemplar) } });
      telemetry.logs = rows.filter(row => row.failed).map(row => ({ attributes: tags(row),
        severityText: "ERROR", body: "Request timeout", count: row.failed, at }));
      Object.assign(telemetry, { rows, durationMs: histogram, active: Math.ceil(ms / 900000),
        latency: n ? ms / n : null });
      const reported = split.rows.map(({ version, cohort, requests, reported, latency, matched, matchedFailed }) =>
        ({ version, cohort, requests, failed: reported, latency: latency + (3000 - latency) * reported / requests,
          matched, matchedFailed }));
      const failed = reported.reduce((s, row) => s + row.failed, 0);
      if (!collect) delay.push(split.observed ? { at, version, candidate: split.candidate, rows: reported,
        requests: n, failed, delay: c.delay, latency: n ? reported.reduce((s, row) =>
          s + row.latency * row.requests, 0) / n : null } : null);
    } else if (!collect) delay.push(telemetry);
    const seen = collect ? collect(telemetry) : delay.length > c.delay ? delay.shift() : null;
    if (!seen) return { telemetry, observation: null };
    if (collect && window.at(-1)?.at !== seen.start) {
      window.length = aggregate.length = 0;
      requests = failed = 0;
    }
    window.push(seen);
    requests += seen.requests;
    failed += seen.failed;
    while (collect ? window[0].at <= seen.at - c.window / 4 : window.length > c.window) {
      const old = window.shift();
      requests -= old.requests;
      failed -= old.failed;
    }
    aggregate.push(seen);
    while (collect ? aggregate[0].at <= seen.at - c.aggregate / 4 : aggregate.length > c.aggregate) aggregate.shift();
    const budget = requests ? failed / requests / (1 - c.slo) : null;
    const symptoms = [], notices = [];
    const volume = aggregate.reduce((sum, t) => sum + t.requests, 0);
    const rate = volume ? aggregate.reduce((sum, t) => sum + t.failed, 0) / volume : null;
    if (rate !== null) {
      if (rate === 1) symptoms.push("unavailable");
      if (rate >= c.errors) symptoms.push("errors");
      if (aggregate.some(t => t.latency > c.latency)) symptoms.push("latency");
      if (1 - rate < c.throughput) symptoms.push("throughput");
      if (rate / (1 - c.slo) >= c.burn) notices.push("burn");
      if (budget >= 1) notices.push("budget");
    }
    const severity = rate >= c.critical ? "critical" : rate >= c.major ? "major" : "minor";
    return { telemetry, observation: { seen, symptoms, notices, severity, budget, rate, requests, failed,
      ...(collect && { start: aggregate[0].start, evidence: aggregate.flatMap(r => r.rows.map(m => m.id)).slice(-16) }) } };
  }
  return measure;
}
