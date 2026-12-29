# The Reconstructed Enterprise · ODD and TRACE 1

[Dashboard](https://githubnext.github.io/repotown/studies.html#calibration-reconstruction) ·
[Live illustration](https://githubnext.github.io/repotown/cracktro/#com-reconstructed-enterprise) ·
[Study recipe](../../public/cracktro/studies/reconstructed-enterprise.json) ·
[Phase 1](calibrated-enterprise.md)

## Phase 3 · prospective protocol (before reveal)

Keep the Phase 2 recipe and both reference reports fixed. The primary comparison
is **combined**, not whichever variant wins. Use independent synthetic enterprises
(seeds 8121, 8122, 8123, 8124), each observed at weeks 4 and 16 through week 28.
Use 24, 168, 672 and 2016 hours, forecasting once through the maximum horizon.
Average within enterprise first. Neither nested horizons nor Monte Carlo draws
are replications. Report the old synthetic panel as development only, and the
public opening cohort separately. No empirical extrapolation beyond coverage.

Before scoring, seal the design, training targets, histories, conditional intake,
announced environment, initial draws, posterior and all predictive draws. Never
inject upkeep. Do not refit on reveal or select an arm using these results.
Require **both** conditional and generated demand to pass:

* Reproduce nonzero maintenance arrivals at four and twelve weeks within 25%
  of the observed total, with no injection of maintenance or remediation.
* Beat Phase 2 and each supported persistence, intact-week, stock-constrained
  and historical daily bootstrap baseline on mean throughput CRPS at 1, 4 and
  12 weeks. Improve joint throughput/stock energy over Phase 2. Require the
  four-week improvement in every independent enterprise and supported empirical
  cohort. Missing empirical four-week evidence prevents a transfer claim.
* One-day CRPS may increase by at most 0.5 deliveries versus Phase 2.
  Require 80–100% empirical coverage of nominal 90% intervals at each horizon
  and mean width no greater than twice the seasonal width plus two deliveries.
  Small panels are falsification checks, not proof of nominal calibration.
* Report unresolved discrepancies and insufficient/empty fits. Withhold policy
  rankings unless every gate passes and posterior support exists. Even then
  require agreement across structural alternatives and draws; never install.

## Overview

**Purpose and patterns.** Given information available just before T and subsequent
external demand, can a town reproduce decisions it never saw? Compare predictive
distributions, not just mean throughput. Worse held-out CRPS, missing process
paths or poor interval coverage count against reconstruction or model adequacy.
This is an offline study, not a production recommendation.

**Entities, state and scales.** Work items, changes, reviewers, teams, automation
and individual checks share repositories and a runner pool. Time is in hours;
inputs may be fractional UTC hours. Forecast slots are one hour relative to T.
Observe the half-open window [T,T+h); do not drain unfinished work.

**Processes and scheduling.** Resolve revisions by receipt time before reducing
events in effective order. Fit on the last complete 1–7 days, freeze states,
parameters, demand and paired simulations, then reveal outcomes. Use expanding
history for reconstruction, demand estimation and baselines at weeks
2, 3, 4 and 5 of a nine-week synthetic enterprise; score 24, 168 and 672 hours.
Do not reset at week boundaries. Compare the same workload with and without a
predeclared change in runner capacity at week 5. Never read its realized value
from the holdout to configure a forecast.

**Decisions and emergence.** The portfolio coordinator schedules competing
authors and non-author reviewers and the Actions kernel grants runner leases.
Predictions may stall. An observed request is not availability, a review is
not a merge, and a successful session is not evidence of an applied change.

**Initialization.** Compare cold, simplified (re-admit outstanding items) and
reconstructed initializations. Use whole contributor profiles and conditional
residual lifetimes. Pair random addresses by origin and replicate; cross initial
states, posterior draws and simulation seeds. Never pass a truth checkpoint
to a forecast. Include a reduced-coverage sensitivity arm.

**Inputs.** The synthetic panel is pedagogical. Keep a minimized public GitHub
panel separate. All priors, training objectives, seeds, tolerances and budgets
are fixed by the [recipe](../../public/cracktro/studies/reconstructed-enterprise.json).
Do not tune on withheld trajectories, drop failures or relax an empty screen.

**Submodels.** Compare generated and observed intake, default and empirical
populations, default and ABC-SMC parameters, and a mechanism ablation. Report
paired differences and interactions, not additive causal attributions. Use
contiguous origin blocks at least as long as overlapping horizons; insufficient
blocks mean no interval. No individual day is an independent enterprise.

## Reproduce the study

Run with the built checkout or runtime on Node 26.15.1+. Use a private directory
outside version control. Only the second command needs the evaluation outcomes;
the first needs the training history and the projected external intake.

```sh
node scripts/study.mjs reconstruct synthetic --out frozen.json
node scripts/study.mjs reconstruct synthetic --score frozen.json --aggregate --out results.json
node scripts/study.mjs reconstruct public --out public-frozen.json
node scripts/study.mjs reconstruct public --score public-frozen.json --aggregate --out public-results.json
node scripts/study.mjs reconstruct synthetic --origin 336 --horizons 24,168 --forecast --out worker.json
node scripts/study.mjs forecast worker.json --jobs 2
node scripts/study.mjs run reconstructed-enterprise --jobs 2
```

Open `studies.html#calibration-reconstruction`, then **Open report** to
inspect an aggregate without uploading it. The last command is the separate
three-change illustration used on the slide: at hour four, seed 7 completes
two changes when resumed and none when restarted. It uses no fitted data.
`--forecast` exports a version 1 scenario mixture for the existing forecast
worker: each particle weight is divided equally among its initial states.
Worker exports require a completed fit and at most 672 hours. The study
runner supports increasing positive integer horizons through 10,000 hours,
including partial days. The existing experiment scheduler runs each registered
arm and seed in an isolated worker. There is no production write path.

## Import contract: local receipts v2

Replace `synthetic` with the path to a JSON study. Provide a unique secret
of at least 16 characters through `REPOTOWN_STUDY_KEY`, not in the file,
command line, repository or report. Keep it stable across extractions.
For example, this deliberately small, uninformative panel illustrates the
format, not evidence of adequate training:

```json
{
  "start": 0, "end": 96, "origins": [48, 72], "horizons": [24, 168],
  "question": "review", "population": "observed",
  "batches": [{
    "source": "github", "repo": "sample/widget", "observedAt": 2,
    "coverage": [{"start": 0, "end": 96, "status": "partial",
      "types": ["open", "approve", "complete", "abandon"]}],
    "pulls": [{"number": 17, "created_at": 1, "user": {"id": 51}},
              {"number": 18, "created_at": 52, "observedAt": 53}],
    "reviews": [{"id": 109, "pull_number": 17, "user": {"id": 33},
                 "state": "APPROVED", "submitted_at": 41, "observedAt": 42}],
    "timeline": [{"kind": "pull", "number": 17, "event": "merged",
                  "created_at": 55, "observedAt": 56}]
  }]
}
```

`--ingest --out store.json` takes just `batches` and an optional `previous`
store object. Supply the resulting object as `previous` on the next import,
including when `batches` is empty. `--historical` emits the as-of states;
`--origin` and `--horizons` override the specified panel. Repeat identical
overrides when scoring. Never replace your freeze with a refit at reveal.

Times are UTC hours on one shared axis or zoned ISO dates (except native
CAO/UAS millisecond clocks). `at` is effective time; `observedAt` is first
knowledge of that version, inherited from the containing record or batch.
Never backdate a final export. Supply separate receipts for archived facts.
Coverage specifies a collection interval, not a guarantee that a particular
decision happened. Declare each monitored class, its repository, interval
and `complete`, `partial` or `unavailable` status. A collection gap is not
a quiet day. Partial panels estimate only the measured cohort. Unknown
identity, assignment, dependency, start, outcome or calendar can be flagged
in `missing`; numeric `confidence` ranges from zero to one.

The [adapter registry](../../scripts/empirical/receipts.mjs) is a capability
list, not permission to collect. It accepts offline records only:

| Source | Accepted collections and semantics |
| --- | --- |
| `github` | REST-shaped `issues`, `pulls`, nested or separate `timeline`, `reviews`, `commits`, `runs`, `jobs`, `checks`, `runners`. Use `pull_number` on standalone reviews/PR commits and `number` and `kind` on timeline entries. Workflows use run ID and attempt; jobs can link to the run, head and PR. Supply runner status/labels/busy at dated snapshots. |
| `cao` | Authorized `attempts` with `runtime-repository`, `run`, `run-attempt`, `started-at`, `completed-at` and optional conclusion. |
| `uas` | Authorized `recordings`, each an array with one `workflow.info` and optional session, shutdown and job results. Neither a successful tool nor session shutdown implies success. Both telemetry adapters require `authorized: true` and use the existing recovery readers. |
| `linear`, `jira`, `azure` | Fixture projections of `items` with `createdAt`/`completedAt`, `fields.created`/`resolutiondate`, or `System.CreatedDate`/`Microsoft.VSTS.Common.ClosedDate` fields respectively. Azure also accepts `pipelines` with `queueTime`, `startTime`, `finishTime` and `result`. No hosted connector, token or inferred missing transition. |
| `enterprise` | Neutral `events`: `{kind, object, type, at, observedAt, repo, actor, target, links:[{kind,id,repo}]}`. Use `namespace: "github"` on the batch to match GitHub actors and repositories. Add `team` to join/leave, boolean hourly `calendar`, `capacity` and `labels` to runner records, `approvals` to policy, or `elapsed` to a delayed-entry start. `actorType` is person, bot or agent. |

IDs are study-keyed HMAC pseudonyms. The first object is the subject; links
are typed and may cross repositories. Events retain provider and receipt
provenance, not prompts, messages, branch names or arbitrary payloads.
Exactly repeated receipts collapse. Use stable `eventId` on neutral revisions
and `retracted: true` for withdrawal. Latest known receipt wins; contradictory
simultaneous versions are quarantined, as are inconsistent run-attempt clocks
across providers. Input order never breaks a tie. The reducer records invalid
transitions rather than inventing intervening actions. Every 256 events it
checkpoints the reduced state and hashes the prefix. A correction invalidates
affected suffixes. Each rolling origin is also reduced from scratch and checked.

All stores, checkpoints, worker files and unaggregated reports are **private**,
including pseudonyms, hashes and simulated paths. Files are replaced atomically
with owner-only permissions. `--score … --aggregate` returns version 1
`reconstruction-aggregate`: no actor, object or repository identifiers, raw
rows, individual draws or partition fingerprints. Review small cells and
time windows for disclosure before sharing; aggregation is not differential
privacy. Never publish a customer study by placing it under `public/`.

## Information boundary and uncertainty

Use `boundary(question)` from [reconstruction](../../scripts/empirical/reconstruction.mjs)
or pass its complete JSON result as `boundary`. `initialization` lists the
classes allowed in the historical prefix; `injected`, `fixed` and `simulated`
partition subsequent classes. `protected` must be simulated and include
the primary outcome. `latent` names inaccessible state. Review injects PR
openings, Actions injects workflow submissions (not their future jobs),
automation and enterprise inject external arrivals but not upkeep or repairs.
Observed decisions are never replayed as simulation instructions. In generated
arms replace, do not supplement, that intake with whole days resampled from
the prefix. No simulated item re-enters as new demand at midnight.

The cutoff is strict on **both** clocks. Only fixed changes announced before
the origin may enter the base schedule. To test a proposal add e.g.
`"intervention":[{"at":840,"type":"capacity","capacity":3,"affects":["retries"]}]`.
Use `policy` with repository and `approvals`, or `calendar` with repository,
actor and a repeating boolean calendar; match the relevant identity namespace.
If `affects` intersects `affectedBy`, report potential feedback: conditioning
on downstream intake cannot identify the total policy effect. No observed
effect is required to specify the proposal. At reveal, code, design, origin,
history, coverage, intake, schedule and intervention must still match. A
separate fingerprint binds the evaluation observations in the private score.
Hashes establish reproducibility, not independent custody or authenticity.

The [continuation adapter](../../public/cracktro/studies/continuation-model.js)
restores admitted tickets, pending gates, approvals, queue order, residual
work and busy leases. It uses the portfolio's scheduling, write and approval
rules, Actions compatibility and capacity accounting. Running jobs take leases
before the waiting queue. A workflow with open children is not an additional
runner. An unresolved external blocker, unobserved dependency sampled present
or failed required check may stall indefinitely. No automatic repair. Future
submissions use a representative job, not an inferred private workflow DAG.
One organization and shared lanes approximate the imported repositories.
The study does not reconstruct actual GitHub permissions or private messages.

Observed profiles retain responsibility, role counts, repository concentration,
participation, first/last activity, explicit joins and departures, activity gaps,
review lags, daily distinct tasks and short task switches. The latter are
proxies, not observed effort or confirmed interruptions. Team overlap uses
membership at the time of collaboration. `population: "synthetic"` resamples
whole profiles within actor-type/team strata, then remaps identities. Sparse
strata do not establish statistical equivalence. Review responsibility and
prior reviewing indicate eligibility, not availability. Explicit shifts take
precedence; otherwise the chance of a working hour is .85 for a previously
seen hour of day and .35 otherwise, irrespective of event count. Attention
thins those slots, not eligibility. Missing assignment samples a local person;
an explicitly missing dependency is unresolved with probability .5. With
no visible humans, a three-person comparison roster is assumed. Silence
does not establish inactivity or departure.

Estimate residual time from same-kind jobs surviving the elapsed age. At
each event time use only entered, not yet exited subjects; assign surviving
mass to each competing outcome in proportion to its exits over those at
risk. Censor still-running jobs at the origin. For authoring, use explicit
service slots, **not** time between commits. Unidentified tails and unmatched
busy leases use an explicit discrete 1–4 slot prior. Private coordination
and unrecorded labor remain unavailable; neither is asserted to have happened.
We do not estimate their distribution from observable inactivity.

## TRACE: estimation, checks and findings

Four initial draws cross three stratified weighted ABC-SMC draws and two
simulation streams. Screen only daily completions and, when supported,
completed duration. The review study varies attention; Actions varies service;
enterprise varies both plus effort. Fit only on observations known at the
origin; preserve empty screens and exhausted budgets. The variance report
uses crossed marginal means with the remainder assigned to interactions.
This small Monte Carlo design is a reproducibility example, not convergence
evidence.

Compare A (cold/generated), B (cold/observed), C (restored/observed),
D (restored/calibrated/observed) and E (restored/calibrated/generated).
Additional matched arms restart the observed stock, exchange the population,
refit the cold comparison with the same posterior, suppress automation, thin
25% of non-environmental receipts or apply the proposal. Check for calibration
helping cold but not restored and report differences of differences. These
contrasts share mechanisms, streams and observations; do not sum them.
Measure daily throughput and end stock, review delay and abandonment,
queueing, observed utilization, failures, maintenance, credits and cross-team
review. Check temporal seasonality, repository error, joint throughput/stock
energy, review-response curves and process conformance. Missing coverage,
unsupported horizons and insufficient origin blocks yield no estimate.

Lower throughput CRPS and Brier (at least three completions) are better.
Use central 90% prediction intervals, last-day persistence, intact weekday
weeks and empirical daily service constrained by stock. Bootstrap 500
circular paired origin blocks of width at least two and at least the maximum
overlap count; require two blocks. Four origins make these intervals exploratory.

| Mean throughput CRPS | A | B | C | D | E | Simplified | Seasonal |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Synthetic 24 h | 9.69 | 9.19 | 2.11 | 3.95 | 3.71 | 6.00 | 4.46 |
| Synthetic 168 h | 7.81 | 7.75 | 12.08 | 12.69 | 17.76 | 7.63 | 5.84 |
| Synthetic 672 h | 19.44 | 23.75 | 75.75 | 75.99 | 74.07 | 8.25 | 10.99 |
| Public 24 h | 15.00 | 9.56 | 7.81 | 8.59 | 13.75 | 7.81 | — |

The [synthetic panel](../../scripts/empirical/reconstruction-study.mjs) uses
eight people, two teams, three repositories, automation, incidents, daily
maintenance and 2–4 hour checks. Drop a seeded 20% of work observations and
delay 10% of approvals by six hours. Recovered open counts (15, 9, 18, 20)
and active check counts (1, 0, 1, 0) matched privileged snapshots. The two
nonempty residual intervals covered truth (CRPS 0 and 0.25); two observations
cannot establish calibration. One-day C minus simplified was −3.89
(exploratory 95% interval −5.77 to −2.01); at a week it was +4.45
(−0.13 to +9.03). At four weeks all windows overlap, so no interval.
Thinning worsened one-day C to 18.16. Calibration helped cold but not
restored at two one-day origins. The conditional D interval covered one
of four one-day outcomes and no weekly or four-week outcomes. Predicting
the predeclared capacity increase from one to three at hour 840 still
gave 75.82 four-week CRPS. The base family lacks new maintenance work:
the development week alone had 18 maintenance observations versus zero
simulated. This is a model discrepancy, not evidence to install a policy.

The [separate public fixture](reconstruction-github.json) is the 114 PRs
opened in `githubnext/repotown` from 2026-12-23 00:00 through **before**
2026-12-29 00:00 UTC. Page the public REST pulls list (`state=all`, created
descending) back through the start; retain `[created_at, merged_at, closed_at]`
as floored hours since start, null for unavailable or later transitions.
No usernames, text, source IDs or review histories. Assume immediate receipt
of each transition at hourly resolution, not a contemporaneous archive.
This opening cohort omits older work, intermediate reopenings and private
decisions. At hours 48, 72, 96 and 120 only the one-day horizon was supported.
C tied simplified, calibration worsened it and none of D's intervals covered.
This is **not** evidence of enterprise predictive validity. The frozen
aggregate benchmark is unchanged and cannot supply these histories.

Run `node --test test/empirical-reconstruction.test.mjs` in a built checkout.
The regressions change future outcomes, metadata, membership, assignments,
capacity, corrections and coverage; check equality of entire freezes and
inequality of revealed scores; and compare resumed reductions with full
history. See the synthetic and public dashboard examples for all contrasts.

## Scientific basis

- [OCEL 2.0](https://www.ocel-standard.org/) motivates typed event–object
  links and object-centric traces. This minimized projection adds receipt
  time; it is not an OCEL file interchange implementation.
- [Andersen et al., competing risks](https://doi.org/10.1093/ije/dyr213)
  motivates risk sets and cause-specific incidence. Renewal theory conditions
  remaining lifetime on survival to the current age, not a fresh service draw.
- [Doucet and Johansen, particle filtering](https://www.stats.ox.ac.uk/~doucet/doucet_johansen_tutorialPF2011.pdf)
  motivates a distribution over latent states. These draws are conditional
  imputations, not a sequential state-space filter. ABC-SMC weights parameters.
- [Holme and Saramäki, temporal networks](https://doi.org/10.1016/j.physrep.2012.03.001)
  motivates dated collaboration, responsibility and dependency edges.
- [Rolling forecasting origins](https://otexts.com/fpp3/tscv.html) motivate
  the freeze/reveal split; [pattern-oriented modeling](https://doi.org/10.1126/science.1116681)
  motivates testing process, joint, temporal and response patterns beyond fit.
- [Simulation-based calibration](https://arxiv.org/abs/1804.06788) compares
  recovered uncertainty to known simulated truth. The residual checks here
  complement, not replace, Phase 1's repeated parameter-recovery study.
