import { readFileSync } from "node:fs";
import protocol from "../../spec/empirical/twin-protocol.json" with { type: "json" };
import { behavior, emptyFlows, enterpriseTrial, flows } from "../../src/engine/enterprise-twin.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { eventUniform, seedFor } from "../../public/forecast/sampling.js";
import { group, mean, quantile, spearman, sum } from "../policy/statistics.mjs";
import { implementation } from "./continuation.mjs";
import { calibrateCampaigns } from "./campaign-evidence.mjs";
import { digest, scorecard } from "./enterprise-validation.mjs";
import { twinObjectives } from "./inference.mjs";
import { conformance, mine } from "./telemetry.mjs";
import { ensemble, reconstruct } from "./reconstruction.mjs";
import { predictiveScore, record } from "./predictive-metrics.mjs";
import { temporal } from "./discrepancies.mjs";
import { campaignPrefix, campaignProfiles, resolveControl, selection, upstream } from "./twin-evidence.mjs";

const { seed, draws, horizons, trainingDays } = protocol;
const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const unique = xs => [...new Set(xs)];
const interval = xs => [.05, .95].map(q => quantile(xs, q));
const alphabet = ["candidate", "selected", "dispatched", "executed", "proposed"];
const revision = () => digest([implementation(), protocol, ...["twin", "twin-evidence", "campaign-evidence",
  "predictive-metrics", "pilot-design", "pilot-analysis", "twin-pilot", "twin-reference", "../../src/engine/cao.js",
  "../../src/engine/enterprise-twin.js"]
  .map(k => readFileSync(new URL(k.endsWith(".js") ? k : `${k}.mjs`, import.meta.url), "utf8"))]);
export function seal(data) {
  const body = { ...data, protocol, revision: revision(), upstream };
  return freeze({ fingerprint: digest(body), body });
}
export function check(archive) {
  if (archive.fingerprint !== digest(archive.body) || archive.body.revision !== revision())
    throw Error("Changed twin archive or simulator; reconstruct and recalibrate");
  return archive.body;
}

function complete(e, start, end) {
  if (e.conflicts.length || e.unlinked.length) return false;
  let cursor = start;
  for (const w of e.windows) {
    if (w.end <= start || w.at >= end) continue;
    if (w.status !== "complete" || w.observedAt < w.end || w.at > cursor) return false;
    cursor = Math.max(cursor, w.end);
  }

  return cursor >= end;
}

export function changes(e, days = 7) {
  if (!horizons.includes(days)) throw Error("Unregistered horizon");
  return e.policies.slice(1).map(({ at, revision, config }, i) => {
    const before = e.policies[i];
    const window = days * 24;
    return { at, revision, previous: before.revision, policyChanged: digest(before.config) !== digest(config),
      complete: before.at <= at - window && at + window <= e.until && complete(e, at - window, at + window),
      concurrent: e.policies.some(p => p.at > at && p.at < at + window),
      decision: "requires independent control units and an identification review" };
  });
}

function observed(rows) {
  const daily = {}, trace = [];
  for (const r of rows) {
    const totals = daily[r.repo] ??= emptyFlows();
    const execution = r.shared ? 0 : r.executed;
    const output = r.proposed === 0 || !execution ? 0 : r.accepted;
    const values = { executions: execution, credits: r.credits, tokens: r.tokens, runnerHours: r.runtime,
      proposals: r.proposed, accepted: output, clean: output === 0 || r.incident ? 0 :
        output == null || r.incident == null ? null : r.sustained,
      incidents: r.incident, attention: r.reviewHours, maintenance: r.maintenanceHours, recurrent: r.recurrent };
    for (const k of flows) {
      const value = k === "rejected" ? r.rejected : execution === 0 ? 0 : values[k];
      totals[k] = value == null || totals[k] == null || execution == null ? null : totals[k] + value;
    }
    for (const stage of alphabet) if (stage === "candidate" || r[stage])
      trace.push({ stage, repo: r.repo, campaign: r.campaign, hour: r.at, runtime: r.runtime });
  }
  return { daily, trace };
}

function aggregate(days, scope = null) {
  const rows = days.flatMap(d => Object.entries(d.daily).filter(([repo]) => !scope || scope.has(repo)).map(([, r]) => r));
  const totals = record(flows, k => rows.every(r => Number.isFinite(r[k])) ? sum(rows.map(r => r[k])) : null);
  return Object.assign(totals, { adoptionRate: totals.proposals && totals.accepted != null ? totals.accepted / totals.proposals : null,
    reviewQueue: scope ? null : days.at(-1)?.reviewQueue ?? null,
    saturation: !scope && days.every(d => d.saturation != null) ? mean(days.map(d => d.saturation)) : null });
}

function patterns(days) {
  const totals = days.map(d => aggregate([d]));
  const events = [], service = [], times = [], concentration = [], overlap = [];
  for (const [day, { trace, daily }] of days.entries()) {
    const n = totals[day].executions;
    concentration.push(n ? sum(Object.values(daily).map(r => (r.executions / n) ** 2)) : 0);
    const visits = new Map();
    for (const e of trace) {
      const type = ["published", "review"].includes(e.stage) ? "proposed" : e.stage;
      if (!alphabet.includes(type)) continue;
      if (type === "executed") {
        if (Number.isFinite(e.runtime)) service.push(e.runtime);
        times.push(e.hour);
        if (!visits.has(e.repo)) visits.set(e.repo, new Set());
        visits.get(e.repo).add(e.campaign);
      }
      events.push({ at: e.hour, type, objects: [{ id: `${day}:${e.repo}:${e.campaign}`, kind: "operation" }] });
    }
    overlap.push([...visits.values()].filter(v => v.size > 1).length);
  }
  const process = mine({ events, availability: [] });
  return { process, values: { ...record(flows, k => totals.map(r => r[k]).filter(Number.isFinite)),
    service, concentration, overlap, interarrival: times.slice(1).map((t, i) => t - times[i]) } };
}

function matchesWorker(policy, row) {
  return policy.campaigns.some(c => c.id === row.campaign && c.revision === row.version &&
    c.workers[row.worker]?.workflow === row.workflow);
}

function training(e, policy) {
  const latest = e.policies.at(-1);
  const end = (Math.ceil(e.until / 24) - 1) * 24;
  const start = end - 24 * trainingDays;
  const rows = e.rows.filter(r => r.at >= start && r.at < end);
  const incompatible = rows.some(r => !matchesWorker(policy, r));
  const ready = start >= latest.at && complete(e, start, end) && !incompatible && rows.some(r => r.executed) &&
    rows.every(r => r.executed != null && (!r.executed || r.credits != null && r.runtime != null));
  return { start, end, ready, days: series(trainingDays, i => observed(rows.filter(r =>
    Math.floor((r.at - start) / 24) === i))) };
}

function fit(twin, train) {
  if (!train.ready) return { status: "insufficient compatible complete history", population: null };
  const { process, values } = patterns(train.days);
  const observed = { ...values, sequence: [0] };
  const keys = twinObjectives.filter(k => observed[k].length);
  const scales = { executions: 1, credits: 3, runnerHours: 2, proposals: 2, accepted: 2, attention: 5,
    maintenance: 2, recurrent: 1, concentration: .4, overlap: 1, service: 1, interarrival: 12, sequence: .5, rejected: 1 };
  const observables = record(keys, k => ({ scale: scales[k], observation: scales[k] ** 2 / 4,
    structural: scales[k] ** 2 / 2 }));
  const spec = { ...protocol.inference, seed, observables };
  const sample = behavior(twin.rows.filter(r => r.at >= train.start && r.at < train.end));
  const result = calibrateCampaigns(observed, spec, (parameters, stream) => {
    const model = enterpriseTrial(stream, { ...twin, initial: twin.initial[stream % twin.initial.length], sample, parameters });
    const simulated = patterns(series(trainingDays, () => model.step()));
    const comparison = conformance(process, simulated.process, alphabet);
    return { ...simulated.values, sequence: [comparison.variants.js ?? 1] };
  }, null);
  return { ...result, spec, start: train.start, end: train.end };
}

export function snapshot(e, calibrate = true) {
  if (e.knownAt > e.until) throw Error("Cannot initialize from evidence revealed after the origin");
  if (!e.inventory.length || !e.policies.length) throw Error("Missing inventory or configuration at origin");
  const state = reconstruct(e.history, [], Number.MAX_SAFE_INTEGER);
  const population = ensemble(state, draws, seed);
  const latest = e.policies.at(-1);
  const inventory = e.inventory;
  const policy = resolveControl(latest.config, inventory);
  const epoch = e.rows.filter(r => r.at >= latest.at);
  const rows = epoch.filter(r => matchesWorker(policy, r));
  const funnel = selection(rows);
  const outstanding = e.rows.filter(r => r.proposed && r.accepted == null && !r.abandoned &&
    (!r.pull || !state.items[r.pull]));
  const failures = e.rows.filter(r => r.success === 0 && !r.remediated);
  const charges = epoch.filter(r => !r.shared && r.executed);
  const spent = sum(charges.map(r => r.credits ?? 0));
  const spentByCampaign = group(charges, r => r.campaign, rs => sum(rs.map(r => r.credits ?? 0)));
  const remaining = Math.max(0, policy.budget - Math.round(spent * 1000));
  const initial = population.draws.map((d, i) => {
    const obligations = d.items.filter(r => ["remediation", "maintenance"].includes(r.kind));
    const missing = funnel.stages.eligible.missing + e.unlinked.length;
    return { debt: sum(obligations.map(r => r.remaining)) + sum(Object.values(state.inventory).map(a => a.debt ?? 0)),
      reviewQueue: outstanding.length + d.items.filter(r => r.kind === "pull" && !r.approvals.length).length,
      busy: d.items.filter(r => r.kind === "workflow" && ["queued", "running"].includes(r.phase)).map(r => r.remaining),
      hidden: Math.floor(eventUniform(seed, "missing", i) * (1 + missing + inventory.length)) };
  });
  const train = training(e, policy);
  const twin = { version: 1, enterprise: e.enterprise, study: e.study, origin: e.until, manifest: e.manifest,
    coverage: e.windows, conflicts: e.conflicts, unlinked: e.unlinked, policies: e.policies, inventory, policy,
    rows, funnel, profiles: campaignProfiles(rows), state, population, initial, outstanding, failures, spent, spentByCampaign,
    remaining, usage: e.usage, incompatible: epoch.length - rows.length, missingCharges: charges.filter(r => r.credits == null).length,
    workloads: record(Object.keys(state.people), id => ({ assigned: state.open.filter(i => i.assignees.includes(id)).length,
      reviews: state.open.filter(i => i.requested.includes(id)).length })),
    memory: unique(e.rows.map(r => r.memory).filter(Boolean)), families: protocol.families,
    assumptions: ["Unknown hidden opportunities uniform up to fleet size plus missing eligibility",
      "Budget since revision, known spend only; no automatic replenishment", "Worker-only metrics, control cost separate",
      "Current configuration persists; unsupported revisions use illustrative priors only"],
    limitations: funnel.limitations, training: train.ready ? train.days.map(d => aggregate([d])) : [],
    supported: [], decision: "abstain" };
  return { ...twin, calibration: calibrate ? fit(twin, train) : null };
}

function parameter(twin, index) {
  let u = eventUniform(seed, "parameter", index);
  const mixture = twin.calibration?.population?.mixture ?? [];
  return mixture.find(p => (u -= p.weight) < 0)?.config ?? {};
}

function run(twin, config, family, index, days, sample, arrivals = null) {
  const cold = family === "cold", fitted = !cold && family !== "reconstructed";
  const policy = { ...config, budget: Math.max(0, config.budget - Math.round(twin.spent * 1000)),
    campaigns: config.campaigns.map(c => {
      const { start, every } = c.schedule;
      const elapsed = twin.origin - twin.policies.at(-1).at;
      const offset = elapsed <= start ? start - elapsed : (every - (elapsed - start) % every) % every;
      const usage = twin.spentByCampaign[c.id] ?? 0;
      return { ...c, schedule: { every, start: Math.ceil(offset) },
        resources: { ...c.resources, budget: Math.max(0, c.resources.budget - Math.round(usage * 1000)) } };
    }) };
  const transferable = new Set(config.campaigns.filter(c => compatible(twin, config, c)).map(c => c.id));
  const conditional = (name, context, u) => transferable.has(context.campaign) ? sample(name, context, u) : null;
  const model = enterpriseTrial(seedFor(seed, twin.enterprise, twin.origin, index), { inventory: twin.inventory, policy,
    initial: cold ? { debt: 0, reviewQueue: 0, hidden: 0, busy: [] } : twin.initial[index],
    parameters: fitted && transferable.size === config.campaigns.length ? parameter(twin, index) : {},
    sample: fitted ? conditional : null, family, arrivals });
  const path = series(days, () => {
    const { daily } = model.step();
    const { reviewQueue } = model.read();
    const { executions, rejected } = aggregate([{ daily }]);
    const saturation = rejected / Math.max(1, executions + rejected);
    return { daily, reviewQueue, saturation };
  });
  return { path, totals: model.read() };
}

function compatible(twin, config, campaign) {
  return config.compiler === twin.policy.compiler && twin.policy.campaigns.some(c => c.id === campaign.id &&
    c.revision === campaign.revision && c.environment === campaign.environment &&
    Object.entries(campaign.workers).every(([k, w]) => w.workflow === c.workers[k]?.workflow));
}

function support(twin, config) {
  const reasons = [];
  if (!twin.calibration?.population) reasons.push("no calibration");
  if (twin.incompatible) reasons.push("incompatible observed workflow");
  if (twin.missingCharges) reasons.push("unknown historical spend");
  if (twin.conflicts.length || twin.unlinked.length) reasons.push("unresolved evidence");
  if (twin.funnel.violations || !twin.funnel.weighted?.identified) reasons.push("unknown selection or positivity violation");
  if (config.repositories.some(repo => !twin.inventory.some(r => r.repo === repo)))
    reasons.push("repository outside historical inventory");
  if (!twin.policies.some(p => digest(p.config) === digest(config))) reasons.push("unseen policy");
  if (config.campaigns.some(c => !compatible(twin, config, c))) reasons.push("incompatible execution revision");
  for (const c of config.campaigns) for (const [w, worker] of Object.entries(c.workers)) {
    if (!twin.rows.some(r => r.campaign === c.id && r.version === c.revision && r.worker === w &&
      r.workflow === worker.workflow && r.executed)) reasons.push("unseen worker/revision");
  }
  return unique(reasons);
}

export function compare(twin, a, b, days = 30) {
  if (!horizons.includes(days)) throw Error("Unregistered horizon");
  const sample = behavior(twin.rows);
  const worlds = [a, b].map(c => resolveControl(c, twin.inventory));
  const pairs = series(draws, i => worlds.map(policy => run(twin, policy, "feedback", i, days, sample).totals));
  const effects = record(Object.keys(pairs[0][0]).filter(k => k !== "day"), k => {
    const delta = pairs.map(([x, y]) => y[k] - x[k]);
    return { mean: mean(delta), interval: interval(delta), p95: quantile(delta, .95), delta };
  });
  return { days, pairs, effects, configurations: [a, b], unsupported: unique([a, b].flatMap(c => support(twin, c))),
    interpretation: "Matched scenarios, not validated causal predictions", decision: "abstain" };
}

export function forecastTwin(twin, lengths = horizons, arrivals = null) {
  if (!lengths.length || lengths.some(d => !horizons.includes(d)) || unique(lengths).length !== lengths.length)
    throw Error("Expected distinct registered horizons");
  const days = Math.max(...lengths);
  const repositories = new Set(twin.inventory.map(r => r.repo));
  if (arrivals && (arrivals.length !== days || arrivals.some(day => Object.keys(day).length !== repositories.size ||
    Object.entries(day).some(([k, v]) => !repositories.has(k) || !Number.isSafeInteger(v) || v < 0))))
    throw Error("Expected only external arrival counts by repository");
  const families = twin.calibration?.population ? protocol.families : ["cold", "reconstructed"];
  const sample = behavior(twin.rows);
  const paths = record(families, family => series(draws, i => run(twin, twin.policy, family, i, days, sample, arrivals).path));
  const history = twin.training;
  const baselines = history.length ? record(protocol.baselines, name => series(draws, i => series(days, t => {
    const index = name === "seasonal" ? (t + Number(twin.origin % 24 === 0)) % history.length :
      Math.floor(eventUniform(seed, "bootstrap", i, t) * history.length);
    return name === "mean" ? record(flows, k => history.every(d => d[k] != null) ? mean(history.map(d => d[k])) : null) :
      history[index];
  }))) : {};
  return seal({ twin, lengths, mode: arrivals ? "conditional" : "generated", arrivals, paths, baselines });
}

export function reveal(archive, batches, known) {
  const { twin, lengths, paths, baselines, mode } = check(archive);
  const { origin, enterprise } = twin;
  if (campaignPrefix(batches, origin).manifest !== twin.manifest) throw Error("Changed historical prefix");
  const groups = { enterprise: null, ...group(twin.inventory, r => r.organization, rs => new Set(rs.map(r => r.repo))) };
  const metrics = [], unsupported = [], diagnostics = [], manifests = {};
  const versions = new Set(twin.rows.map(r => `${r.campaign}:${r.version}:${r.worker}:${r.workflow}`));
  for (const h of lengths) {
    const stop = origin + h * 24;
    // Each horizon must score identically alone or alongside later windows.
    const evidence = campaignPrefix(batches, stop, known);
    manifests[h] = evidence.manifest;
    if (known < stop || !complete(evidence, origin, stop)) { unsupported.push({ h, reason: "incomplete window" }); continue; }
    if (enterprise !== evidence.enterprise || evidence.study !== twin.study) throw Error("Wrong enterprise");
    const rows = evidence.rows.filter(r => r.at >= origin);
    const actual = series(h, t => {
      const window = evidence.windows.find(w => w.at === origin + t * 24 && w.end === w.at + 24);
      return { ...observed(rows.filter(r => Math.floor((r.at - origin) / 24) === t)),
        reviewQueue: window?.reviewQueue ?? null, saturation: window?.saturation ?? null };
    });
    const latest = evidence.policies.at(-1);
    const changed = !latest || latest.at >= origin || digest(latest) !== digest(twin.policies.at(-1));
    const heldOut = unique(rows.filter(r => !versions.has(`${r.campaign}:${r.version}:${r.worker}:${r.workflow}`)).map(r => r.version));
    for (const [scope, repos] of Object.entries(groups)) {
      const values = aggregate(actual, repos);
      const predictions = Object.fromEntries(Object.entries(paths).map(([name, runs]) =>
        [name, runs.map(path => aggregate(path.slice(0, h), repos))]));
      if (!repos) for (const [name, runs] of Object.entries(baselines))
        predictions[name] = runs.map(path => aggregate(path.slice(0, h).map(r => ({ daily: { all: r } }))));
      for (const k of Object.keys(values)) {
        if (values[k] == null) { unsupported.push({ h, scope, k, reason: "unmeasured outcome" }); continue; }
        const scores = {};
        for (const [name, samples] of Object.entries(predictions)) {
          const xs = samples.map(r => r[k]);
          if (xs.every(Number.isFinite)) scores[name] = { ...predictiveScore(xs, values[k], 1), interval: interval(xs) };
        }
        metrics.push({ h, scope, k, changed, heldOut, scores });
      }
    }
    const runs = paths.feedback ?? paths.reconstructed;
    const timeline = actual.map((d, t) => {
      const xs = runs.map(run => aggregate([run[t]]).executions);
      return { day: t + 1, simulated: mean(xs), interval: interval(xs), observed: aggregate([d]).executions };
    });
    const byRepo = group(rows, r => r.repo, rs => rs);
    const residuals = twin.inventory.map(({ repo }) => {
      const count = path => sum(path.slice(0, h).map(d => d.daily[repo]?.executions ?? 0));
      const observed = count(actual), predicted = mean(runs.map(count));
      return { repo, observed, predicted, residual: observed - predicted, evidence: (byRepo[repo] ?? [])
        .map(({ id, campaign, workflow, execution, provenance }) => ({ id, campaign, workflow, execution, provenance })) };
    });
    if (timeline.every(t => t.observed != null))
      diagnostics.push({ h, timeline, residuals, temporal: temporal(timeline.map(d => d.observed), timeline.map(d => d.simulated), 7),
        rank: spearman(residuals.map(r => r.observed), residuals.map(r => r.predicted)) });
  }
  return { forecast: archive.fingerprint, origin, enterprise, mode, known, manifests, metrics, unsupported, diagnostics,
    support: support(twin, twin.policies.at(-1).config),
    behavioral: twin.calibration?.status ?? "not fitted", predictive: "requires independent panel", intervention: "unvalidated", decision: "abstain" };
}

export function adequacy(reports) {
  if (new Set(reports.map(r => r.forecast)).size !== reports.length) throw Error("Repeated forecast archive");
  const cells = reports.flatMap(r => r.metrics.filter(m => !r.support.length && m.scope === "enterprise" && !m.changed &&
    !m.heldOut.length && m.scores.feedback && protocol.baselines.every(k => m.scores[k]))
    .map(m => ({ ...m, mode: r.mode, cluster: r.enterprise, predictions: { ...m.scores, posterior: m.scores.feedback } })));
  return group(cells, m => `${m.mode}:${m.k}:${m.h}`, rows => {
    const { summary } = scorecard(rows, seed);
    const { k, h, mode } = rows[0];
    const error = mean(rows.map(r => Math.abs(r.scores.feedback.error) / Math.max(1, r.scores.feedback.observed)));
    const supported = mode === "generated" && Object.hasOwn(protocol.decisions, k) &&
      summary.posterior.clusters >= protocol.minimumEnterprises && summary.posterior.coverage >= protocol.minimumCoverage90 &&
      error <= protocol.maximumRelativeError[h] && protocol.baselines.every(b => summary[b].difference95[0] > 0);
    return { summary, error, supported, decision: supported ? protocol.decisions[k] : "abstain" };
  });
}
