# Native adoption: what can this grid identify?

**The empirical answer is abstention.** The [Studies adapter](../../src/studies/adoption-fit.mjs)
reuses [enterprise inference](../../scripts/empirical/inference.mjs) on a
finite native grid. It can recover distinguishable *synthetic* settings,
not infer a workplace's latent defects, reviewer labor or clean delivery
from ordinary GitHub activity. Completion is not a validation decision.

## Inputs and split

Use the `grid-*` points from the [calibration panels](../../src/studies/adoption-calibration.mjs)
only. Pass the flat, audited `adoptionObservation` receipts from Studies
(`JSON.parse(trial.state.evidence)`), not scalar transport values, filtered
successful tasks, capacity interventions or historical panels. Require all
14 points × eight arms × eight seeds = 896 cells with matched inputs, natural
testing, labor, verification demand and defect lineage. This is a reduction,
not a new simulation runner.

```js
const empirical = adoptionFit(rows); // status: "abstain", population: []
const demo = adoptionFit(rows, { synthetic: { agentHazard: 1, minutes: 15 } });
```

| Seeds | Arms | Use |
| --- | --- | --- |
| 830001–830002 | A–D | Common simulator panel for prior checks, screening, history, ABC and posterior checks |
| 830003–830004 | A–D | Independent synthetic observations at the preselected point |
| 830001–830004 | E–H | Quarantined; never tune with development staffing outcomes |
| 830101–830102 | A–H | Frozen population's staffing forecasts |
| 830103–830104 | A–H | Independent synthetic staffing observations at the same target point |

Use both seeds in each panel, including zero activity. The demo is **in
grid and in model**, but does not replay the observed noise as the simulator
noise. Two towns per role cannot establish coverage, predictive validity
or practical identifiability. Do not choose a target or retune the design
after inspecting the intervention.

## Prior and measurement boundary

The [literature register](../agent-adoption-mechanisms.json) gives source
IDs, populations, units and limitations. Literature informs which scenarios
to keep plausible, not their numerical probabilities. The independent
design weights below are assumptions, not measured bounds or correlations.

* **`agentHazard`** scales the initial sponsored count intensity relative
  to the sponsor at matched craft, not the historical engine blend.
  [Conflicting directions](adoption-defect-evidence.md) motivate equal
  mass below, at and above parity, uniform within each group: weights
  `2,2,4,1,1,1,1` on `0.5,0.75,1,1.25,1.5,2,2.5`. `patchdiff-2025`
  and `post-merge-2026` condition on selected patches and do not count
  distinct initial faults on all attempts.
* **`minutes`** assigns equal mass to 15 and 30. This changes perceived
  cost and, on fixed routes, quoted inspection per size unit. As the
  [review evidence](adoption-literature.md#coding-agent-adoption) explains,
  reluctance to delegate, session length and time to first feedback
  (`delegation-2026`, `review-assistance-2024`, `sadowski-2018-google-code-review`)
  measure different quantities. None identifies that joint intervention.

The synthetic likelihood-free comparison uses the **pull-request** boundary:
`arrivals` counts submitted PRs (`submissions`), not incoming issues;
`throughput` counts **all** `merges`, not clean merges. Average A–D within
each seed for each four-day count. These two marginal distributions are
the entire fit lens. They discard arm interactions and cross-outcome
dependence. No empirical target, proxy translation or alternative objective
is accepted. Empirical transfer would need a matched observation process,
independent exposure and service measurements, and blinded fault lineage
including rejected and unfinished work.

## Reduction and interpretation

1. Prior predictive checks weight every point by its design mass and
   seeds equally. Morris uses 12 paired trajectories with a half-quantile
   step on the two physical axes. A repeated cell is not another town.
   Sensitivity is not identification.
2. Collapse settings with identical sorted per-objective samples on the
   simulator panel. Only the resulting **response class** enters inference.
   The prior is the sum of its members' masses. An alias keeps conditional
   prior odds even if its unseen staffing predictions differ. A single
   response class gives `unsupported` unless history is already empty.
3. One 24-stratum Latin hypercube covers every integer mass unit; check
   class coverage explicitly. History matching retains settings within
   three standard deviations for both means. Variances in squared counts
   are 0.25 observation, 1 structural, the sample variance across towns
   and zero emulator. These are prespecified stress allowances, not fitted
   errors. Each class keeps both discrepancies, components and reasons.
   `empty` means no class survived; never relax the cutoff or return the
   nearest setting.
4. The enterprise ABC-SMC proposal mixes retained classes with the full
   prior. Distance is the maximum marginal Wasserstein-1 discrepancy in
   counts, starting tolerance 3. Use up to two generations of 128 particles
   with 4,096 total proposals, seed 830000. Every proposal reuses the same
   two native replicates. Retain generation weights, tolerance, attempts,
   effective size and distinct class count. Only a complete fit exposes
   `population` (`agentHazard`, `minutes`, `weight`) and posterior marginals.
   A budget stop is not proof of an empty region. Even a complete fit may
   be diffuse or prior dominated.
5. Compare the weighted mixture against the two observed towns separately
   by arm, including structural checks on clean merges, introduced defects,
   inspection hours and waiting hours. Report the weighted mean, empirical
   2.5/97.5 percentiles over point × town, observed values, observed mean
   minus prediction, and whether **any town** lies outside. These are
   descriptive ranges, not confidence intervals. `holdout` repeats this
   calculation for paired differences **E−A, F−B, G−C, H−D**, keyed by
   the staffed arm. Subtract within town before mixing. Neither a held-out
   miss nor a structural discrepancy changes the fit.

The [focused tests](../../test/adoption-fit.test.mjs) use constructed
responses with independent noise, observational aliases and deliberately
impossible submissions. They verify the adapter, not the native model's
ability to recover a real hazard.
