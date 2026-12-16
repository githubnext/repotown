# Repair workload: paired town experiments

Run from the checkout on Node 24+. These are headless **synthetic** towns,
not estimates of engineering productivity. No network, inference, browser
or build is required.

```sh
node --test test/repair-study.test.mjs
node scripts/repair-study.mjs --seeds 2 --markdown
node scripts/repair-study.mjs --seeds 32 --markdown
node scripts/repair-study.mjs --seeds 32 > repair-development.json
```

The two-seed smoke test is not evidence. Use `repair-development-*` for
exploration. After freezing the engine, interventions and endpoints, run
`node scripts/repair-study.mjs --panel validation --seeds 64 > repair-validation.json`
**once** on disjoint `repair-validation-*` seeds. Do not tune on, extend or
relabel a viewed validation panel. There is no empirical training dataset here.
Preserve the code revision with results; `dirty` flags uncommitted source
or script changes that the recorded HEAD alone cannot reproduce.

JSON includes Node, commit, ordered seeds, arm overrides, reference-first
panels, columnar per-seed measurements, means, distributions, contrasts,
interactions and checks. `--markdown` prints a shorter report of the same
design. The [experiment archive](experiments/README.md) uses another workload;
this runner reuses its measurement layout and `playbook-study.mjs` statistics,
not `experiments.mjs replay`. Never overwrite an archival run.

## Design

`scripts/repair-study.mjs` creates a fresh `RepoTown.createWorld` per arm
and seed, assigns real playbooks, and steps the simulation at 0.25 game
seconds per tick from Monday 09:00. No work is forced or drained after the
cutoff. Every arm starts with six matched UI PRs, one region each, alternating
authors Ada and Bea, identical IDs, two security priorities, four maintenance.
Baseline: 100 changed lines, initial quality 70/100, five calendar days,
no scheduled meetings or Actions, 500 weekly payroll coins, no random flakes,
immediate repair. Ada and Bea repair (skill 65/95, familiarity 65); three
other developers review (skill 85, familiarity 75). Review priority is 10.
Other timing, defect and repair settings use the engine defaults.

The **mixed** baseline adds 10 issues across four shared regions and CI;
all five people can implement, review and repair concurrently. Each arm has
its own queue and capacity. Both submission volume and the mix reaching review
can change under treatment. Policy comparisons use this contested workload,
not sums of isolated single-PR simulations.

| Panel | Matched change | Read alongside throughput and unfinished work |
| --- | --- | --- |
| A | 20 / 100 / 400 lines, quality fixed | Initial defects per PR, productive minutes and review passes |
| B | Quality 35 / 70 / 95, size fixed | Active minutes, escapes per 100 merges and merges |
| C | Lognormal sigma 0 / 1 / 1.5 | Zero-work share, skewness, P50/P90/P99, share of effort in the costliest fifth |
| D | Fixer skills 35/55, familiarity 10 alone, or skills 90/100 with familiarity 95 | Active vs elapsed minutes and regressions per revision |
| E | 15/30-minute base reviews (equal weights), reviewer skill 40, thoroughness 0% or 180%, or CI enabled separately | Review minutes, discoveries, escapes, downstream work |
| F | Mixed, immediate vs deferred × zero vs four daily 15-minute interruptions | Flow recovery, queue wait, merges. Compare against one 60-minute meeting to hold scheduled time fixed |
| G | Mixed, 12 days, rewrite policy; repair quality 35/95 × review thoroughness 35/100% | Merged fraction, revisions, abandonment. Only linked work is replaceable; no forced abandonment |
| H | 19 days, 30 issues, shared components; three prior refactoring vs rapid merges on the same four regions | Initial and final debt, interest, implementation and repair minutes **and** submissions |
| I | Mixed with agent instead of human repair; independently double speed or cost, lower quality to 40 or coverage to 40% | Human/agent minutes, review pressure, escapes, simulated token cost and clean deliveries |
| J | Mixed immediate, deferred, batched, senior escalation and adaptive | Ada's completed jobs and clean authored merges, team merges, escalation and capacity share |

Additional panels disable initial defect production, double density,
flatten the size exponent to 0.45 at 400 lines, increase the quality exponent
to 2 at quality 35, disable resumption delay during interruptions and remove
the debt multiplier on intrinsic repair work. The latter does **not** remove
implementation interest or CI overhead. Zero sigma leaves category differences
intact. The interactions are interruption effects under deferred minus
immediate scheduling, and stronger repair effects under standard minus
low detection. A follow-up compares agent-only repair with an explicit
`agentEligible: false` deferred human fallback at 40% coverage over 19 days.

## Provisional development results

[Paired primary measurements](repair-study/2026-12-16-development.json)
come from 42 arms × 32 seeds (`repair-development-0` through `-31`, Node
26.15.0, working tree based on `75c50cd`). These are exploratory **pre-commit**
observations, not holdout results. The JSON contains arm overrides, panels
and one array per retained metric in seed order. Compare against a fresh
`repair-development.json` from the command above without replacing the record:

```sh
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { observations } from "./scripts/repair-study.mjs";
import run from "./repair-development.json" with { type: "json" };
import saved from "./spec/repair-study/2026-12-16-development.json" with { type: "json" };
for (const key of ["seeds", "arms", "panels", "measurements"])
  assert.deepEqual(observations(run)[key], saved[key]);
JS
```

Paired treatment minus reference, 95% bootstrap intervals in brackets.
Minutes below are sums across PRs in one town, not minutes per PR.

| Panel | Development result |
| --- | --- |
| A | Initial defects per PR averaged 0.34, 1.20 and 3.96 at 20, 100 and 400 lines. Large vs control: +113.6 [65.2, 160.4] active minutes but **not** more completed reviews (−0.41 [−1.22, 0.38]); 3.81 of six PRs were still open. |
| B | Quality 35 vs 70: +93.2 [52.2, 132.1] active minutes, +42.1 [25.7, 58.4] escapes per 100 merges and −2.09 [−2.56, −1.66] merges. Quality 95 saved 106.8 [77.9, 140.8] active minutes. |
| C | Of 176 merged control PRs, 54.5% had zero productive repair time. P50/P90/P99 were 0/61.5/217.5 minutes; skewness 3.17. Among the 80 positive cases the costliest fifth accounted for 70.2%, below the 83% for a different unit in the NASA study. |
| D | Novices: +81.7 [55.6, 113.9] active vs +3,303 [2,132, 4,460] elapsed minutes and +0.038 [0.019, 0.058] regressions/revision. Lower familiarity alone added 13.1 [8.5, 18.5] active minutes. |
| E | Thorough review found 1.47 [1.06, 1.94] more defects and reduced escapes by 18.0 [12.7, 23.7] per 100 merges **while adding** 55.8 [21.4, 92.8] active minutes. Blind review eliminated repairs, not defects. |
| F | Four interruptions vs none: +105 [7, 209] flow minutes and −3.66 [−4.28, −3.06] merges. Four vs one at equal scheduled time: −2.28 [−2.91, −1.72] merges. |
| G | Quality 95 vs 35 on repair: −11.19 [−13.47, −9.13] revisions and +6.1 [3.7, 9.0] percentage points merged. The abandonment effect was inconclusive (−0.06 [−0.16, 0]). |
| H | Starting with 360 vs zero principal minutes added 2,558 [2,124, 3,023] active repair minutes. Submitted implementation minutes **fell** by 854 [535, 1,231] alongside 4.69 [3.88, 5.59] fewer submissions. Removing only the repair debt multiplier gave no clear saving (+46 [−255, 338]). |
| I | Agents replaced 159 [112, 215] human repair minutes with 280 [208, 367] agent minutes and added 304 [169, 431] review minutes. Clean merges rose 1.84 [1.22, 2.50]; escapes per 100 merges were inconclusive (+0.84 [−5.21, 5.88]). Doubling agent cost doubled measured cost without changing throughput. |
| J | Relative to immediate repair, deferred, batched and senior policies added 1.81 [1.09, 2.59], 1.75 [1.00, 2.59] and 1.88 [1.16, 2.69] merges. Ada completed 0.81 [0.25, 1.38] fewer jobs under senior escalation; deferred repair added 5,329 [4,095, 6,537] queue minutes. |

All structural checks passed; no world errors. Six towns recorded **no
merge by day five**: large and poor seeds 7 and 23, flatter seed 24 and
dense seed 7. Replaying those same arms with `run(seed, {...arm, days: 19})`
yielded five or six merges each. There was also a policy stall: at 40%
coverage, agent-only towns still had 109 queued PRs in total by day 19.
The explicit fallback cleared all those queues, adding 2.84 [2.44, 3.28]
clean merges per town at the cost of 215 [99, 387] human repair minutes.
The agent-only arms do not silently assign uncovered work to developers.

## Runtime and memory

On Node 26.15.0, run `npm run --silent perf -- --seed 42 --repos 10 --playbooks mixed`
three times sequentially per revision. These measurements compare `75c50cd`
with the repair working tree on that base, before integration of NPC claim
broadcasts. Each run covers 30 simulated days, 60 residents including
managers, four policies and one client. Values are medians of run-level
measurements with the range in parentheses; server steps are daily batches
across all repositories, not individual ticks.

| Measurement | Base | With repairs |
| --- | ---: | ---: |
| Server step P50 (ms) | 140 (132–153) | 168 (151–174) |
| Server step P95 (ms) | 228 (198–262) | 217 (212–244) |
| Wall time (s) | 3.85 (3.57–3.88) | 4.11 (3.95–4.55) |
| Peak process RSS (MiB) | 241 (238–244) | 203 (201–216) |

Median server steps took about 20% longer. The P95 ranges overlap. The
same input produced 328 vs 278 repairs and 214 vs 312 merges, so this
measures total simulation cost, not isolated sampler overhead. Fewer merged
buildings can also lower process RSS; this is not a per-defect memory saving.
With `--repos 100`, one repair run (600 residents, 3,060 repairs, 2,085
merges) took 65.9 seconds and peaked at 518 MiB. Daily server step P50/P95
were 2.59/3.85 seconds. This is a headless capacity probe, not a WebGL
frame-rate guarantee or a comparison against a 100-repository baseline.

## Estimands and interpretation

- Each seed is one independent replication, paired by name in every arm.
  Report absolute effect sizes in natural units: treatment minus reference
  with percentile 95% intervals from 1,000 resamples of **whole paired
  seed blocks**. Use complete pairs for conditional outcomes. Recompute
  escapes per 100 merges from pooled counts on each draw. Missing exposure is
  not zero; an interval is omitted if any bootstrap draw has no denominator.
  Separate arm means need not subtract to a complete-pair effect. Intervals
  capture simulation variation, not uncertainty about parameters. Contrasts
  are exploratory without multiplicity correction.
- Except ratios and per-PR distributions, measurements are **town totals**
  through the cutoff. Initial defects exclude regressions. Intrinsic minutes
  include latent work; completed baseline work can include repeated attempts.
  Active minutes come from productive repair clocks, **not** PR timestamps.
  Flow, waiting, review, CI and elapsed repair spans are separate clocks;
  spans can overlap and must not be added. `repairShare` is productive human
  repair minutes divided by scheduled town developer minutes, counted once.
  Implementation minutes cover submitted work, not unfinished issues or
  historical labor on supplied PRs.
- A clean merge (zero escaped defects) counts as one unit of delivered value,
  not a monetary estimate. Token and payroll costs are reported separately.
  Completed jobs include reviews and retries: more activity need not yield
  more value. A clean PR attributed to Ada may include contributions by others.
- All-PR nearest-rank quantiles include partial work. For zero-rework
  frequency use **merged** PRs; open requests can still accumulate work.
  `zeroReworkShare` averages town fractions; `mergedActiveMinutes.zeroShare`
  pools merged PRs. `positiveMergedMinutes` excludes zeros. These conditional
  distributions can hide long, unfinished or abandoned repairs; check open,
  queued and abandoned counts. PRs are not independent confidence samples.
  P99 and skewness are particularly unstable in small samples.
- Compare shapes, not fitted constants, against [the evidence review](repair-research.md).
  Unchanged submissions and extreme revisions coexist, but changed lines
  include new implementation. The NASA study's costliest fifth accounted for
  83% of implementation effort **per failure report**, not per PR. Compare
  that concentration descriptively with `positiveMergedMinutes.topFifthShare`;
  neither a match nor a difference validates an active-minute conversion.
  Revisions, comment-resolution iterations and review passes are not synonyms.
- The CLI reports aggregate size and quality gradients, zero-density
  ablation, mixed zero/positive work, right skew, agent use and initial debt
  separation. With at least 32 seeds it exits nonzero **after printing**
  if these checks fail. Individual PRs need not follow an ordering. Keep
  contrary or null contrasts: greater review effort can expose more work and
  fewer escapes can simply reflect fewer merges. An expensive repair still
  in the queue can lower measured active minutes. No policy is required to win.
