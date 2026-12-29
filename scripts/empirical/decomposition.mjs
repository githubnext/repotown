import assert from "node:assert/strict";
import { calibrate } from "./calibration.mjs";
import { distance, group, mean, spearman } from "../policy/statistics.mjs";
import { run } from "../playbook-study.mjs";
import { extensionDesign } from "../extension-design.mjs";
import { load, unpack } from "../../src/studies/legacy-archive.mjs";

// Local, de-identified projections only. Unknown arrays are not empty arrays.
function project(source, repo, root, fields) {
  assert(repo && root != null, "Missing repository or objective identity");
  const missing = Object.keys(fields).filter(k => fields[k] == null);
  for (const k of missing) fields[k] = null;
  return { source, repo, root, missing, ...fields };
}

export function githubObjective(row) {
  return project("github", row.repository?.full_name, row.number, {
    children: row.sub_issues?.map(x => x.number), linked: row.linked_issues?.map(x => x.number),
    dependencies: row.blocked_by?.map(x => x.number), stacked: row.pulls?.map(p => [p.number, p.base?.ref, p.head?.ref]),
    changes: row.files?.map(f => [f.filename, f.changes]), reviews: row.reviews?.map(r => [r.commit_id, r.state, r.submitted_at]),
    ci: row.check_runs?.map(r => [r.head_sha, r.started_at, r.completed_at, r.conclusion]),
    conflicts: row.conflicts, corrective: row.corrective_pulls?.map(p => p.number), complete: false,
  });
}

function session(s) {
  return { id: s.id, parent: s.parentId ?? null, model: s.model ?? null, context: s.contextTokens ?? null,
    started: s.startedAt ?? null, ended: s.completedAt ?? null, tokens: s.tokens ?? null, aic: s.aic ?? null };
}

export function uasObjective(events) {
  const info = events.filter(e => e.type === "workflow.info");
  assert.equal(info.length, 1, "Expected one workflow recording");
  const d = info[0].data;
  const sessions = events.filter(e => e.type === "session.start").map(e => {
    const end = events.find(x => x.type === "session.shutdown" && x.data.sessionId === e.data.sessionId);
    return session({ ...e.data, id: e.data.sessionId, parentId: e.data.parentSessionId, startedAt: e.timestamp,
      completedAt: end?.timestamp, tokens: end?.data.tokens, aic: end?.data.aic });
  });
  return project("uas", d.repository, d.rootObjective, { run: d.runId, attempt: d.runAttempt,
    sessions: sessions.length ? sessions : null, handoffs: d.handoffs, toolReuse: d.toolReuse, criticalPath: d.criticalPath,
    reviews: d.reviewCount, retries: d.retries, approvals: d.approvals, tokens: d.tokens, aic: d.aic });
}

export function caoObjective(row) {
  return project("cao", row["runtime-repository"], row["root-objective"], {
    run: row.run, attempt: row["run-attempt"], sessions: row.sessions?.map(s => session({ id: s["session-id"],
      parentId: s["parent-session-id"], model: s.model, contextTokens: s["context-tokens"],
      startedAt: s["started-at"], completedAt: s["completed-at"], tokens: s.tokens, aic: s.aic })),
    handoffs: row.handoffs, toolReuse: row["tool-reuse"], criticalPath: row["critical-path"],
    reviews: row.reviews, retries: row.retries, approvals: row.approvals, tokens: row.tokens, aic: row.aic,
  });
}

const outcomes = ["duration", "joinWait", "submissions", "ci", "reviews", "invalidated", "cappedLead"];
const axes = ["size", "density", "handoff", "observable"];
const key = r => JSON.stringify([r.repo, r.root]);
const complete = r => r.source !== "github" && r.complete === true &&
  axes.every(k => Number.isFinite(r.factors?.[k])) && outcomes.every(k => Number.isFinite(r.metrics?.[k]));

function predict(row, parameters) {
  const policy = extensionDesign("decomposition").policies[row.arm];
  assert(policy, "Unknown decomposition arm");
  return run(key(row), { ...policy, factors: { ...row.factors, ...parameters } }).metrics;
}

// Fit whole-objective distributions; no child or session is an independent sample.
export function validateObjectives(rows, { repositories, roots, cutoff, bounds, trials }, simulate = predict) {
  assert(rows.every(r => r.repo && r.root != null && r.period != null && typeof r.period === typeof cutoff && r.arm),
    "Expected dated, identified objective observations");
  assert.equal(new Set(rows.map(r => JSON.stringify([r.repo, r.root, r.arm]))).size, rows.length,
    "Pool repeated observations within each objective and arm before fitting");
  const hold = new Set(rows.filter(r => repositories.includes(r.repo) || roots.includes(r.root) ||
    r.period >= cutoff).map(key));
  const train = rows.filter(r => !hold.has(key(r)) && complete(r));
  assert(train.length, "No complete training objectives");
  const fit = calibrate({ bounds, seed: "objective-fit", trials, evaluate(parameters) {
    const predictions = train.map(row => simulate(row, parameters));
    return Object.fromEntries(outcomes.map(k => {
      const measured = train.map(r => r.metrics[k]), simulated = predictions.map(r => r[k]);
      const d = distance(measured, simulated);
      assert("wasserstein" in d);
      return [k, (d.wasserstein ?? Math.max(1, mean(measured))) / Math.max(1, mean(measured)) +
        simulated.filter(x => x == null).length / train.length];
    }));
  } });
  const coverage = Object.fromEntries(axes.map(k => {
    const values = train.map(r => r.factors[k]);
    return [k, [Math.min(...values), Math.max(...values)]];
  }));
  const validation = rows.filter(r => hold.has(key(r)));
  const supported = validation.filter(r => complete(r) && axes.every(k =>
    r.factors[k] >= coverage[k][0] && r.factors[k] <= coverage[k][1]));
  const matched = supported.map(r => ({ ...r, predicted: simulate(r, fit.parameters) }));
  const distributions = Object.fromEntries(outcomes.map(k => [k, distance(matched.map(r => r.metrics[k]),
    matched.map(r => r.predicted[k]))]));
  const rankings = group(matched, key, arms => arms.length < 2 || new Set(arms.map(r => r.arm)).size !== arms.length ?
    null : spearman(arms.map(r => r.metrics.cappedLead), arms.map(r => r.predicted.cappedLead)));
  return { fit, coverage, distributions, rankings, abstained: validation.filter(r => !supported.includes(r)).map(key) };
}

// Smoke test the estimator on the archived synthetic panel, not a fit to GitHub.
if (import.meta.main) {
  const record = load("2026-12-22-decomposition"), panel = unpack(record);
  const rows = ["compute-module", "compute-tiny"].flatMap(arm => panel[arm].map(({ seed, metrics }, i) => ({
    repo: "sample/swarm", root: seed, period: i, arm, source: "synthetic", complete: true, metrics,
    factors: Object.fromEntries(axes.map(k => [k, metrics[k]])),
  })));
  const result = validateObjectives(rows, { repositories: [], roots: record.seeds.slice(24), cutoff: 32,
    bounds: { density: [10, 40], handoff: [60, 900] }, trials: 8 },
  (r, factors) => run(r.root, { ...record.policies[r.arm], factors }).metrics);
  console.log(JSON.stringify(result, null, 2));
}
