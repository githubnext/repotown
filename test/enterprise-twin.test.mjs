import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { restoreTwin, twinTrial } from "../src/engine/enterprise-twin.js";
import { campaignEvidence } from "../scripts/empirical/campaign-evidence.mjs";
import { campaignPrefix, control, projectBatch, resolveControl, selection, twinKeys } from "../scripts/empirical/twin-evidence.mjs";
import { drift, store, twinCLI } from "../scripts/empirical/twin-cli.mjs";
import { changes, check, compare, forecastTwin, reveal, seal, snapshot } from "../scripts/empirical/twin.mjs";
import { fixtureDesign, freezeChange, scoreChange } from "../scripts/empirical/twin-pilot.mjs";
import { fixtureControl, fixtureOutcomes, fixtureTruth, synthetic } from "../scripts/empirical/twin-reference.mjs";

test("staffing branches preserve the prefix and resume the effective reviewer calendar", () => {
  const trial = twinTrial(7, { limit: 6 });
  for (let i = 0; i < 5; i++) trial.step();
  const parent = trial.checkpoint();
  const copy = restoreTwin(parent), branch = restoreTwin(parent, { reviewers: 0 });
  assert.deepEqual(branch.read(), copy.read());
  for (let i = 0; i < 5; i++) { trial.step(); copy.step(); branch.step(); }
  assert.deepEqual(copy.inspect(), trial.inspect());
  assert.ok(branch.read().reviewQueue > trial.read().reviewQueue);
  const child = branch.checkpoint();
  assert.equal(child.parent, parent.id);
  assert.deepEqual(restoreTwin(child).inspect(), branch.inspect());
});

const secret = "only for the synthetic fixture";
const pages = options => [...synthetic(options)].map(b => projectBatch(b, secret));
const base = { authorized: true, enterprise: "private", version: 2, observedAt: 10, ingestedAt: 11 };
const policy = limit => {
  const { cao, environment } = fixtureControl(limit);
  return control(cao, environment, secret);
};

test("worker target resolution matches upstream e19a77b, with separate operational ceilings", () => {
  const { cao, environment } = fixtureControl(8);
  const cp = cao["control-plane"];
  Object.assign(cp.defaults, { "max-repositories": 8, "monthly-ai-credit-budget": 80 });
  const workers = { fix: { workflow: "repair-fix" }, other: { workflow: "repair-other", "max-mode": "review" },
    off: { workflow: "repair-off", enabled: false } };
  Object.assign(cp, { campaigns: { repair: { "rollout-percent": 40, targets: { "North/Repo": { mode: "review" } }, workers } } });
  Object.assign(environment.campaigns.repair.workers, { other: "repair-other", off: "repair-off" });
  const config = control(cao, environment, secret);
  const { repo, tag } = twinKeys(secret);
  const inventory = ["north/repo", "north/another", "north/third", "outside/other"].map((target, i) =>
    ({ repo: target, ordinal: i + 1, at: 1 }));
  const e = campaignPrefix([projectBatch({ ...base, inventory }, secret)], 12);
  const [c] = resolveControl(config, e.inventory).campaigns;
  const read = (target, worker) => c.modes[repo(target)][tag("worker", worker)];
  assert.equal(read("north/repo", "fix"), "review");
  assert.equal(read("north/another", "fix"), "live");
  assert.equal(read("north/another", "other"), "review");
  assert.equal(read("north/repo", "off"), null);
  assert.equal(c.cap, 2);
  assert.equal(c.policy["max-repositories"], 8);
  assert.equal(c.modes[repo("outside/other")], undefined);
  assert.equal(config.declared[c.id].monthlyCredits, 80);
  assert.equal(config.budget, environment.budget * 1000);
  assert.throws(() => control({ ...cao, version: 99 }, environment, secret), /schema/);
});

test("CAO, UAS and GitHub share attempt identities; corrections, retries, no-ops and missing links remain distinct", () => {
  const repository = "private/control", target = "private/target";
  const row = { at: 2, repository, target, campaign: "a", worker: "b", version: "1", operation: "o", run: 7,
    attempt: 1, noop: true, proposed: false, session: "agent", secret: "never-copy" };
  const usage = { type: "usage.report", timestamp: 7200000, data: { requestId: "r", totalAic: 2,
    usage: { inputTokens: 50, outputTokens: 20 }, prompt: "never-copy" } };
  const batch = { ...base, inventory: [{ at: 0, repo: target, ordinal: 1 }], dashboard: [row, row,
    { ...row, attempt: 2 }, { ...row, run: null }], batches: [
    { source: "cao", authorized: true, observedAt: 4, attempts: [{ "runtime-repository": repository, run: 7,
      "run-attempt": 1, "started-at": 3600000, "completed-at": 10800000, conclusion: "success" }] },
    { source: "github", observedAt: 5, repo: repository, runs: [{ id: 7, run_started_at: 1,
      completed_at: 3, conclusion: "success" }] },
    { source: "uas", authorized: true, observedAt: 5, recordings: [[{ type: "workflow.info",
      data: { repository, runId: 7, runAttempt: 1, startedAt: 3600000 } }, usage, usage,
    { type: "session.shutdown", timestamp: 7200000, data: { sessionId: "agent" } }]] }] };
  const e = campaignEvidence({ version: 2, authorized: true, until: 12, exports: [batch, batch] }, secret);
  assert.equal(e.history.events.filter(r => r.type === "start").length, 1);
  assert.equal(e.history.events.find(r => r.type === "start").provenance.length, 3);
  assert.equal(e.rows.length, 2);
  assert.ok(Array.isArray(e.unlinked) && e.unlinked.length === 1);
  const first = e.rows.find(r => r.executed);
  assert.equal(first.session, e.history.events.find(r => r.type === "shutdown").objects[0].id);
  assert.equal(first.runtime, 2);
  assert.equal(first.credits, 2);
  assert.equal(first.tokens, 70);
  assert.equal(first.accepted, null);
  assert.doesNotMatch(JSON.stringify(e), /private|never-copy|control/);
  const conflict = projectBatch({ ...base, dashboard: [{ ...row, credits: 40 }] }, secret);
  assert.equal(campaignPrefix([projectBatch(batch, secret), conflict], 12).conflicts.length, 1);
});

test("only known event revisions affect initialization; changing withheld outcomes changes scores, not the seal", () => {
  const raw = [...synthetic({ days: 24 })];
  const data = raw.map(b => projectBatch(b, secret));
  const origin = 336;
  const prefix = campaignPrefix(data, origin);
  const a = forecastTwin(snapshot(prefix), [1, 7]);
  const old = raw.find(r => "dashboard" in r).dashboard[0];
  const correction = { ...raw[0], inventory: [], batches: [], dashboard: [{ ...old, credits: 999 }],
    observedAt: 300, ingestedAt: origin };
  const late = { ...correction, observedAt: origin, ingestedAt: 300 };
  const future = { ...correction, observedAt: 300, ingestedAt: 300, dashboard: [{ ...old, at: origin }] };
  const changed = raw.map(r => projectBatch(!("dashboard" in r) || r.observedAt <= origin ? r : { ...r,
    dashboard: r.dashboard.map(d => d.executed ? { ...d, credits: 17 } : d) }, secret));
  const b = forecastTwin(snapshot(campaignPrefix([...changed, ...[correction, late, future].map(r =>
    projectBatch(r, secret))], origin)), [1, 7]);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.ok(campaignPrefix([...data, projectBatch(correction, secret)], origin + 1).rows.some(r => r.credits === 999));
  const score = input => reveal(a, input, 550).metrics.find(m => m.h === 7 && m.k === "credits").scores.feedback.crps;
  assert.ok(score(changed) > score(data));
  assert.equal(reveal(a, data, origin).metrics.length, 0);
  assert.throws(() => check({ ...a, fingerprint: "changed" }), /Changed/);
  assert.ok(new Set(a.body.twin.initial.map(r => r.hidden)).size > 1);
  assert.ok(a.body.twin.calibration.population.marginals.price.mass.some(r => r.value === 1));
  const truth = fixtureTruth(raw, origin);
  assert.equal(truth.executions, 28);
  assert.equal(truth.hiddenExecutions, 2);
  assert.equal(a.body.twin.spent, truth.credits - 6);
  assert.equal(a.body.twin.state.open.filter(r => r.kind === "maintenance").length, 1);
  assert.throws(() => snapshot(campaignPrefix(data, origin, 550)), /after the origin/);
});

test("retrying an export preserves first ingestion regardless of page order", () => {
  const raw = [...synthetic({ days: 2 })];
  const pages = raw.map(page => projectBatch(page, secret));
  const retry = raw.map(page => projectBatch({ ...page, ingestedAt: 50 }, secret));
  const prefix = campaignPrefix(pages, 51);
  assert.deepEqual(campaignPrefix([...retry, ...pages], 51), prefix);
  assert.deepEqual(campaignPrefix([...pages, ...retry], 51), prefix);
});

test("fractional origins include the last complete day and align weekly persistence to the cutoff weekday", () => {
  const data = pages({ days: 16 });
  const prefix = campaignPrefix(data, 336.5);
  for (const row of prefix.rows) if (row.executed) row.credits = Math.floor(row.at / 24);
  const twin = snapshot(prefix, false);
  const forecast = forecastTwin(twin, [7]);
  assert.deepEqual(forecast.body.baselines.seasonal[0].map(d => d.credits), [14, 16, 18, 20, 22, 24, 26]);
});

test("later unresolved attempts cannot suppress a shorter horizon or qualify unseen workflows", () => {
  const raw = [...synthetic({ days: 22 })];
  const data = raw.map(b => projectBatch(b, secret));
  const twin = snapshot(campaignPrefix(data, 336), false);
  const day = raw.filter(b => "dashboard" in b).find(b => b.observedAt === 360);
  const changed = projectBatch({ ...base, enterprise: day.enterprise, observedAt: 365, ingestedAt: 366,
    dashboard: [{ ...day.dashboard[0], workflow: "different" }] }, secret);
  const later = projectBatch({ ...base, enterprise: day.enterprise, observedAt: 430, ingestedAt: 431,
    dashboard: [{ at: 425, executed: true }] }, secret);
  const score = lengths => reveal(forecastTwin(twin, lengths), [...data, changed, later], 550);
  const results = score([1, 7]);
  assert.ok(results.metrics.length && results.metrics.every(m => m.h === 1 && m.heldOut.length));
  assert.deepEqual(results.metrics, score([1]).metrics);
  assert.throws(() => forecastTwin(twin, [1, 1]), /distinct/);
});

test("positivity, incompatible revisions, missing coverage and failed history matching do not qualify a policy", () => {
  const selected = { id: "x", inventory: 1, eligible: 1, selected: 1, accepted: 1, propensity: 1 };
  assert.equal(selection([selected]).ipw, null);
  assert.equal(selection([{ ...selected, propensity: .5 }]).ipw, null);
  const funnel = selection([{ ...selected, propensity: .5, expectedAdoption: .5 },
    { ...selected, id: "y", propensity: .5, expectedAdoption: .5, selected: 0, accepted: null }]);
  assert.deepEqual(funnel.bounds, [.5, 1]);
  assert.equal(funnel.doublyRobust, 1);
  const data = pages({ days: 32 });
  const before = snapshot(campaignPrefix(data, 720));
  const after = snapshot(campaignPrefix(data, 722));
  assert.equal(before.policy.campaigns[0].cap, 2);
  assert.equal(after.policy.campaigns[0].cap, 4);
  assert.equal(after.calibration.population, null);
  assert.equal(drift(seal({ twin: before }), seal({ twin: after })).configuration, true);
  const failed = snapshot(campaignPrefix(pages({ days: 14, failure: true }), 336));
  assert.equal(failed.calibration.status, "empty");
  assert.equal(failed.decision, "abstain");
  assert.equal(forecastTwin(failed, [1]).body.paths.feedback, undefined);
  const zero = compare(before, policy(2), policy(2), 7);
  assert.ok(Object.values(zero.effects).every(e => e.delta.every(x => x === 0)));
});

test("frozen matched futures recover a known cap contrast but interference blocks identification", () => {
  const twin = snapshot(campaignPrefix(pages({ days: 31 }), 720));
  const archive = freezeChange(twin, policy(4), fixtureDesign(720));
  const data = { fingerprint: archive.fingerprint, ...fixtureOutcomes(archive.body.plan.assignment) };
  const scored = scoreChange(archive, data);
  assert.equal(scored.observed, 6);
  assert.ok(Math.abs(scored.error) < .75 && scored.covered && scored.sameDirection);
  assert.equal(scored.regret, 0);
  assert.match(scored.decision, /abstain/);
  assert.ok(scored.unsupported.includes("unseen policy"));
  assert.equal(scoreChange(archive, { ...data, flags: ["shared runner"] }).observed, null);
});

test("observed zero differs from missing coverage, and conditional paths accept only counted external demand", () => {
  const data = pages({ days: 14 });
  const twin = snapshot(campaignPrefix(data, 336));
  const intake = Object.fromEntries(twin.inventory.map(r => [r.repo, 0]));
  const frozen = forecastTwin(twin, [1], [intake]);
  assert.equal(frozen.body.mode, "conditional");
  assert.throws(() => forecastTwin(twin, [1], [{ ...intake, merged: 1 }]), /arrival/);
  const window = status => projectBatch({ ...base, enterprise: "fleet-11", observedAt: 360, ingestedAt: 361,
    windows: [{ at: 336, end: 360, status }] }, secret);
  const empty = reveal(frozen, [...data, window("complete")], 362);
  assert.equal(empty.metrics.find(m => m.k === "executions").scores.feedback.observed, 0);
  assert.equal(reveal(frozen, [...data, window("partial")], 362).metrics.length, 0);
  const week = projectBatch({ ...base, enterprise: "fleet-11", observedAt: 504, ingestedAt: 505,
    windows: [{ at: 336, end: 504, status: "complete" }] }, secret);
  assert.deepEqual(reveal(frozen, [...data, week], 506).metrics, empty.metrics);
});

test("plain cao.json changes reuse manifests but do not transfer fits across incompatible versions", () => {
  const history = pages({ days: 40 });
  const twin = snapshot(campaignPrefix(history, 720));
  assert.equal(changes(campaignPrefix(history, 960))[0].complete, true);
  const before = twin.policies.at(-1).config;
  const { cao, environment } = fixtureControl(4);
  const after = control(cao, null, secret, before);
  assert.deepEqual(after, policy(4));
  const suspended = control(cao, { ...environment, admission: false }, secret);
  const stopped = compare(twin, after, suspended, 1);
  assert.ok(stopped.pairs.every(([a, b]) => a.executions > 0 && b.executions === 0));
  const scoped = structuredClone(after);
  scoped.owners = [scoped.owners[0]];
  assert.ok(compare(twin, scoped, suspended, 1).pairs.every(([a, b]) =>
    a.organizationInequality === .5 && b.organizationInequality === 0));
  environment.campaigns.repair.environment = "different";
  const changed = compare(twin, before, control(cao, environment, secret), 1);
  assert.ok(changed.unsupported.includes("incompatible execution revision"));
  const prefix = campaignPrefix(history, 720);
  prefix.rows.findLast(r => r.executed).workflow = "other";
  const mismatch = snapshot(prefix);
  assert.equal(mismatch.calibration.population, null);
  assert.equal(mismatch.spent, twin.spent);
  assert.equal(mismatch.incompatible, 1);
});

test("streaming import refresh is private, atomic and rejects a changed study key", async t => {
  const dir = mkdtempSync(join(tmpdir(), "twin-")), old = process.env.REPOTOWN_STUDY_KEY;
  t.after(() => {
    if (old == null) delete process.env.REPOTOWN_STUDY_KEY;
    else process.env.REPOTOWN_STUDY_KEY = old;
    rmSync(dir, { recursive: true });
  });
  const input = join(dir, "export"), out = join(dir, "store");
  const [first, second] = synthetic({ days: 1 });
  writeFileSync(input, JSON.stringify(first));
  process.env.REPOTOWN_STUDY_KEY = secret;
  await twinCLI(["import", input, "--out", out]);
  assert.equal(statSync(out).mode & 0o077, 0);
  writeFileSync(input, JSON.stringify(second));
  await twinCLI(["import", input, "--previous", out, "--out", out]);
  assert.equal([...store(out)].length, 2);
  const original = readFileSync(out);
  process.env.REPOTOWN_STUDY_KEY = "different synthetic key";
  await assert.rejects(twinCLI(["import", input, "--previous", out, "--out", out]), /Incompatible/);
  assert.deepEqual(readFileSync(out), original);
});
