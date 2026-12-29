# Repair workload: paired town experiments

Run from the checkout on Node 26.15.1+. These are headless **synthetic** towns,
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
to 2 at quality 35, disable the checkpoint's context-decay discount
(`checkpointPercent: 0`, not free resumption) and remove
the debt multiplier on intrinsic repair work. The latter does **not** remove
implementation interest or CI overhead. Zero sigma leaves category differences
intact. The interactions are interruption effects under deferred minus
immediate scheduling, and stronger repair effects under standard minus
low detection. A follow-up compares agent-only repair with an explicit
`agentEligible: false` deferred human fallback at 40% coverage over 19 days.

## Development replay (2026-12-28)

The [current measurements](repair-study/2026-12-28-development.json)
use the same 42 arms and 32 development seeds at `84e69f2c` on Node
26.15.1. All seven structural checks held, but the measurements changed.
These paired differences describe the updated simulator, not a validation
panel or an attribution of drift to any one feature.

| Treatment vs reference | Current mean difference [95% bootstrap interval] |
| --- | ---: |
| 400 vs 100 lines | +260.2 [168.4, 350.2] active repair minutes |
| Quality 35 vs 70 | −1.25 [−1.72, −0.75] merges |
| Four daily interruptions vs none | −1.72 [−2.44, −1.03] merges |
| Four vs one at equal scheduled time | −0.44 [−1.00, 0.16] merges |
| Agent vs human repair in mixed work | +0.50 [−0.13, 1.09] clean merges |

Interruptions still reduced delivery compared with no interruptions, but
the equal-time contrast does not isolate a clear frequency effect. Agent
repair cost an additional 149,381 tokens per town on average without a
clear clean-merge gain.

## Historical development results

[Paired primary measurements](repair-study/2026-12-16-task-flow.json)
come from 42 arms × 32 seeds (`repair-development-0` through `-31`, Node
26.15.0, clean revision `6d34a0a`). These are exploratory observations,
not holdout results. The [earlier run](repair-study/2026-12-16-development.json)
predates task-specific flow and uses a different recovery ablation. Do not
pool the two runs. The JSON contains arm overrides, panels
and one array per retained metric in seed order. Compare the **2026-12-28** record against a fresh
`repair-development.json` from the command above without replacing the record:

```sh
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { observations } from "./scripts/repair-study.mjs";
import run from "./repair-development.json" with { type: "json" };
import saved from "./spec/repair-study/2026-12-28-development.json" with { type: "json" };
for (const key of ["seeds", "arms", "panels", "measurements"])
  assert.deepEqual(observations(run)[key], saved[key]);
JS
```

Paired treatment minus reference, 95% bootstrap intervals in brackets.
Minutes below are sums across PRs in one town, not minutes per PR.

| Panel | Development result |
| --- | --- |
| A | Initial defects per PR averaged 0.34, 1.20 and 3.96 at 20, 100 and 400 lines. Large vs control: +209.7 [129.1, 289.7] active minutes but no clear difference in completed reviews (+0.16 [−0.69, 0.97]); 3.34 of six PRs were still open. |
| B | Quality 35 vs 70: +135.0 [75.8, 194.7] active minutes, +47.9 [35.6, 60.5] escapes per 100 merges and −1.41 [−1.94, −0.91] merges. Quality 95 saved 190.5 [136.7, 246.6] active minutes. |
| C | Of 173 merged control PRs, 54.3% had zero productive repair time. P50/P90/P99 were 0/73.4/327.2 minutes; skewness 3.36. Among the 79 positive cases the costliest fifth accounted for 69.4%, below the 83% for a different unit in the NASA study. |
| D | Novices: +107.4 [61.8, 150.8] active vs +2,771 [1,786, 3,783] elapsed minutes and +0.030 [0.013, 0.049] regressions/revision. Lower familiarity alone added 20.3 [11.4, 30.7] active minutes. |
| E | Thorough review found 1.28 [0.88, 1.72] more defects and reduced escapes by 15.7 [10.3, 21.9] per 100 merges **while adding** 87.2 [38.5, 139.8] active minutes. Blind review eliminated repairs, not defects. |
| F | Four interruptions vs none: +9.4 [−5.3, 24.3] minutes acquiring or recovering repair flow and −1.22 [−1.69, −0.78] merges. Four vs one at equal scheduled time: −0.25 [−0.81, 0.25] merges. Removing checkpoint protection added 4.0 [1.1, 7.3] flow-acquisition minutes without a clear change in throughput. |
| G | Quality 95 vs 35 on repair: −12.94 [−15.94, −9.91] revisions and +8.1 [5.3, 11.3] percentage points merged. The abandonment effect was inconclusive (−0.03 [−0.09, 0]). |
| H | Starting with 360 vs zero principal minutes added 3,218 [2,720, 3,706] active repair minutes. Submitted implementation minutes **fell** by 1,327 [735, 1,877] alongside 4.47 [3.41, 5.59] fewer submissions. Removing only the repair debt multiplier gave no clear saving (+150 [−390, 684]). |
| I | Agents replaced 272 [191, 369] human repair minutes with 301 [227, 375] agent minutes and added 244 [67, 413] review minutes. Clean merges rose 1.16 [0.66, 1.66]; escapes per 100 merges were inconclusive (−2.63 [−7.69, 2.46]). Doubling agent cost doubled measured cost without changing throughput. |
| J | Relative to immediate repair, deferred, batched and senior policies added 0.78 [0.22, 1.41], 0.81 [0.28, 1.44] and 0.84 [0.34, 1.47] merges. Under deferral Ada completed 0.72 [0.06, 1.31] fewer jobs and team repair queues accumulated 6,854 [5,558, 8,341] extra waiting minutes. |

All structural checks passed; no world errors. One town recorded **no
merge by day five**: large seed 7. Replaying it with `run(seed, {...arm, days: 19})`
yielded six merges. There was also a policy stall: at 40%
coverage, agent-only towns still had 116 queued PRs in total by day 19.
The explicit fallback cleared all those queues, adding 3.13 [2.53, 3.72]
clean merges per town at the cost of 367 [181, 630] human repair minutes.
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

With task-specific flow at `6d34a0a`, one `--repos 100` run (600 residents,
2,441 repairs, 2,635 merges) took 43.0 seconds and peaked at 526 MiB.
Daily server step P50/P95 were 1.66/2.38 seconds. This is a headless capacity probe, not a WebGL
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
