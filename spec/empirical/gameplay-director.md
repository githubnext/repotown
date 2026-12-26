# Gameplay director v1 · The Growing Organization

**Contract:** choose what to offer next, never how existing work turns out.
This is a curriculum controller, not the camera/story director. The fixed
[Orchestrator](gameplay-progression.md) mentor samples unlocked goals; the
[Dividend](organizational-leverage.md) shadow names a queue. Keep both fixed.
Reuse their seeded contributions, publication, [mastery](player-mastery.md)
and organizational observer. Only the synthetic Growing Organization level
and the [declared experiment](adaptive-director.md) install this controller.
Other worlds, live repositories, replay viewers and study templates don't opt in.

## Boundary and lifecycle

1. Prepare the fixed tape independently of the player. Start with the guide.
   At opening and each new day sample only arrived obligations, actual
   coverage and deliveries, visible queues, capacity, budget, debt and the
   **attempt's** evidence. No stored profile, private defects, future tape,
   message text or wall time. Unknown skill isn't failure. Independent
   evidence and assisted successes are distinct; a system delivery isn't
   personal skill. Never diagnose affect from silence.
2. Estimate demand pressure separately from demonstrated skill and the
   authored environment. Move at most one phase per sample, rate-limit the
   target, then filter and score. Show the objective, cost in work, alternatives,
   risk, recovery and reward before consent. Declining doesn't change a
   queue. Postponing pauses offers through tomorrow; it grants no consent.
3. Only an accepted adaptive offer can add a future batch of issue/PR
   pairs, via the same `publish` as baseline arrivals. Check safety again
   before publication. Score the actual named work, not unrelated merges.
   Keep unfinished work at cutoff. Never change an actor, review, test,
   policy, random stream, calibration, resource balance or existing item.
   A player-requested audit or runner expansion is a separate operation.
4. Keep the decision inputs, controller memory, stream key, ranking terms,
   exclusions, choice, response and application receipt. Replay the policy
   against frozen observations for debugging or one-step alternatives;
   a different **trajectory** requires rerunning the world. Stop with the
   attempt. No online fitting, engagement objective or offline optimization.

## Policy, defaults and replay

`public/gameplay-director.js` takes a plain observation, previous pace,
resolved config and the [catalog](../../src/engine/growing-organization.json).
The campaign adapter owns simulation subscriptions, consent and settlement.
`off` and `fixed` skip sampling; `fixed` locks the attempt. `shadow` records
decisions without offering them. `advisory` explains the recommended task
but doesn't offer it. `adaptive` exposes one expiring offer at a time.
Changing modes cancels pending work, not a published obligation. No treatment
is inferred from the player's save, a query parameter or a study seed.

Each signal saturates at 1. Pressure weights outstanding obligations / 8
(36%), review queue / max(2, residents) (18%), queued runs and red PRs / 3
(20%), fraction of budget spent (10%), debt minutes / 180 (8%) and fraction
unavailable (8%). Capacity averages availability, tested yield and repeated
independent services / 4. Skill strength uses the strongest confidence-weighted
personal dimension with independent success per skill, not system outcomes or
duplicate transfer observations. Competence saturates at two summed strengths.
Readiness discounts 55% competence and 45% capacity by current pressure.
For each candidate, readiness instead uses that candidate's observed skill
strength, blended toward its mastery target in proportion to missing
confidence, together with the same capacity and pressure. Unknown evidence
is not treated as failure. These are inspectable design assumptions, not
fitted probabilities. Frozen v1 decisions with the historical `stalledDays`
input retain their original calculation when replayed; new observations
carry the current `stalled` signal.

`challenge.config.pacing` may override `low` (0.32), `high` (0.55), `peak`
(0.72), `dwell` (one day), `recoveryDays` (two), `cooldown` (two), `rate`
(0.12 target units per day), `budget` (four publications), ranking `weights`
or `pressureWeights`. Pressure coefficients (`backlog`, `reviews`,
`infrastructure`, `scarcity`, `debt`, `unavailable`) are individually in
0–1 and not all zero. Overrides merge with the defaults above. Clamp the
weighted sum, without renormalizing, for both offers and publication
rechecks. See the [matched search](optimization.md).
Discovery → preparation → construction leads to increasing pressure or a
quiet reflection. Peak is optional. A credit stall, two reds, high pressure
or a missed contract calls for recovery. A current stall means an exhausted
budget or a factory stalled today, not the cumulative count of historical
stall days. Exit only below the low threshold
after the minimum stay. Reflection leads to preparation or expansion and
back to construction. Quiet phases suppress **offers**, not ordinary arrivals.
No obligation is removed to force the pressure signal down.

The target blends readiness (60%) and the requested challenge (40%;
relaxed 0.15, balanced 0.4, challenging 0.65, expert 0.9, custom 0–1).
Recovery and peak aim for zero. Reject loads more than 0.23 above target,
missing capabilities or prerequisites, high pressure, projected obligations
over ten, unsafe reserves, cooldowns, active contracts and insufficient time.
The weighted sum favors alignment, pacing and bottleneck impact (3 each),
learning, readiness, preference and novelty (2 each), recoverability (1).
`decide` accepts an alternative synchronous scorer over eligible candidates
for offline experiments; the engine has no learned policy. Break ties with
the recorded stream. A replacement request consumes today's retry, respects
topic cooldowns and cannot advance time or move the target.

Use `/director explain` for the last ranking, `/director history` for
adjustments, `/director dashboard` for day comparisons and `/director export`
to download the decision trace. From a built checkout run
`node scripts/adaptive-director.mjs repotown-director.json`. Each record
includes version, tick, seed, stream, observation, configuration, candidate
versions, scores or exclusion reasons, decision and any receipt. For a
one-step counterfactual call `decide(record.input, directorConfig({...record.config,
rate: 0.05}))` at the same revision. Do not interpret this as the subsequent
trajectory. Publication and later wins/misses are distinct events.

## Difficulty is a vector

Each field is an integer 0–3, increasing **challenge** (0 = no additional
requirement). Resolve named bases left to right, then overlay explicit
values including zero. Unsupported keys, cycles and out-of-range overrides
are errors. Demand and complexity describe new work. Other axes describe
selection conditions or objectives, not knobs to rewrite the simulation.
All fields contribute to the normalized challenge load. In particular a
harder reliability profile never increases the flake rate.

| Axis | Unit and interpretation of each higher band |
|---|---|
| demand | additional contributions in the batch, 0–3 |
| scarcity | reserve objective, 5 AI Credits per band |
| complexity | PR size tier: generated, 8, 25, 60 lines |
| concurrency | planned overlap: for nonzero bands, cap open PRs plus batch at roster plus band; penalize unavailable staff |
| uncertainty | contributor clarification: first band requires a reply |
| reliability | exposure to existing CI failures; compare red PRs and recovery |
| coordination | additional review/repair handoffs to supervise |
| autonomy | resident responsibility: manual, delegated, supervised, hands-off |
| trust | external contribution assurance: merge, review, test, hands-off verification |
| debt | remediation exposure in two-minute bands of outstanding principal |
| time | delivery window: 5, 4, 3, 2 simulated days |
| diagnosis | diagnostic scope: intake, PR, runner, cross-queue audit; reduce recoverability under backlog |
| severity | points at stake above the base one-point contract reward; no fines |
| governance | controls: none, reply, tested reply, hands-off tested reply |
| novelty | breadth of unfamiliar work; weight unseen topics more heavily |
| scale | minimum resident roster, one plus band |
| dependencies | linked obligations: label, add reply at 2, add review at 3; test requirement set separately |
| automation | required independent services: none, label, test, end-to-end |

## Research basis and limits

* [Hunicke & Chapman (2004), AI for Dynamic Difficulty Adjustment in Games](https://users.cs.northwestern.edu/~hunicke/pubs/Hamlet.pdf)
  models supply and demand under uncertainty. Here the reserve and queue
  determine whether to offer new demand; no invisible resource gifts.
* [Booth (2009), The AI Systems of Left 4 Dead](https://cdn.cloudflare.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)
  distinguishes build-up, sustained peak, fade and relaxation from changing
  enemy strength. Allow a low-load route past peak, and leave recovery quiet.
* [Xue et al. (2017)](https://doi.org/10.1145/3041021.3054170) optimize
  engagement. That is **not** our estimand. [Guo, Thawonmas & Ren (2024)](https://doi.org/10.1016/j.entcom.2024.100663)
  motivate considering design context rather than equating DDA with enjoyment.
* [Keller & Bless (2008)](https://doi.org/10.1177/0146167207310026)
  experimentally vary skill–demand compatibility. Use fit as a hypothesis,
  not a flow detector. [Ryan, Rigby & Przybylski (2006)](https://doi.org/10.1007/s11031-006-9051-8)
  motivate explicit choice, understandable competence feedback and handoff.
* [Wood, Bruner & Ross (1976)](https://doi.org/10.1111/j.1469-7610.1976.tb00381.x)
  and [Renkl et al. (2002)](https://doi.org/10.1080/00220970209599510)
  motivate contingent assistance and fading; test fading against static help,
  not a claim about transfer from video games.
* [Matiisen et al. (2017 preprint)](https://arxiv.org/abs/1707.00183)
  select practice through learning progress. Use observable handoffs and
  gaps instead of assuming a trained student model. [Yannakakis & Togelius
  (2011)](https://doi.org/10.1109/T-AFFC.2011.6) connect player modelling
  with procedural generation; limit generation to auditable templates.
* [Hespanha, Liberzon & Morse (2003)](https://doi.org/10.1016/S0005-1098%2802%2900241-8)
  motivate hysteretic switching. Deadbands, dwell times and budgets bound
  switching here; they are not a proof that an endogenous backlog stabilizes.
* [Hernandez et al. (2020)](https://arxiv.org/abs/2006.04419) target
  relationships between strategies through simulation optimization. Retain
  distinct strategies and compare their consequences; defer optimization.
