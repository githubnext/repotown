# NPC experiment memory

[Continuous Agentic Security Campaigns](../empirical/security-campaigns.md)
compares matched assessment, repair, ownership and reporting regimes.
`node scripts/experiments.mjs show 2026-12-29-security-campaigns` reports
paired contrasts. `replay` checks the worker panel, full inventory scale
pair, synthetic calibration and unsupported prospective cells.

[The Campaign Portfolio](../empirical/campaign-portfolio.md) records eight
fixed-budget subsets, their incremental-budget counterparts and policy
comparators. `node scripts/experiments.mjs show 2026-12-29-campaign-portfolio-corrected`
reports paired changes; `replay` checks the registered worker panel and
incremental cells. Replay the original record at `2a5918b`, before the
proposal admission and runner queue corrections.

Keep one immutable JSON file per paired experiment. Start with
`node scripts/experiments.mjs list` to find a question or finding. See the
[literature review](../npc-tuning.md) for the rationale and the
[study guide](../../skills/repotown/references/playbooks.md#read-a-paired-study)
for metric definitions.

To run a smaller selection on the current engine, see the
[study catalog crosswalk](../empirical/older-experiments.md). The catalog
uses the original inputs, not the stored measurements.

[The Centralization Dividend](../empirical/centralization-dividend.md)
compares five ownership models on the same greenfield workloads.
`node scripts/experiments.mjs show 2026-12-29-centralization-dividend`
reports paired differences from Local; `replay` checks each measurement
against the worker. `node scripts/centralization.mjs verify` separately
reproduces the multi-year panels, including migrations and native routing.

[The Cost of Automation](../empirical/cost-of-automation.md) compares seven
matched routing policies. `node scripts/experiments.mjs show
2026-12-28-cost-of-automation` reports enterprise-paired differences against
Local. `replay` re-runs each arm through the study worker. The
[full-scale pair](../empirical/cost-of-automation-601.jsonl) is separate:
`node scripts/cost-of-automation.mjs compare spec/empirical/cost-of-automation-601.jsonl`.
Keep the
[historical AW sprint](../empirical/enterprise-aw.md) separate.

[The Blind Investigator](../empirical/blind-investigator.md) compares
ten observation policies over twelve histories. `node scripts/experiments.mjs
show 2026-12-28-blind-investigator` contrasts each with audit alone. `replay`
rebuilds both the passive and intervention runs for every seed.

[The Phishing Epidemic](../empirical/phishing-epidemic.md) compares
16 policies and a separate four-arm overload panel on the same eight
synthetic enterprises. Use `node scripts/experiments.mjs show
2026-12-28-phishing-epidemic-corrected` or `2026-12-28-phishing-overload-corrected`;
`replay` rebuilds both the mixed and all-benign twins. The original records
without `-corrected` require `f8ba4d2`, before witness rematching and
once-per-reporter inspection feedback.

[The Trusted Maintainer](../empirical/trusted-maintainer.md) compares
release evidence, staffing, succession and review capacity across 104
matched incident/clean pairs. Run `node scripts/experiments.mjs show
2026-12-28-trusted-maintainer-corrected` for contrasts against the evidence gate,
or `replay` to reconstruct both enterprises for every policy and seed.
The original `2026-12-28-trusted-maintainer` requires the engine at
`72e71f1`, before observation and scheduling fixes, independent testimony
draws and accounting for pending downstream verification.

For [The Monday Morning Problem](../empirical/monday-morning.md), use
`node scripts/experiments.mjs show 2026-12-27-monday-morning` for paired
effects and the staffing and automation frontier. `replay` checks all
112 portfolio runs, including each measured Monday.

[The Endless Pull Request](../empirical/endless-pull-request.md) pairs
governance policies on the same request tape. `show` reports paired
intervals and the frontier at full delivery. `replay` checks that the
worker still reproduces every matched demand tape and outcome column.
Use `node scripts/endless-pull-request.mjs --record YYYY-MM-DD-slug`
for another panel; the record marks runs made with uncommitted source.

[The Fragile Ecosystem](../empirical/fragile-ecosystem.md) uses one
matched **network** per seed. Record the expanded panel with
`node scripts/fragile-ecosystem.mjs --record YYYY-MM-DD-fragile-ecosystem`
from a clean, built revision. `show` and `replay` use its own endpoints
and workload fingerprints rather than the single-town playbook grader.
Use `2026-12-27-fragile-ecosystem-grouped` for the current results.
Replay `2026-12-27-fragile-ecosystem-corrected` at `46dbcdd`, before
superseded groups started returning unaffected packages for reassessment.
The original `2026-12-27-fragile-ecosystem` is preserved for comparison;
reproducing it requires the engine at `f5c0119`, before the resolution
and remediation fixes.

```sh
node scripts/experiments.mjs show 2026-12-14-flow
node scripts/experiments.mjs replay 2026-12-14-flow
```

`show` reads stored observations without running the game. It computes
means, pooled escapes per 100 merges and paired differences from the
reference, with 95% bootstrap intervals. `replay` runs every arm on the
**current** engine and fails on the first different seed result. It does
not switch branches or overwrite the evidence. A difference after an
engine change is a reason to investigate, not to refresh old files.

For the [AI trust panel](../empirical/ai-trust-results.md), use
`node scripts/ai-trust-study.mjs --read spec/experiments/2026-12-21-ai-trust.json`
for the planned within-experiment references, complete-pair counts and
intervals. `replay` dispatches to the same study worker as the interactive
illustration. Record a new panel with the study-specific `--record` option.

For the [1,000-team overnight maintenance experiment](../empirical/enterprise-aw.md),
run `node scripts/experiments.mjs show 2026-12-23-enterprise-aw` for the four
planned contrasts and their decision limits. `replay` runs the frozen sprint
for 500 matched team pairs without retraining the ranking or running live AW.

For the [rollout policy panel](../empirical/rollout-policy.md), use
`node scripts/experiments.mjs show 2026-12-26-rollout-policy` for paired
intervals and within-service Pareto membership. The manifest expands to
matched airport policies; `replay` checks every recorded observation.

For [NPC cognition](../empirical/npc-cognition.md), `node scripts/experiments.mjs
replay 2026-12-27-npc-cognition` runs the same six arms as the interactive
worker, including the two question-group omissions. Recorded costs exclude
preparing the matched source trace.

## Record another experiment

Use Node.js 26.15.1+ with committed engine and study code. Put a recipe like
this outside the checkout and run `node scripts/experiments.mjs record
/absolute/path/to/recipe.json`. Choose a new ID even for a replication.
Use a larger seed set than this two-seed example for an actual comparison.

```json
{
  "id": "2026-12-15-example",
  "question": "Does priority 10 reduce first-review waits?",
  "reference": "usual",
  "policies": {
    "usual": { "reviewPriority": 5 },
    "earlier": { "reviewPriority": 10 }
  },
  "seeds": ["example-0", "example-1"]
}
```

Review the result with `show`, add a short `finding` describing the effect
and any trade-off, then commit the new file. Never reuse holdout seeds to
claim independent confirmation after tuning. Do not store player data,
credentials, or live repository events.

## Simulation extensions

`decomposition` compares fork–join policies, fixed grain sizes and independent
mechanism controls on matched objectives. The deadline arms stop at day 3;
compute arms have the full five-day horizon. See the
[ODD+D and evidence](../empirical/decomposition.md). `show` includes
training-only grain selection and the held-out comparison with dynamic splitting.

`recovery-policy` compares six investigator policies within matched runner
and incident profiles. See the [ODD+D and report](../empirical/recovery-policy.md)
for the seed-level analysis, transfer task and limits on prediction.

For [The Silent Dependency](../empirical/silent-dependency.md), compare
disclosure, actual and reconstructed impact, verification costs and remaining
compromise with `node scripts/study.mjs run silent-dependency`. Its
[standalone recipe](../empirical/silent-dependency.json) has no dated
measurement record here.

`node scripts/experiments.mjs show 2026-12-21-recovery-policy` also returns
quantiles, four-arm interactions and exploratory crossing intervals.

[`extensionDesign`](../../scripts/extension-design.mjs) returns the matched
policies, references and 32 ordered exploratory seed strings for each
[extension question](../simulation-extensions.md#paired-studies). Add
`id` and `question` to that object for `record` **after** committing the
implementation. To inspect one design without running or saving a study:

```sh
node --input-type=module -e 'import { extensionDesign } from "./scripts/extension-design.mjs"; console.log(JSON.stringify(extensionDesign("integration"), null, 2))'
```

The horizon is Monday 09:00 to Saturday 09:00, step 0.25. The default
town starts with ten developers, 20 PRs and 24 issues. The committed
[driver](../../scripts/extension-study.mjs) fixes the following inputs:

- `integration`: build and test on PRs, merge groups and pushes, with
  no supplied greens. `simultaneous` isolates the initial 20 CI requests
  with no issues or payroll. Only `rerun` assigns investigators.
  `highRiskP90` measures seconds from request to landing for heads scoring
  at least four when requested, including later submissions. Unlanded and
  removed requests count through the cutoff; no such requests gives null.
- `overlap`: the fixed `shared` and `disjoint` layouts use two regions per
  PR, no issues or payroll, and one external merge in original ID order
  every six hours, starting after enrollment. Live arms use the same
  alternatives. `collisionPerHead` divides collision seconds by 20.
- `routing`: `secondsPerAgent` counts active review seconds for completed
  verdicts on the original agent PRs only. `reviewSeconds` also includes
  unfinished labor and work on other PRs. Votes are checked against each
  merge's event-time opening, head and human goal.
- `assignment`: turnover excludes the busiest **board** reviewer after
  the first 48 hours from future bids, preserving jobs and votes. Path
  coverage excludes that person, but concentration retains their labor.
- `recipe`: the [synthetic fixtures](../../scripts/extension-recipe-study.mjs)
  end on November 1 and December 1, 2026 UTC. Each has 36 pulls per size
  band: 14 bot-first, 20 human-first and two censored. The driver maps
  the seed to a uint32, generates 16 initial PRs, and varies the mapping,
  timing distribution and tail cap. Quantiles use raw first responses.
  If a generated band is empty, its seed's equal-band error is `null`.
  Reference samples never delay offers.
- `explanation`: an in-process Watch acknowledges every tick or one credit
  every 20 ticks. The burst requests help on each initial PR in order,
  marks the first PR's check failed after one tick, then applies storm
  weather until tick eight. The driver requires a freeze, checks public
  stock reconstruction, and compares ordered actions and final counters
  across capture modes. `run` reports CPU microseconds per day separately
  from deterministic measurements; machine timings cannot replay exactly.
- `capacity`: [review-capacity study and reproduction steps](../review-capacity.md#reproduction-and-confirmation-proposal). This overrides
  the default town with six starting PRs, a repair sponsor and 1/2/4
  reviewers. The [external workload](../../scripts/extension-capacity-study.mjs)
  dispatches from the same five arrival batches in all 216 arms. `show`
  compares throttles with unbounded dispatch on the same route, unbounded
  mixed with human, and adjacent unbounded human intensities. The lowest
  intensity human arms compare runner counts to two, then reviewer counts
  to baseline. Use `contrast` on `unpack` rows for other matched edges.

Board-only runs resume a JSON checkpoint after the first tick and again at
each daily boundary. They compare work, decisions, the ledger, payroll,
queue and runner identities to the uninterrupted run. Production runs replay
from the beginning, not from the board save.

For these selectors `managedMerges` is required and may be less than
`merges`. `escapesPer100` and `affectedPer100` pool counts per 100 managed
merges. `show` includes raw denominators, contributing pair counts and
`null` for missing intervals. `references` can override the common
reference per arm; unmatched input schedules are not contrasted.
`cappedSeconds` and `cappedP90` charge the entire horizon to the unserved
starting cohort, including abandoned PRs. `servedP50`/`servedP90` exclude
them; `waiting` and `waitingAge` describe just the still-open remainder.
`verdict_` columns repeat those measurements for first human verdicts.
The delivery screen requires a favorable full interval, no fewer starting
completions, no worse capped p90 and no higher escape rate. Check each
question's other falsifiers separately. These screens neither establish
equivalence nor measure player comprehension.

## Developer flow and coordination

[Flow policies](2026-12-16-flow-policies.json) compares 23 arms on 16
matched seeds. See the [model, comparisons and limitations](../developer-flow.md)
before interpreting time in flow. Use `experiment: "flow"` to run this workload.
Earlier experiments on the random flow bonus describe a different engine.

## Quality, debt and test failures

[Quality path](2026-12-14-quality-path.json) compares eight policies on 48
fresh matched seeds (384 simulated weeks). Run `node scripts/experiments.mjs
show 2026-12-14-quality-path` for means and paired bootstrap intervals.
Use `experiment: "quality"` to repeat this design. The recorded revision
sampled defects per region. For the current contribution-level model, see
the [paired repair study](../repair-study.md); do not pool the runs.
Unlike the earlier workloads, all 20 initial PRs start **without** supplied
check results.
The ten developers can review, repair, code or delegate 24 issues over
five days. Review priority is 12. The reference has build and test on
`pull_request` and `push`, standard debt, 25% baseline flake probability
and no investigators. No arm starts with previous debt or a burst history.

**A red test is not a product defect.** In the reference, 778 PR test
attempts failed: 566 flakes, 55 broken test files and 157 runs reporting
behavioral findings. Tests with 90% reach and 90% assertion found more
problems: red attempts rose 6.09 percentage points (paired 95% interval
5.02 to 7.21), but escapes **fell** by 3.34 per 100 merges (2.30 to 4.46
fewer). Merges changed by -0.17 per week (-0.52 to +0.21). Don't reward
NPCs for a high pass rate or treat missing checks as passes.

Counts pool all 48 weeks. PR includes timed agent checks and reruns. Push
counts completed tests only; a new merge can supersede a pending run.
Escapes count individual defects; affected merges count each merge once.
Open PRs and pending defects are end-of-week totals. No issues remained
unsubmitted. Principal is mean outstanding remediation minutes per week.

| Single change | Principal | Red PR / tests | Red push / tests | Escapes / merges | Affected merges | Open PRs | Pending defects |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Reference | 144 | 778/2328 | 344/1095 | 53/1165 | 51 | 947 | 242 |
| Assign investigators | 151 | 903/2735 | 373/1180 | 55/1263 | 53 | 849 | 247 |
| No Actions | 177 | — | — | 106/1394 | 103 | 718 | 230 |
| Stronger tests | 144 | 947/2397 | 318/1087 | 14/1157 | 14 | 955 | 228 |
| Rapid implementation | 1278 | 826/2329 | 560/1047 | 53/1176 | 51 | 936 | 263 |
| Higher delegated quality | 147 | 737/2291 | 325/1113 | 43/1188 | 41 | 924 | 211 |
| Zero baseline flakes | 173 | 261/2319 | 69/1294 | 59/1379 | 58 | 733 | 227 |
| Debt disabled | 0 | 763/2327 | 297/1108 | 53/1171 | 51 | 941 | 243 |

**What changed and why:**

- `triage` is an explicitly assigned investigation playbook, not an engine
  retry switch. Its 95% `rerun` outcome led to 419 rerun requests that
  started. Weekly merges rose 2.04 (1.42 to 2.65) at 40.44 additional
  minutes of CI overhead. Escapes changed by -0.19 per 100 merges
  (-0.63 to +0.18); this does not establish equal quality.
- With `runs: []`, NPCs still reviewed code but tests found nothing.
  Merges rose by 4.77 per week and escapes rose by 3.05 per 100 merges
  (1.73 to 4.56). Neither test rate has a denominator in this arm.
- Raising the synthetic Copilot health distribution to mean 98, spread 2
  affected new delegated work, not existing grades. Region-weighted initial
  quality rose from 78.70 to 82.26. Initial defects fell from 428 to 365
  in 3,984 behaviors per arm. The archived model's `(100 - quality) / 200`
  probability per quiet region predicts 424.26 and 353.29 respectively
  conditional on sampled quality.
- Rapid work raised red push tests by 22.07 points (18.20 to 26.12).
  **Every red push was a flake** across these arms. A zero baseline still
  allowed debt-induced flakes. This workload incurred no interest on later
  edits; it measures debt's CI cost, not long-term repayment. Disabling
  debt left 53 escapes but changed the denominator by six merges.

These are exploratory, unadjusted intervals for one synthetic town, not
GitHub measurements. The model separates defect introduction, detection,
repair and escape. It does not infer production incidents from red builds
or estimate the current number of live defects from cumulative escapes.
For the exact denominators see the [playbook guide](../../skills/repotown/references/playbooks.md#flaky-tests-on-main).
Older records predate NPC-initiated reruns; reproduce them at their recorded
revisions rather than replacing their measurements.

## Explore developer and agent work

Both workflows run the production simulator on synthetic data. They compare
developers coding new issues themselves with developers who may also delegate.
Both start with agent-authored PRs. `calls` counts simulated calls, not real
agent sessions, completed tasks or human participants. Neither workflow
changes gameplay defaults.

**Human-directed:** In [NPC delegation experiment](../../.github/workflows/npc-experiment.yml),
choose a workload and review priority (5, 12 or 16) in **Run workflow**.
This read-only Action needs no inference. It publishes a paired summary and
a 30-day JSON artifact. To retain the record, put it in `spec/experiments/`,
run `show` and `replay`, then submit it for review. Locally, use a unique
alphanumeric batch name:

```sh
node scripts/explore-delegation.mjs trial1 slow-ci 12
```

Workloads start with one coin per review, 140 coins per week and 90%
reach and assertion for all test profiles unless overridden by the
[workload definition](../../scripts/explore-delegation.mjs).

### Agent-directed behavior exploration

[Explore NPC behavior](../../.github/workflows/npc-exploration.md) runs on
the default branch on Tuesdays at 06:23 UTC or on demand. It uses Copilot
inference to choose a hypothesis and interpret the evidence. It waits while
a previous result PR is open and serializes runs to protect shared memory.

The [runner](../../scripts/explore-behaviors.mjs) crosses ten workloads at
priority 12 with five single changes: focus chance 45% to 75%, recovery
10 to 0 minutes, age bonus after 12 to 4 hours, code pay 5 to 3 coins, or
repair pay 4 to 8 coins. A stable workload/change key identifies each of
the 50 comparisons. The runner excludes archived policy sets and keys in
`attempts.json` on the `memory/npc-exploration` repo-memory branch. Workflow
setup initializes missing history to `[]` and runs the planner before the
agent starts. The plan in `/tmp/gh-aw/agent/behavior-plan.json`
offers the untried combinations with the fewest prior attempts across
their workload and behavior. The agent picks one, states a prediction and
tests it once. When coverage is complete the workflow stops with `noop`.

Each attempt uses **128 matched seed blocks × four arms = 512 simulated
weeks**. Both teams run with usual and changed settings on every seed.
Subtract the change in developer-only merges from the change in mixed
merges to estimate whether delegation modifies the response. Resample
all four observations together. The nominal 95% bootstrap intervals are
exploratory: the power analysis below is not for these interactions.

The runner records the key and result ID before measuring and adds the
merge interaction on completion. A missing interaction means an unfinished
attempt, not zero. Memory survives a closed, unmerged PR and does not imply
successful replay or publication. Inspect failed runs before deliberately
removing a failed key from memory. After replay, the workflow proposes one
new `*-behavior-*.json` file in a draft PR, including negative or inconclusive
findings. Only the separate safe-output and repo-memory jobs publish changes.
Recompile workflow edits with `gh aw compile npc-exploration`.

**First offline run:** [Earlier review bonuses with two approvals](2026-12-14-behavior-two-reviewers-bonus4.json).
Moving the bonus from 12 hours to 4 was expected to clear more of the mixed
team's backlog. Instead, weekly merges changed by -0.02 for developers and
-0.01 for mixed teams. The interaction was +0.01 merges (paired 95% interval
-0.16 to +0.16). Mixed teams spent 4.33 more coins and waited 0.61 fewer
hours for first review, but still ended the week with about 36 open PRs.
The first scheduled run will skip this comparison based on the archive,
even with empty repo-memory.

### Statistical review and fixed sample plan

For the ten `2026-12-14-delegation-*-p12-confirm` experiments, fix priority
12, the ten named workloads, and 128 new seed pairs per workload **before**
examining results. Each workload uses a different prefix. Run every pair
once, without outcome-dependent stopping. The primary outcome is weekly
merges. Secondary outcomes, including escaped defects, are exploratory.
The design target is 80% power **per comparison** to reject zero when the
true difference is two merges (about 11% of developer-only pilot volume).
It is not 80% power to detect all ten effects simultaneously or to prove
that a difference exceeds two.

**Pilot.** The previous 21 records contained 1,656 simulated weeks but only
360 distinct seed names, not independent replications of one intervention.
Use `baseline` minus `noDelegation` in the [paired pilot](2026-12-14-paired.json):
16 differences, mean 8.19 and sample SD 4.07 merges. This estimates noise
under another policy, not the effect in this study. The one-sided normal
model 95% upper bound for SD is $4.07\sqrt{15/7.261}\approx5.85$, using the
lower 5% chi-square quantile with 15 degrees of freedom. Plan for SD 6.
This allowance does not guarantee that every workload has SD below 6.

**Proof sketch.** For seed $i$, subtract developer-only merges from mixed
team merges to get $D_i$. The unit is a pair, not a PR or tick. For
independent pairs, $\mathrm{Var}(\bar D)=\sigma_D^2/n$; the covariance of
the two arms is already included in $\sigma_D^2$. Under normal differences,
the standardized sample mean and scaled sample variance are independent
normal and chi-square variates, respectively. Thus under a true difference
$\delta$, the statistic has the distribution

$$
\frac{\bar D}{s_D/\sqrt n}
\sim \frac{Z + \sqrt n\,\delta/\sigma_D}{\sqrt{V/(n-1)}},
\qquad Z\sim N(0,1),\quad V\sim\chi^2_{n-1}.
$$

Allocate $0.05/10=0.005$ two-sided error per workload. By the union bound,
the chance of any false positive is at most $10(0.005)=0.05$ if each test
is calibrated, even if workloads are dependent. For $n=128$, use
$\bar D \pm 2.85690522\, s_D/\sqrt{128}$ (99.5% paired t intervals).
With discrete counts this is an approximation, not a distribution-free
guarantee. Report all ten results and inspect actual paired SDs.

**Power.** A normal approximation gives
$n \approx (2.807+0.842)^2(\sigma_D/\delta)^2$.
Integrating the two tails of the above noncentral t distribution beyond
the corresponding critical values at SD 6 and $|\delta|=2$ gives 9.5%
power at 24 pairs, 80.1% at 124 and 81.7% at 128. A one-merge difference
has only 17.1% power at 128 pairs and would require about 484 pairs for
80%. The earlier 24-pair studies are exploratory. The ten-test adjustment
does not cover future searches over all 30 settings or repeated weekly looks.

Reproduce the calculation in base R:

```r
power <- function(n, delta = 2, sd = 6) {
  df <- n - 1
  critical <- qt(1 - 0.05 / (2 * 10), df)
  lambda <- sqrt(n) * delta / sd
  pt(-critical, df, ncp = lambda) + pt(critical, df, ncp = lambda, lower.tail = FALSE)
}
power(c(24, 123, 124, 128))
power(c(128, 483, 484), delta = 1)
```

The generic `show` command reports unadjusted 95% bootstrap intervals.
For the primary comparison use `mergeInterval` in the exploration script.
For secondary escape rates, resample matched seeds and recompute pooled
ratios; inspect raw escapes, merges and pending defects together. Few
events cannot establish equivalent quality. This sample covers simulated
randomness in one town, not variation among human players or repositories.

### Delegation results

The ten runs used the plan frozen at `e6f168c`: 1,280 fresh pairs, or
2,560 simulated five-day weeks. Each week starts with ten developers,
20 PRs and 24 issues. Differences below are **mixed minus developers**
per week. SD is for paired merge differences. The 99.5% intervals apply
only to merges. The last two columns give total escaped defects / total
merges over all 128 weeks in each arm.

| Workload (raw record) | Extra merges | SD | 99.5% interval | Extra open PRs | Developers | Mixed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Standard](2026-12-14-delegation-standard-p12-confirm.json) | 6.17 | 2.73 | 5.48 to 6.86 | 2.66 | 52/2843 | 57/3633 |
| [80 coins](2026-12-14-delegation-constrained-p12-confirm.json) | 7.07 | 2.94 | 6.33 to 7.81 | 6.95 | 36/2097 | 50/3002 |
| [350 coins](2026-12-14-delegation-expanded-p12-confirm.json) | 6.52 | 2.81 | 5.81 to 7.23 | 2.20 | 44/2846 | 46/3681 |
| [Delayed reviewers](2026-12-14-delegation-delayed-p12-confirm.json) | 5.38 | 3.35 | 4.54 to 6.23 | 2.92 | 39/2508 | 49/3197 |
| [Slow, flaky CI](2026-12-14-delegation-slow-ci-p12-confirm.json) | 6.35 | 2.85 | 5.63 to 7.07 | 2.69 | 44/2797 | 54/3610 |
| [Two approvals](2026-12-14-delegation-two-reviewers-p12-confirm.json) | 0.69 | 1.95 | 0.19 to 1.18 | 10.78 | 8/952 | 4/1040 |
| [Fixed scope](2026-12-14-delegation-fixed-scope-p12-confirm.json) | 3.57 | 2.34 | 2.98 to 4.16 | 5.70 | 42/2619 | 53/3076 |
| [No meetings](2026-12-14-delegation-no-meetings-p12-confirm.json) | 4.14 | 2.68 | 3.46 to 4.82 | 4.37 | 45/2624 | 55/3154 |
| [60% conflict chance](2026-12-14-delegation-high-conflict-p12-confirm.json) | 5.29 | 2.77 | 4.59 to 5.99 | 4.10 | 33/2657 | 46/3334 |
| [No agent briefing](2026-12-14-delegation-no-briefing-p12-confirm.json) | 3.84 | 2.64 | 3.17 to 4.50 | 5.19 | 50/2810 | 51/3301 |

All paired SDs were below the planning value of 6. Nine intervals lie
entirely above two extra merges. **Two approvals** is the exception:
delegation produced 11.47 extra submissions but only 0.69 extra merges.
The other 10.78 PRs were still open at the end of the week. Test whether
limiting delegation when reviews back up helps before increasing agent use.

Even in the standard workload, merges rose from 22.21 to 28.38 but capped
time to first review for the original PRs grew by 4.47 hours. Pending
defects rose from 610 to 625 across the 128 weeks. The escape rate fell
from 1.83 to 1.57 per 100 merges despite more escapes in total. All ten
nominal 95% intervals for escape-rate differences include zero. This is
not evidence of equal quality; testing that would require a prespecified
acceptable margin and a separate sample calculation.

## Format v1

- `id` is the filename without `.json`, in `YYYY-MM-DD-slug` form.
  `question` describes the decision. Optional `finding` is interpretation,
  not input to the simulator.
- `version` is `1`. `commit` identifies the source revision for the
  simulation and `node` records the runtime. Defaults come from that
  revision of [`run`](../../scripts/playbook-study.mjs), including the
  synthetic town, meeting and five-day horizon.
- `policies` maps each arm name to its complete set of overrides to `run`.
  `reference` names the arm used by `show`. `seeds` is the ordered list of
  distinct seed strings shared by every arm.
- `measurements[arm][metric][i]` is the numeric observation for `seeds[i]`.
  Missing observations are `null`, never zero. Every arm has the same
  metrics and every column has the same length. `merges` and `escaped`
  are required nonnegative counts. Retain raw observations rather than
  rounded means, intervals, per-PR traces or duplicate derived escape rates.
- Optional `search` metadata preserves the original search objectives,
  evaluation order, frontiers and finalists. Replaying the training record
  checks the selected policies, not the search algorithm.

## 2026-12-14 collection

| Records | Purpose | Runs |
| --- | --- | ---: |
| [Paired study](2026-12-14-paired.json) | 14 scenarios on the same 16 seeds, including controls and budget stress | 224 |
| [Training](2026-12-14-search.json) and four `holdout-*` records | 15 distinct training policies, then eight finalists including baseline on four workloads | 376 |
| [Scheduled](2026-12-14-burst-scheduled.json) and [live](2026-12-14-burst-live.json) bursts | Six change-risk conditions after a seven-day warm-up | 192 |
| Three `followup-*` records | Separate priority, budget and coverage effects on 32 seeds per workload | 384 |
| `aging`, `briefing`, `conflicts`, `flakes`, `flow`, `meetings`, `priority`, `retention`, `setup`, `sharing` | Ten single-setting comparisons on 24 fresh seed pairs each | 480 |
| [Ten delegation comparisons](#delegation-results) | Optional delegation versus developer-only coding on 128 fresh seed pairs per workload | 2,560 |
| [Earlier review bonuses](2026-12-14-behavior-two-reviewers-bonus4.json) | Four-arm behavior interaction on 128 fresh seeds | 512 |
| [Quality path](2026-12-14-quality-path.json) | Actions, NPC reruns, debt, tests and delegated quality on 48 fresh seeds | 384 |

The 33 records contain 5,112 simulation rows but only 1,816 distinct seeds. Training
reuses the first eight paired seeds. Holdouts share eight other seeds
across workloads. The paired and search reports initially ran with local
changes on `67990d9`; their records point to `e537ff4`, the commit that
captured that study code. Burst rows were regenerated at `18ab586`.

The [burst study](../change-risk.md) compares **mean per-seed rates** and
uses separate controls for distributed regions and stronger tests. `show`
instead uses a common reference and **pooled counts** across seeds for
all records. Use `node scripts/playbook-study.mjs --bursts` for the
original analysis and per-episode details. The measurements here exclude
the warm-up and all measured merges in these runs are modeled.
