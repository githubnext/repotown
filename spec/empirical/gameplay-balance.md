# From Contributor to Orchestrator: gameplay balance ODD

**Question.** Can a player hand off review and automate issue intake without
just moving the bottleneck? Fewer player operations **per completed contribution**
is the primary prediction. Less delivery, failed checks, stranded work, more
resident effort and AI Credits are counterevidence or costs, not engagement.
Do not tune the empirical model to make an arm win.

[Play the challenge](https://githubnext.github.io/repotown/?level=orchestrator) ·
[Compare the arms](https://githubnext.github.io/repotown/studies.html#gameplay-balance) ·
[Design, evidence and follow-ups](gameplay-progression.md). Use the corresponding
loopback paths with `npm start` to check an unpublished revision.

**Entities and scale.** One synthetic repository, four residents, one
documentation issue with a community PR, and a stream of issue/PR pairs.
One study step is one game day (20 seconds, 600 ticks). Start with no
assignments or workflows. No warm-up, drain or external services.

**Schedule.** Use the [same campaign](../../src/engine/levels.contributes.json)
as `?level=orchestrator`. Record normal engine events and inject only new
community work, never decisions. Each arm handles the opening pair by hand.
At scheduled decision times a synthetic player can take one action. The board
owns shifts, eligibility, votes, CI, rework and merges. Deliveries, not queued
outputs, count. At day 14 drain the final tick's events and stop, including
unfinished attempts. From day 6 contributors ask for an acknowledgement as
well as a label. This is a disclosed change in requirements, not an outage.

**Decisions and emergence.** Manual labels, acknowledges when requested,
approves and merges. Delegated assigns review and repair, retaining intake.
Automated adds PR tests and an Issues workflow, then extends it to acknowledge
contributors. Compare policies as bundles, not isolated causal effects of CI.
The manual policy is a volume-oriented baseline, not a human assessing code.
Reviewers can request changes, failed checks can stay red, parcels can fail,
and weekends can strand work. An idle player does not get an automatic team.

**Initialization and inputs.** Use the [recipe](../../public/cracktro/studies/gameplay-balance.json)
unchanged, all three arms, seeds 101–116. The one-seed demonstration is
illustrative. Sizes, arrival cadence, budget, player attention and thresholds
are pedagogical. Generate the workload before play with a separate keyed
stream; the decision schedule and engine draws cannot change it. The fixed
challenge and scientific runs have no adaptive interventions.

**Submodels.** The [worker](../../public/cracktro/studies/gameplay-balance.js),
[policy](../../public/cracktro/studies/balance-town.js), Explore and
[Cracktro](https://githubnext.github.io/repotown/cracktro/#com-gameplay-balance)
share the world, not a queue approximation. The existing playbook defect
model only observes enrolled changes; do **not** interpret unmeasured manual
defects as zero. Delivery here is a merged contribution with its required
intake, not deployed value or a judgment that a label/comment was useful.

**TRACE and analysis plan.** Reject duplicates, missing/extra rows, mismatched
workloads or cutoffs. Retain the complete ordered JSONL, report raw per-arm
distributions and paired differences against Manual. Resample whole seeds
2,000 times with `gameplay-pairs-v1` for descriptive 95% percentile intervals.
Report no-delivery seeds; never divide by zero or silently drop failures.
Stop at the fixed panel, not significance. No human time or enjoyment is
imputed from action counts.

```sh
npm run build
node scripts/study.mjs run gameplay-balance --jobs 1 > balance.jsonl
node scripts/gameplay-balance.mjs balance.jsonl
node scripts/study.mjs --preview gameplay-balance
```

The analysis script runs in a source checkout. Keep the commit, Node version,
recipe, flags and JSONL together. The registered panel uses a 90-tick minimum
decision delay plus uniform integer jitter from zero to strictly less than a
quarter of the delay. Each player has a separate stream keyed by `player` and
seed. Engine randomness still depends on which actions are taken. For an
exploratory sensitivity check, change only the decision delay, not the town:

```sh
node scripts/gameplay-balance.mjs --delay 240 --run --jobs 1 > scarce.jsonl
node scripts/gameplay-balance.mjs --delay 240 scarce.jsonl
```

## Measurement v2 (Node 26.15.1, 16 paired seeds per panel)

Rerun on engine `84e69f2cb2f0` with one worker. All 96 trials reached
day 14. The table reproduces the [previous v2 means](https://github.com/githubnext/repotown/blob/84e69f2cb2f0/spec/empirical/gameplay-balance.md)
at the precision shown. Means per town, **not** human observations. Each town received 14 pairs.
Operations include setup and changes to playbooks and workflows. One API
assignment can cover several developers; these are not clicks or minutes.
Both challenges use the [same ledger and execution rules](organizational-leverage.md#evidence-and-handoffs).
Compare only rows with the same `measurementVersion`. The unversioned
[v1 baseline](https://github.com/githubnext/repotown/blob/64e5c88d10722471de4c054f8454249d450b351e/spec/empirical/gameplay-balance.md)
was rerun at that revision with the same Node version, recipes and delays.

| Delay (ticks) | Approach | Merged | Completed | Operations | Operations / completed | AI Credits spent |
|---:|---|---:|---:|---:|---:|---:|
| 90 | Manual | 14 | 14 | 50 | 3.57 | 0 |
| 90 | Delegated | 13.56 | 13.56 | 26 | 1.92 | 0 |
| 90 | Automated | 13.44 | 10.13 | 8 | 0.80 | 44.28 |
| 240 | Manual | 9 | 9 | 31.75 | 3.53 | 0 |
| 240 | Delegated | 13.69 | 12.88 | 25.19 | 1.96 | 0 |
| 240 | Automated | 13.38 | 8.19 | 8 | 0.99 | 37.38 |

At 90 ticks Automated saved **2.77 operations per completed pair** vs
Manual (paired 95% interval 2.71–2.82) but completed **3.88 fewer pairs**
(3.25–4.56). It finished 8–12, spent 33.83–58.04 credits, averaged 2
failed agent runs and fully recovered 1.56 of 2.31 failed PRs per town.
On average 2.19 fixes were verified, 0.13 failures remained unresolved,
3.38 pairs lacked intake and 9.13 were qualified.
Resident review effort averaged 162,934 simulated seconds vs 172,499 for
Delegated; Manual has no instrumented resident effort. Inspect Automated
seed 116: five agent failures and eight completions. Its one failed PR
passed after repair but did not complete intake. At 240 ticks, delegation gained 3.88 completions over
Manual (3.50–4.25); Automated gained 4.38 merges (4.06–4.63) but **not**
more complete intake. Neither panel had a zero-delivery trial.

**New breakdown, same trials.** `mergedWithoutIntake` subtracts completed
from merged, so it excludes open PRs that also lack intake. Automated left
3.31 of 3.88 unfinished pairs already merged at 90 ticks and 5.19 of 5.81
at 240. Delegated left 0 and 0.81 respectively; Manual left 0 at either
delay. The slower Automated policy delivered 7.19 qualified pairs and
fully recovered 1.00 per town. An autonomy win does not clear this backlog.

**Historical v1 → v2 comparison (not the current rerun).** All 96 workload tapes matched between revisions.
Only Automated changed on shared endpoints. At 90 ticks completions fell
from 11.125 to 10.125 on average (seeds 101, 102, 104, 105, 109, 110,
113, 115); 103, 106 and 108 also changed on recovery, costs or workflow
outcomes. At 240 ticks completions fell from 8.5 to 8.1875 (101, 103,
113, 115); additional affected seeds were 104, 105, 107, 108, 109 and
112. The first reply-demanding job can already be queued when the policy
is edited. It no longer gains a reply retroactively. This also changes
which outputs consume adoption draws and thus later run costs and failures.
Merges and review seconds did not change. Full recoveries fell from 2 to
1.5625 and 1.625 to 0.9375: a tested team merge alone no longer suffices.
Delivery and operations-per-completion rankings and all wins were unchanged.

Only Automated attempts the autonomous objective (16/16 wins in each panel).
The controls cannot win it by construction. This is **not** an unbiased
win-rate comparison. Lean staffing, separate factories, and a mid-round
workflow revision each clear the campaign on seed 101 in `test/levels.test.mjs`.
No single approach leads on delivery, player operations and cost. The fixed
policy does not backfill missed intake. A win with unfinished work is a reason
to study exception handling, not evidence that the town sustains itself forever.

## Graders

All use observable synthetic outcomes. Inspect individual rows first; use
the complete matched panel for inference, never one replay. A zero denominator
is missing, not zero or a pass. Distributions include counts and missingness.
Intervals use only pairs defined on both sides, and require at least two.
These are design diagnostics, not estimates of human learning or enjoyment.

| Measure | Calculation, units and direction | Example and limitation |
|---|---|---|
| Delivery | Completed / arrived, 0–1, higher | 14/14 vs 8/14. No assessment of reply quality. |
| Player leverage | Successful operations / completed, nonnegative, lower at comparable delivery | 8/13 vs 50/14. Zero deliveries flags a stall, not infinite savings. |
| Progression | Earned / defined roles, 0–1, higher | Six vs two roles. Not a validated ability scale. |
| Automation reliability | 1 − failed agent runs / runs, 0–1, higher | All runs succeed vs all fail. A successful run can still miss a delivery. |
| Technical recovery | Failed PRs with a verified repair / distinct failed PRs, 0–1, higher | A repaired, tested PR awaiting a reply counts here. A passing rerun alone is not a repair. |
| Recoverability | Previously failed PRs now qualified / distinct failed PRs, 0–1, higher | Requires current intake and a tested merge. Censored at day 14. |
| Autonomy | Best uninterrupted qualifying delivery count, nonnegative | Two or more vs one. A long idle period alone never scores. |

`balanceWarnings` reports seeds with no delivery, free runs, no leverage,
less delivery or no observed recovery. A warning asks for investigation;
it is not an instruction to force equal outcomes. The two delay panels
provide a check against extrapolating dominance from one workload.

**Historical v1 runtime check.** macOS arm64, Node 26.15.1, single process, `balanceTown(101)`
and Automated at delay 90. Time just 8,400 `world.step()` calls using
`performance.now()`, alternating off/shadow order for 24 pairs; discard
four warm-up pairs. Median 38.12/37.25 ms, p95 41.41/39.93 ms; paired median
−0.77 ms. No detectable slowdown here; not a speedup claim, browser frame
budget or a measurement of the full controller vs no controller. The browser
tests exercise reduced motion, accessible named controls, the scorecard and
the same three worker rows through day 14 and reset.
