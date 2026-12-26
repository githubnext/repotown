# Does learning within a town improve transfer? (ODD, Phase 8)

## Overview

**Purpose and patterns.** Test the prespecified disjoint sliding-window
LinUCB treatment against default, Phase 6 static, Phase 7 global robust and
the same learner with updates disabled. A gain over a losing comparator
alone is insufficient. Look for positive held-out paired score differences
against *each*, including frozen, and check tail losses. Do not deploy.

**Entities, state and scales.** Extend the [robust design](robust-optimization.md)
without replacing its [synthetic players](../../public/cracktro/studies/adaptive-players.js)
or [production worker](../../public/cracktro/studies/rollout.js). One Growing
Organization lasts 14 days of 600 frames; one service lasts 192 quarter-hours.
One study controller per run; the town and its residents keep their own state.

**Scheduling.** Choose pacing before the normal morning ranking on days
1–13. A player may decline; accepted work must still pass tomorrow's capacity
check. Average the next two morning progress signals, credited before the
next choice; truncate day 13 to one signal and use normal pacing on day 14.
For services choose every 16 ticks before new requests. Do not replace a
stage or emergency in flight. Only delivered batches generated within the
epoch count at its end. Late or lost batches are censored; no observations
means no reward, not success. Stop at the normal horizon, retaining backlog
and censored delivery latency in the original terminal grade.

## Design concepts

**Decisions and emergence.** [Adapters](../../public/online-benchmarks.js)
project only observed competence, capacity, pressure and recent contract
outcome, or traffic, error fraction, inverse square root of one plus traffic,
incident and queue. Both include an intercept. Coach slows pacing, favors
alignment and learning, and keeps hints available on request after initial
success. Stretch favors novel, consequential challenges only with capacity
and low pressure. Neither accepts work. Services can watch a 10% canary for
two batches; with enough evidence and compatibility they can guard with
5% then 25% exposure, four batches each and 5% rollback, or enable rollback
alone after errors or an incident. Existing gates, freezes and responders
still decide whether a change takes effect. No fault labels, latent skill,
future demand, scenario identifiers or final grades enter learning.

## Details

**Initialization.** Use the existing starting town and base release, no
warm-up. [Recipe](../../public/cracktro/studies/online.json) crosses fresh
population and environment streams within each replicate. Run independent
cold learners on development cells. Pool learned samples ordered by feedback
time then recipe order, retaining the last 64. Copy that snapshot into
each new validation and held-out trial, never carrying updates across
cells. Frozen still chooses contextually with identical random streams,
but does not fit. No validation selection, early stops or retries for losses.

**Inputs.** All workloads and effects are synthetic assumptions. Explorer
learns under front-loaded demand or different runner capacity, Specialist
faces early replies, Manager faces late arrivals or a one-runner surge.
Service training varies volume and staffing, validation has dependency
faults, held-out includes Rush, Archive and a solo operator with increased
dependency failure probability at tick 96. The midpoint is a diagnostic
landmark, not a claim that every scenario shifts then. Fix Phase 6 rate
0.04 and Phase 7 rate 0.04/budget 2; both deployment winners are the same
5% rollback vector, so run it once. Use unchanged terminal objectives.

**Submodels.** [Policy](../../src/engine/online-policy.js) uses an identity
ridge prior, unit optimism and at most four deviations from greedy per
trial. Alternative baselines: 15% epsilon-greedy, UCB with untried arms
first, and Gaussian Thompson sampling (prior mean and SD 0.5, observation
SD 0.5). Thompson draws uniformly from 64 seeded posterior winners;
propensities condition on that proposal pool. Singleton menus abstain and
do not train. The window counts received, learnable rewards, not clock time.
Proxy rewards are clipped to [0,1]: morning 0.45 plus 0.1 per new qualified
or automated completion and signed contract outcome, plus 0.8 times change
in competence, less 0.05 per additional remaining item and 0.1 times
pressure. Service 1 less four times reported error fraction, 0.08 per
queued job, 0.1 for an incident and 0.04 per operational hour or rework
event. Overlapping windows are local credit heuristics, not causal effects.

[Analysis](../../public/optimization-online.js): equal scenario mass, 2,000
paired whole-replicate bootstrap draws, marginal 95% intervals, no
simultaneous inference. Generalization gap is held-out minus validation
gain over default. Downside is lower-quarter mean score change. Regret is
best matched fixed total proxy reward minus realized total on common
observed epochs (can be negative). Efficiency is mean of observed rewards
in the first four epochs; stability is fraction of adjacent repeated
choices. Adaptation counts epochs from the landmark through two consecutive
rewards at least as good as default. Recovery counts epochs from first
post-landmark reward below 0.4 to return to at least 0.4. Report conditional
times with counts; no event or no recovery is not zero time. Fixed arms
log their constant configuration, not individual rollout gate commands.

## Reproduce

```sh
npm run build
node scripts/study.mjs optimize online-director --jobs 2 > director.json
node scripts/study.mjs optimize online-rollout --jobs 2 > rollout.json
node scripts/study.mjs optimize --replay director.json --case 116
node scripts/study.mjs optimize --replay rollout.json --case 204
```

Use [Studies](https://githubnext.github.io/repotown/studies.html#optimize)
or **Optimization dashboard** on the [adaptive players slide](https://githubnext.github.io/repotown/cracktro/#com-adaptive-players).
Predict whether continuing to learn beats freezing before inspecting a
case. The adjacent live town illustrates the mechanism, not the sample.

## Evidence and limitations

**No demonstrated generalization benefit from online updates.** On fresh
seeds, continuing to fit tied frozen director scores on every held-out
pair. On services it underperformed the shared static/robust winner.
Keep the defaults. These synthetic runs do not measure human learning
or predict losses in a real service.

| Online minus comparator | Director, 8 blocks × 2 scenarios | Deployment, 12 blocks × 3 scenarios |
| --- | ---: | ---: |
| Default | +0.0083 [−0.0231, +0.0580] | −2.141 [−3.278, −1.054] |
| Static | +0.0083 [−0.0231, +0.0580] | −1.962 [−3.182, −0.813] |
| Global robust | +0.0083 [−0.0231, +0.0580] | −1.962 [−3.182, −0.813] |
| Frozen learner | 0 [0, 0] | −0.891 [−1.898, +0.019] |

Validation gains over default were +0.0248 and −1.687; transfer gaps
were −0.0164 and −0.454. The worst quarter of held-out changes averaged
−0.0477 and −7.677. The conditional and cohort variants from Phase 7
were not refit or compared; the comparator is its frozen global policy.

- [Director archive](optimization/v1/online-director.json): against default,
  average qualified work rose 0.0625, unfinished work fell 0.0625, learning
  fell 0.00104, and suitable offers, automation and sustainability tied.
  Late Surge lost 0.0159 versus the fixed comparators; Scarce gained 0.0325.
  Case 116 lowers learning from 0.06174 to 0.05618. Six of 16 pairs lost.
- [Deployment archive](optimization/v1/online-rollout.json): against the
  5% rule, Rush gained 1.663, Archive lost 0.719 and Degraded lost 6.830.
  Against default, 1,743 fewer failed requests and 324 fewer simulated
  cost units came with 4.065 extra hours latency, 18.67 less delivered
  value and 3.17 more queued objectives on average. Case 204 cut failures
  from 18,510 to 15,046 but left 18 objectives unfinished. A guard choice
  at tick 16 was followed by nine busy epochs. Local proxy regret averaged
  −0.066 despite lower terminal utility: optimizing reported batches and
  queue snapshots need not maximize value delivered by the deadline.

Online mean first-four rewards were 0.501 and 0.689; adjacent choices
repeated 80% and 68% of the time, including forced continuations.
14/16 director and 32/36 service trials met the adaptation criterion,
in 2.50 and 2.91 epochs on average. Of the 9 and 27 that crossed below
0.4, only 2 and 22 recovered before cutoff. Short windows, shared shocks,
small samples and censoring limit inference. A stable choice need not be
a good one. The other algorithms are executable baselines, not additional
held-out contestants.

Cost on one shared Linux host, Node 26.13.1, three workers per benchmark,
both running concurrently: 124 director trials (1,041,600 frames) took
72.9 s wall / 91.8 s user + system CPU; 208 production trials (39,936
ticks) took 24.5 s wall / 22.9 s CPU. Times include worker startup and
analysis, exclude build, replay and browser work, and are not benchmarks
of host performance. The archives record the build base plus a source
digest; rerun with `--replay` without `--case` to check all observations
and estimates independently of host provenance. Retire these seeds.

## Research and method choices

- Auer, Cesa-Bianchi & Fischer (2002), [Finite-time Analysis of the
  Multiarmed Bandit Problem](https://doi.org/10.1023/A:1013689704352),
  *Machine Learning* 47:235–256. UCB trades empirical payoff against
  sample scarcity; epsilon-greedy is a simpler randomized comparison.
- Thompson (1933), [On the Likelihood that One Unknown Probability Exceeds
  Another in View of the Evidence of Two Samples](https://doi.org/10.1093/biomet/25.3-4.285),
  *Biometrika* 25:285–294. Posterior sampling motivates the Gaussian
  implementation here, not an exact model of the bounded rewards.
- Li, Chu, Langford & Schapire (2010), [A Contextual-Bandit Approach to
  Personalized News Article Recommendation](https://doi.org/10.1145/1772690.1772758),
  WWW, 661–670. Per-action uncertainty depends on observed context,
  not only the number of choices.
- Garivier & Moulines (2011), [On Upper-Confidence Bound Policies for
  Switching Bandit Problems](https://doi.org/10.1007/978-3-642-24412-4_16),
  ALT, LNCS 6925:174–188. Forgetting trades stale evidence for variance.
  Here actions affect future observations, unlike exogenous switching arms.
- Joulani, György & Szepesvári (2013), [Online Learning under Delayed
  Feedback](https://proceedings.mlr.press/v28/joulani13.html), ICML,
  PMLR 28(3):1453–1461. Separate decision and feedback clocks; pending
  observations are not negative rewards.
- Wu, Shariff, Lattimore & Szepesvári (2016), [Conservative Bandits](https://proceedings.mlr.press/v48/wu16.html),
  ICML, PMLR 48:1254–1262. Eligibility and a hard exploration cap restrict
  interventions but do **not** guarantee a uniform reward floor.
- Graves, Bellemare, Menick, Munos & Kavukcuoglu (2017), [Automated Curriculum
  Learning for Neural Networks](https://proceedings.mlr.press/v70/graves17a.html),
  ICML, PMLR 70:1311–1320. Reward observable progress rather than task
  difficulty alone; the synthetic player's hidden skill is evaluation-only.
- Dudík, Langford & Li (2011), [Doubly Robust Policy Evaluation and
  Learning](https://arxiv.org/abs/1103.4601), ICML, 1097–1104. Propensities
  support audits but deterministic choices lack overlap and the state
  evolves under treatment. Use paired simulator reruns, not an off-policy
  value claim from unsupported actions.
