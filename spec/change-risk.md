# Change risk in RepoTown

**Experimental simulation, not a calibrated predictor.** Can a team ship the same scope
with fewer escaped defects by spreading work across regions instead of
repeatedly changing the same one? Compare that intervention with investing
in tests or review. The first changes what gets introduced; the others
change what gets caught. Measure delivery alongside both.

## What the research supports

| Evidence | Implication for the simulation |
| --- | --- |
| Nagappan and Ball, [Relative code churn](https://www.microsoft.com/en-us/research/publication/use-of-relative-code-churn-measures-to-predict-system-defect-density/) (2005). On Windows Server 2003, churn relative to size and time predicted defect density better than absolute churn. The reported 89% accuracy classified binaries. | Compare activity with a region's own history. RepoTown has no reliable pre-change lines of code per region; touch frequency is a proxy, not relative line churn. |
| Nagappan et al., [Change bursts](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/bursts.pdf) (2010). Concentrated changes predicted failure-prone components well on Vista, much less reliably on Eclipse. | Start with a temporary burst signal rather than making frequently used code permanently risky. |
| Bird, Nagappan et al., [Code ownership](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/bird2011dtm.pdf) (2011). Binaries with more minor contributors had more failures in Vista and Windows 7, controlling for other metrics. | Study component familiarity separately. A component-level association does not justify penalizing a newcomer, an agent, or a contributor's identity. |
| Nagappan, Ball and Zeller, [Mining metrics](https://www.microsoft.com/en-us/research/publication/mining-metrics-to-predict-component-failures/). Across five Microsoft systems, no complexity metric set was universally best. | Validate on later periods and on different repositories before sharing parameters. |
| Complementary change-level evidence: Kamei et al., [Just-in-time quality assurance](https://posl.ait.kyushu-u.ac.jp/~kamei/publications/Kamei_TSE2013.pdf) (2013), six open-source and five commercial projects. Change diffusion mattered, but predicting defects and maximizing discoveries per unit of review effort were different tasks. | Keep breadth as exposure and measure review effort separately. A commit is not necessarily a PR. |

These are predictive associations, not experiments showing that slowing
merges prevents bugs. A burst can also be a response to an earlier bug.
The proposed mapping from component history to **new latent defects** is
a gameplay hypothesis. No reported classifier accuracy is a defect rate.

## How burst history changes defect counts

The [playbook simulation](../src/engine/playbooks/simulation.js) freezes
history for each `(repository, domain, region)` when a PR opens, **before**
review enrollment. The [quality model](../src/engine/playbooks/quality.js)
uses the average burst score across those regions, not an independent
defect draw per region. Changed lines already measure exposure.

1. Record one touch per distinct path when a pull merges, whether managed
   or not, at the existing `mergeFiles` transition. Use simulated time.
   Exclude revisions, retries, closed-unmerged heads and imported historical
   merges without observed times. Never count the current change in its
   own history.
2. At opening time `t`, count touches in `[t-1 day, t)` as `recent` and
   `[t-7 days, t-1 day)` as `prior`. Exclude all simultaneous merges,
   regardless of event order. Use zero burst until the repository has
   seven observed days or if `recent < 2`. Otherwise compute:

   ```text
   expected = prior / 6
   burst = clamp((recent - expected) / (expected + 2), 0, 1)
   ```

   Two touches after six quiet days score 1. Two after twelve earlier
   touches score 0. Steady activity is not a burst.
3. For `S` changed lines and contribution quality `Q` on a 0–100 scale,
   scale the mean count before sampling:

   ```text
   base = defectDensity * (S / 100)^sizeExponent * (1 - Q / 100)^qualityExponent
   lambda = base * 2^(strength * meanBurst)
   ```

   `strength = game.simulation.burstStrengthPercent / 100`. Use `0` as
   control, `0.5` (default) and `1` as sensitivity arms.
   These settings, windows and smoothing are illustrative, not fitted.
   The strongest arm at most doubles the mean, not the probability.
   Zero lines or perfect quality still gives zero defects.
4. Sample once for the initial PR and once per submitted repair using
   only the patch's changed lines and the fixer's contribution quality,
   never the PR's updated quality. Reuse the frozen history and preserve
   surviving defects. An external replacement retires the old episode and
   takes a new snapshot. Persist the observation
   start, rolling seven-day touch history and frozen scores with the board;
   prune expired touches, not snapshots. Restore without replaying merges.

The chance of at least one initial defect is `1 - exp(-lambda)` for
Poisson, or `1 - (1 + lambda/k)^(-k)` for positive dispersion `k`.
The 64-ID lifetime cap truncates counts, not the initial chance of zero.
With [default repair parameters](../skills/repotown/references/playbooks.md#repair-parameters),
100 lines and Q=80, four quiet regions give a mean of 0.8 before truncation
and a **55.07%** chance of at least one defect. At strength 1, one region
with burst 1 and three quiet regions give **61.38%**; four regions with
burst 1 give **79.81%**. These are not escape probabilities.

A green check may miss a defect; a flaky red check need not indicate one.
At merge, surviving maintainability defects can add debt and functional
escapes can lower [deployment quality](production-model.md). Neither forces
an incident. A player can see "2 merges here in the last day; none in the
previous 6" and choose another region or request review. Ground truth is
for [simulation diagnostics](../skills/repotown/references/contributes.md#inspect-simulated-pr-repairs),
not playbook decisions.

## Measure and challenge the model

Run `node scripts/playbook-study.mjs --bursts` for the experiment.
Its five-day run would never leave cold start. Warm up for seven simulated
days with identical control traffic, then fork each seed for five workdays.
Use identical incoming work, IDs, staffing and rule IDs. First replay a
fixed merge schedule to isolate introduction. Then allow review, repair
and merge timing to feed back into history. Compare concentrated vs
distributed paths at equal breadth, then vary test reach or reviewer
capacity separately. Report paired differences and 95% bootstrap intervals
over seeds, not individual defects.

The script replays identical warm-up traffic for each arm: two unmanaged
merges per domain twelve hours before measurement, no carryover PRs.
`scheduled` externally merges 20 PRs after one tick, regardless of checks,
to isolate introduction. `live` starts with the same PRs and 24 issues
and lets the normal workflow decide when to merge. Each distributed PR
or issue uses disjoint region names. Compare each layout with its own
zero-strength control to isolate the history effect. Stronger tests
are compared with full strength at ordinary coverage.

**Historical results (per-region model, `c2f4900`).** These results predate
the contribution-level count model above. Across 16 synthetic seeds, half
strength raised the initially defective share on the fixed schedule by
5.63 percentage points (95% paired bootstrap
interval 3.44 to 8.13); full strength raised it by 10.63 points. Distributed
scope showed no change against its control. With live scheduling, half
strength added 1.79 escaped defects per 100 modeled merges on average,
with 0.13 fewer merges per run. At full strength, stronger tests reduced
escapes by 6.29 per 100 and merges by 0.50 per run. These intervals describe
seed variation, not uncertainty about the real-world effect of churn.

| Question | Measurement |
| --- | --- |
| Are changes riskier? | For episodes first produced during measurement, log initial region count, burst, predicted probability and whether any initial defect occurred, before CI. Compare by breadth and Q band. Count regressions per revision separately. |
| What did the team catch? | Use ledger `test`, `review`, `removed` and `failed` deltas. Report repairs and reviews per merge, plus pending and withdrawn stock at the end. |
| What shipped? | At retirement count **managed merges with at least one surviving defect / managed merges**. Separately report `100 * escaped / managed merges` (defects, possibly over 100) and `knownEscaped`. Count managed merges explicitly; `stats.merges` can include unmodeled pulls. Report no rate for zero denominators. |
| Did delivery stall? | Show total merges, open PRs, unsubmitted work and collisions. Separate warm-up carryover from newly opened cohorts. Do not classify unresolved PRs as clean. |

Check both existing per-category ledger identities after each transition.
Require exact control replay, including save/restore across window boundaries,
isolation between repositories and domains, and unchanged tickets on rerun.
On fixed inputs stronger tests must not change initial defects. On a live
schedule fewer escapes with fewer merges is a tradeoff, not a win by itself.

**Industry calibration requires an independent outcome.** For example,
define a positive as a merged PR linked by triage to a confirmed regression
within 30 days of merge. Exclude immature follow-up and distinguish unknown
attribution from negatives. Reconstruct features only from history available
at opening. Compare scope-only and scope-plus-burst predictions on later
cohorts and held-out repositories using calibration by risk band, Brier
score and recall at fixed review effort. Compare that label only to a
matching simulated post-merge discovery process, not directly to latent
bugs or all escapes. Without discovery data, introduction and detection
rates cannot be identified separately from reported bugs alone.

Keep the baseline if burst adds no reproducible predictive value. Test
ownership concentration as a separate addition only where prior contribution
history is reliable. Until calibrated, publish scenario differences, not
industry rates or developer rankings.
