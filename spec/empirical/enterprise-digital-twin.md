# The Enterprise Digital Twin · ODD and validation protocol v1

**Do not deploy on this evidence.** We can replay a supplied history and
simulate a proposed `cao.json`. We do not have an authorized production
cohort, an independently observed CAO intervention, or evidence that the
simulator ranks real policies correctly. No command connects to an enterprise,
writes a configuration or starts a workflow.

| Fidelity | What the synthetic benchmark establishes | What would change the conclusion |
| --- | --- | --- |
| Behavioral | All six fits completed. Price multiplier truth 1 lay inside the discrete posterior interval; mean 0.948. A deliberately impossible cap exhausted the plausible set. Completion is not a goodness-of-fit certificate. | Reproduce held-out paths, tails and queues, not just average spend. |
| Predictive | No planning cell cleared the locked baselines. At day 14 the feedback model's 30-day worker-credit CRPS was 87.52 versus 84 for a historical mean. Lower is better. | Independently scored, complete enterprise blocks under the same revision and forecast mode. |
| Intervention | Increasing the daily cap from two to four predicted **+5.625 worker credits/day** (central 90%: +4.8 to +6). Independent fixture contrasts recovered the known +6. The higher cap was outside support. | A registered, sufficiently powered comparison with credible untreated controls and adoption receipts. |
| Decision | **Abstain.** Zero regret on that one synthetic cost contrast does not establish the ranking of alternatives or their engineering value. | Independent interventions, safety endpoints, stable rankings and bounded regret across relevant populations. |

See the [source audit, import contract and instrumentation gaps](twin-evidence.md),
[machine-readable protocol](twin-protocol.json), [reference generator](../../scripts/empirical/twin-reference.mjs)
and [shared CAO host](../../src/engine/enterprise-twin.js). This extends
[campaign evidence](campaign-portfolio.md), [reconstruction](reconstructed-enterprise.md),
[predictive calibration](predictive-calibration.md), [latent observation](invisible-enterprise.md)
and [prospective comparisons](prospective-interventions.md). Historical
experiment files are not new evidence and are not rewritten.

## Run locally

Use a built source checkout. Create an owner-only directory outside the
checkout. Never put exports, keys, joins, estimates, forecasts or dashboard
files in `public/`, an experiment archive, issue, browser registry or PR.
The CLI writes private files, not a hosted service.

```sh
npm run build
lab=$(mktemp -d)
node scripts/study.mjs twin demo --out "$lab/demo.json"
node scripts/study.mjs twin dashboard "$lab/demo.json" --out "$lab/inspect.html"
node scripts/study.mjs twin benchmark --out "$lab/benchmark.json"
node --test test/enterprise-twin.test.mjs
node scripts/study.mjs run enterprise-digital-twin --jobs 2
```

Open `inspect.html` locally. Select a horizon, then a repository residual
and an attempt to see its workflow, campaign and receipt IDs. Compare the
paired draws, configuration changes, fleet denominator, hidden state and
fit by generation. The bundled demo freezes just before an undisclosed
policy change: the miss is intentional. The HTML contains private data when
generated from a private archive. It uses no network resources.

The [Studies recipe](../../public/cracktro/studies/enterprise-digital-twin.json)
and [interactive slide](https://githubnext.github.io/repotown/cracktro/#com-enterprise-digital-twin)
use the same continuation host but **illustrative priors**, not the fitted
cohort. Predict before running. Over eight matched 30-day pairs the smaller
cap saved 284.5 worker credits on average (range 250–305) and delivered
26.1 fewer clean changes (19–30). These are paired ranges, not confidence
intervals. A smaller queue can reflect fewer proposals. The adjacent playable
town is a separate review exercise, not a replay of private history.

### Offline operator workflow

`generate` is optional. For private work supply your own authorized NDJSON
and a separate persistent, high-entropy `REPOTOWN_STUDY_KEY` per enterprise
through the environment. The public example key below is **only** for the
generated fixture. Times are UTC hours or zoned ISO timestamps; horizons
are days. Score only after the withheld export has matured.

```sh
export REPOTOWN_STUDY_KEY='public synthetic benchmark'
node scripts/study.mjs twin generate --out "$lab/input"
node scripts/study.mjs twin import "$lab/input" --out "$lab/store"
node scripts/study.mjs twin inspect "$lab/store" --origin 2000 --days 7 --out "$lab/coverage"
node scripts/study.mjs twin snapshot "$lab/store" --origin 336 --out "$lab/state"
node scripts/study.mjs twin calibrate "$lab/store" --origin 336 --out "$lab/fit"
node scripts/study.mjs twin forecast "$lab/store" --origin 336 --horizons 1,7,14,30,90 --out "$lab/frozen"
node scripts/study.mjs twin score "$lab/store" --forecast "$lab/frozen" --known 2904 --out "$lab/scored"
node scripts/study.mjs twin explain "$lab/scored" --out "$lab/residuals"
node scripts/study.mjs twin rolling "$lab/store" --origin 336,720 --known 2904 --out "$lab/rolling"
node scripts/study.mjs twin calibrate "$lab/store" --origin 960 --out "$lab/later"
node scripts/study.mjs twin drift "$lab/later" --previous "$lab/fit" --out "$lab/drift"
```

Extract the full proposed control envelope from the generated day-30
revision for a reproducible matched change, or supply a resolved `cao.json`
alone when retaining the same manifests and operating constraints:

```sh
node -e 'const fs=require("node:fs");const p=fs.readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse).flatMap(b=>b.policies??[]);fs.writeFileSync(process.argv[2],JSON.stringify(p[1]),{mode:0o600})' "$lab/input" "$lab/proposal"
node scripts/study.mjs twin compare "$lab/scored" --after "$lab/proposal" --days 30 --out "$lab/comparison"
node scripts/study.mjs twin dashboard "$lab/comparison" --out "$lab/comparison.html"
```

`--before FILE` overrides the cutoff configuration. `import NEW --previous
STORE --out STORE` atomically appends projected pages; never delete the
older pages to make a discrepancy disappear. Re-run `snapshot`, `calibrate`
and `forecast` at the new cutoff. `drift` flags simulator and control changes,
training total shifts over 25% and increases in matched metric/horizon CRPS
on scored snapshots. These are review triggers, not hypothesis tests.
No support transfers automatically. A changed implementation or historical
prefix needs a new freeze. Preserve the original checkout, private store,
protocol and sealed JSON for historical replay. A content digest detects
accidental edits, not a malicious re-registration or backdating.

## Overview

**Purpose and entities.** Predict the next 30 days of a known enterprise
under its current policy, then compare interventions on matched populations.
One coordinator owns the finite wallet and active runs across campaigns.
Repositories have organization, team, size stratum and enrollment. The
decision unit is an opportunity, worker and target within an orchestration.
Execution is a separate run attempt. A clean delivery requires acceptance,
a sustained outcome and no incident. Worker credits, runner hours, review
effort and debt hours are distinct; no conversion to productivity or money.

**Process and scheduling.** Use the latest configuration strictly before
the origin. Earlier revisions remain auditable. The forecast does not
peek at later revisions. Each hour settle jobs and release leases, then
run due orchestrators. An orchestrator takes one slot-hour. The existing
`createCAO` selects within its cell and batch, limits distinct workers,
checks shared and per-campaign reservations, and routes successful proposals
to review or publication. Service and queue time occupy at least one
rounded-up slot. Raw runtime is a runner-hours proxy, not job-summed billing.
Review mode adds an assumed hour for staging; live mode still needs human
adoption. At day end each reviewer can spend six hours, oldest ready work
first. Unfinished work carries over. `inequality` is the Gini coefficient of
executions by repository; `organizationInequality` compares per-repository
execution rates across organizations, weighting each organization equally.
Both include untouched groups and return zero when no workers ran. Decisions
never invoke GitHub.

## Design concepts

- Reconstruct GitHub objects, calendars, maintenance, incidents, unresolved
  failures, owners, workflow pins, active leases and review requests using
  `reconstruct` and `ensemble`. Sixteen draws share observations, not hidden
  availability, assignments or residual service. The continuation projects
  these to busy leases, review work, obligations and debt, not a replay of
  every person's decisions. Outstanding unlinked proposals count once when
  a corresponding pull is already present. Initial reviews occupy one hour.
  Memory IDs and historical experience are evidence, not verified learning.
- Estimate conditional activation and complete worker result tuples via a
  hierarchical empirical bootstrap. Restrict to the current configuration
  interval and campaign version, worker and matching environment. Within
  this stratum shrink organization, size, queue-load and repository cells
  toward parents with four pseudo-observations per level. Draw whole cost,
  duration, token and output records, not independent marginals. Selection
  uses resampled eligibility and historical selection as a noisy rank signal,
  not a reconstructed LLM. Report missing fields separately. The fallback
  prior is illustrative: complexity uniform 1–4, 0.95 activation and
  success, 0.72 proposal, 0.75 adoption, 0.88 sustained, 0.025 incident.
  Changed worker, runtime or compiler revisions cannot borrow a fitted law.
- The feedback family adds debt and hidden opportunities to demand pressure,
  capped at 0.35 probability. Accepted changes can generate maintenance and
  deplete hidden demand. This is a reduced maintenance mechanism, not a
  calibrated long-term repair or learning model. Hidden opportunities range
  uniformly from zero to fleet size plus missing eligibility and unlinked
  records. This sensitivity prior is **not** a bound on true demand.
- Retain negatives and deferred candidates. `selection` reports empirical
  exposure, overlap violations, a Horvitz–Thompson count from the latent
  estimator, inverse-weighted adoption and augmented estimates only with
  both selected and unselected eligible candidates, complete supplied
  positive propensities and observed selected outcomes.
  Augmentation additionally needs out-of-sample `expectedAdoption`. Bounds
  set unobserved eligible outcomes to all failures or all successes. These
  are descriptive under exchangeability, not causal effects. Poor support,
  selection on hidden severity and cross-campaign interference can dominate.

## Details and TRACE

**Accounting.** `enterpriseTrial` can stream service through `input.receipt`.
The CAO admission quote uses integer millicredits. Report the linked worker's
sampled credits, tokens and runner-hours, **not** that rounded quote as a
second consumption. Control overhead and reviewer verification are separate.
These are reconstructed exposures, not native invoices or observations of
individual human supervision.

**Calibration.** The last seven complete UTC days ending strictly before the
origin must lie within one policy epoch. Use the existing pattern objectives,
history matching and ABC-SMC over bounded discrete exposure and price
multipliers. Compare daily counts, credits, runtime, review effort, proposals,
adoptions, maintenance, recurrence, admission rejects, concentration,
overlap, interarrival, service and operation sequence variants. Process
mining measures Jensen–Shannon distance over stage paths; timestamps
within one flattened decision are not fine-grained transition timings.
Missing measures are omitted, not fitted to zero. Report retained volume,
effective size, tolerance, discrepancies, sensitivity ranks, marginal masses
and dependence. A narrow cap masks eligibility; finite particles do not
identify it. Failed history matching or incomplete ABC drops calibrated
arms. No widening of parameter bounds after reveal.

**Freeze and reveal.** `forecast` seals configuration, population, posterior,
paths, revision, evidence manifest and the three locked baselines. In
`rolling` all origins are frozen before scoring. `--arrivals FILE` on
`forecast` accepts a list of daily counts keyed by every pseudonymous repo,
including explicit zeroes. This conditional replay is not a deployable
forecast. Without it, generate arrivals. Compare cold, reconstructed,
calibrated, feedback and random-ranking structures against historical
mean, weekly persistence and daily bootstrap. Count worker outcomes once
per explicit attempt. No job completion or workflow success proves adoption.

Score 1, 7, 14, 30 and 90 days where coverage permits. Report signed error,
CRPS, WIS, 50/80/90% interval coverage, width, any-event Brier score,
adoption rate, end queue and saturation when measured, daily Wasserstein
and lag discrepancies, repository ranking and organization-specific errors.
Resolve each horizon separately at the specified knowledge time and keep
its evidence digest. A later unresolved execution cannot invalidate a
shorter window. Never initialize from a post-origin reveal.
Changed policy and held-out version windows are stress tests only. `panel
SCORED... --out FILE` clusters overlapping windows within enterprise. Require
three independent enterprises, 80% empirical coverage of the 90% interval,
the horizon-specific relative-error ceiling in the protocol and a positive
lower 95% bootstrap limit for **each** baseline's CRPS minus feedback CRPS.
Only generated, supported, stable enterprise cells for credits, executions
or runner hours qualify for planning. No subgroup, intervention or
productivity authorization follows. Enterprise independence needs external
verification; rerunning the same fleet under a new key is not replication.

**Interventions.** `inspect` lists configuration onsets with complete
symmetric windows and competing revisions. Reconstruct at the onset itself
(exclusive prefix). `freeze-change FIT --after FILE --design DESIGN --out
LOCK` takes a two-arm [pilot v2](prospective-interventions.md) CAO design
at that origin with 24-hour periods and a registered post horizon (1, 7,
14 or 30). Use a per-enterprise daily flow and independent comparable
enterprise units; the model's aggregate contrast is not a per-repository
effect. `score-change OUTCOMES --forecast LOCK --out FILE` takes the
pilot `rows`, `flags`, optional `links` and lock `fingerprint`. Require
`authorized:true` for non-synthetic outcomes and a pre-origin registration
receipt for prospective work. The existing pilot design and analysis
handle matched pairs, staggered/wedge enrollment, difference-in-differences,
synthetic donors, switchbacks and cluster trials. Do not relabel historical
assignments as randomized. Audit shared resources, anticipation, pre-trends,
concurrent changes, washout, carryover and compliance. The analyst must
verify the design-to-configuration mapping and unit comparability; a
before/after change alone cannot do that. Report direction, size, coverage
and regret; no automatic recommendation.

**Benchmark.** Seeds 11, 29 and 43 each generate 12 repositories, 120
days, no-op workers, missing tokens, delayed imports, a cap change on
day 30 and a new version on day 75. Origins 14 and 30 share history.
Every executed worker costs three credits. The reference generator does
not call the model. Its fixed price and full queues deliberately favor
simple baselines; seeds vary assignment and quality, not price. At day 14,
26 of 28 executions are knowable and the reconstructed ledger is six credits
short. `benchmark` compares against withheld receipts only after freezing.
That observable delay is not a measurement of never-exposed demand. The demo
adds a separate matched pilot and an impossible one-slot configuration with
twelve observed daily executions. These are positive and negative controls,
not measured enterprise performance. A synthetic page-stream exercise
(100 pages, 250 runs each, 10,000 inventory records) imported all 25,000
attempts with peak process RSS about 233 MiB on Node 26.13.1/Linux. Ingestion
is page bounded; historical reduction, fitting and archived scenario paths
are in memory and have **not** been validated at that fleet scale.
