# Player mastery: synthetic validation (ODD)

[Catalog](https://githubnext.github.io/repotown/studies.html#player-mastery) ·
[Replay seed 101](https://githubnext.github.io/repotown/cracktro/#com-player-mastery) ·
[Measurement model](player-mastery.md)

## Overview

**Purpose and patterns.** Does a trace of classification decisions distinguish
independent execution from following hints and running a successful system?
Reject the measurement design if repeated incorrect edits increase confidence,
the automation-only arm earns independent intake credit, a hint leaks to
another opportunity, or an improving player never recovers. Compare day-one
and terminal estimates, transfer, recovery, confidence, and sensitivity to
evidence weights. This tests attribution and convergence under scripted
behavior, not whether the game teaches humans.

**Entities, state and scales.** One synthetic [orchestrator](gameplay-progression.md)
town per arm and seed. A simulated operator, review/repair residents, CI and
Issues workflows act on the original campaign queue. The independent observer
keeps an empty in-memory ledger per run. A day is 600 ticks (20 game seconds).

**Processes and scheduling.** Generate all arrivals before any decision.
The controller publishes at day boundaries. Starting at tick 1, the player
takes at most one action every 90–112 ticks (same seeded jitter across arms).
The engine dispatches queued events, advances workflows and residents and
notifies step listeners. Observe after each day; stop exactly at day 14 without
draining queues. Count uncompleted arrivals, including missing replies, and
report AI Credits spent. The slide's Step and Finish controls rerun the first
seed; Reset discards workers and the live expert town.

## Design concepts

**Decisions and emergence.** Policies inspect public entities, not future
requests, estimates or hidden defects. Novice alternates two wrong labels on
the guide and stalls. Improving makes one wrong edit, corrects it, then acts
manually like Experienced. Hint-dependent asks for help on each classification
but reviews manually. Automation-dependent starts setup immediately; Expert
orchestrator first completes the personal handoff. Both assign review and
repair, install CI and labeling, then add replies when demanded. Merges,
checks, failed deliveries, actual output mixes and resulting evidence emerge
from the engine. In particular an operator who skips the handoff may leave
the original request unclassified.

## Details

**Initialization.** Use the [recipe](../../public/cracktro/studies/player-mastery.json):
six arms × eight matched seeds 101–108, initial guide issue/PR, 180 credits,
no assignments, no warm-up. One independent arrival stream per seed, one
decision stream keyed by seed. Fixed panel, no early stopping or exclusions.
Reject incomplete/duplicate arms, different tapes or missed cutoffs. Report
paired mean differences with observed min–max across seeds, not a population
confidence interval. Use a serial run for the refresh.

**Inputs.** All choices and weights are illustrative. No empirical traces,
saved profiles or intervention. `estimate` and `earlyEstimate` are rounded
percentages for manual intake at the cutoff and through day one respectively;
−1 is missing, excluded from score contrasts. `confidence` is a rounded
observation index. `system` counts retained non-player outcomes, including
failures. `difficultyDelta` is the terminal estimate minus a rescore with all
retained difficulty weights set to easy, in percentage points (zero if no
evidence). This isolates estimator sensitivity, not a harder environment.

**Submodels.** The [worker](../../public/cracktro/studies/player-mastery.js)
uses [the same policies as Explore](../../public/cracktro/studies/balance-town.js),
the [campaign observer](../../public/orchestrator.js) and
[estimator](../../public/mastery.js). Later requests require any label;
transfer is to new domains of a similar task, not semantic understanding.
No retention, independent diagnosis test or individual differences are modeled.

```sh
npm run build
node scripts/study.mjs run player-mastery --jobs 1 > mastery.jsonl
node scripts/player-mastery.mjs mastery.jsonl
node scripts/study.mjs --preview player-mastery
```

## Recorded comparison

All 48 trials reached day 14 under [measurement v2](gameplay-balance.md)
on engine `84e69f2cb2f0`, Node 26.15.1. Workload tapes matched within seed.
Adding two ledger observations preserved every original field in the serial
rerun. The [earlier comparison](https://github.com/githubnext/repotown/blob/84e69f2cb2f0/spec/empirical/player-mastery-study.md)
checked one versus four workers. Means of worker observations
are rounded to two decimals. No observation is not a zero estimate.

| Learner | Intake estimate %, day 1 → 14 | Confidence % | Unaided / hinted wins | Transfers | System observations | Unfinished | AI Credits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Novice | 40 → 40 | 25 | 0 / 0 | 0 | 0 | 14 | 0 |
| Improving | 52 → 98.88 | 78.88 | 10.13 / 0 | 6.25 | 0 | 0 | 0 |
| Experienced | 60 → 99 | 77.25 | 10.13 / 0 | 6.25 | 0 | 0 | 0 |
| Hint-dependent | 55 → 91.63 | 77.25 | 0 / 10.13 | 0 | 0 | 0 | 0 |
| Automation-dependent | Unobserved | 0 | 0 / 0 | 0 | 32.38 | 4.38 | 45.83 |
| Expert orchestrator | 60 → 60 | 25 | 1 / 0 | 0 | 31.25 | 3.63 | 45.56 |

Repeated errors yielded exactly one novice observation on every seed.
Improving recovered once per seed; the experienced minus improving gap
shrank from 8 points to 0.13 (range 0–1). Experienced minus hinted was
7.38 points (6–9) and 6.25 transfers (5–7), despite identical confidence.
That high hinted estimate is why the stage also requires independent wins.
Relative to all-easy rescoring, experienced estimates gained 4.39 points
(3.70–5.47), hinted 9.02 (8.76–9.75). Saturation is rapid on this easy task.

Both automated arms earned a policy adaptation on each seed; neither earned
manual transfer. Expert minus dependent unfinished work was −0.75 (−1 to 0)
at −0.27 credits (−11.29 to 6.84). These ranges do not establish dominance.
On seed 101 the expert town finished with one manual classification, 28
system observations, two unfinished contributions and 51.83 credits spent.

**New ledger observations, same design.** Automation-dependent averaged
9.63 qualified deliveries (complete with a tested head) despite no observed
personal intake skill. Expert averaged 9.38: paired difference −0.25
(−1 to 0). The expert's manual opening counts as complete but untested.
Pairs lacking required intake (`incompleteIntake`, including open PRs)
averaged 3.88 and 3.00 respectively. The three successful manual strategies
all completed 14 with zero qualified: none installs testing. This distinguishes
test coverage from classification success, not correct from defective code.

The browser test checks all six displayed worker rows against Node and the
live town's clock and spend, then resets without touching a sentinel profile.
