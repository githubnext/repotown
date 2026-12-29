// Independent finite-population reference, not the simulation under test.
import { random } from "../../src/engine/util.js";

export function fixtureControl(limit, version = "1") {
  const workers = { fix: "repair-fix" };
  return { cao: { version: 1, "gh-aw-version": "v0.70.0", "control-plane": {
    scope: { "allowed-owners": ["north", "south"] }, defaults: { mode: "live" },
    campaigns: { repair: { "max-repositories": limit, workers: { fix: { workflow: workers.fix } } } } } },
  environment: { control: "north/ops", concurrency: 10, reviewers: 2, budget: 10000,
    campaigns: { repair: { version, workers, environment: "hosted", every: 24, dispatches: 8 } } } };
}

export function* synthetic({ seed = 11, days = 120, repositories = 12, change = 30, failure = false } = {}) {
  const rng = random(seed);
  const base = { authorized: true, version: 2, enterprise: `fleet-${seed}` };
  const inventory = Array.from({ length: repositories }, (_, i) => ({
    repo: `${i % 2 ? "north" : "south"}/project-${i}`, ordinal: i + 1, at: 0, enrolled: true, size: i % 3, team: `team-${i % 4}` }));
  yield { ...base, observedAt: 0, ingestedAt: 0, inventory,
    batches: [{ source: "github", observedAt: 0, repo: inventory[0].repo,
      issues: [{ number: 1, created_at: 0, workKind: "maintenance" }],
      assets: [{ type: "install", id: 1, at: 0, debt: 1, pins: { runtime: "1.0.0" } }] }] };
  for (let day = 0; day < days; day++) {
    const at = day * 24, limit = day < change ? 2 : 4, version = day < 75 ? "1" : "2";
    if ([0, change, 75].includes(day)) yield { ...base, observedAt: at, ingestedAt: at,
      policies: [{ at, revision: `revision-${day}`, ...fixtureControl(failure ? 1 : limit, version) }] };
    const order = inventory.map(r => ({ ...r, rank: rng() })).sort((a, b) => a.rank - b.rank);
    const attempts = [], recordings = [], runs = [], dashboard = [];
    for (const [i, r] of order.entries()) {
      const selected = i < (failure ? repositories : limit), run = day * repositories + i + 1;
      const proposed = selected && rng() < .75;
      const accepted = proposed && rng() < .8;
      const incident = accepted && rng() < .05;
      const complexity = 1 + Number(r.size > 0);
      const row = { campaign: "repair", operation: `round-${day}`, target: r.repo, worker: "fix", version,
        workflow: "repair-fix", opportunity: `task-${run}`, at: at + 2, inventory: true, eligible: true,
        considered: true, selected, deferred: !selected, propensity: limit / repositories, expectedAdoption: .6,
        dispatched: selected, executed: selected, rejected: false, busy: false, rank: i + 1 };
      if (selected) {
        const start = (at + 2) * 3600000, end = start + complexity * 1800000;
        const repository = "north/ops";
        attempts.push({ "runtime-repository": repository, run, "run-attempt": 1, "started-at": start,
          "completed-at": end, conclusion: "success" });
        recordings.push([{ type: "workflow.info", data: { repository, runId: run, runAttempt: 1, startedAt: start,
          completedAt: end, conclusion: "success" } }, { type: "session.start", timestamp: start, data: { sessionId: `s${run}` } },
        { type: "session.shutdown", timestamp: end, data: { sessionId: `s${run}` } }]);
        runs.push({ id: run, run_attempt: 1, created_at: at + 1, run_started_at: at + 2,
          completed_at: at + 2 + complexity / 2, conclusion: "success" });
        Object.assign(row, { run, repository, attempt: 1, proposed, accepted, noop: !proposed,
          sustained: accepted && !incident, incident, recurrent: false, maintenanceHours: Number(incident),
          reviewHours: proposed ? complexity : 0, credits: 3, tokens: day % 11 ? complexity * 900 : null,
          session: `s${run}`, model: "small", tools: ["read"], memory: `revision-${day}` });
      }
      dashboard.push(row);
    }
    const observedAt = at + 24;
    yield { ...base, observedAt, ingestedAt: observedAt + Number(day % 9 === 0) * 12, dashboard,
      windows: [{ at, end: observedAt, status: "complete", reviewQueue: 0, saturation: 0 }],
      batches: [{ source: "github", repo: "north/ops", observedAt, runs },
        { source: "cao", observedAt, authorized: true, attempts }, { source: "uas", observedAt, authorized: true, recordings }] };
  }
}

// Keep the delayed receipts on the evaluation side of the freeze.
export function fixtureTruth(pages, origin) {
  const attempts = pages.flatMap(p => p.dashboard ?? []).filter(r => r.at < origin && r.executed);
  const delayed = pages.filter(p => p.ingestedAt >= origin || p.observedAt >= origin)
    .flatMap(p => p.dashboard ?? []).filter(r => r.at < origin && r.executed);
  const since = Math.max(...pages.flatMap(p => p.policies ?? []).filter(p => p.at < origin).map(p => p.at));
  return { executions: attempts.filter(r => r.at >= since).length,
    hiddenExecutions: delayed.filter(r => r.at >= since).length,
    credits: attempts.filter(r => r.at >= since).reduce((total, r) => total + r.credits, 0) };
}

// Independent full-compliance units, three credits per execution. The
// extra two slots are always filled, even when a worker has no proposal.
export function fixtureOutcomes(assignment) {
  return { flags: [], rows: assignment.map(({ id, sequence }) => ({ id, adoption: sequence,
    values: { credits: sequence.map(arm => (2 + 2 * arm) * 3), executions: sequence.map(arm => 2 + 2 * arm) } })) };
}
