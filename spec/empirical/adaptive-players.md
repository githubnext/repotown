# Learning to hand off work · adaptive-players ODD

## Overview

**Purpose and patterns.** Does practice plus strategy adaptation increase
tested delivery over a frozen player? Does optional work change that contrast?
More automation without more verified work, or more unfinished obligations,
counts against a general improvement. Neither persistence nor challenge fit
measures human enjoyment.

**Entities, state and scales.** One [Growing Organization](gameplay-director.md)
town per trial: four residents, one runner, 240 AI Credits, a synthetic player
and either fixed arrivals or an adaptive director. Separate the player's
private six-skill vector, public actions and consequences, and the attempt's
[mastery estimates](player-mastery.md). Only observed evidence and town
conditions reach the director. No personal saves.

**Scheduling.** Start with the guide; advance fourteen 600-tick days, no
warmup or drain. At a boundary close the ledger, settle contracts, publish
fixed arrivals, recheck consented work and sample the director. Record the
closed day's outcomes before responding to the new offer. Attention visits
use the existing organizational policy's jitter. Observe past consequences,
audit exceptions or independent service, then try the next eligible action.
For example, assigning a reviewer is not practice credit until the reviewer
lands a change. A failed run without a fallback can leave intake unfinished
even after a merge. Count that obligation at cutoff.

## Design concepts

**Decisions and emergence.** Named population streams perturb initial skills
and traits by up to five percentage points. Named player draws by tick govern
retry, execution, assistance and consent. Habitual manual intake can raise
automation preference above 0.55. Successful outputs move trust 8% toward
one, exceptions move it 35% toward zero. Low trust encourages intervention;
high trust delays manual fallback and may suppress audits. Only player
commands install policies, adjust outputs or cover misses. Fixed players use
the same initial draws and decision rules without updating skills or traits.
The old [static policies](organizational-leverage.md) remain available.

## Details

**Initialization.** Cross one stratified population draw (seed 53; Explorer,
Specialist, Manager) with environment seeds 101–104 and both binary factors:
learning on/off and director adaptive/fixed. All 48 trials use the same
fixed tape within environment; extra accepted work is treatment. Pair within
player and environment, average profile differences within environment,
then bootstrap whole environments 2,000 times with a separate analysis seed.
No optimization, early stopping or selection. Inference is conditional on
this small synthetic panel, not a sample of people.

**Inputs.** All [profiles](../../public/cracktro/studies/player-profiles.json),
thresholds, weights and costs are pedagogical, not fitted to human data.
See the [recipe](../../public/cracktro/studies/adaptive-players.json),
[worker](../../public/cracktro/studies/adaptive-players.js) and
[interactive replay](https://githubnext.github.io/repotown/cracktro/#com-adaptive-players)
(Explorer, seed 101, fixed director, day 14). The demonstration is one pair.

**Submodels.** [Practice](../../public/cracktro/studies/population.js)
closes a fraction of each skill's remaining gap: rate times 1 for execution,
0.5 assisted, 0.65 for audited failures, 0.7 delegation, 0.8 configuration
or 0.9 supervision. The [adapter](../../public/cracktro/studies/population-town.js)
consumes distinct personal evidence; automated output alone never teaches.
Grades are mean latent gain, mean absolute error over observed personal
dimensions (exclude duplicate recovery/transfer), strategy changes, share
of completions with factory intake, and one minus absolute offer-target
error against that skill **at offer time**, evaluated offline. Missing
denominators are −1, excluded from contrasts. Sustainability requires 80%
completion, some tested output, positive wallet, no stalled days and no
unresolved check failures. Report operations, spend and remaining work.
Dependence is exposure, not a causal outage estimate.

```sh
npm run build
node scripts/study.mjs run adaptive-players --jobs 4 > /tmp/players.jsonl
node scripts/adaptive-players.mjs /tmp/players.jsonl
```

### Replay and reuse

Keep the source revision, recipe and ordered JSONL or Studies **Download
results** JSON. `traceGzip` is base64 gzip JSON: a versioned profile draw,
skill updates, strategy changes, action attempts, personal and system
evidence, daily trajectory and nested director trace with measurement v2.
The analyzer checks consent and safety, reruns each world to the same
cutoff and rejects changed traces, workloads, grades or missing pairs.
Short Studies selections use the normal campaign boundary: the trajectory
shows closed days, while the current snapshot includes next-day arrivals
if sampled before the final cutoff.

For another frozen panel, import `evaluatePopulation` from
[`scripts/adaptive-players.mjs`](../../scripts/adaptive-players.mjs):

```js
const { design, rows, objectives, contrasts } = await evaluatePopulation({
  playerSeeds: [71, 72], seeds: [201, 202, 203], jobs: 4,
});
```

Each player seed draws all three profiles. `objectives` preserves one
vector of means per player and treatment; `contrasts` reports matched
differences, pair and environment counts and percentile intervals.
`analyzePopulation(rows, design)` also accepts a selected subset; an
unavailable contrast is null. The interface does not rank, search or fit.

### Development panel

One and four jobs produced byte-identical ordered records. Full-world replay
reproduced all 48 trials. Mean differences across the four environments
(95% environment bootstrap intervals for verified deliveries; analysis
seed `player-environments-v1`):

| Treatment minus control | Verified | Unfinished | AI Credits | Operations |
|---|---:|---:|---:|---:|
| Learning − static, fixed | +0.50 [−0.33, 1.17] | −0.50 | +9.91 | −0.50 |
| Learning − static, adaptive | +0.92 [0.33, 1.50] | −0.92 | +10.43 | +1.42 |
| Adaptive − fixed, static | +0.25 [0.08, 0.33] | +0.42 | +0.10 | +3.25 |
| Adaptive − fixed, learning | +0.67 [0.33, 1.00] | 0.00 | +0.62 | +5.17 |

The seed-101 Explorer illustrates why the averages are insufficient:
learning produced four hands-off deliveries instead of zero but verified
eight requests instead of ten, leaving three unfinished instead of one.
The Specialist can land work manually without a tested head. The available
practice opportunities and calibration coverage therefore differ by player.
Only four environments were sampled; intervals are descriptive and do not
establish transfer, causal benefits of individual learning channels or a
preferred policy.

**Research basis.** [Corbett & Anderson (1994)](https://doi.org/10.1007/BF01099821)
motivate separating skill state from evidence; the bounded gap rule is not
Bayesian knowledge tracing. [Lee & See (2004)](https://doi.org/10.1518/hfes.46.1.50_30392)
motivate distinguishing trust from reliance, not these numerical parameters.
See also the [director bibliography](gameplay-director.md#research-basis-and-limits)
and [ODD protocol](studies.md).
