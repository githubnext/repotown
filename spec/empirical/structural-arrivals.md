# Public opening forecasts: a spent time pseudo-holdout

**Abstain.** In the seven-day forecasts, even the most permissive observed
joint hit count for Express was one in 256 generated paths. A lucky path is
not a fitted workplace population. No arrival process wins uniformly.

The [reducer](../../src/studies/structural-arrivals.mjs) freezes hourly
opening counts recollected on 2027-01-01 with GitHub REST `GET /search/issues`,
`q=repo:OWNER/NAME is:pr created:START..END sort:created-asc`, `per_page=100`.
For each public repository below and each UTC Monday starting 2026-10-19,
2026-10-26 and 2026-11-02, query Monday–Thursday and Friday–Sunday
separately, inclusive. Require `incomplete_results=false`, returned count
equal to `total_count`, and timestamps inside each range. Count `created_at`
by UTC hour including drafts and bots. Retain only counts (one base-36
digit per hour; `f` = 15). The final week's daily totals agree with the
[earlier GraphQL snapshot](adoption-congestion.md); histories can change.

Each repository supplies its own first two complete weeks for estimation.
Forecast all 168 subsequent hours from a single origin, with no observed
updates, target normalization, model search or selection. Day four is a
prefix, not another replicate. These repositories and November outcomes
were already inspected; this is neither blind nor cross-organization.

* **Replay:** use each complete training week as one possible future.
* **Renewal:** resample positive gaps between occupied hours and the
  batch count at occupied hours independently. Initialize with the forward
  residual at a uniform hour in the complete gaps. This excludes edge gaps
  and drops calendar structure.
* **NHPP:** independent Poisson hours with expected weekday volume times
  pooled hour-of-day share. Unseen hours get zero rate.
* **Self-exciting:** Poisson with 65% of that calendar rate plus 0.35
  times the previous generated hour's count, initialized with the final
  training hour. This stable lag is an assumption, not inferred contagion.

Use 256 paths per stochastic alternative from a deterministic stream keyed
by repository. Report mean predictions, empirical 5th–95th percentiles
(defined values only), missing counts and errors. Means with missing values
are null. The table shows MAE of daily predictive means in PRs/day and, in
parentheses, paths passing **both** daily-count Wasserstein-1 ≤ 25% of
observed daily mean floored at one and absolute gap burstiness error ≤ .20.
These are exploratory screens, not likelihoods or independent trials.
As a development screen only, require a strict majority of paths to
pass jointly in **every** full week; prefer replay, renewal, calendar
Poisson, then calendar plus feedback. The feasible set is empty. Do
not select a path using the target. Daily 5–95% intervals covered 6,
19, 12 and 16 of the 21 repository-days respectively, not independent
coverage tests. In particular, wider coverage did not imply joint fit.

| Repository | Replay /2 | Renewal /256 | NHPP /256 | Self-exciting /256 |
|---|---:|---:|---:|---:|
| cli/cli | 2.86 (0) | 3.49 (2) | 2.85 (9) | 2.86 (23) |
| expressjs/express | 2.93 (0) | 2.75 (0) | 3.00 (0) | 2.88 (1) |
| nodejs/node | 5.57 (1) | 5.48 (121) | 5.67 (123) | 5.60 (115) |

For comparability **all** gaps use hour bins, retaining ties. Burstiness is
(sample SD − mean)/(sample SD + mean), missing with fewer than two gaps
or a zero denominator. This differs from exact-timestamp #644. Native
manual A uses initial PR enrollment from 09:00 simulated time for four
days only; A–H validate the matched panel, not eight independent forecasts.
Public PR openings are not issue intake. Within-hour ordering, release
shocks versus endogenous excitation, latent labor, and counterfactual
effects on queues are unidentified. No generated timestamps are fed into
the engine and no efficiency coefficient is inferred.

Gap medians, 90th percentiles, tied fractions, one- and 24-hour Pearson
lags and weekend share retain missing denominators. Same-hour correlations
were −.021 (CLI/Express), −.037 (CLI/Node) and −.035 (Express/Node).
Compare aligned training weeks for replay and same-index paths from
repository-specific streams otherwise. Independent simulations share
calendar structure but cannot identify common shocks from one week.
Native issue IDs, owners and regions are frozen before simulation.
Initial PR requests join back to those tasks; aggregate the same ordered
task/PR pairs from hours to days and retain their digest. Neither repair
revisions nor CI retries count as new submissions or demand.
