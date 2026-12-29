# Reconstructed enterprise · Phase 4

[Dashboard](../../public/studies.html#calibration-predictive) ·
[Prospective decision rules](predictive-protocol.json) ·
[Previous study](reconstructed-enterprise.md) ·
[Phase 5: intervention validation](prospective-interventions.md)

**Question.** Given a dated, incomplete enterprise history, what is the
distribution of accepted product work, maintenance demand and service, and
outstanding work? Would a statistician with the same information do better?
This is an offline diagnostic, not a deployment or a recommendation.

## TRACE: first reproduce and localize the discrepancy

On `bab52c2b18a794d32d0ff0779afef307c91c4bb8` the Phase 3 CLI regenerated
`public/calibration-adequacy.json` byte for byte. The private archive digest
here was `d0bb3d3d6a9481fb0a9fc2e79c8f47bb55dc95ab380bbd4f400dd3072399f647`,
not the digest in the earlier write-up. The freeze includes implementation
bytes. Do not substitute a different revision into a sealed archive.
Regenerate both steps together; retain the original checkout for old seals.
Both Phase 2 reports and the Phase 3 aggregate reproduced byte for byte
on the extended engine. All Phase 3 forecast windows, including initial
draws, fits and paths, also matched before and after. No Phase 1–3
aggregate, threshold or recipe was refitted.

| Horizon | Combined CRPS, conditional / generated | Best old baseline, conditional / generated | Combined 90% coverage, conditional / generated |
|---|---:|---:|---:|
| Day | 1.89 / 1.79 | 1.38 / 1.38 | 25% / 50% |
| Week | 2.66 / 6.13 | 1.30 / 1.30 | 25% / 12.5% |
| Four weeks | 7.19 / 9.53 | 4.26 / 4.26 | 12.5% / 25% |
| Twelve weeks | 11.97 / 13.31 | 7.74 / 8.33 | 0% / 12.5% |

These historical minima are descriptive only. At twelve weeks the combined
conditional mean missed 13.94 completions. **10.5 were upkeep jobs, 3.44
were product.** Of 236 observed upkeep arrivals across eight windows just
92 had a workflow-change link. The continuation also emitted investigation,
supervision and recovery jobs. A job is not necessarily a distinct repair.
The 174.75 vs 87.44 effort comparison counted work **and approvals**, not
observed human hours. Jobs per window were 29.5 vs 19 (−35.6%); slots per
job also differed, 5.92 vs 4.60. Changing classification alone cannot
explain the difference: Phase 3 applied the same operator on both sides.

Paired diagnostic on the **already revealed** internal fixture, conditional
intake, first reconstruction per origin, both original simulation streams.
Replay `combined` with `evolvingSchedule` and `seedFor(window.key, "simulation", j)`;
set `service: 2` and/or `environmentRates: {churn: 55, evolution: 48}`.
These are known generator settings, **not** estimated forecast parameters.

| Input | Jobs | Work + approval slots | Product |
|---|---:|---:|---:|
| Observed | 29.50 | 174.75 | 300.25 |
| Combined | 19.00 | 87.44 | 296.81 |
| Check duration only | 19.00 | 87.44 | 296.38 |
| Environment only | 28.81 | 175.06 | 296.75 |
| Both | 28.81 | 175.06 | 296.31 |

The 16%/12% default environment vs 55%/48% truth explains much of the
internal upkeep shortfall but not the product miss. Phase 3 service/effort
ABC did not fit that environment (12-week CRPS 12.45 vs 11.97). Conditional
initial-state, parameter and simulation variance components were 0, 0.0625
and 18.875 deliveries². Two states and two streams are not a convergence
study. Bias exceeded mean interval width (13.94 vs 7.88). The full-coverage
fixture cannot rule out real-world recording gaps, incorrect routing,
unknown ownership, survivor bias or unobserved coordination. Generated
intake adds another error source, especially at a week. Do not treat the
internal rates experiment as external validation.

## ODD and ODD+D

The existing portfolio advances hourly. The unit of decision is an installed
asset in a repository, not a forecast total. Each week the existing economy
processes releases, repository changes, backlog, capacity-limited maintainer
choices and recurring work. The original `combined` behavior remains the
reference. All predictive switches are opt-in on private continuation draws.

* **Renewal** adds a preventive obligation six weeks since creation or the
  last completed change. **Hazard** draws at most one additional competing
  cause per asset-week. Probability is one minus the exponential of negative
  total intensity; relative intensities choose the cause. Preventive demand
  grows with elapsed time, dependency risk with pins, evolution risk with
  use, smoothed failure frequency and ownership/expertise, compliance with
  missing documentation, deferred demand with existing debt. The separate
  **aging** arm multiplies by `1 + ageWeeks/26 + debtMinutes/480`.
* **Shock** requires at least two pre-origin weeks with dependency intake
  in multiple repositories and a shared dependency. A common draw at the
  observed weekly frequency replaces the independent additional dependency
  hazard. It releases the first common pin, not one synthetic ticket per
  repository. This is a co-occurrence proxy, not proof of a common cause.
  Existing calendar changes still apply in every family.
* **Reliable** replaces the execution risk intercept by the running
  `(failures + 1)/(runs + 2)`; failed operations flag corrective work via
  the original failure path. `agingReliable` enables the paired age ×
  reliability CRPS interaction. **Lifecycle** adds supported shocks to
  that combination. **Fixed** holds calendars at origin except announced
  changes; otherwise the study resamples observed weekly calendar revisions.
  Randomness is addressed separately for state, demand, execution and
  releases. Equal-factor main effects leave a reported interaction residual.
* Changes raise debt; owners may defer, maintain, refactor, consolidate,
  disable or retire according to the existing playbook. Upkeep competes for
  staff, reviews and runners; an admission is not a successful repair. Only
  publication clears captured debt. No forecast imports future maintenance,
  change outcomes, repairs or staffing decisions.

`product` counts completed open issues/external objectives, never the PRs
implementing them. Accepted value is ten scenario units per such objective,
not money. Typed maintenance/remediation arrivals and resolutions exclude
investigation, design and supervision prerequisites. Human work slots on
prerequisites still count; reviews are not hours. Attribution for bundled
changes prioritizes security, then dependencies, then the leading cause.
Unclassified work remains unknown. Incidents and recovery, workflow installs
and refactors, security resolutions, reopen/change requests, failed jobs,
end stocks, recorded debt minutes and legacy gross completions are separate
diagnostics. The public synthetic generator records no private coordination.
Absence of a recorded non-primary action is not proof that no action occurred.

## TRACE: inference, alternatives and scoring

Eight asset-weeks of parent weight shrink per-cause counts toward development
peers, with technology and contributor-population contrasts, then local
enterprise, organization and repository strata. Sparse strata back off.
These are empirical prior means, **not** separately identified random effects.
Never use another confirmation enterprise as a prior. `organization` and
`population` are opaque labels on dated asset installations. Contributor
identity is not a proxy for productivity.

At the start of a two-week calibration window, reconstruct again. Use the
existing replicated history matching and ABC-SMC on daily product, arrivals,
outstanding obligations, supported failures and explicit labor. The shared
intensity multiplier (0.5, 1, 1.5) requires three linked categorized arrivals
and eight asset-weeks. The nominal repair scale (3, 5, 7; multiplier over
five on implementation work) requires three explicitly serviced obligations.
No new free staffing or failure parameters. Compare prior means, unselected
first-wave rank sensitivities, posterior correlations, boundary mass and
fresh posterior predictions. Limited staffing can hide high demand in the
queue; failures may mean frequent use or low reliability. Compare paired
calendar and risk arms rather than reading fitted scales as physical constants.
An incomplete fit is reported and fails the gate; an uncalibrated structural
run is not posterior evidence. Six prior-draw SBC trials at the first
development origin are an implementation check, not a uniformity claim.

The [protocol](predictive-protocol.json) was fixed before confirmation
(SHA-256 `c84eeb3ba4df92c80c8479f6d76cd4cc92867895f6a970c5738c2b219aa07cd5`).
Use the two paired pilot differences **in training only** to choose two or
four simulation streams. Cross two state draws, two stratified parameter
draws when fitted, and one conditional or two generated intake paths.
Use 32 baseline draws. Conditional demand is an oracle for external intake
only; generated demand resamples prior days. Both use the same intake
scenarios for the queue. Baselines include persistence, intact weeks,
last-week seasonal naive, Poisson exponential smoothing (0.2), moment-fit
negative binomial with Poisson limit, service draws constrained by separate
stocks, counts shrunk toward development rates with 14 days' weight, and
joint moving seven-day blocks. Unconstrained models floor projected stocks
at zero but do not cap their flow predictions.

Minimize development CRPS by mode, target and horizon, never on confirmation.
Report raw lifecycle separately from the exploratory inverse-development-loss
mixture (0.01 regularizer) and half statistical/half lifecycle hybrid. These
are not optimized stacking weights. Joint energy uses the common raw
stock-flow vector in natural units; its reference is the product-selected
baseline. Marginal WIS uses the median and central 50%, 80% and 90% intervals.
Report signed mean error, width, coverage and Brier loss for exceeding a
prefix threshold (mean plus two standard deviations scaled to the horizon,
or opening stock plus one). Average origins within enterprise before the
1,000-resample paired enterprise bootstrap. Small panels make the 95%
intervals descriptive. No variance multiplier or interval postprocessing.

Applicability v1 is keyed by metric, horizon, mode, archetype, coverage,
workload and intervention. A daily peak over 50 is outside the design
envelope; peaks over ten are batched. Do not drop the stress case from
pooled scores. Partial history is unsupported. Even good isolated evidence
is exploratory; require both independent synthetic and empirical evidence
and the prespecified comparisons. For an intervention additionally require
independent validation under the existing portfolio intervention protocol,
estimated effect, directional agreement and passed policy gates. Forecast
scores alone never establish causality. No operational action is issued.

## Reproduction and data boundaries

Run from the repository root with Node 26.15.1 or newer and an existing
private output directory. Use the same code and receipts for both steps.

```sh
npm run build
node scripts/study.mjs predictive development --out private/lock.json
node scripts/study.mjs predictive confirmation --lock private/lock.json --out private/freeze.json
node scripts/study.mjs predictive confirmation --score private/freeze.json --out private/results.json
node scripts/study.mjs predictive confirmation --forecast private/freeze.json --out private/worker.json
node scripts/study.mjs forecast private/worker.json --jobs 2
node --test test/empirical-predictive.test.mjs test/empirical-adequacy.test.mjs
```

Development uses independent daily risks and FIFO service (eight weeks of
history). Confirmation uses weekly batches, persistent outages, a release
renewal schedule and maintenance-first whole-job lanes (ten weeks). The
generators share only ledger and random-number utilities; neither imports
RepoTown. Each has seven distinct enterprise seeds: stable, aging, common
upgrades, incidents, staffing changes, adoption and a deliberately
misspecified demand process. The freeze sees only prefix and external intake.
Known-truth labels and future receipts enter scoring only. Compare repair
estimates with nominal generating slots cautiously: simulator investigation
and debt are additional work. Mechanism discrimination is diagnostic, never
a way to reselect the primary after observing the results.

The development lock was
`a17c2a0f6d0218915f9e5450cebd821100e33808908ab9d9d2bdb9ff2ebbf8f7`.
All seven fits completed (31 assets, 236 asset-weeks). Repair/intensity
posterior correlations ranged from −1 to 0.38; six of seven were negative.
Intensity boundary mass ranged from 44% to 100%. SBC ranks out of six
were 5, 3, 0, 0, 0, 0 for intensity and 6, 3, 4, 1, 6, 0 for repair.
This suggests a recovery problem rather than a case for adding more axes.
Development selected the empirical queue for conditional product forecasts
except at four weeks (moving blocks); generated demand selected smoothing,
moving blocks, moving blocks and the queue. No confirmation score entered
that selection.

### Independent confirmation: abstain

[Aggregate](../../public/calibration-predictive.json), forecast seal
`cfe6838cef85bb1b2b14ccbd40b100618d83ff0d836d348efe9cad16be3d2f9f`.
Seven independent synthetic enterprises, seven completed fits; the staffing
pilot triggered four streams, the others two. No real enterprise was scored.
Each pair below is **primary / locked baseline** for product completion;
coverage is for the primary only.

| Horizon | Conditional CRPS | Generated CRPS | Conditional WIS | Generated WIS | 90% coverage, conditional / generated |
|---|---:|---:|---:|---:|---:|
| Day | 4.37 / 2.42 | 5.19 / 2.52 | 4.29 / 1.70 | 5.15 / 2.25 | 0% / 0% |
| Week | 2.34 / 2.15 | 11.01 / 3.57 | 2.23 / 1.69 | 10.46 / 2.79 | 71% / 43% |
| Four weeks | 6.74 / 10.17 | 27.34 / 10.17 | 5.94 / 8.68 | 24.15 / 8.68 | 29% / 43% |
| Twelve weeks | 23.29 / 11.53 | 68.29 / 59.92 | 21.69 / 8.55 | 60.23 / 51.37 | 14% / 14% |

The four-week conditional advantage was uncertain (paired CRPS difference
−3.43, 95% bootstrap −16.90 to 7.62). At twelve weeks that difference was
+11.76 (−2.97 to 29.74); joint energy was 58.72 vs 50.25. Generating intake
gave 98.33 vs 89.32. Two generated intake paths accounted for 3,102 units
of product variance versus 158 for structure and 19 for execution: not a
stable decomposition. Day resampling misses weekly batch timing. Complete
prefixes left no measured initialization effect in the long product paths.
Do not generalize that null result to censored histories.

At twelve weeks, conditional arrivals moved from 9.39 (combined) to 28.39
against 26 observed; effort moved from 56.04 to 165.48 against 150.57.
Arrival CRPS fell from 15.90 to 8.18, still behind intact weeks at 7.77.
Effort fell from 86.13 to 42.66 vs 44.30. The separate hybrid scored 6.01
and 34.07 respectively; it did not rescue product (14.53 vs 11.53).
Four-week arrivals overshot by 28%, outside the predeclared tolerance.
Conditional product at twelve weeks **fell** from 263.04 to 243.52 vs
271.43; the extra service competes with delivery. Day-one performance
regressed. Counting repairs as product would obscure that tradeoff.

Generated twelve-week arrival loss on the aging enterprise improved from
9.06 (hazard) to 3.25 (aging). The common release trigger fired only for
the dependency regime, but its isolated arm did not beat independent
hazards (2.88 vs 2.75). In the staffing regime fixed calendars actually
beat resampling (5.33 vs 14.63). One realization per scenario cannot
identify a mechanism. All seven nominal repair estimates were low (mean
error −1.78 slots). The misspecified enterprise was flagged outside the
envelope before reveal and retained in every aggregate. **The criteria
failed.** Do not use the mixture, hybrid or raw simulator for staffing,
automation or security policy recommendations.

### Empirical transfer

For local evidence replace `confirmation` in both commands with a private
JSON manifest containing `cohorts`. Each row is a reconstruction input
(`start`, `end`, `origins`, `batches`, optional `previous`) plus
`authorized: true`, an opaque `enterprise` string, `archetype`, and `scope`
(`enterprise` or one `repository`). Keep the same private
`REPOTOWN_STUDY_KEY` across receipts. Repositories may not recur in different
rows. An enterprise ID remains one bootstrap unit. Reserve complete
enterprises or distinct repositories for transfer; this is **conditional
on local history**, not cold start. Allow four weeks' history minimum and
separate origins by at least 2,016 hours. Provide at least sixteen weeks
for twelve-week evaluation. Late revisions and end censoring use both clocks.

Use the [receipt formats](reconstructed-enterprise.md) for authorized
GitHub/Actions, GH-AW UAS, CAO, and dated organizational events. Append
monthly exports under the same study key. `classified: true` attests that
intake is distinguishable at creation: GitHub issue `workKind` can be
`issue`, `maintenance`, `remediation` or `incident`, with immutable
`category` and optional `workflow_id`. Never backfill a later label at
opening. Preserve the same root kind on related rows. Use `measured: true`
only for full human `work` slot collection with `actorType: "person"`.
Otherwise labor is latent. Do not substitute commits or UAS session length.
Provide complete per-repository coverage spans for arrival, completion,
abandonment, reopening, install, remove, maintain, automate and, when
measured, work. Gaps, partial collection and conflicts exclude the window.
Keep all custom files private, including reports. Open aggregates locally in
the calibration dashboard. The public six-day partial PR history and earlier
sampled weekday aggregates cannot validate these targets at **any** horizon.

## Scientific basis

[Kennedy & O'Hagan](https://doi.org/10.1111/1467-9868.00294) and
[Brynjarsdóttir & O'Hagan](https://doi.org/10.1088/0266-5611/30/11/114007)
motivate separating discrepancy from parameter uncertainty.
[Talts et al.](https://arxiv.org/abs/1804.06788) motivate SBC;
[Gneiting & Raftery](https://doi.org/10.1198/016214506000001437) and
[Bracher et al.](https://doi.org/10.1371/journal.pcbi.1008618) motivate the
scores. Compare [Yao et al.](https://doi.org/10.1214/17-BA1091) on stacking
and [Hyndman & Athanasopoulos](https://otexts.com/fpp3/) on reference forecasts.
