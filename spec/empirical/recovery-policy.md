# Recovery policy: ODD+D and comparison protocol

## Overview

**Purpose and patterns.** Does a same-head rerun recover more deliveries
than it displaces? More eventual greens with fewer merges, more escapes,
more reviewer time or more unresolved failures argues against using final
green alone. Do not assume a crossover exists.

**Entities and scales.** One simulated repository, its runners, developers,
agent sessions, branch pushes, checks, issues and PR heads. One FailureEpisode
per original workflow suite, including successes for the denominator. Its
ordered attempts carry a runner serial, eligibility, start and end in simulated
seconds. A new head is new work, not a successful retry. Linked sessions,
repairs and attention costs form the recovery ledger.

**Scheduling.** Start Monday 09:00, no warm-up. Run five days at step 0.25,
including nights. Check completed runs, publish actual evidence, let assigned
investigators decide and reserve retries, then grant eligible FIFO work on the
existing pool. A deadline limits admission, not the duration of a running job.
Keep unfinished jobs, open PRs and costs to cutoff; never drain for scoring.

## Design concepts and decisions

The player changes policy or staffing between trials. NPCs choose eligible
tasks under payroll, attention and playbook constraints. A `rerun` report,
not the latent cause, gives authority. Workflows decide what events to test.
Policies see the noisy label and queue, not a future draw. Neither quarantine
nor escalation turns a required check green. Repair consumes ordinary work,
invalidates the old head and requires fresh evidence and review. Delivery,
queue pressure and interruptions emerge, not scripted lesson outcomes.

## Details

**Initialization and inputs.** Use the existing [extension design](../../scripts/extension-design.mjs)
and [paired workload](../../scripts/playbook-study.mjs): ten residents, 20
unverified PRs, 24 issues. Cross six policies with 1, 2 and 4 slots and two
joint stress profiles (flake and incident frequencies, classification quality,
agent limit, assigned humans and effect risk). Compare within cells. These
are configurable synthetic assumptions, not empirical estimates. Joint profile
interactions cannot identify individual factor effects.

**Submodels.** [CI](../../src/engine/playbooks/attention.js) retains independent
attempt tickets and debt. [Recovery](../../src/engine/playbooks/recovery.js)
adds one seeded, bounded infrastructure window per active period, sampled at
service start. Tests in the same window share a cause. Existing production
incidents and on-call attention remain distinct: a deployment outage is not
evidence that Actions is down. Local debug still fixes at most one file.

**Counterfactual and stopping rule.** Freeze the 32 exploratory seed names
before comparing. All arms see the same ordered seeds, population, workload
and latent ticket functions; different start times can expose different
incidents. No early stopping. Compare each policy with fail-fast in its own
cell. Resample whole matched seeds (1,000 percentile bootstrap draws,
`review-bootstrap`), never PRs or attempts. Report marginal quantiles,
paired mean differences, storm minus normal differences in differences, and
the first observed slot interval where the sign of the merge effect changes.
These are exploratory grid crossings, not fitted thresholds or independently
confirmed effects. Keep missing denominators null.

## RepoTown extensions to ODD+D

**Recovery ledger.** [Schemas](recovery.schema.json) cover the policy
and episode. [Settings and decisions](../../src/engine/playbooks/recovery.js)
validate bounds and cross-field rules. No policy means no ledger, new
random draws or retry authority. `run:<serial>` identifies the original
request within a save. Correlation uses the operation kind, frozen ref and
activity. Incident ID joins simultaneous exposures across otherwise unrelated
refs. Sessions reference branch runs; PR checks link back to those workflow
episodes. Each repair links a new head to the failed episode it addresses.
The board keeps complete history in the runner pool, not the bounded event
log. This costs memory proportional to the number of attempts and work spans.
Use the paginated `recovery` query for untruncated chains.

**Decision audit.** [Local coding](../../src/engine/playbooks/coding.js)
debug is an edit, not a blind workflow retry. The [investigation
board](../../src/engine/playbooks/simulation.js) owns same-head retry
authority. A deterministic failed build, test or blocking quality finding
goes to the existing repair workflow. For an unexplained red test, the
investigator's report and [policy](../../skills/repotown/references/playbooks.md#recovery-policies)
determine the action. Push and merge-group evidence stays under its existing
owner; a branch job and the agent awaiting it are one runner request. Neither
adds another layer of retries. Supersession cancels active PR and main
checks, with no refund of reservations. Escalation competes with other
notifications; accepted attention is charged, not just requests.
The model does not provision extra humans, waive protection, mutate real
external services or infer completion of a non-idempotent operation.

**Measurement.** First and eventual rates use all workflow episodes with
a settled first attempt, including cancellations. Eventual means last known
outcome at cutoff, not guaranteed eventual completion. Masking requires
failure then success on **that** episode. Amplification is requests per
original episode; attempts per delivery uses all requests divided by merges.
Execution includes partial and wasted service; `recoveryCI` isolates rerun
service. `runnerWait` excludes backoff. `investigation`, `repairWork`,
`agentWork` and `reReview` measure active recovery effort (the last includes
the first review after a recovered red). `escalation` and `interruption`
are accepted attention reservations. These overlap other totals, so do not
sum them into payroll. `tokenCost`, `rework` and `escapedDefects` are
repository totals; the last counts defects, not affected PRs. `unresolved`
counts red episodes without a successful linked repair, not distinct bugs.
Quarantine is per check and head, not a global test disable.

**Counterfactual replay.** From the repository root:

```sh
node scripts/experiments.mjs show 2026-12-21-recovery-policy
node scripts/experiments.mjs replay 2026-12-21-recovery-policy
```

`show` returns `distributions`, `comparisons`, `interactions` and
`thresholds`. `replay` reruns all 1,152 five-day towns, including restored
shadow worlds and daily runner, claim, defect and payroll conservation.
The [archive](../experiments/2026-12-21-recovery-policy.json) pins raw seed
columns, policy options, revision and runtime. To change assumptions use
`extensionDesign("recovery-policy")` with a new dated ID and question, and
the [record procedure](../experiments/README.md). The slide's short teaching
trials are not additional observations.

## Simulation report: 32 matched towns per arm

**More green did not establish faster delivery.** In the storm profile
with four slots, one immediate rerun increased eventual green by 2.69
percentage points relative to fail-fast (paired 95% interval 1.33 to 4.18),
while the merge difference was compatible with losses or gains. Outcomes
include changes in which subsequent heads and push workflows run. This is
not a fixed-PR estimate or a claim about GitHub Actions in production.

| Storm slots | Immediate merges, median [Q1, Q3] | Mean merge difference vs stop [95%] | Extra aggregate runner wait, hours [95%] |
| --- | --- | --- | --- |
| 1 | 3 [2, 4] | +0.31 [0.00, 0.63] | +5.38 [2.62, 8.86] |
| 2 | 2 [1, 3] | -0.16 [-0.50, 0.13] | +3.46 [2.11, 4.94] |
| 4 | 3 [2, 4] | -0.06 [-0.41, 0.28] | +1.16 [0.68, 1.67] |

The point estimate crosses zero between one and two slots, but uncertainty
does not locate a reliable threshold. At one slot, the immediate-minus-stop
merge effect in storm minus that in normal was +0.19 [-0.31, 0.72]. Mean
storm retries fell from 2.59 with immediate to 0.28 with adaptive, while
adaptive charged 844 seconds of escalation and quarantined 0.91 checks
per town. Adaptive versus stop: -0.13 merges [-0.38, 0.03]. With four slots
immediate masked 1.41 failures and incurred 0.78 simulated duplicate effects
per storm town. Whole-week utilization for immediate in storm was only
22%, 12% and 6% respectively: the load is bursty, not sustained saturation.
The design does not measure a steady-state congestion limit. All intervals
are exploratory, not adjusted for choosing interesting cells.

## Green Storm: transfer task

Open [Green Storm](https://githubnext.github.io/repotown/cracktro/#com-green-storm)
after deployment, or run the [worker](../../public/cracktro/studies/green-storm.js)
with the same [recipe](../../public/cracktro/studies/green-storm.json):

```sh
npm run --silent study -- public/cracktro/studies/green-storm.json --jobs 2
```

Predict which number changes when the investigator retries. Step through
six hours from 09:00. At seed 16 in the quiet town, stopping yields 1/4
green and one immediate retry yields 2/4, with seven attempts instead of
four. In the rush, seven of sixteen pass first time. Immediate retries
yield ten greens from 23 attempts, but only two reviews, 686 runner-minutes
of aggregate wait and 80 minutes of investigation. Guardrails yield nine
greens from 19 attempts. Inspect repeated incident IDs before choosing
backoff rather than repairing unrelated code. Reset and transfer to the
unseen seed 11 mixture: diagnose the evidence again, not the previous
answer. Score the diagnosis and policy choice separately from the final
green count. This is a practice task, not evidence of learning efficacy.
The live town illustrates the mechanism; the worker is the scored cutoff.
One- and two-worker runs produced identical ordered observations.

### Green Storm refresh: one shared runner

On engine `84e69f2` with Node 26.15.1, the default two-slot replay
reproduced the seed 16 example above. The **new** comparison changes only
`runnerSlots` to one, keeping the people, incident process and six-hour
cutoff. Run from the checkout:

```sh
node scripts/build.mjs
node scripts/study.mjs run green-storm --jobs 1
node scripts/automation-sensitivity.mjs green-storm
```

Means over seeds 16 and 11 (two slots → one; raw `runnerWait` is seconds):

| Rush policy | Green | Attempts | Aggregate wait (min) | Reviews |
|---|---:|---:|---:|---:|
| Stop | 7 → 6.5 | 16 → 16 | 672 → 1,440 | 2 → 1.5 |
| Retry | 9.5 → 8.5 | 23 → 23.5 | 683 → 1,885 | 2 → 1.5 |
| Guarded | 8.5 → 7.5 | 19 → 18.5 | 672 → 1,440 | 2 → 1.5 |

With one slot, immediate retry gained one green over guarded on average
but added 445 runner-minutes and no reviews. On transfer seed 11 it
yielded 11 greens versus 10 guarded; both got two reviews. Matching seeds
does not freeze diagnoses: changed start times can move attempts into
different incident windows. Two examples cannot establish a best policy.

## Validation and predictive abstention

The [offline adapter](../../scripts/empirical/recovery.mjs) accepts an
authorized local JSON export, never fetches logs or sends data anywhere.
Run `node scripts/empirical/recovery.mjs /absolute/path/to/windows.json`.
Use a `design` object with `cutoff` (UTC timestamp), `holdout` (complete
repository names) and `provenance` (source, period and extraction revision).
Each entry in `windows` has `repo`, inclusive `start`, exclusive `end`,
and independently measured **pre-period** `utilization` (busy runner seconds /
available seconds), `composition` (class fractions summing to one) and
`dependencies` (a stable, anonymized dependency topology stratum).
Do not derive target covariates from the answers being predicted.

Supply one source per logical run. Times are ISO timestamps or epoch ms.

| Window field | Required observation unit |
| --- | --- |
| `actions` | REST workflow run **attempts**, not just latest runs: `repository.full_name`, `id`, `run_attempt`, `status`, `run_started_at`, `updated_at`, `conclusion`. A user triggering a rerun is an intervention proxy. |
| `cao` | CAO attempt export projected to `runtime-repository`, `run`, `run-attempt`, `started-at`, `completed-at`, `conclusion`. Optional `error-code`, `human-intervention`, `superseded`. |
| `uas` | Arrays of GH-AW UAS events, one recording per attempt. `workflow.info` supplies `repository`, `runId`, `runAttempt`; enrich with attempt `conclusion`, `startedAt`, `completedAt` where available. Session boundaries proxy missing timing. A failed `workflow.job_result` can identify a failure, but successful jobs or a session shutdown alone do not prove workflow success. Only explicitly marked intervention messages count. |

The allowlist uses structured error codes only. Unknown codes, messages,
tool arguments, actor names and logs never enter the classifier or output.
A cancellation does not prove supersession: enrich the record with an
explicit superseded flag. Do not commit raw exports. Incomplete, overlapping
or gapped attempt chains and windows crossing the cutoff are excluded, with
counts; duplicate attempts or splitting a chain across windows is an error.
`updated_at` is a proxy, not a measurement of billable runner time.

**Descriptive fit** reports equal-window averages from earlier, non-held-out
repositories: first/final green, attempts, execution duration, retry given red
and green given retry. **Within-profile prediction** uses the nearest earlier
profile by absolute utilization and composition differences (average ties)
within exactly the same dependency stratum. Abstain outside the training
range on any coordinate or with no matching dependency structure. Marginal
coverage does not prove joint support. Report later-window and entire-repository
errors separately. **Transferable causal claims** are deliberately null:
operator selection, partial telemetry and shared shocks confound observational
contrasts. No production calibration data is bundled or claimed.

## Verification and evidence

The existing `CityCoding.lean` and `CityCoding.tla` cover local retry/cost
semantics; `CityCheckTime.tla`, `CityIntegration.tla`, `CityRepair.tla` and
`ProductionStaff.tla` cover service, ownership, revisions and attention.
[Recovery StateByte](../Recovery.sb.json) checks the one-token projection
and cancellation paths, using the existing [Lean semantics](../StateByte.lean).
[CityRecovery](../CityRecovery.tla) checks two competing heads, one slot,
two tokens and a finite deadline. Weak fairness of clock progress, service
completion and expiration drains the finite retry set, **not** every red PR.
Expiration abstracts a closed admission window, not an automatic investigation.
Neither check proves the JavaScript implementation; replay and adversarial
save tests connect those assumptions to the engine.

**Empirical evidence, not parameters.** Durieux et al., [Empirical Study of
Restarted and Flaky Builds on Travis CI](https://doi.org/10.1145/3379597.3387460)
(MSR 2020), motivates retaining original failures and distinguishing
test, network and timeout causes. Falin, [A survey of retrial
queues](https://doi.org/10.1007/BF01158472) (1990), motivates delayed work
returning to finite service. Google SRE, [Addressing Cascading
Failures](https://sre.google/sre-book/addressing-cascading-failures/),
motivates jitter, shared budgets and avoiding multiplicative retries.
The synthetic frequencies, incident duration, uniformly sampled cause,
classification misses, per-run budget and duplicate-effect tickets are
teaching assumptions, not estimates from those sources.
