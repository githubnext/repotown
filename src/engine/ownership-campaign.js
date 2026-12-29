import { createActionRuntime } from "./action-runtime.js";
import { createCAO } from "./cao.js";
import { dependence } from "./dependence.js";
import { compare, draw } from "./playbooks/manifest.js";
import { repoAssist, repoAssistAdapter } from "./repo-assist.js";
import { fail } from "./util.js";

// A wave has one bounded proposal per candidate and a reserved lane per
// admission. Even a ranked wave drains before the first human shift at 09:00.
export function campaignWave(seed, hour, candidates, ranked, slots, settings, settle) {
  if (!candidates.length || !slots) return;
  const budget = slots * 10 + 1;
  const spec = repoAssist({ strategy: ranked ? "rank" : "local", mode: "live",
    start: hour, stop: hour + 2, repositories: slots, dispatches: slots, concurrency: slots,
    inventory: { "max-scan-repositories": 100000 }, budget, capability: settings.capability });
  const worker = "issue-fix", profile = spec.workers[worker];
  spec.policy.workers = { [worker]: spec.policy.workers[worker] };
  const task = row => ({ worker, target: row.target, specificity: row.specificity });
  const sample = dependence(seed);
  const context = row => settings.commonShare ? { ...row,
    failureTicket: sample(`campaign:${hour}:${row.name}`, { [`workflow:${hour}`]: settings.commonShare / 100 }) } : row;
  const outcome = row => repoAssistAdapter.outcome(context(row), task(row), spec, seed, hour + (ranked ? .25 : 0));
  if (!settings.detailed) {
    // Specialization of createCAO.select for one live worker, no cooldown,
    // no queue or retries. No per-job Actions histories at enterprise scale.
    if (ranked) settle(null, spec.resources.orchestrator, "success");
    for (const row of candidates)
      row.order = ranked ? -row.score : draw(1e9, seed, "local", row.name, "registration");
    candidates.sort((a, b) => a.order - b.order || compare(a.name, b.name));
    for (let i = 0; i < Math.min(slots, candidates.length); i++)
      settle(candidates[i], profile, outcome(candidates[i]).outcome);
    return;
  }
  const rows = new Map(candidates.map(r => [r.name, r]));
  const runtime = createActionRuntime({ capacity: slots });
  const cao = createCAO({ seed, inventory: candidates.map(({ id, name }) => ({ id, name })),
    campaigns: [spec], budget, concurrency: slots }, {
    runtime: () => runtime, observe: name => ({ name, score: rows.get(name).score }),
    context: name => context(rows.get(name)),
  }, { "repo-assist": { ...repoAssistAdapter,
    plan: ({ name, score }) => ({ score, reason: "monthly intake", tasks: [task(rows.get(name))] }),
    apply: () => ({ status: "proposed" }),
  } });
  for (const offset of [0, .25, 1, 1.25]) {
    runtime.advance(offset * 3600);
    cao.tick(hour + offset);
  }
  const { pending, history } = cao.snapshot();
  if (pending) fail("Campaign crossed the reserved maintenance window");
  for (const e of history) if (e.stage === "executed")
    settle(rows.get(e.repo), { minutes: e.seconds / 60, credits: e.credits }, e.outcome);
}
