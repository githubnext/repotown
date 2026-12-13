# ADR: Separate deployed software from delivery and simulated traffic

**Status: experimental.** Revisit after the [paired study](production-study.md).
This is not an operational recommendation.

## Decision

Keep one product on the first deployment lot of a synthetic town with
eligible residents when `game.production` is enabled. Additional environments retain inspection and links but
do not run services. Live and history views never generate traffic, pages
or issues. The first lot establishes an assumed installed baseline, not the
result of a pending build. Towns without eligible staff have a static airport.
Use `game.production: true` for defaults. Opt-in preserves synchronous
manual stepping in existing browser scenarios without a production worker.

* `actions.js` captures an artifact at dispatch. `workflow.js` reports a
  Pages attempt; the deployment entity retains the **job** status even
  when rollout is waiting. Without a Pages workflow the synthetic adapter
  offers merged work directly. A merge is not an activation. No admission
  check exists in the PR, CI, inspector or renderer code.
* `production-host.js` adapts repository debt, pull health, line deltas and
  time to serializable messages. A local browser world uses a module worker
  and queues clock steps until its reply. In a spawned city the existing
  simulation worker owns the same runtime directly. Headless Node runs it
  synchronously. The client Watch stream carries a public observation only.
  The separate `world.productionTruth()` copy is for local diagnostics, not
  a secret or an authorization mechanism. A local host can inject weather
  with `world.setWeather("storm")` and release it with `null`.
* `production.js` owns activation, health and policy without importing
  GitHub or Actions. `telemetry.js` emits local counters and delayed
  observations. `playbooks/on-call.js` chooses from a narrow observation,
  without the fault ledger or hazard. The simulation worker returns
  capacity to the existing attention scheduler; interrupted claims keep
  their reservations. The control tower avatar denotes duty, not a second
  NPC or a physically simulated commute. On resolution, local synthetic
  worlds file a follow-up through the issue workflow. Replicas do not
  synthesize repository writes.
* The existing `simulation.rules` target a PR or issue and participate
  in competitive assignment. An always-covered responsibility cannot
  depend on a visible issue, payroll or accepting a bid. Use a distinct
  game-scoped [simulation.onCall contribution](../skills/repotown/references/contributes.md#on-call-coverage)
  with the same field validation, immutable configuration, resident
  eligibility and work calendar. Importing a portable rule or HUD
  extension cannot authorize a rollback.

## Findings and limits

In the [eight-week experiment](production-study.md#eight-week-feedback-experiment),
four developers repaying debt saw about 138,000 fewer failed requests than
the same seeds accumulating debt, but spent more time on repayment than
they regained in capacity. A budget gate froze delivery for at least half
the reference week in 92 of 128 runs. Keep it optional. Exposure is
particularly sensitive to the assumed baseline hazard. Do not fit or
interpret these numbers as real DORA scores. [Model and evidence](production-model.md).

The [TLC models](Production.md) deliberately project different parts of
the state. They do not prove the combined worker, UI, statistics or
transport. Verify conformance with `npm run build` then
`node --test test/production*.test.mjs test/engine.test.mjs test/net.test.mjs test/city.test.mjs`.
For the interactive path use `npm start`, open `/?demo&production`, choose
**Deployments**, centre the airport and inspect it. A crossed runway means
unavailability; pause bars restrict upgrades only.

Assume a fixed roster per airport session and a linear branch. Replacing
the town or airport starts a new run. Replay from the initial input and
ordered commands, not a mid-run autosave: the existing playbook save does
not checkpoint the production worker. Journals keep the last 128 entries;
long runs need cumulative counters or interval sampling. Manual time
travel may return before queued worker replies arrive. A site added late
starts its own duty epoch. One hotfix is a synthetic artifact, not a PR
that permanently patches all subsequent builds. The first version and
new builds without grades use assumed quality. A single episode cannot
represent correlated independent faults or several simultaneous incidents.

Next: measure worker snapshot cost and clock skew, evaluate smaller
observation deltas and checkpointing, test staffing changes, and compare
relative churn and alternative recovery distributions against independent
data before selecting coefficients. Whether to keep coalescing, rebase
ordinary work after fixes or support more detailed rollout strategies is
open for a subsequent spike.
