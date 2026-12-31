# The Campaign Portfolio

[Studies](https://githubnext.github.io/repotown/studies.html#campaign-portfolio) ·
[Cracktro](https://githubnext.github.io/repotown/cracktro/#com-campaign-portfolio) ·
[worker](../../public/cracktro/studies/campaign-portfolio.js) ·
[recipe](../../public/cracktro/studies/campaign-portfolio.json)

## Overview

**Purpose and patterns.** Does coordinated admission beat independent dispatch on
the same synthetic enterprise? A negative paired change in value, more unresolved
alerts, worse outages or less product work for the bottom decile counts against
the case. A worker success, issue or proposal is not a delivery.

**Entities, state and scales.** Five repositories per product team; the existing
ownership model supplies two engineers per team and takes platform staffing from
that workforce. Campaign installations, teams, runners, versioned dependencies,
issues, diagnostics, recommendations and adoption receipts interact for 4, 4, 5
weeks per fiscal quarter. One study step closes one month. Credits, runner hours,
engineering hours, delivered changes, alert stock and exposure hours remain separate.

**Processes and scheduling.** Apply due callbacks, ownership changes and shocks.
Release dependencies, generate maintenance demand and project evidence. Dispatch
through CAO and Actions. Queue manual fallback and adoption work. Serve the existing
engineering queues and use spare time for product work. A callback waits at least
one week. Closing intake leaves outstanding reviews, CI, incidents and liability
in the experiment. Compare intervention and recovery, not just the last launch.

## Design concepts

**Decisions and emergence.** Controllers see delayed, selectively observed demand
and feedback, not the evaluator's installed versions or future outcomes. The
diagnostic oracle lifts observation restrictions only. Local subscriptions do not
pay a central orchestrator. Ownership can be held fixed when varying targeting.
Identical issue keys compete; one accepted resolution changes subsequent demand.
Shared validation and repair queues can turn individually useful campaigns into
substitutes. No pair-specific benefit multiplier is fitted.

## Details

**Initialization.** Start with installed workflows, a maintenance backlog, no
pending reviews and no learned rules. No burn-in. The human arm has no campaign
installations. Each seed is a separate enterprise. Exogenous tickets use seed,
repository and period, not the order of admission.

**Inputs.** All numerical rates and prices are synthetic. Primary comparison:
independent vs coordinated on 10 repositories for six months, seeds 7, 19, 41,
73, 101, 137, 163, 191. Fixed weekly budget 90, incremental sensitivity 30 per
campaign. Compare all eight subsets. Resample whole paired enterprises (1,000
percentile bootstrap draws); no optional stopping. Guardrails: do not increase
terminal alerts, incident count or reduce bottom-decile team product deliveries
relative to human service. Report violations separately. Do not deploy a winner.

**Submodels.** [Allocation](../../src/engine/campaign-allocation.js),
[adapters](../../src/engine/campaign-adapters.js), [host](../../src/engine/campaign-portfolio.js),
[ownership](../../src/engine/centralization.js), [learning](learning-dividend.md),
[common causes](monoculture.md), [observation](invisible-enterprise.md).
This is an offline mechanism study, not an estimate of GitHub performance.

## Findings: keep ownership fixed when measuring coordination

**No general advantage for a central allocator.** Under CAO ownership, none
of the four tested coordination rules improved mean value over independent
scheduling. In contrast, coordinating **locally owned** executions improved
both mean value and clean output over local subscriptions. This is the
closest positive comparison, not a recommendation: it cost 27.7 extra
runner hours on average, and two of eight pairs violated a guardrail.

[Corrected matched archive](../experiments/2026-12-29-campaign-portfolio-corrected.json).
This supersedes the [original](../experiments/2026-12-29-campaign-portfolio.json):
deferred recommendations no longer create work for manual fallback, and
an idle incompatible runner no longer masks a waiting job.
All differences below are candidate minus reference, **not** comparisons
of unpaired averages. Value intervals are paired 95% bootstrap intervals.
No correction for multiple explorations. A violation means *any* increase
in alerts or incidents or decrease in worst-decile deliveries in that pair.

| Candidate vs reference | Value change [interval] | Clean changes | Credits | Violations |
| --- | ---: | ---: | ---: | ---: |
| Equal vs Independent | −1,699 [−3,306, 191] | −3.25 | −392 | 5/8 |
| Demand vs Independent | −894 [−2,124, 588] | −1.25 | −105 | 5/8 |
| Review vs Independent | −4,929 [−7,921, −2,568] | −11.63 | −1,500 | 7/8 |
| Risk vs Independent | −3,943 [−8,003, 36] | −7.75 | −140 | 6/8 |
| Coordinated local vs Local | +1,190 [69, 2,143] | +3.50 | −73 | 2/8 |
| Human vs Independent | +65,651 [57,714, 73,844] | +131.75 | −2,066 | 1/8 |

Review's pipeline change was −0.50 [−3.38, 1.75] but its clean change
was −11.63 [−16.88, −7.50]. Its worst paired value loss was 13,214.
On seed 7 it ended with **19** pending vs **17** independently and
**182** clean changes vs **209**. Admitting fewer proposals does not
automatically clear existing work. Under Local ownership, the coordinated
clean change was +3.50 [1.38, 5.25]. Switching ownership as well as
allocation would substantially overstate that gain.

### Complementarity is not profitability

| Pair | Fixed value interaction | Without the third | Given the third | Incremental interaction | Fixed clean interaction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Repo Assist × Dependabot | 37,714 | 67,535 | 7,893 | 34,501 | 69.25 |
| Repo Assist × Optimization | 34,915 | 64,736 | 5,094 | 36,084 | 65.00 |
| Dependabot × Optimization | 33,963 | 63,784 | 4,143 | 34,540 | 65.25 |

The much smaller conditional interactions with a third installation are
consistent with paying a common fixed cost once. One platform engineer
can displace one of just four product engineers here. The fixed-budget
Shapley values (−18,762, −20,895, −25,994) sum, before rounding, to the
full coalition's −65,651 versus Human. Inspect `fixed` and `incremental`
for eight outcome matrices, conditional intervals and individual terms.
Removing only Optimization from the full fixed portfolio gained 1,495
[−523, 3,941] but violated a guardrail in four pairs. Under incremental
funding, removing its 30 credits too changed the mean to −251.
Only two Independent enterprises adopted optimizations, saving 80 realized
credits in total. The budget-320 seed-7 control had 8 adoptions, 177
credits saved and two outcomes spanning campaigns. Do not extrapolate that
single high-usage example to the default population.

### Search and confirmation

The [hill-climb archive](campaign-portfolio-optimize.json) records the
choice domains, paths, restarts, stops and evaluated frontier. On four
development enterprises the 24-proposal search plus reference ranked mean
value less 1,000,000 times the frequency of violations vs Human. It varied
inclusion, cadence, phase, weights, exclusions, outstanding limits,
review holdback, diversity, learning, acceptance and pause thresholds.
Not all knobs affect every policy. Five parameterizations tied on the
frontier; they all represent **no enrollment**. The registered Optimized
arm reproduces this frozen decision, not another independent sample.

Compared with full Independent, it gained 79,270 [65,831, 93,472] on four
validation seeds. Without retuning, it gained 74,324 [59,950, 90,354] and
148.3 clean changes on six new confirmation seeds. No confirmation pair
violated the relative constraints, but one main-panel pair had an extra
alert. This is evidence about **not installing** expensive shared capacity
in small enterprises. It is not evidence for abruptly stopping a running
service. The two-year paired screen found **−13,203 [−19,946, −9,805]**
when stopping intake after week 52 while retaining ownership obligations.
All three pairs violated a constraint. Suspending only Optimization for
weeks 6 through 14 instead gained 667 [19, 1,285] over six months, with
one violation. These are different interventions and horizons.

### Sensitivity, shocks and limits

[One-factor screens](campaign-portfolio-sensitivity.json) use three new
enterprises (617, 619, 631). Demand minus Independent changed from −1,628
at 30 weekly credits to −7 at 90 and +2,167 at 320. Independent value
itself fell from 94,070 at 90 to 85,129 at 320. At two weekly review hours
Demand gained 3,051 with no violations; at 16 it lost 361 with two.
At zero versus two platform engineers the contrasts were +398 and −1,103.
Endpoint differences are **not** estimates of an optimal threshold.
The archive also varies release frequency, recurrence, heterogeneity,
overlap, stack concentration, observation, skill, cadence, both runner
pools, specialist and deployment service and team attention. Six-hour
staggering changed value by −1,265 [−6,410, 4,360]. Diversifying during a
common outage changed the peak count of campaigns failing together by
−0.33 [−1, 0] at a mean value cost of 2,932. Providers and implementations
move together with the stack; this is not independent vendor identification.

These are **input stresses**, not predetermined outcomes. Review minus
Independent, same three seeds, six months except the one-month last-wallet
probe:

| Stress | Intervention | Value | Violations |
| --- | --- | ---: | ---: |
| The Monday Morning Flood | Start Saturday, 12-hour bursts, two review hours | +3,008 | 3/3 |
| The Dependency Avalanche | Force a shared release in week three, frequent subsequent changes | −1,298 | 1/3 |
| The Optimization Paradox | Allow fourfold cadence after savings, three review hours | +2,512 | 3/3 |
| The Silent Backlog | 25% telemetry, two-week lag, high recurrence | −1,149 | 2/3 |
| The Common Failure | Shared outage in week three, full common-factor intensity | −6,758 | 3/3 |
| The Last 10,000 Credits | 1,000 repositories, no refill during the probe | +746 | 0/3 |
| The Empty Victory | Maximum capability, one review hour, extra validation | +4,930 | 1/3 |

The [forecast](forecast/v1/campaign-portfolio.json) used four Monte Carlo
blocks, 36 trials and 2/4/6-month horizons. Six-month value sensitivity
per added unit was +2,538 per weekly review hour; +352 per hosted slot
and −19 per weekly credit were unresolved (intervals crossed zero).
The −47,401 staffing contrast touches a boundary. These are finite
differences in capacity, not value per consumed unit. The
[scaling probe](campaign-portfolio-scale.json) held the wallet at 90,
with one monthly endpoint on seed 757 at 10, 100, 1,000 and 10,000
repositories. Hidden open tasks reached 13,912 at the largest size.
It tests feasibility and starvation, not multi-year returns at scale.

**Decision: abstain.** The enterprise is the independent unit. Additional
repositories, repeated worker attempts or permutations do not increase
the population sample size. No field intervention, held-out predictive
adequacy result or reliable tail estimate warrants changing production.

## Reproduce and intervene

```sh
npm run build
node scripts/study.mjs run campaign-portfolio --jobs 3
node scripts/experiments.mjs show 2026-12-29-campaign-portfolio-corrected
node scripts/experiments.mjs replay 2026-12-29-campaign-portfolio-corrected
node scripts/study.mjs forecast campaign-portfolio --jobs 2
node scripts/campaign-portfolio.mjs optimize
node scripts/campaign-portfolio.mjs sensitivity
node scripts/campaign-portfolio.mjs scale
node --test test/campaign-portfolio.test.mjs test/cao.test.mjs
```

The [archive driver](../../scripts/campaign-portfolio.mjs) uses the Studies
workers for the registered arms, and calls the same model directly for
screens. `archive` is create-only; use a clean checkout of the recorded
implementation revision without the resulting archive. `show` does not run
workers. `replay` checks all registered per-seed columns, the additional
incremental cells, paired comparisons and both factorial analyses.

In Studies, predict whether holding back two hours for human work will shrink
the review pipeline **and** improve delivery. Select `review`, set the hours,
choose a stress and compare. The reference uses independent scheduling with
the same selected campaigns. For `coordinated-local` it uses `local` so both
runs retain local ownership. The decomposition varies all three switches;
campaigns switched off in the selected portfolio rejoin without reserved
credits. An **Explore** link replays a single seed, not an estimate. Try
Independent and Review on seed 7, then reveal the measured comparison on
the slide. The live town illustrates a queue; it does not generate the results.

### Portfolio input v1

Call `RepoTown.campaignPortfolio(seed, input)`, `step()` once per fiscal
month, `read()` for terminal measurements and `inspect()` for team, cost and
campaign receipts and asset lifecycle observations. An optional third
argument receives economic transactions. CAO owns physical credits per
window and dispatch; the linked central allocation values them and records
runner service without posting those credits again. Do not add aggregate
campaign totals to this stream. Use `trace: 1` to retain decision and outcome identities.
`portfolioTrial` expands a mask, bits 1, 2 and 4 in the order below. No
configuration here installs a workflow or authorizes access.

```json
{
  "version": 1, "budget": 90, "concurrency": 12, "policy": "guaranteed",
  "ownership": "Local", "review": 8, "hosted": 3, "selfHosted": 1,
  "campaigns": [
    { "model": "repo-assist", "id": "upkeep", "exclude": [4],
      "policy": { "workers": { "pr-upkeep": { "workflow": "repo-assist-pr-upkeep" } } },
      "minimum": 1, "reserve": 10, "workerPriority": { "pr-upkeep": 5 } },
    { "model": "dependabot", "id": "updates", "include": [1,2,3],
      "schedule": { "every": 48, "offset": 6 }, "runner": "self-hosted",
      "outstanding": 2, "pauseAt": 30, "resumeAt": 8 },
    { "model": "optimization", "requires": ["updates"], "validation": 2,
      "suspend": 6, "resume": 15, "stack": "alternate" }
  ]
}
```

Only the inner `policy` goes to CAO's policy parser: mode, enabled, targets,
workers, `max-repositories` and `rollout-percent`. `review` routes evidence
to control; `live` in **this synthetic study** lets the adapter emit work.
These are not a complete upstream configuration. Everything outside that
object is research input. `requires` and `excludes` constrain simultaneous
enrollment by instance ID, not successful execution. Repository IDs start at
one. Explicit include overrides random overlap; exclude wins. Multiple
instances share repository work, not dispatch identity. `every` and `offset`
are hours from Monday 00:00; `suspend`/`resume` are zero-based weeks with
resume exclusive of the suspension interval. Shocks are one-based weeks.
`pauseAt` stops launches when the operational pipeline reaches the threshold;
the pause holds until `resumeAt` or below. Repository cooldowns and pauses
survive weekly replenishment.
Rollout, dispatch limits and concurrency are ceilings, not promised service.
`reserve` protects credits once per funding period, even in weeks without
a scheduled launch. Spending consumes the reserved share first. `minimum`
protects concurrent slots against other active campaigns; neither can force
a launch or a positive result.
Unused credits expire at replenishment, normally weekly. `reservedReview`
is a review-policy admission margin, not additional staff.

**Allocation.** Independent keeps registration order. Local removes the
orchestration job and fleet rank. Coordinated-local keeps local ownership
but ranks and apportions centrally. Equal and demand split surplus by
weights or weighted visible task counts; integer remainders may be idle.
Priority, weekly round-robin, guaranteed slots and marginal score change
admission order, not who owns a workflow. Marginal uses summed observable
ranking points per estimated credit, **not** a fitted dollar predictor.
Review accounts for published queue pressure and current commitments. Risk
discounts marginal score by smoothed adverse feedback and blocks above 60%.
Adaptive multiplies by `(successes + 1)/(decisions + 2)` after delayed
feedback. There is no online exploration. Compare `ownership` separately
from `policy`; local vs default CAO changes both costs and routing.

### Campaign fidelity and feedback

Source: [githubnext/gh-cao at ecc3a00](https://github.com/githubnext/gh-cao/tree/ecc3a00d582f7800709553b37455523bed6eaf81).
The [orchestrators and workers](https://github.com/githubnext/gh-cao/tree/ecc3a00d582f7800709553b37455523bed6eaf81/.github/workflows)
and `cao.json` files define boundaries, not durations, credit prices or
effect sizes. These assets were reviewed offline. There are no production calls.

* **Repo Assist** keeps the [historical adapter](../../src/engine/repo-assist.js)
  and its [original source pin](https://github.com/githubnext/gh-cao/blob/2f937ff7fbe657676667bc020a0a155b70e562e3/.github/workflows/repo-assist.md)
  for replay. The four current workers are
  maintenance, issue triage, bounded issue fix and PR upkeep. Full NPC boards
  enforce ownership and head checks. The fiscal model uses the same planner
  and skill tickets but abstracts a failed contributed change as a repair cue.
* **Dependabot** dispatches one [update planner](https://github.com/githubnext/gh-cao/blob/ecc3a00d582f7800709553b37455523bed6eaf81/.github/workflows/dependabot-update-planner.md).
  It publishes a checklist, not
  a PR. A common SDK with a transitive runtime, pins, alerts on every third
  release and the [package resolver](../../src/engine/ecosystem/resolver.js)
  distinguish a compatible relock from a manifest change. Missing access
  makes alert evidence unknown. Configuration, access, drift and incompatibility
  add implementation hours. An overlapping bounded fix can claim the issue;
  otherwise a simulated human takes planned work after two weeks, ordinary
  work after three. A stale adoption cannot rewind the installed version.
  No live manifests, arbitrary workspace topology or package-manager execution.
* **Optimization** [audits](https://github.com/githubnext/gh-cao/blob/ecc3a00d582f7800709553b37455523bed6eaf81/.github/workflows/optimization-token-auditor.md)
  prior weekly completed worker consumption, excluding
  itself. At least three covered runs and 12 credits on one workflow are
  required to [recommend a change](https://github.com/githubnext/gh-cao/blob/ecc3a00d582f7800709553b37455523bed6eaf81/.github/workflows/optimization-token-optimizer.md).
  The credit threshold, halved quote after adoption,
  quality risk and optional increased frequency (`rebound`) are assumptions.
  The workflow must actually run again to realize a saving. Usage is metered
  credits, not a reconstructed prompt or tokenizer. A portfolio with no
  measured target can spend orchestration credits and recommend nothing.
* **[Security operations](security-campaigns.md):** `assessment`, `assurance`
  and `remediation` are synthetic portfolio adapters, not upstream workers.
  They use the same policy and execution host. The original three-bit
  coalition still selects Repo Assist, Dependabot and Optimization only.
* **Research profiles only:** EU CRA
  release evidence, Dreaming's instruction curator and CAO Evolution's
  failures investigator reference upstream workers but are not executable
  campaigns here. Regulated validation and institutional learning are host
  mechanisms, not claims that these workers ran.

**Mechanism checks.** One active CAO wallet per weekly wave; dispatch reserves
the quote, including failed work that used runner time. Standard and persistent
runners serve Actions jobs, CI shares hosted runners. Queue timeout is 12 h;
unfinished campaign jobs are cancelled and settled at the weekly boundary.
Weekends can accumulate proposals before the next engineering pass. There
is no hour-by-hour model of human weekend shifts. A deployment consumes
one quarter-hour of the deployment allowance and team service. Specialist
work similarly uses both a shared hours cap and the team's hours. A platform
engineer reserves a whole position, including idle time. These are intentionally
coarse, potentially expensive choices at ten repositories.

The ownership host pays for shared versions, upgrades, operator work, rollback
and learning. Maintenance uses the continuation model's smoothed failure risk;
recent maintenance reduces recurrence. Failures can return as repairs. Reused
diagnostics consume effort and can be wrong. Model family, version, engine,
instructions, library, execution pool, storage, knowledge and evidence lineage
enter the Monoculture factor model. `diverse` separates stacks but leaves the
pool and learning system shared. A common failure stops affected campaigns
until paid platform rollback completes. `exposure` is mean pairwise shared
layer fraction, not observed failure probability. A degraded run on a shared
stack alone is **not** causal proof.

**Information boundary.** Persistent repository telemetry gaps, lagged issue
and workflow snapshots and noisy delayed acceptance receipts are distinct.
The estimator counts distinct observed keys; stale keys may no longer be
open. `hidden` counts actual open keys absent from the snapshot, so
`observed + hidden` need not equal debt. Trace includes eligible unselected
candidates. Controller demand is estimated separately from the campaign's
ranking score. The evaluator alone reads full work, outcomes and hidden debt.
Oracle removes observation gaps, delays and attribution noise; it is an
information diagnostic, not an omniscient optimizer or a guaranteed bound
on the value of a particular heuristic.

### Accounting and inference

Illustrative dollar value = `60 × product hours − 2 × runner hours −
credits/100 − outage loss − outstanding labor liability − 180 × open tasks
− 480 × escaped defects`. Labor already reduces product hours; do not
subtract total payroll again. Liability prices queued labor, the task
penalty prices service not received. Clean product output is the ownership
model's eight-hour product changes less incidents and escaped defects.
It is not a count of campaign PRs. Review pipeline includes implementation,
CI, review and deployment. `manualDeliveries` counts resolved items with
no campaign contribution. This is a displacement proxy, not a causal
classification of individual humans. `serviceGap` is the range of worker
runs by team. Bottom decile uses the lowest `ceil(teams/10)` product counts.

Split each accepted contributed outcome equally across its actual parent
dispatches. Count it once at enterprise level. This bookkeeping share is
not a Shapley attribution. In each enterprise the conditional contrast is
`V(S+A+B) − V(S+A) − V(S+B) + V(S)`. Average over the two backgrounds for
three campaigns. Shapley averages marginal changes over all orderings.
Removal is the negative final marginal; cannibalization is standalone minus
final marginal. Positive interaction may simply be shared platform payroll.
Inspect workload overlap, duplicate claims, repair reuse, queue pressure,
human displacement and failure exposure before interpreting it. The
incremental design changes total funding; it cannot isolate technology.
For more than six campaigns `campaignFactorial` samples permutation paths
and caches subsets. Its intervals reflect permutation noise, not enterprises.

`show` contrasts against Human. `coordination` in the archive uses Independent
as the comparator for changes and constraints. Feasible regret uses the best
observed feasible non-oracle arm **within each seed**, not a clairvoyant
policy; it is undefined for infeasible rows. Lower-tail 90% expected shortfall
on eight pairs is effectively the worst pair. Do not read a precise tail
probability or a safety guarantee into this small screen.

### Fidelity and analytical controls

`detailed: 1` advances Actions and CAO every quarter-hour. The default
skips only idle intervals before the next scheduled launch. Full seed-7
event histories, outcomes, monthly paths and accounts agreed at six months
for default, Flood, Common Failure and Demand with 320 credits. This tests
the clock optimization **within the ownership model**, not equivalence
of the weekly engineering abstraction to every NPC decision. In the
detailed `createAutomation` board, new adapters can publish advisory
issues; it is the fiscal host that models installation, cost and recurrence
over years. Do not splice trajectories between these two hosts.

[Executable controls](../../test/campaign-portfolio.test.mjs) include
additive independent values (zero interaction), complete overlap (one
benefit split equally), identical campaigns under one credit vs nonbinding
capacity, zero budget, no telemetry, no review service and an unavailable
self-hosted pool. Phase and cooldown checks complement ordered worker
comparisons. They do not establish human behavioral validity.

## Authorized offline evidence

Use the [bridge](../../scripts/empirical/campaign-evidence.mjs) on a local
machine with an authorized export, **outside the checkout**. Supply a
private `REPOTOWN_STUDY_KEY` of at least 16 characters via the environment.
Never publish the input, key or linked rows. Nothing in the public recipe
loads local observations.

```sh
node scripts/empirical/campaign-evidence.mjs /private/portfolio-input.json
```

Minimal synthetic example of the normalized input (times are UTC hours
or zoned timestamps for the evidence cutoff):

```json
{
  "version": 1, "authorized": true, "until": 48,
  "batches": [
    { "source": "cao", "authorized": true, "observedAt": 2,
      "attempts": [{ "runtime-repository": "example/control", "run": 7,
        "run-attempt": 1, "started-at": 0 }] },
    { "source": "uas", "authorized": true, "observedAt": 3,
      "recordings": [[{ "type": "workflow.info", "data": {
        "repository": "example/control", "runId": 7, "runAttempt": 1, "startedAt": 0 } }]] }
  ],
  "dashboard": [
    { "campaign": "updates", "operation": "wave-1", "target": "example/project",
      "worker": "update-planner", "workflow": "dependabot-update-planner",
      "repository": "example/control", "run": 7, "attempt": 1,
      "evidence": "receipt-7", "opportunity": "project/sdk-3", "observedAt": 4,
      "discovered": true, "selected": true, "dispatched": true, "credits": 5 }
  ]
}
```

The [receipt adapter](../../scripts/empirical/receipts.mjs) validates
Activity and UAS inputs. Prepare **one as-of dashboard row per decision
and opportunity**; do not pass a live dashboard database. Include
unselected candidates without run keys. Join on runtime repository,
run and attempt, **not** target name. Attempts seen by both sources
count once; unmatched attempts are reported. Distinct HMAC namespaces
preserve links without copying names or free text. `outcome` is a
downstream identity, not an acceptance flag. Missing is null, not failure.

Additional optional booleans: `executed`, `noop`, `accepted`, `recurrent`,
`remediated`; nonnegative measures: `reviewHours` (elapsed review delay)
and `maintenanceHours` (attributed effort). Report credits and no-ops once
per execution; other means use observed rows only. Overlap uses distinct
known opportunities shared by multiple campaigns; missing opportunity IDs
are counted separately. State each denominator before comparing exports.
`calibrateCampaigns(evidence, {bounds, seed, trials}, simulate, validation)`
uses the existing integer search on normalized absolute errors. `simulate`
must return the same observed statistics, with the same selection process.
Optional held-out `{samples, actual}` with throughput and backlog uses
the [predictive protocol](predictive-calibration.md), not a deployment gate.

**What gh-cao would need to record:** time-stamped candidate frames,
visibility and eligibility reasons, rank and rejection codes, scope and
policy revisions, requested and settled resource reservations, every
attempt including no-ops, per-workflow usage coverage, ownership transfers,
proposal/repair links, review start and disposition, validation, deployment,
rollback and recurrence IDs, and paid platform time. Record assignment
probabilities for any authorized randomized trials. Logs of selected work
cannot recover never-observed demand, displaced deliveries, causal credit
or uncensored lifetime value. Calibration must abstain from prescribing.

## Scientific basis and boundaries

| Approach | What this study uses and what it does not |
| --- | --- |
| [Hartmann & Briskorn, resource-constrained project scheduling](https://doi.org/10.1016/j.ejor.2009.11.005) | Precedence, renewable service and finite budgets; deterministic admission, not a makespan solver. |
| [Dean, Goemans & Vondrák, stochastic knapsack](https://math.mit.edu/~goemans/PAPERS/DeanGoemansVondrak-2008-ApproximatingTheStochasticKnapsackProblem.pdf) | Fixed versus adaptive choices under uncertain service; correlated and recurring demand precludes importing their approximation bounds. |
| [Markowitz, portfolio selection](https://doi.org/10.1111/j.1540-6261.1952.tb01525.x) | Diversification motivates joint risk measurement. Empirical Pareto dominance over value, clean output, credits, incidents, alerts and team outcomes, not a mean-variance optimization. |
| [Shapley, cooperative games](https://doi.org/10.1515/9781400881970-018) | Exact average marginal contributions for the complete design; sampled orderings for larger sets. |
| [Agrawal, Devanur & Li, contextual bandits with knapsacks](https://proceedings.mlr.press/v49/agrawal16.html) | Multiple budgets and observed context. Randomized exploration and policy learning are future work, not implicit in adaptive scoring. |
| [Joulani, György & Szepesvári, delayed feedback](https://proceedings.mlr.press/v28/joulani13.html) | Use only arrived feedback. Delays depend on congestion; no independent-delay regret guarantee. |
| [Kelly, loss networks](https://doi.org/10.1214/aoap/1177005872) | Blocking at admission, followed by finite runner and engineering queues. Rework and burst arrivals rule out assuming steady-state product form. |
| [Aronow & Samii, general interference](https://arxiv.org/abs/1305.6156) | Assign entire enterprises and track exposure through shared technologies, people and issue keys. No repository-level independence or field causal identification. |
| [Mohajerin Esfahani & Kuhn, Wasserstein robustness](https://doi.org/10.1007/s10107-017-1172-1) | Scenarios and shortfall are descriptive. An ambiguity set calibrated on independent populations and a worst-case optimizer remain future work. |
